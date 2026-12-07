import type { CSharpFile, TypeDecl } from '../graph/csharp/parser';
import type { XamlFile } from '../graph/xaml/parser';
import type { EntryPoint } from './model';
import { sequenceId } from './tree';

/**
 * Discovers every place the repository's own evidence proves the application starts a sequence.
 * Imports nothing from `vscode`; like the rest of `src/workflow/`, it is headless and testable.
 *
 * The rules are the ones the spec pins (FR-003, FR-005): a XAML handler names a code-behind method,
 * a XAML binding whose path ends in `Command` is a command, a lifecycle method is a required
 * framework override, an `App` constructor and a hosted service's `StartAsync` both start a sequence.
 * A type the profile names under `findings.entryPoints` starts one at its constructor as well, so the
 * graph and the workflow view agree on what begins the application. Nothing is invented: a handler
 * whose code-behind type does not declare that method is skipped.
 */

/** The required framework overrides that start a sequence (FR-003). */
const LIFECYCLE_METHODS = new Set([
  'OnLaunched',
  'OnNavigatedTo',
  'OnNavigatedFrom',
  'OnActivated',
  'OnDeactivated',
  'OnSuspending',
  'OnResuming',
  'OnClosing',
  'OnClosed',
  'OnSizeChanged',
  'OnStartup',
]);

/** True when a base type is the framework `Application`, however its namespace is spelled. */
function isApplicationBase(base: string): boolean {
  return base === 'Application' || base.endsWith('.Application');
}

/** True when a base type is `IHostedService`, however its namespace is spelled. */
function isHostedServiceBase(base: string): boolean {
  return base === 'IHostedService' || base.endsWith('.IHostedService');
}

/**
 * The command name a binding names: the last member of its path, e.g. `SaveCommand`.
 *
 * `{x:Bind ShellActionBar.Slot.Command}` ends in the literal `Command`, which is the *property* on
 * the path rather than a command of its own; a command's name always has a prefix (`SaveCommand`).
 */
function commandNameOf(binding: { path: string[] }): string | undefined {
  const last = binding.path[binding.path.length - 1];
  return last && last !== 'Command' && last.endsWith('Command') ? last : undefined;
}

export function discoverEntryPoints(
  csharp: CSharpFile[],
  xaml: XamlFile[],
  entryTypes: Iterable<string> = [],
): EntryPoint[] {
  const out: EntryPoint[] = [];
  const namedEntryTypes = new Set(entryTypes);

  // Index every declared type by its full name, keeping partial declarations from several files.
  const typesByName = new Map<string, { file: string; decl: TypeDecl }[]>();
  for (const file of csharp) {
    for (const decl of file.types) {
      const list = typesByName.get(decl.fullName);
      if (list) {
        list.push({ file: file.path, decl });
      } else {
        typesByName.set(decl.fullName, [{ file: file.path, decl }]);
      }
    }
  }

  // XAML handlers: a name that names a real method on the code-behind type, and nothing else.
  for (const file of xaml) {
    if (!file.className) {
      continue;
    }
    const declared = typesByName.get(file.className);
    if (!declared) {
      continue;
    }
    for (const handler of file.handlerNames) {
      const owner = declared.find((entry) => entry.decl.methods.some((method) => method.name === handler));
      if (!owner) {
        continue;
      }
      const method = owner.decl.methods.find((candidate) => candidate.name === handler)!;
      out.push({
        type: file.className,
        method: handler,
        file: owner.file,
        line: method.line,
        kind: 'UI event',
        evidence: 'xaml-handler',
        label: handler,
      });
    }
  }

  // XAML commands: a binding whose path ends in `<Name>Command` starts a sequence under the page's
  // type. A binding inside a `DataTemplate` is not the page's: its data context is the row, so the
  // command belongs to the row model the template declares and not to the page that holds it.
  for (const file of xaml) {
    if (!file.className) {
      continue;
    }
    for (const binding of file.bindings) {
      if (binding.inTemplate) {
        continue;
      }
      const command = commandNameOf(binding);
      if (!command) {
        continue;
      }
      out.push({
        type: file.className,
        method: command,
        file: file.path,
        line: binding.line,
        kind: 'Command',
        evidence: 'xaml-command',
        label: command,
      });
    }
  }

  // C# declarations: lifecycle overrides, the application constructor and hosted services.
  for (const file of csharp) {
    for (const decl of file.types) {
      for (const method of decl.methods) {
        if (LIFECYCLE_METHODS.has(method.name)) {
          out.push({
            type: decl.fullName,
            method: method.name,
            file: file.path,
            line: method.line,
            kind: 'Lifecycle',
            evidence: 'lifecycle-override',
            label: `${decl.fullName}.${method.name}`,
          });
        }
      }

      // A type the profile names as an entry point starts a sequence at its constructor, exactly as
      // `App` does: that list is what the graph already reads as "the application starts here".
      const namedEntry = namedEntryTypes.has(decl.name) || namedEntryTypes.has(decl.fullName);
      const appCtor = namedEntry || decl.name === 'App' || decl.bases.some(isApplicationBase)
        ? decl.constructors[0]
        : undefined;
      if (appCtor) {
        out.push({
          type: decl.fullName,
          method: 'ctor',
          file: file.path,
          line: appCtor.line,
          kind: 'Lifecycle',
          evidence: 'app-constructor',
          label: `${decl.fullName}.ctor`,
        });
      }

      if (decl.name.endsWith('HostedService') || decl.bases.some(isHostedServiceBase)) {
        const startAsync = decl.methods.find((method) => method.name === 'StartAsync');
        out.push({
          type: decl.fullName,
          method: 'StartAsync',
          file: file.path,
          line: startAsync ? startAsync.line : decl.line,
          kind: 'Background',
          evidence: 'hosted-service',
          label: `${decl.fullName}.StartAsync`,
        });
      }
    }
  }

  // Code-registered handlers: `Tick += OnTick` in a constructor is as much an entry point as a XAML
  // handler, and nothing in the markup names it. The handler must be a method the corpus declares,
  // so an event whose handler is a framework method is not invented.
  const allDeclarations = [...typesByName.values()].flat();
  for (const file of csharp) {
    for (const call of file.methodCalls ?? []) {
      if (call.site !== 'subscribe') {
        continue;
      }
      const handler = (call.handler ?? '').trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(handler)) {
        continue;
      }
      const own = allDeclarations.find((entry) => entry.decl.fullName === call.ownerType
        && entry.decl.methods.some((method) => method.name === handler));
      const owner = own ?? allDeclarations.find((entry) => entry.decl.methods.some((method) => method.name === handler));
      if (!owner) {
        continue;
      }
      const method = owner.decl.methods.find((candidate) => candidate.name === handler)!;
      out.push({
        type: owner.decl.fullName,
        method: handler,
        file: owner.file,
        line: method.line,
        kind: 'UI event',
        evidence: 'code-subscription',
        label: handler,
      });
    }
  }

  // One handler attached to several controls is one workflow, not one per attachment.
  const seen = new Set<string>();
  return out.filter((entry) => {
    const id = sequenceId(entry.file, entry.type, entry.method);
    if (seen.has(id)) {
      return false;
    }
    seen.add(id);
    return true;
  });
}
