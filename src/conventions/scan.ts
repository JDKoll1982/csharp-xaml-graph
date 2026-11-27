import type { CSharpFile, TypeDecl } from '../graph/csharp/parser';
import type { XamlFile } from '../graph/xaml/parser';
import {
  CONVENTION_RULES,
  type ConventionCategory,
  type ConventionRule,
  type ConventionSeverity,
} from './catalog';

export interface ConventionViolation {
  /** Stable per rule, file and line, so a re-run replaces rather than duplicates. */
  id: string;
  rule: string;
  category: ConventionCategory;
  severity: ConventionSeverity;
  /** The rule's title, carried so the panel need not look it up. */
  title: string;
  /** What was found, in one sentence. */
  detail: string;
  file: string;
  /** 1-based. */
  line: number;
  /** The graph node the violation points at, when the rule is about a declared type. */
  nodeId?: string;
}

export interface ConventionTextFile {
  path: string;
  text: string;
}

export interface ConventionInput {
  /** Parsed C# files, one per file, so a rule can judge a file as a whole. */
  csharp: CSharpFile[];
  /** Raw C# text, for the rules that read a line rather than a declaration. */
  csharpText: ConventionTextFile[];
  xaml: XamlFile[];
  /** Raw XAML text, for the same reason. */
  xamlText: ConventionTextFile[];
  /** Project and database files the analysis does not parse: `*.csproj`, `*.props`, `*.sql`. */
  project: ConventionTextFile[];
}

export interface ConventionScanResult {
  violations: ConventionViolation[];
  /** How many of the catalogue's rules found at least one violation. */
  rulesTriggered: number;
  /** How many files the scan held back once the cap was reached. */
  truncated: boolean;
}

/** Enough to see the shape of a problem; a pathological repository cannot defeat the scan. */
const MAX_VIOLATIONS = 2000;

const TEST_ATTRIBUTES = new Set([
  'Fact', 'Theory', 'Test', 'TestMethod', 'DataTestMethod', 'TestCase', 'TestInitialize',
]);

const TEST_CATEGORIES = new Set([
  'Database', 'UI', 'Model', 'ViewModel', 'Service', 'Helper', 'Audit', 'Converter',
]);

const BANNED_ABBREVIATIONS = new Set(['cfg', 'usr', 'msg', 'auth', 'sess', 'rpt', 'ws']);

const SPACING_SCALE = new Set([0, 4, 8, 12, 16, 24, 32, 40, 48]);

const REGISTRATION = /\bservices\s*\.\s*Add(?:Singleton|Transient|Scoped|HostedService|KeyedSingleton|KeyedTransient|KeyedScoped)\b/;

/**
 * A SQL statement held in a string.
 *
 * The keywords are matched case-sensitively, and a procedure call must name one: the repositories
 * write SQL in uppercase, and an English sentence is far more likely to say "select this from that" or
 * "call that" than to hold a statement. Matching case-insensitively reported prose as SQL.
 */
const SQL_STATEMENT = /\b(?:SELECT\s+[^\n]*?\s+FROM|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|EXEC(?:UTE)?\s+\w+|CALL\s+(?:usp_|sp_)\w+)\b/;

const CREDENTIAL_KEY = /\b(?:Server|Data\s+Source|Initial\s+Catalog|Database|User\s*Id|Uid|User|Password|Pwd)\s*=/i;

const PASCAL = /^[A-Z][A-Za-z0-9_]*$/;
const UNDERSCORE_CAMEL = /^_[a-z][A-Za-z0-9]*$/;
const STATIC_CAMEL = /^s_[a-z][A-Za-z0-9]*$/;

/** Files a build writes, which no convention governs. */
function isGenerated(path: string): boolean {
  const lower = path.toLowerCase();
  return lower.includes('/obj/')
    || lower.includes('/bin/')
    || lower.endsWith('.g.cs')
    || lower.endsWith('.g.i.cs')
    || lower.endsWith('.designer.cs');
}

function isCodeBehind(path: string): boolean {
  return path.toLowerCase().endsWith('.xaml.cs');
}

function baseName(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1);
  return name.includes('.') ? name.slice(0, name.indexOf('.')) : name;
}

function directoryOf(path: string): string {
  const cut = path.lastIndexOf('/');
  return cut < 0 ? '' : path.slice(0, cut);
}

function hasTestAttribute(decl: { attributes: string[] }): boolean {
  return decl.attributes.some((attribute) => TEST_ATTRIBUTES.has(attribute));
}

/**
 * Splits an identifier into the words it is built from: `SaveOrderToDb` → save, order, to, db;
 * `_pendingItems` → pending, items.
 */
function words(name: string): string[] {
  return name
    .replace(/^_+|_+$/g, '')
    .split(/[_\s]+/)
    .flatMap((part) => part.split(/(?=[A-Z])/))
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
}

/** Nested types carry their declaring type as their scope, so a prefix match identifies them. */
function nestedNames(decls: TypeDecl[]): Set<string> {
  const names = new Set(decls.map((decl) => decl.fullName));
  const nested = new Set<string>();
  for (const decl of decls) {
    for (const other of names) {
      if (other !== decl.fullName && decl.fullName.startsWith(`${other}.`)) {
        nested.add(decl.fullName);
        break;
      }
    }
  }
  return nested;
}

class Collector {
  readonly violations: ConventionViolation[] = [];
  private readonly seen = new Set<string>();
  truncated = false;

  constructor(private readonly rules: Map<string, ConventionRule>) {}

  add(ruleId: string, file: string, line: number, detail: string, nodeId?: string): void {
    if (this.violations.length >= MAX_VIOLATIONS) {
      this.truncated = true;
      return;
    }
    const rule = this.rules.get(ruleId);
    if (!rule) {
      return;
    }
    const id = `${ruleId}:${file}:${line}`;
    if (this.seen.has(id)) {
      return;
    }
    this.seen.add(id);
    this.violations.push({
      id,
      rule: rule.id,
      category: rule.category,
      severity: rule.severity,
      title: rule.title,
      detail,
      file,
      line,
      ...(nodeId ? { nodeId } : {}),
    });
  }
}

/** The 1-based line each match sits on, so a violation points at the words it is about. */
function linesOf(text: string | null | undefined): { line: number; text: string }[] {
  if (typeof text !== 'string') {
    return [];
  }
  return text.split(/\r?\n/).map((line, index) => ({ line: index + 1, text: line }));
}

function quoted(text: string): string {
  const trimmed = text.trim();
  return trimmed.length > 160 ? `${trimmed.slice(0, 157)}...` : trimmed;
}

/**
 * Runs every rule in the catalogue over the files the analysis read.
 *
 * Each detector is deliberately literal: it reports what the rule names, in the words the rule uses,
 * and never guesses at intent. A rule that cannot be decided from these files is not in the catalogue.
 */
export function scanConventions(input: ConventionInput): ConventionScanResult {
  const rules = new Map(CONVENTION_RULES.map((rule) => [rule.id, rule]));
  const collector = new Collector(rules);

  scanDeclarations(input, collector);
  scanXaml(input, collector);
  scanCodeBehind(input, collector);
  scanText(input, collector);
  scanProject(input, collector);

  collector.violations.sort((left, right) =>
    left.file.localeCompare(right.file) || left.line - right.line || left.rule.localeCompare(right.rule));

  const triggered = new Set(collector.violations.map((violation) => violation.rule));

  return {
    violations: collector.violations,
    rulesTriggered: triggered.size,
    truncated: collector.truncated,
  };
}

/* ---------------------------------------------------------------- declarations */

function scanDeclarations(input: ConventionInput, collector: Collector): void {
  for (const file of input.csharp) {
    if (isGenerated(file.path)) {
      continue;
    }
    const nested = nestedNames(file.types);
    const publicTypes = file.types.filter((decl) => decl.isPublic && !nested.has(decl.fullName));

    for (const decl of file.types) {
      if (decl.kind === 'interface' && !/^I[A-Z]/.test(decl.name) && !nested.has(decl.fullName)) {
        collector.add(
          'naming.interface-prefix',
          file.path,
          decl.line,
          `Interface \`${decl.name}\` does not begin with \`I\`.`,
          decl.fullName,
        );
      }

      if (!PASCAL.test(decl.name)) {
        collector.add(
          'naming.type-pascal',
          file.path,
          decl.line,
          `Type \`${decl.name}\` is not PascalCase.`,
          decl.fullName,
        );
      }

      const banned = words(decl.name).filter((word) => BANNED_ABBREVIATIONS.has(word));
      if (banned.length > 0) {
        collector.add(
          'naming.banned-abbreviation',
          file.path,
          decl.line,
          `\`${decl.name}\` spells ${banned.map((word) => `\`${word}\``).join(', ')} in place of the word.`,
          decl.fullName,
        );
      }

      // `[ObservableProperty]` sits on a field; `[RelayCommand]` on a method. Either one writes a
      // member into a generated partial, which needs the declaration to be partial.
      const generatesMembers = decl.fields.some((field) => field.attributes.includes('ObservableProperty'))
        || decl.properties.some((property) => property.attributes.includes('ObservableProperty'))
        || decl.methods.some((method) => method.attributes.includes('RelayCommand'));
      if (generatesMembers && !decl.isPartial) {
        collector.add(
          'mvvm.observable-partial',
          file.path,
          decl.line,
          `\`${decl.name}\` uses a source generator but is not declared \`partial\`.`,
          decl.fullName,
        );
      }

      for (const field of decl.fields) {
        if (field.isConst) {
          if (!PASCAL.test(field.name)) {
            collector.add(
              'naming.constant-pascal',
              file.path,
              field.line,
              `Constant \`${field.name}\` is not PascalCase.`,
              decl.fullName,
            );
          }
          continue;
        }
        if (field.isStatic) {
          if (field.visibility === 'private' && !STATIC_CAMEL.test(field.name)) {
            collector.add(
              'naming.static-field-s',
              file.path,
              field.line,
              `Private static field \`${field.name}\` is not written \`s_camelCase\`.`,
              decl.fullName,
            );
          }
          continue;
        }
        if (field.visibility === 'private' && !UNDERSCORE_CAMEL.test(field.name)) {
          collector.add(
            'naming.private-field-underscore',
            file.path,
            field.line,
            `Private field \`${field.name}\` is not written \`_camelCase\`.`,
            decl.fullName,
          );
        }
      }

      for (const method of decl.methods) {
        if (hasTestAttribute(method)) {
          const segments = method.name.split('_');
          const legal = segments.length === 4
            && TEST_CATEGORIES.has(segments[0])
            && segments.every((segment) => /^[A-Za-z0-9]+$/.test(segment));
          if (!legal) {
            collector.add(
              'naming.test-method',
              file.path,
              method.line,
              `Test \`${method.name}\` is not \`Category_File_Method_TestName\` with a category from`
              + ' Database, UI, Model, ViewModel, Service, Helper, Audit, Converter.',
              decl.fullName,
            );
          }
          continue;
        }

        if (method.isAsync
          && /^(?:Task|ValueTask)\b/.test(method.returnType)
          && !method.name.endsWith('Async')
          && !method.isOverride
          && !method.isPartial) {
          collector.add(
            'naming.async-suffix',
            file.path,
            method.line,
            `\`${method.name}\` awaits asynchronous work but does not end with \`Async\`.`,
            decl.fullName,
          );
        }
      }
    }

    if (publicTypes.length > 1) {
      collector.add(
        'layout.one-public-type-per-file',
        file.path,
        publicTypes[1].line,
        `The file declares ${publicTypes.length} public types: `
        + `${publicTypes.map((decl) => `\`${decl.name}\``).join(', ')}.`,
        publicTypes[1].fullName,
      );
    } else if (publicTypes.length === 1) {
      const only = publicTypes[0];
      const expected = isCodeBehind(file.path) ? baseName(file.path.replace(/\.xaml$/i, '')) : baseName(file.path);
      if (!only.isPartial && only.name !== expected) {
        collector.add(
          'layout.one-public-type-per-file',
          file.path,
          only.line,
          `The file declares \`${only.name}\`, but is named \`${baseName(file.path)}\`.`,
          only.fullName,
        );
      }
    }
  }
}

/* ---------------------------------------------------------------- xaml */

function scanXaml(input: ConventionInput, collector: Collector): void {
  const textByPath = new Map(input.xamlText.map((file) => [file.path, file.text]));
  const codeBehind = new Set(input.csharp.filter((file) => isCodeBehind(file.path)).map((file) => file.path.toLowerCase()));

  for (const file of input.xaml) {
    if (isGenerated(file.path)) {
      continue;
    }

    for (const name of file.elementNames) {
      if (!/^[A-Z][A-Za-z0-9]*$/.test(name)) {
        collector.add(
          'naming.xname-pascal',
          file.path,
          lineOfName(textByPath.get(file.path), name),
          `\`x:Name="${name}"\` is not PascalCase.`,
        );
      }
    }

    if (file.className && !codeBehind.has(`${file.path}.cs`.toLowerCase())) {
      collector.add(
        'layout.codebehind-pair',
        file.path,
        1,
        `\`${file.path}\` declares \`x:Class="${file.className}"\` but there is no \`${file.path}.cs\`.`,
        file.className,
      );
    }

    const text = textByPath.get(file.path);
    if (typeof text !== 'string') {
      continue;
    }

    // A resource dictionary is where a raw size is allowed to live: it is the type ramp itself.
    const isDictionary = file.rootTag.toLowerCase() === 'resourcedictionary';

    for (const { line, text: raw } of linesOf(text)) {
      const colour = /="\s*(#[0-9A-Fa-f]{3,8})\s*"/.exec(raw) ?? /\b(Colors\.[A-Z][A-Za-z]*)\b/.exec(raw);
      if (colour) {
        collector.add(
          'xaml.themeresource-colours',
          file.path,
          line,
          `\`${colour[1]}\` is a literal colour; the theme resource is used instead.`,
        );
      }

      if (!isDictionary && /\bFontSize\s*=\s*"/.test(raw)) {
        collector.add(
          'xaml.no-raw-fontsize',
          file.path,
          line,
          '`FontSize` is set in markup; a type-ramp style carries the size.',
        );
      }

      const pane = /PaneDisplayMode\s*=\s*"([^"]*)"/.exec(raw);
      if (pane && pane[1] !== 'Auto' && !pane[1].includes('{')) {
        collector.add(
          'xaml.pane-display-auto',
          file.path,
          line,
          `\`PaneDisplayMode="${pane[1]}"\` pins the pane; the mode is \`Auto\`.`,
        );
      }

      const spacing = /\b(Margin|Padding|Spacing|RowSpacing|ColumnSpacing)\s*=\s*"([^"]*)"/.exec(raw);
      if (spacing) {
        const off = spacingOffScale(spacing[2]);
        if (off !== null) {
          collector.add(
            'xaml.spacing-scale',
            file.path,
            line,
            `\`${spacing[1]}="${spacing[2]}"\` uses ${off}, which is off the 4 epx scale.`,
          );
        }
      }
    }
  }
}

/** The first off-scale component of a thickness, or null when every component is on the scale. */
function spacingOffScale(value: string): number | null {
  if (value.includes('{')) {
    return null;
  }
  for (const part of value.split(/[\s,]+/)) {
    if (!part || !/^-?\d+(?:\.\d+)?$/.test(part)) {
      continue;
    }
    const size = Number(part);
    if (!SPACING_SCALE.has(Math.abs(size)) && !SPACING_SCALE.has(Math.round(Math.abs(size)))) {
      return size;
    }
  }
  return null;
}

function lineOfName(text: string | undefined, name: string): number {
  if (!text) {
    return 1;
  }
  const needle = `x:Name="${name}"`;
  const at = text.indexOf(needle);
  if (at < 0) {
    const loose = new RegExp(`x:Name\\s*=\\s*"\\s*${name}\\s*"`).exec(text);
    if (!loose) {
      return 1;
    }
    return text.slice(0, loose.index).split(/\r?\n/).length;
  }
  return text.slice(0, at).split(/\r?\n/).length;
}

/* ---------------------------------------------------------------- code-behind */

const BUSINESS = /^[\s{}]*(?:if|foreach|while|switch|try|for)\s*\(|^\s*lock\s*\(|\b(?:SqlCommand|MySqlConnection|SqlConnection|ExecuteReader|ExecuteNonQuery|ExecuteScalar)\b/;

function scanCodeBehind(input: ConventionInput, collector: Collector): void {
  for (const file of input.csharpText) {
    if (!isCodeBehind(file.path) || isGenerated(file.path)) {
      continue;
    }
    const found: number[] = [];
    for (const { line, text } of linesOf(file.text)) {
      const trimmed = text.trim();
      if (!trimmed || trimmed.startsWith('//')) {
        continue;
      }
      if (BUSINESS.test(text)) {
        found.push(line);
      }
    }
    if (found.length > 0) {
      collector.add(
        'mvvm.thin-codebehind',
        file.path,
        found[0],
        `${found.length} statement${found.length === 1 ? '' : 's'} of logic in the code-behind, first at line ${found[0]}.`,
      );
    }
  }
}

/* ---------------------------------------------------------------- raw text */

function scanText(input: ConventionInput, collector: Collector): void {
  const files: { file: ConventionTextFile; csharp: boolean }[] = [
    ...input.csharpText.map((file) => ({ file, csharp: true })),
    ...input.xamlText.map((file) => ({ file, csharp: false })),
  ];

  for (const { file, csharp } of files) {
    if (isGenerated(file.path) || typeof file.text !== 'string') {
      continue;
    }
    const registrationAllowed = /dependenc|registration|serviceextensions|servicecollection/i.test(file.path);

    for (const { line, text } of linesOf(file.text)) {
      const trimmed = text.trim();
      if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('<!--')) {
        continue;
      }

      if (/\bWindows\.UI\.Xaml\b/.test(text)) {
        collector.add(
          'xaml.no-windows-ui-xaml',
          file.path,
          line,
          '`Windows.UI.Xaml` is the UWP namespace; `Microsoft.UI.Xaml` is the WinUI 3 one.',
        );
      }

      if (/ShowAsync\s*\(\s*\)\s*\.\s*ConfigureAwait/.test(text)) {
        collector.add(
          'async.configureawait-dialog',
          file.path,
          line,
          '`ShowAsync()` is awaited directly, so it resumes on the UI thread.',
        );
      }

      if (csharp && REGISTRATION.test(text) && !registrationAllowed) {
        collector.add(
          'di.centralised-registration',
          file.path,
          line,
          `A service registration sits in \`${file.path}\`; registrations live in the dependency-injection files.`,
        );
      }

      if (csharp && SQL_STATEMENT.test(text) && !/^\s*(?:\/\/|\/\*)/.test(text)) {
        collector.add(
          'data.no-inline-sql',
          file.path,
          line,
          `SQL statement text in C#: \`${quoted(text)}\`.`,
        );
      }

      if (csharp && looksLikeConnectionString(text)) {
        collector.add(
          'data.no-credentials',
          file.path,
          line,
          'A connection string is written into source.',
        );
      }
    }
  }
}

/**
 * A connection string is several `key=value` pairs in one literal. Requiring two pairs keeps a lone
 * `Password=` in a log message from being read as a credential.
 */
function looksLikeConnectionString(line: string): boolean {
  const literals = line.match(/"[^"]*"|@\$?"[^"]*"/g);
  if (!literals) {
    return false;
  }
  return literals.some((literal) => {
    const keys = literal.match(new RegExp(CREDENTIAL_KEY.source, 'gi'));
    return (keys?.length ?? 0) >= 2;
  });
}

/* ---------------------------------------------------------------- project + sql */

function scanProject(input: ConventionInput, collector: Collector): void {
  const central = input.project.some((file) =>
    /Directory\.Packages\.props$/i.test(file.path)
    || /ManagePackageVersionsCentrally\s*>\s*true/i.test(file.text));

  const nullableSet = input.project.some((file) =>
    /<Nullable>\s*(?:enable|annotations|warnings)\s*<\/Nullable>/i.test(file.text)
    || /Nullable\s*=\s*(?:enable|annotations|warnings)/i.test(file.text));

  for (const file of input.project) {
    const lower = file.path.toLowerCase();

    if (lower.endsWith('.csproj')) {
      for (const { line, text } of linesOf(file.text)) {
        if (central && /<PackageReference\b[^>]*\bVersion\s*=/i.test(text)) {
          collector.add(
            'project.central-package-versions',
            file.path,
            line,
            'The version belongs in `Directory.Packages.props`; NU1008 refuses a version here.',
          );
        }
      }
      if (!nullableSet) {
        collector.add(
          'project.nullable-enabled',
          file.path,
          1,
          'Neither this project nor a `Directory.Build.props` enables nullable reference types.',
        );
      }
      continue;
    }

    if (lower.endsWith('.sql')) {
      // Whole-text, not line-by-line: `CREATE TABLE` and `IF NOT EXISTS` can sit on different lines, and
      // a per-line read captures `IF` as the table name.
      for (const match of file.text.matchAll(CREATE_TABLE)) {
        const table = match[1];
        if (SQL_KEYWORDS.has(table.toUpperCase())) {
          continue;
        }
        const snake = /^[a-z][a-z0-9_]*$/.test(table);
        const plural = table.endsWith('s');
        if (!snake || !plural) {
          collector.add(
            'sql.table-naming',
            file.path,
            lineAt(file.text, match.index ?? 0),
            `Table \`${table}\` is ${snake ? 'not plural' : 'not lowercase snake_case'}.`,
          );
        }
      }
    }
  }

  scanRollbackPairs(input, collector);
}

/** Schema artefacts, which are the files the repositories require a rollback beside.
 *
 * Two layouts appear in the repositories: a schema folder (`Database/Tables/…`) in MTM_Waitlist and a
 * numbered stem (`D43-…`) in MTM_WIP. A file is an artefact when it sits in one of those folders or is
 * named for a create script, which covers both without pinning either.
 */
const SCHEMA_ARTIFACT = /[\\/](?:tables?|stored_?procedures?|sprocs?|views?|indexes?|bootstrap|seeds?)[\\/]|[\\/](?:create|ddl)[^\\/]*\.sql$/i;

const CREATE_TABLE = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"[]?([A-Za-z0-9_]+)/gi;

/** A captured word after `CREATE TABLE` that is a keyword rather than a name. */
const SQL_KEYWORDS = new Set([
  'IF', 'NOT', 'EXISTS', 'TEMP', 'TEMPORARY', 'AS', 'ON', 'SELECT', 'LIKE', 'TABLE',
]);

/** The 1-based line an index sits on. */
function lineAt(text: string, index: number): number {
  let line = 1;
  for (let at = 0; at < index && at < text.length; at += 1) {
    if (text.charCodeAt(at) === 10) {
      line += 1;
    }
  }
  return line;
}

function scanRollbackPairs(input: ConventionInput, collector: Collector): void {
  const byDirectory = new Map<string, string[]>();
  for (const file of input.project) {
    if (!file.path.toLowerCase().endsWith('.sql')) {
      continue;
    }
    const directory = directoryOf(file.path);
    byDirectory.set(directory, [...(byDirectory.get(directory) ?? []), file.path]);
  }

  for (const [directory, paths] of byDirectory) {
    const hasRollback = paths.some((path) => /rollback/i.test(path));
    if (hasRollback) {
      continue;
    }
    for (const path of paths) {
      if (!SCHEMA_ARTIFACT.test(path) || /rollback/i.test(path)) {
        continue;
      }
      collector.add(
        'sql.rollback-sibling',
        path,
        1,
        `No rollback sits beside ${directory ? `\`${directory}\`` : 'this script'}.`,
      );
    }
  }
}
