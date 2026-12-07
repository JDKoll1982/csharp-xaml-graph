import type { MethodCall, MethodKey } from './model';

/** The `type::method` identity shared by an index key and a resolution candidate. */
export function callKey(type: string, method: string): string {
  return `${type}::${method}`;
}

/**
 * Groups records by `callKey(ownerType, ownerMethod)`, preserving source order inside each group.
 * The map is keyed in first-seen order.
 */
export function indexCalls(calls: MethodCall[]): Map<string, MethodCall[]> {
  const index = new Map<string, MethodCall[]>();
  for (const call of calls) {
    const key = callKey(call.ownerType, call.ownerMethod);
    const group = index.get(key);
    if (group) {
      group.push(call);
    } else {
      index.set(key, [call]);
    }
  }
  return index;
}

/** The distinct `{type, method}` pairs the records prove exist, in first-seen order. */
export function methodTable(calls: MethodCall[]): MethodKey[] {
  const seen = new Set<string>();
  const table: MethodKey[] = [];
  for (const call of calls) {
    const key = callKey(call.ownerType, call.ownerMethod);
    if (!seen.has(key)) {
      seen.add(key);
      table.push({ type: call.ownerType, method: call.ownerMethod });
    }
  }
  return table;
}

/**
 * Type names the base class library owns, whose members are never this workspace's methods.
 *
 * A closed list on purpose. The alternative — "a receiver the workspace does not declare" — reads a
 * property receiver such as `ViewModel.Save()` as a foreign type and stops the walk dead, which is
 * far worse than the defect it fixes (FR-072).
 */
export const BCL_TYPE_NAMES = new Set([
  'File', 'Directory', 'Path', 'FileInfo', 'DirectoryInfo', 'Environment', 'Console',
  'Math', 'Convert', 'String', 'Guid', 'DateTime', 'DateTimeOffset', 'TimeSpan', 'Uri',
  'Task', 'Enumerable', 'JsonSerializer', 'Regex', 'Activator', 'Type', 'Array',
  'BitConverter', 'Buffer', 'Encoding', 'Debug', 'Trace', 'Process', 'Thread', 'Random',
  'Interlocked', 'GC', 'Marshal', 'Comparer', 'EqualityComparer', 'CultureInfo', 'StringComparer',
]);

/** Every segment a receiver is written with: `System`, `IO`, `File`, `Exists`. */
export function receiverSegments(receiver: string): string[] {
  return receiver.trim().split('.').filter((part) => part.length > 0);
}

/**
 * True when the receiver names a base class library type rather than a workspace one (FR-072).
 *
 * The receiver is written either as the type (`File`, `System.IO.File`) or as type plus member
 * (`File.Exists`), so every segment is tested. A property or field receiver such as `ViewModel` or
 * `_store` matches nothing here, so the walk keeps following it.
 */
export function namesLibraryType(receiver: string): boolean {
  return receiverSegments(receiver).some((segment) => BCL_TYPE_NAMES.has(segment));
}

/**
 * Members the language or the base class library defines. A traced call to one of these is the
 * framework doing its job, not a step of the application's workflow, so it gets no step.
 *
 * The list is deliberately short and only holds names that are never an application's own method in
 * practice. A workspace method with the same name still resolves before this is consulted.
 */
export const FRAMEWORK_MEMBER_NAMES = new Set([
  'nameof', 'GetType', 'ToString', 'GetHashCode', 'Equals', 'ReferenceEquals',
  'FirstOrDefault', 'SingleOrDefault', 'LastOrDefault', 'ThrowIfNull', 'IsNullOrEmpty',
  'IsNullOrWhiteSpace', 'Clamp', 'FromArgb', 'FromRgb', 'GetValue', 'SetValue',
  'StartsWith', 'EndsWith', 'Substring', 'Trim', 'TrimStart', 'TrimEnd',
  'ToLower', 'ToUpper', 'ToLowerInvariant', 'ToUpperInvariant', 'PadLeft', 'PadRight',
  'Add', 'AddRange', 'Clear', 'Empty',
]);

/** Type names the framework provides, whose construction is not a workflow step. */
export const FRAMEWORK_TYPE_NAMES = new Set([
  'Thickness', 'CornerRadius', 'SolidColorBrush', 'LinearGradientBrush', 'Point', 'Rect', 'Size',
  'Color', 'Brush', 'Uri', 'TimeSpan', 'StringBuilder', 'List', 'IList', 'Dictionary', 'IDictionary',
  'HashSet', 'ISet', 'Queue', 'Stack', 'TaskCompletionSource', 'CancellationTokenSource',
]);

/**
 * True when a call that resolved to nothing is nonetheless framework work rather than an edge that
 * leaves the workspace. Used to keep `Equals`, `GetType`, `new Thickness(...)` and `File.Exists` out
 * of a trace that is meant to show the application's logic.
 */
export function isFrameworkStep(call: MethodCall): boolean {
  if (call.site === 'create') {
    return FRAMEWORK_TYPE_NAMES.has(call.name) || BCL_TYPE_NAMES.has(call.name);
  }
  return FRAMEWORK_MEMBER_NAMES.has(call.name) || namesLibraryType(call.receiver);
}

/**
 * Resolves a call to a `MethodKey` by name: its own type first, then across the workspace.
 * Returns `null` when no candidate remains, when more than one remains (never guess between two
 * types), or when the call's name is empty.
 */export function resolveCall(call: MethodCall, table: MethodKey[]): MethodKey | null {
  if (call.name === '') {
    return null;
  }

  const own = table.filter((key) => key.type === call.ownerType && key.method === call.name);
  if (own.length === 1) {
    return own[0];
  }

  // A receiver naming a base class library type is not our method: `File.Exists` is the library's,
  // even when a workspace method happens to share the name (FR-072).
  if (namesLibraryType(call.receiver)) {
    return null;
  }

  const byName = table.filter((key) => key.method === call.name);
  return byName.length === 1 ? byName[0] : null;
}
