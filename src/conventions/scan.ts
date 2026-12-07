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
  /** True when a documented exception covers this violation; it stays in the list with its reason. */
  suppressed?: boolean;
  /** The reason the repository recorded, copied onto the violation so the report carries it. */
  suppressionReason?: string;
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
  /**
   * True when a path belongs to a test project. Test code is discovered by the runner, so the
   * application conventions do not govern its names, its fixtures' dummy credentials, or the service
   * collection a test builds to assert a registration.
   */
  isTestFile?: (path: string) => boolean;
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

/** Attributes whose name marks a test method, including the runner's prefixed variants (`SkippableFact`). */
function isTestAttribute(name: string): boolean {
  return TEST_ATTRIBUTES.has(name) || /(?:Fact|Theory|TestMethod|DataTestMethod|TestCase)$/.test(name);
}

const BANNED_ABBREVIATIONS = new Set(['cfg', 'usr', 'msg', 'auth', 'sess', 'rpt', 'ws']);

/**
 * Whether a signature is shaped like an event handler's.
 *
 * `async void` is allowed only for event handlers, and a handler is `(object sender, EventArgs e)`, a
 * single argument derived from `EventArgs`, or a framework-raised pair whose second argument derives
 * from `EventArgs` — `OnPrimaryButtonClick(ContentDialog sender, ContentDialogButtonClickEventArgs
 * args)` is the ContentDialog form. Nullable annotations (`object?`) do not change the shape.
 */
function isEventHandlerSignature(parameters: string[]): boolean {
  const stripped = parameters.map((parameter) => parameter.replace(/\?/g, '').trim());
  if (stripped.length === 1) {
    return /EventArgs$/.test(stripped[0]);
  }
  return stripped.length === 2 && /EventArgs$/.test(stripped[1]);
}

const REGISTRATION = /\bservices\s*\.\s*Add(?:Singleton|Transient|Scoped|HostedService|KeyedSingleton|KeyedTransient|KeyedScoped)\b/;

const CREDENTIAL_KEY = /\b(?:Server|Data\s+Source|Initial\s+Catalog|Database|User\s*Id|Uid|User|Password|Pwd)\s*=/i;

const PASCAL = /^[A-Z][A-Za-z0-9_]*$/;
const UNDERSCORE_CAMEL = /^_[a-z][A-Za-z0-9]*$/;
const STATIC_CAMEL = /^s_[a-z][A-Za-z0-9]*$/;

/**
 * A constant is PascalCase when it starts with a capital and is not written in full capitals.
 *
 * `PASCAL` alone accepts `WAINACTIVE`: every letter is in the upper-case part of the character
 * class. PascalCase capitalises each word, so a name with no lower-case letter at all is the
 * screaming-snake habit, not PascalCase.
 */
function isPascalConstant(name: string): boolean {
  return PASCAL.test(name) && (name.length === 1 || /[a-z]/.test(name));
}

/** Product names whose casing is the product's, not an acronym's to be re-cased. */
const PRODUCT_NAMES = ['MySQL', 'PostgreSQL', 'SQLite', 'MSSQL'];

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

/**
 * The acronym a type name writes in full capitals, or null when it writes none of three letters or more.
 *
 * A run of capitals followed by a lower-case letter ends with the next word's initial: `HTTPServer` is
 * `HTTP` + `Server`, while `IOTarget` is `IO` + `Target`, and only the first is reported. A name that
 * is all capitals writes the whole name as the acronym.
 */
function longAcronym(name: string): string | null {
  for (const run of name.matchAll(/[A-Z]{2,}/g)) {
    const text = run[0];
    const next = name[run.index + text.length];
    const acronym = next !== undefined && /[a-z]/.test(next) ? text.slice(0, -1) : text;
    if (acronym.length >= 3) {
      return acronym;
    }
  }
  return null;
}

function hasTestAttribute(decl: { attributes: string[] }): boolean {
  return decl.attributes.some(isTestAttribute);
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

  /**
   * Records one violation.
   *
   * `distinct` separates two violations of the same rule on the same line — two spacing attributes, a
   * table named in two scripts — so the second is not silently swallowed by the first. Without it the
   * id is rule, file and line alone, which is what makes a re-run replace rather than duplicate.
   */
  add(
    ruleId: string,
    file: string,
    line: number,
    detail: string,
    nodeId?: string,
    distinct?: string,
  ): void {
    if (this.violations.length >= MAX_VIOLATIONS) {
      this.truncated = true;
      return;
    }
    const rule = this.rules.get(ruleId);
    if (!rule) {
      return;
    }
    const id = `${ruleId}:${file}:${line}${distinct ? `:${distinct}` : ''}`;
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
  scanLayout(input, collector);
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
  const isTest = input.isTestFile ?? ((): boolean => false);

  /**
   * Methods the framework or a subscription calls rather than the code. A XAML handler and a
   * `+=` target are both event handlers, whatever their signature looks like.
   */
  const wiredHandlers = new Set<string>(input.xaml.flatMap((file) => file.handlerNames));
  for (const file of input.csharpText) {
    if (typeof file.text !== 'string') {
      continue;
    }
    for (const match of file.text.matchAll(/\+=\s*([A-Za-z_][A-Za-z0-9_]*)\s*[;,)]/g)) {
      wiredHandlers.add(match[1]);
    }
  }

  /** Interfaces whose `Handle` name a mediator requires and a rename would break. */
  const DISPATCHER_BASES = new Set([
    'IRequestHandler', 'IStreamRequestHandler', 'INotificationHandler',
    'IRequestPreProcessor', 'IRequestPostProcessor', 'IRequestExceptionHandler',
    'IPipelineBehavior', 'IStreamPipelineBehavior',
  ]);

  for (const file of input.csharp) {
    if (isGenerated(file.path)) {
      continue;
    }
    const inTestProject = isTest(file.path);
    const nested = nestedNames(file.types);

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

      // An acronym of three or more letters is written as a word — `HtmlTag`, not `HTMLTag` — while a
      // two-letter acronym keeps both capitals, which is why only a longer run is reported. A native
      // interop struct mirrors its Windows header name (`INPUT`, `KEYBDINPUT`) and is left alone, as
      // is a product name such as `MySQL` whose casing belongs to the product.
      const acronym = longAcronym(decl.name);
      const productNamed = PRODUCT_NAMES.some((product) => decl.name.includes(product));
      const nativeInterop = decl.kind === 'struct' && !/[a-z]/.test(decl.name);
      if (acronym && !productNamed && !nativeInterop) {
        collector.add(
          'naming.acronym-casing',
          file.path,
          decl.line,
          `\`${decl.name}\` writes \`${acronym}\` in full capitals; an acronym is capitalised as a word.`,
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
          if (!isPascalConstant(field.name)) {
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
          const legal = segments.length >= 3
            && segments.every((segment) => /^[A-Za-z0-9]+$/.test(segment));
          if (!legal) {
            collector.add(
              'naming.test-method',
              file.path,
              method.line,
              `Test \`${method.name}\` does not state the method, the scenario and the expected`
              + ' behaviour as three underscore-separated parts.',
              decl.fullName,
            );
          }
          continue;
        }

        // The TAP guidance allows `async void` for an event handler and for nothing else: the caller
        // cannot await it or catch what it throws. A method the markup or a `+=` wires to an event is
        // a handler even when its signature is the framework's own pair rather than `object`/`EventArgs`.
        if (method.isAsync
          && /^void\b/.test(method.returnType)
          && !isEventHandlerSignature(method.rawParamTypes)
          && !wiredHandlers.has(method.name)) {
          collector.add(
            'async.no-async-void',
            file.path,
            method.line,
            `\`${method.name}\` is \`async void\`; only an event handler takes that shape.`,
            decl.fullName,
          );
        }

        // A mediator calls `Handle` by name, so the interface fixes it; renaming it breaks dispatch.
        const dispatchesByInterface = method.name === 'Handle'
          && decl.bases.some((base) => DISPATCHER_BASES.has(base.split('<')[0]));

        if (method.isAsync
          && /^(?:Task|ValueTask)\b/.test(method.returnType)
          && !method.name.endsWith('Async')
          && !method.isOverride
          && !method.isPartial
          && !dispatchesByInterface
          && !inTestProject) {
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

  }
}

/* ---------------------------------------------------------------- layout */

/** A `using` directive, as opposed to the `using` statement that disposes a resource. */
const USING_DIRECTIVE = /^\s*(?:global\s+)?using\s+(?:static\s+)?[A-Za-z_][A-Za-z0-9_.]*\s*(?:=[^;]+)?;/;

/**
 * Where a file's namespace and its `using` directives sit.
 *
 * Both rules are about placement rather than a declaration, so they read the text with strings and
 * comments blanked. Brace depth comes from that same text: a `using` directive at depth zero sits at
 * the top of the file, which is where the guidance puts it.
 */
function scanLayout(input: ConventionInput, collector: Collector): void {
  for (const file of input.csharpText) {
    if (isGenerated(file.path) || typeof file.text !== 'string') {
      continue;
    }
    const code = codeLines(file.text);
    let depth = 0;
    for (let index = 0; index < code.length; index += 1) {
      const line = code[index];
      const namespace = /^\s*namespace\s+[A-Za-z_][A-Za-z0-9_.]*\s*(.*)$/.exec(line);
      if (namespace && !namespace[1].startsWith(';')) {
        collector.add(
          'layout.file-scoped-namespace',
          file.path,
          index + 1,
          'A block-scoped `namespace` declaration; the file-scoped form (`namespace X;`) is the convention.',
        );
      }
      if (depth > 0 && USING_DIRECTIVE.test(line)) {
        collector.add(
          'layout.usings-outside-namespace',
          file.path,
          index + 1,
          'A `using` directive inside the namespace; it belongs above it.',
        );
      }
      depth += (line.match(/\{/g)?.length ?? 0) - (line.match(/\}/g)?.length ?? 0);
    }
  }
}

/* ---------------------------------------------------------------- xaml */

function scanXaml(input: ConventionInput, collector: Collector): void {
  const textByPath = new Map(input.xamlText.map((file) => [file.path, file.text]));

  for (const file of input.xaml) {
    if (isGenerated(file.path)) {
      continue;
    }

    const text = textByPath.get(file.path);
    if (typeof text !== 'string') {
      continue;
    }

    // A resource dictionary is where the theme itself lives: the type ramp and the brushes it names
    // are defined there, so a size or a colour inside one is the definition the rules ask for rather
    // than a use of one. Both rules below skip the whole file for that reason.
    const isDictionary = file.rootTag.toLowerCase() === 'resourcedictionary';

    // A keyed `SolidColorBrush` may put its `x:Key` and its `Color` on different lines, in either
    // order, so the definition's lines are found from the element rather than from one line.
    const brushLines = keyedBrushLines(text);

    for (const { line, text: raw } of linesOf(text)) {
      if (brushLines.has(line)) {
        continue;
      }

      if (!isDictionary) {
        for (const use of literalColours(raw)) {
          collector.add(
            'xaml.themeresource-colours',
            file.path,
            line,
            `\`${use.value}\` is a literal colour; the theme resource is used instead.`,
            undefined,
            use.distinct,
          );
        }
      }

      // A value that names a resource or a binding is not a raw size, which is what the rule's own
      // title says: `{StaticResource ShellNavItemFontSize}` is the mechanism the rule asks for.
      // Every `FontSize` on the line counts: two text elements on one line hold two raw sizes.
      const fontSize = /\bFontSize\s*=\s*"([^"]*)"/g;
      for (let size = fontSize.exec(raw); size !== null; size = fontSize.exec(raw)) {
        if (!isDictionary && !size[1].trimStart().startsWith('{')) {
          collector.add(
            'xaml.no-raw-fontsize',
            file.path,
            line,
            `\`FontSize="${size[1]}"\` sets a size in markup; the type ramp carries it.`,
            undefined,
            `FontSize:${size.index}`,
          );
        }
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

      // Every spacing attribute on the line, not the first: a line that carries `Margin="0,0,60,0"`
      // and `RowSpacing="6"` has two defects, and reporting one leaves the reader fixing one value
      // and wondering why the row is still there.
      const spacing = /\b(Margin|Padding|Spacing|RowSpacing|ColumnSpacing)\s*=\s*"([^"]*)"/g;
      let match = spacing.exec(raw);
      while (match !== null) {
        const off = spacingOffScale(match[2]);
        if (off !== null) {
          collector.add(
            'xaml.spacing-scale',
            file.path,
            line,
            `\`${match[1]}="${match[2]}"\` uses ${off}, which is off the 4 epx scale.`,
            undefined,
            match[1],
          );
        }
        match = spacing.exec(raw);
      }
    }
  }
}

/** Attributes whose value is a colour being used, as opposed to a brush being defined. */
const COLOUR_ATTRIBUTES = new Set([
  'background', 'foreground', 'borderbrush', 'bordercolor', 'fill', 'stroke', 'color',
  'backgroundcolor', 'foregroundcolor', 'tintcolor', 'selectionhighlightcolor',
  'placeholderforeground', 'value',
]);

const XAML_ATTRIBUTE = /([A-Za-z_][A-Za-z0-9_.:]*)\s*=\s*"([^"]*)"/g;
const HEX_COLOUR = /#[0-9A-Fa-f]{3,8}(?![0-9A-Fa-f])/;
const NAMED_COLOUR = /\bColors\.[A-Z][A-Za-z0-9]*\b/;

/**
 * The 1-based lines a keyed `SolidColorBrush` definition occupies.
 *
 * The `x:Key` and the `Color` may sit on different lines, and either may come first, so the definition
 * is found from the element: from `<SolidColorBrush` through the end of its start tag, and on to
 * `</SolidColorBrush>` when it uses element syntax. Reporting a definition would report the very thing
 * the rule asks for, which is why these lines are skipped.
 */
function keyedBrushLines(text: string): Set<number> {
  const lines = new Set<number>();
  const open = /<SolidColorBrush\b/gi;
  let match = open.exec(text);
  while (match !== null) {
    const tagEnd = endOfTag(text, match.index);
    if (tagEnd < 0) {
      break;
    }
    const startTag = text.slice(match.index, tagEnd + 1);
    if (!/x:Key\s*=/.test(startTag)) {
      open.lastIndex = tagEnd + 1;
      match = open.exec(text);
      continue;
    }
    const selfClosing = /\/>$/.test(startTag);
    const close = selfClosing ? tagEnd : text.indexOf('</SolidColorBrush', tagEnd);
    const end = close < 0 ? text.length - 1 : close;
    for (let line = lineAt(text, match.index); line <= lineAt(text, end); line += 1) {
      lines.add(line);
    }
    open.lastIndex = end + 1;
    match = open.exec(text);
  }
  return lines;
}

/** The index of the `>` that ends the tag starting at `start`, ignoring one inside a quoted value. */
function endOfTag(text: string, start: number): number {
  let quote: '"' | "'" | null = null;
  for (let index = start; index < text.length; index += 1) {
    const character = text[index];
    if (quote) {
      if (character === quote) {
        quote = null;
      }
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }
    if (character === '>') {
      return index;
    }
  }
  return -1;
}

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

interface ColourUse {
  value: string;
  /** Separates two colours on one line, so the second is not swallowed by the first. */
  distinct: string;
}

/**
 * The literal colours a line uses, one per attribute that carries a colour.
 *
 * Two things keep this from reporting a line that holds no colour defect:
 *
 * - Only an attribute that carries a colour counts. `Text="#FF4682B4"` is a hex string being
 *   displayed, not a colour being used, and a rule about brushes has nothing to say about it.
 * - Every such attribute is reported, not just the first: a line with two painted properties has two
 *   defects, and reporting one leaves the reader fixing one value and wondering why the row remains.
 */
function literalColours(line: string): ColourUse[] {
  const uses: ColourUse[] = [];
  XAML_ATTRIBUTE.lastIndex = 0;
  let attribute = XAML_ATTRIBUTE.exec(line);
  while (attribute !== null) {
    const name = attribute[1].slice(attribute[1].lastIndexOf('.') + 1).toLowerCase();
    if (COLOUR_ATTRIBUTES.has(name)) {
      const value = attribute[2];
      const literal = HEX_COLOUR.exec(value) ?? NAMED_COLOUR.exec(value);
      if (literal) {
        uses.push({ value: literal[0], distinct: `${name}:${attribute.index}` });
      }
    }
    attribute = XAML_ATTRIBUTE.exec(line);
  }
  return uses;
}

/**
 * The first component of a thickness that is not a whole multiple of 4, or null when every component
 * is on the scale.
 *
 * Microsoft's alignment guidance asks for dimensions "in increments of 4 epx", so the test is
 * divisibility, not membership of a short list: `260` is on the scale (65 × 4) and `20` is on it too.
 * A fractional value is off the scale even when it rounds to one on it: `4.4` is not 4, and a
 * convention that says "only these values" does not mean "these values, near enough".
 */
function spacingOffScale(value: string): number | null {
  if (value.includes('{')) {
    return null;
  }
  for (const part of value.split(/[\s,]+/)) {
    if (!part || !/^-?\d+(?:\.\d+)?$/.test(part)) {
      continue;
    }
    const size = Number(part);
    if (!Number.isInteger(size) || Math.abs(size) % 4 !== 0) {
      return size;
    }
  }
  return null;
}

/* ---------------------------------------------------------------- code-behind */

/**
 * A statement that is logic rather than UI glue.
 *
 * The branch and loop keywords are anchored to the start of the line; `try` takes a brace rather than
 * a parenthesis, which is why `try\s*\(` never matched a real `try` block, and the body may share the
 * line (`try { Go(); }`), so the keyword alone ends the match. The data-access names are matched
 * anywhere, so they are applied to the code with strings and comments taken out — a line that merely
 * says `"ExecuteReader"` in a message is not a database call.
 */
const BUSINESS = new RegExp(
  [
    /^[\s{}]*(?:if|foreach|while|switch|for)\s*\(/,
    /^[\s{}]*try\b/,
    /^\s*\}?\s*catch\b/,
    /^\s*lock\s*\(/,
    /\b(?:SqlCommand|MySqlConnection|SqlConnection|ExecuteReader|ExecuteNonQuery|ExecuteScalar)\b/,
  ].map((pattern) => pattern.source).join('|'),
);

/**
 * The source with its string literals and comments blanked, one entry per line.
 *
 * This is deliberately a small lexer rather than a regular expression: it tracks the quote it is inside
 * so a `//` in a string is not read as a comment, and it tracks a block comment across lines so a name
 * written inside one is not read as a statement. Line breaks are preserved, so an entry's index is the
 * line number the scan reports.
 */
function codeLines(text: string): string[] {
  const lines: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let verbatim = false;
  let inBlockComment = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === '\n') {
      // A regular string cannot span a line, so a quote left open is a stray rather than a new state.
      if (quote && !verbatim) {
        quote = null;
      }
      lines.push(current);
      current = '';
      continue;
    }
    if (character === '\r') {
      continue;
    }
    if (inBlockComment) {
      if (character === '*' && text[index + 1] === '/') {
        inBlockComment = false;
        index += 1;
      }
      continue;
    }
    if (quote) {
      if (verbatim) {
        if (character === '"' && text[index + 1] === '"') {
          index += 1;
          continue;
        }
        if (character === quote) {
          quote = null;
          verbatim = false;
        }
        continue;
      }
      if (character === '\\' && index + 1 < text.length) {
        index += 1;
        continue;
      }
      if (character === quote) {
        quote = null;
      }
      continue;
    }
    if (character === '@'
      && (text[index + 1] === '"' || (text[index + 1] === '$' && text[index + 2] === '"'))) {
      // `@"…"` and `@$"…"` take `""` for an embedded quote rather than a backslash.
      index += text[index + 1] === '"' ? 1 : 2;
      quote = '"';
      verbatim = true;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }
    if (character === '/' && text[index + 1] === '/') {
      while (index + 1 < text.length && text[index + 1] !== '\n') {
        index += 1;
      }
      continue;
    }
    if (character === '/' && text[index + 1] === '*') {
      inBlockComment = true;
      index += 1;
      continue;
    }
    current += character;
  }
  lines.push(current);
  return lines;
}

/**
 * The bases of the class a code-behind file declares, so the application shell is not read as a view.
 *
 * `App.xaml.cs` builds the container and `MainWindow.xaml.cs` carries the window: both are the
 * composition root and neither is a page behind markup, so neither is what "keep business logic out of
 * `.xaml.cs`" is about. The parser has already read the bases, so this needs no second pass.
 */
function codeBehindBases(input: ConventionInput): Map<string, Set<string>> {
  const bases = new Map<string, Set<string>>();
  for (const file of input.csharp) {
    if (!isCodeBehind(file.path)) {
      continue;
    }
    const declared = bases.get(file.path) ?? new Set<string>();
    for (const decl of file.types) {
      for (const base of decl.bases) {
        // A base may be written with its namespace; the last segment is the name that matters.
        declared.add(base.slice(base.lastIndexOf('.') + 1));
      }
    }
    bases.set(file.path, declared);
  }
  return bases;
}

/** A type that is the application or a window: the shell, not a view behind markup. */
const SHELL_BASES = new Set(['Application', 'Window', 'WindowEx']);

/**
 * The line span a member occupies, from its declaration line to its closing brace.
 *
 * Used to tell a statement inside an event handler — which is exactly what a page's code-behind is
 * for — from one in a helper the code-behind wrote for itself. An expression-bodied member has no
 * braces, so its span is its own line.
 */
function memberSpan(code: string[], startLine: number): { start: number; end: number } {
  const start = Math.max(0, startLine - 1);
  let depth = 0;
  let opened = false;
  for (let at = start; at < code.length; at += 1) {
    for (const character of code[at]) {
      if (character === '{') {
        depth += 1;
        opened = true;
      } else if (character === '}') {
        depth -= 1;
      }
    }
    if (opened && depth === 0) {
      return { start: startLine, end: at + 1 };
    }
    if (!opened && at > start + 3) {
      break;
    }
  }
  return { start: startLine, end: startLine };
}

/** A method the framework or the markup calls: `(object sender, XEventArgs e)`, `OnX`, `Foo_Click`. */
function isHandlerMethod(method: { name: string; rawParamTypes: string[] }, wired: Set<string>): boolean {
  const parameters = method.rawParamTypes.map((type) => type.replace(/\?/g, '').trim());
  const signature = parameters.length === 2 && /EventArgs$/.test(parameters[1]);
  const lifecycleOverride = /^On[A-Z]/.test(method.name) && /EventArgs$/.test(parameters[parameters.length - 1] ?? '');
  const convention = /_(?:Click|Changed|Tapped|Loaded|SelectionChanged|PointerPressed|KeyDown|Invoked|Submitted|Activated|Closed|Opened|DoubleTapped)$/.test(method.name);
  return signature || lifecycleOverride || convention || wired.has(method.name);
}

/**
 * True when the `if` on this line is a guard clause: its whole body is `return`, `continue`,
 * `break`, `throw`, `Close()` or `Hide()`, and it has no `else`.
 *
 * Refusing an input and leaving the handler is lifecycle boilerplate, not the branching logic the
 * rule is about — `if (App.MainWindow is not { } owner) { return; }` is what a page's code-behind is
 * *for*. The condition is read by matching parentheses, because it can span lines and can itself
 * contain braces (`is not { } owner`), and the body is read from the block that follows it.
 */
function isGuardClause(code: string[], index: number): boolean {
  if (!/^[\s{}]*if\s*\(/.test(code[index])) {
    return false;
  }

  const window = code.slice(index, Math.min(code.length, index + 12)).join('\n');
  const open = window.indexOf('(');

  let depth = 0;
  let close = -1;
  for (let at = open; at < window.length; at += 1) {
    if (window[at] === '(') {
      depth += 1;
    } else if (window[at] === ')') {
      depth -= 1;
      if (depth === 0) {
        close = at;
        break;
      }
    }
  }
  if (close < 0) {
    return false;
  }

  let brace = -1;
  for (let at = close + 1; at < window.length; at += 1) {
    if (window[at] === '{') {
      brace = at;
      break;
    }
    if (window[at] === ';') {
      return false;
    }
  }
  if (brace < 0) {
    return false;
  }

  const firstStatement = window.slice(brace + 1)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && line !== '{' && line !== '}' && !line.startsWith('//'))
    [0] ?? '';
  const leaves = /^(?:return|continue|break|throw)\b/.test(firstStatement)
    || /^(?:Close|Hide)\s*\(\s*\)\s*;/.test(firstStatement);
  if (!leaves) {
    return false;
  }

  // The end of this `if` block: an `else` right after it makes a two-way branch, not a guard.
  let blockDepth = 0;
  for (let at = brace; at < window.length; at += 1) {
    if (window[at] === '{') {
      blockDepth += 1;
    } else if (window[at] === '}') {
      blockDepth -= 1;
      if (blockDepth === 0) {
        const after = window.slice(at + 1).replace(/^\s+/, '');
        return !after.startsWith('else');
      }
    }
  }
  return true;
}

function scanCodeBehind(input: ConventionInput, collector: Collector): void {
  const bases = codeBehindBases(input);

  // Which code-behind member each XAML handler belongs to, so an event-handler body can be told from
  // a helper the file wrote for itself.
  const parsedByPath = new Map(input.csharp.map((file) => [file.path, file]));
  const fileOfType = new Map<string, string>();
  for (const file of input.csharp) {
    for (const decl of file.types) {
      fileOfType.set(decl.fullName, file.path);
    }
  }
  const wiredByFile = new Map<string, Set<string>>();
  for (const xaml of input.xaml) {
    if (!xaml.className) {
      continue;
    }
    const file = fileOfType.get(xaml.className);
    if (!file) {
      continue;
    }
    const names = wiredByFile.get(file) ?? new Set<string>();
    for (const handler of xaml.handlerNames) {
      names.add(handler);
    }
    wiredByFile.set(file, names);
  }

  for (const file of input.csharpText) {
    if (!isCodeBehind(file.path) || isGenerated(file.path) || typeof file.text !== 'string') {
      continue;
    }
    const declared = bases.get(file.path);
    if (declared && [...declared].some((base) => SHELL_BASES.has(base))) {
      continue;
    }

    const code = codeLines(file.text);
    const wired = wiredByFile.get(file.path) ?? new Set<string>();
    // A handler's body is UI glue: an `if` that unwraps the sender or a loop over the visual tree is
    // what the code-behind exists to hold, not the business logic this rule is about.
    const handlerSpans: { start: number; end: number }[] = [];
    for (const decl of parsedByPath.get(file.path)?.types ?? []) {
      for (const method of decl.methods) {
        if (isHandlerMethod(method, wired)) {
          handlerSpans.push(memberSpan(code, method.line));
        }
      }
    }

    const found: number[] = [];
    for (let index = 0; index < code.length; index += 1) {
      if (!code[index].trim()) {
        continue;
      }
      const line = index + 1;
      if (handlerSpans.some((span) => line >= span.start && line <= span.end)) {
        continue;
      }
      if (BUSINESS.test(code[index]) && !isGuardClause(code, index)) {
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
  const isTest = input.isTestFile ?? ((): boolean => false);
  const files: { file: ConventionTextFile; csharp: boolean }[] = [
    ...input.csharpText.map((file) => ({ file, csharp: true })),
    ...input.xamlText.map((file) => ({ file, csharp: false })),
  ];

  for (const { file, csharp } of files) {
    if (isGenerated(file.path) || typeof file.text !== 'string') {
      continue;
    }
    const registrationAllowed = /dependenc|registration|serviceextensions|servicecollection/i.test(file.path);
    // A test fixture's dummy connection string is not a secret, and the service collection a test
    // builds to assert a registration is not the composition root.
    const inTestProject = isTest(file.path);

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

      if (csharp && !inTestProject && REGISTRATION.test(text) && !registrationAllowed) {
        collector.add(
          'di.centralised-registration',
          file.path,
          line,
          `A service registration sits in \`${file.path}\`; registrations live in the dependency-injection files.`,
        );
      }

      if (csharp && !inTestProject && looksLikeConnectionString(text)) {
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
 * A connection string is several `key=value` pairs in one literal, and it carries a secret.
 *
 * Two pairs keep a lone `Password=` in a log message from being read as a credential, and a literal
 * with no password key names a host and a database rather than a secret, so it is not one (FR-067).
 * A literal whose every value is an interpolation hole composes its values at run time, so nothing
 * literal in it is a credential (FR-068).
 */
function looksLikeConnectionString(line: string): boolean {
  const literals = line.match(/\$?"[^"]*"|@\$?"[^"]*"/g);
  if (!literals) {
    return false;
  }
  return literals.some((literal) => {
    const keys = literal.match(new RegExp(CREDENTIAL_KEY.source, 'gi'));
    if ((keys?.length ?? 0) < 2) {
      return false;
    }
    // A credential names one. Without a password key the literal is a host and a database name, which
    // is not a secret, so it is not reported (FR-067). A template whose password is an interpolation
    // hole — `Password={Password}` — composes the secret at run time, so nothing is committed
    // (FR-068); only a literal value is a credential written into source.
    return hasLiteralSecret(literal);
  });
}

/** The password key and the value written after it. */
const SECRET_ASSIGNMENT = /(?:^|[";{\s])(?:Password|Pwd)\s*=\s*([^;"}]*)/i;

/** True when a password key carries a value rather than an interpolation hole. */
function hasLiteralSecret(literal: string): boolean {
  const assignment = SECRET_ASSIGNMENT.exec(literal);
  if (!assignment) {
    return false;
  }
  const value = assignment[1].trim();
  return value !== '' && !value.startsWith('{');
}

/* ---------------------------------------------------------------- project */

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
    }
  }
}
