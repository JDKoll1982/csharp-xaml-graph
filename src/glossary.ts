/**
 * The AI glossary: three Markdown dictionaries written to the workspace root.
 *
 * An assistant reading an export has the rule ids but not their meaning. These files carry the
 * extension's own catalogue — every convention, every risk rule and every cleanup finding, with what
 * each one measures, where it comes from and how it appears in an export — so an id in a report can be
 * looked up instead of guessed at, and so a reader does not have to restate the catalogue in a prompt.
 *
 * The content is derived from the catalogues rather than written a second time: a rule added to
 * `conventions/catalog.ts` or `workflow/riskCatalog.ts` appears here the next time the glossary is
 * written. Only the cleanup findings, which have no catalogue of their own, are described here.
 * Imports nothing from `vscode`, so the tests, the host and any future headless caller build the same
 * bytes.
 */
import {
  CONVENTION_CATEGORIES,
  CONVENTION_CATEGORY_LABEL,
  CONVENTION_RULES,
} from './conventions/catalog';
import type { FindingKind } from './graph/model';
import { FIXABLE_RULES } from './graph/quickFix';
import type { RiskRule } from './workflow/model';
import { RISK_RULES } from './workflow/riskCatalog';

/** Tells a generated file from one the reader edited, exactly as the installed AI resources do. */
export const GLOSSARY_MARKER =
  '<!-- csharp-xaml-graph: generated glossary; edits are replaced on the next update. -->';

export const GLOSSARY_CONVENTIONS_FILE = 'csharp-xaml-graph.conventions.glossary.md';
export const GLOSSARY_RISKS_FILE = 'csharp-xaml-graph.risks.glossary.md';
export const GLOSSARY_CLEANUP_FILE = 'csharp-xaml-graph.cleanup.glossary.md';

export interface GlossaryFile {
  /** Workspace-root-relative name. */
  name: string;
  content: string;
  marker: string;
}

interface GlossarySource {
  publisher: string;
  title: string;
  url: string;
  quote: string;
}

/** One cleanup finding, described the way the two catalogues describe their rules. */
interface CleanupRule {
  id: FindingKind;
  title: string;
  statement: string;
  measure: string;
  reading: string;
}

/**
 * The five cleanup findings, as data.
 *
 * Cleanup findings are decided from the graph rather than from a rule list, so this is the only place
 * their meaning is written down for a reader: what the extension claims, how it decided, and what the
 * fields of the finding say.
 */
export const CLEANUP_RULES: CleanupRule[] = [
  {
    id: 'cycle',
    title: 'Types that depend on each other in a loop',
    statement: 'Two or more types reach each other in a circle, so each one depends on the other to'
      + ' exist or to work.',
    measure: 'A strongly connected component of the dependency graph across construction edges'
      + ' (`injects`, `constructs`, `composes`, `resolves`, `getservice`, `field`), binding edges'
      + ' (`binds`) and plain type references (`reference`), computed over the types that were drawn.'
      + ' Inheritance and template rows are excluded, because neither makes one type need another to be'
      + ' built. A type that depends on itself is a cycle of one.',
    reading: '`nodeIds` names the members of the loop and `edgeIds` names the edges that close it —'
      + ' which is why a findings report carries those edges even when their kind is switched off on the'
      + ' canvas. The severity says what the loop is made of: `high` when the construction edges inside'
      + ' the group form a loop of their own, so no member can be built first; `medium` when the loop'
      + ' closes through a plain reference and nothing is blocked; `low` when only low-confidence'
      + ' references (static access, `typeof`, an attribute) hold the group together, which is a tangle'
      + ' to unpick rather than a build failure. A group larger than 30 members is reported with the'
      + ' first 30, and the finding says so.',
  },
  {
    id: 'dead-binding',
    title: 'An x:Bind path that cannot resolve',
    statement: 'A compiled `x:Bind` path names a member the bound type does not declare, so the'
      + ' binding fails silently at run time.',
    measure: 'Every `x:Bind` root and path segment is resolved against the members the bound type'
      + ' declares or inherits: the view itself for a page-level binding, and the template\'s own'
      + ' `x:DataType` for a binding inside a `DataTemplate`. Members the MVVM generators add'
      + ' (`[RelayCommand] Save` → `SaveCommand`, `[ObservableProperty] _x` → `X`) and positional'
      + ' record parameters count as declared. `{Binding}` and `{TemplateBinding}` are parsed and'
      + ' counted but never judged: they resolve against a run-time `DataContext` the extension does'
      + ' not model.',
    reading: '`high` when the root member itself is missing; `medium` when a later segment of the'
      + ' path is missing, or when a template row type lacks the root. `nodeIds` names the type that'
      + ' should have supplied the member (with the view, for a template row), and `location` is the'
      + ' line in the `.xaml` file that holds the binding.',
  },
  {
    id: 'unbound-view',
    title: 'A view that binds a view model it never holds',
    statement: 'A view\'s markup binds `ViewModel.*` but the view declares no `ViewModel` member, so'
      + ' every one of those bindings is dead.',
    measure: 'A view node whose XAML binds a path rooted at `ViewModel`, where the view class declares'
      + ' neither a property nor a field named `ViewModel`.',
    reading: 'Always `high`. `nodeIds` names the view and `location` is the first line of its XAML'
      + ' file, because the failure is about the view rather than about one binding.',
  },
  {
    id: 'unused-type',
    title: 'A declared type nothing refers to',
    statement: 'A declared type is never referenced, so nothing in the analysed workspace needs it.',
    measure: 'A type with no incoming graph edge, not named in a `typeof`, not mentioned anywhere in'
      + ' the analysed text beyond its own declaration, not an application entry point, and not'
      + ' registered with the container. For a view, being hosted as an element in another view\'s'
      + ' markup (`<views:SetUpPanel />`) also counts as usage. An extension-method holder is credited'
      + ' to its methods. Test projects are excluded from the analysis, so a type exercised only by its'
      + ' tests is reported here.',
    reading: 'Always `medium`. The title follows the type: `Unused view:`, `Unused class:`,'
      + ' `Unused record:` and so on. `nodeIds` names the type and `location` is its declaration. Treat'
      + ' it as a question to check rather than a delete verdict: a type used only by tests, by'
      + ' reflection or from markup outside the analysed set is a legitimate survivor.',
  },
  {
    id: 'unused-member',
    title: 'A private member nothing reads or calls',
    statement: 'A private member\'s name occurs only where it is declared, so nothing in the analysed'
      + ' workspace reads or calls it.',
    measure: 'A private method, field or property whose identifier occurs once across the analysed'
      + ' text — at the declaration. Overrides, partial methods, generated members (`[RelayCommand]`,'
      + ' `[ObservableProperty]`), `[Conditional]` methods, property accessors, an entry-point `Main`,'
      + ' readonly fields, and members that markup binds to or handles are all excluded.',
    reading: 'Always `low`. The title names the kind of member (`Unused method:`, `Unused field:`,'
      + ' `Unused property:`) and `location` is the member\'s own file and line, not the type\'s first'
      + ' file. A member of an unused type is reported once as the type, not again per member.',
  },
];

/* ------------------------------------------------------------------ shared markdown */

function join(lines: readonly string[]): string {
  return `${lines.join('\n')}\n`;
}

function sourceLines(sources: readonly GlossarySource[]): string[] {
  return sources.map((source) => `  - ${source.publisher} — *${source.title}*: "${source.quote}"`
    + ` (${source.url})`);
}

/* ------------------------------------------------------------------ conventions */

/**
 * The conventions glossary: one section per rule, grouped by category, each carrying the rule, what
 * counts as a violation, whether the editor can fix it, and the Microsoft page it was taken from.
 */
export function conventionsGlossary(): string {
  const fixable = new Set<string>(FIXABLE_RULES);
  const lines: string[] = [
    GLOSSARY_MARKER,
    '',
    '# C#/XAML Dependency Graph glossary — conventions',
    '',
    'This is the dictionary for the **convention violations** the C#/XAML Dependency Graph extension'
      + ' reports. Read it before acting on a `convention-violations.*` export, or on any other file'
      + ' that carries a `conventions` or `violations` list.',
    '',
    'Every rule cites Microsoft. A practice Microsoft does not state is not in the catalogue, however'
      + ' common it is elsewhere, so "no violation" means "nothing the platform owner writes down was'
      + ' broken" rather than "this code matches any team\'s house style".',
    '',
    `The catalogue holds ${CONVENTION_RULES.length} rules in ${CONVENTION_CATEGORIES.length}`
      + ' categories. Rule ids are stable and never change meaning between releases: match on the id,'
      + ' not on the title, because the title is a sentence that may be reworded.',
    '',
    '## How a convention appears in an export',
    '',
    '| Export | Where | What it carries |',
    '| --- | --- | --- |',
    '| `convention-violations.json` | `rules[]` | `rule` (the id), `title`, `category`, `severity`,'
      + ' `sources`, `count`, `statement` — one row per rule that found at least one violation, worst'
      + ' first |',
    '| `convention-violations.json` | `violations[]` | `id`, `rule`, `category`, `severity`, `title`,'
      + ' `detail`, `file`, `line`, and `nodeId` when the violation points at a type — one row per'
      + ' place the code breaks the rule |',
    '| `convention-violations.csv` | columns | `rule`, `category`, `severity`, `sources`, `title`,'
      + ' `file`, `line`, `detail` |',
    '| `convention-violations.md` | sections | counts per severity, the rules broken, every violation,'
      + ' and where each rule comes from |',
    '',
    '`file` is workspace-relative with forward slashes and `line` is 1-based. `statement` is the rule;'
      + ' `detail` is the sentence the scan wrote about that exact place. `sources` lists the first-party'
      + ' pages with the words the detector was written against.',
    '',
    '## How to read the severity',
    '',
    '`high`, `medium` and `low` are the catalogue\'s own weight for the rule, fixed when the rule was'
      + ' written against Microsoft\'s guidance — not a count and not a probability. Read `high` as'
      + ' "the platform owner states this must not happen", `medium` as a stated convention whose breach'
      + ' rarely changes behaviour, and `low` as advice the same guidance gives.',
    '',
  ];

  for (const category of CONVENTION_CATEGORIES) {
    const rules = CONVENTION_RULES.filter((rule) => rule.category === category);
    if (rules.length === 0) {
      continue;
    }
    lines.push(`## ${CONVENTION_CATEGORY_LABEL[category]}`, '');
    for (const rule of rules) {
      lines.push(
        `### \`${rule.id}\` — ${rule.title}`,
        '',
        `- **Category**: ${CONVENTION_CATEGORY_LABEL[rule.category]}`,
        `- **Severity**: \`${rule.severity}\``,
        `- **Rule**: ${rule.statement}`,
        `- **A violation is**: ${rule.measure}`,
        `- **Quick fix**: ${fixable.has(rule.id)
          ? 'offered in the editor for the violation this rule reports'
          : 'none — the correction depends on what the code means'}`,
        '- **Source**:',
        ...sourceLines(rule.sources),
        '',
      );
    }
  }

  return join(lines);
}

/* ------------------------------------------------------------------ risks */

/** The category label for a risk rule, which borrows the conventions catalogue's names. */
function riskCategory(rule: RiskRule): string {
  const label = CONVENTION_CATEGORY_LABEL[rule.category as keyof typeof CONVENTION_CATEGORY_LABEL];
  return label ?? rule.category;
}

/**
 * The risk glossary: one section per rule, each carrying what it means, what it fires on, the
 * construct it points at, and the Microsoft page it was taken from.
 */
export function risksGlossary(): string {
  const lines: string[] = [
    GLOSSARY_MARKER,
    '',
    '# C#/XAML Dependency Graph glossary — risks',
    '',
    'This is the dictionary for the **risk spots** the C#/XAML Dependency Graph extension reports in'
      + ' its logic workflows. Read it before acting on a risks export, or on the `riskSpots` array of'
      + ' a sequence export.',
    '',
    `The catalogue holds ${RISK_RULES.length} rules. Each one leaves a failure alone when something`
      + ' else in the code already answers it — an empty catch inside a retry loop, a cancelled wait, a'
      + ' step nested in another handler, or a statement after the `try` that states the default — so'
      + ' "no risk" means "no unexplained risk" rather than "no `try`".',
    '',
    '## How a risk appears in an export',
    '',
    '| Export | Where | What it carries |',
    '| --- | --- | --- |',
    '| `<sequence>-risks.json` | top-level array | `rule` (the id), `file`, `line`, `step`, `subject`,'
      + ' `detail` — one row per spot the rules found on that sequence |',
    '| `<sequence>-risks.csv` | columns | `rule`, `file`, `line`, `step`, `subject`, `detail` |',
    '| `<sequence>-risks.md` | list | `` `rule` at file:line — detail `` |',
    '| `<sequence>.json` | `riskSpots[]` | the same spots with the id in `ruleId` and the owning step'
      + ' in `stepId`; a step also lists its spots in `riskIds` |',
    '| `repo-risks.json` | `riskSpots[]` | `rule`, `title`, `severity`, `file`, `line`, `subject`,'
      + ' `detail`, plus `filesScanned`, `truncated` and `totalRisks` — every spot in the checkout, not'
      + ' just one sequence |',
    '| `repo-risks.csv` | columns | `rule`, `severity`, `file`, `line`, `subject`, `detail` |',
    '',
    'The same spot is written as `rule` in the report formats and as `ruleId` in the sequence export.'
      + ' `step` is the label of the drawn step that contains the line, or empty when no drawn method'
      + ' does; `subject` is only set by `workflow.unenforced-convention`, where it names the published'
      + ' convention behind the finding.',
    '',
    '## How to read the severity',
    '',
    '`high`, `medium` and `low` are fixed per rule in the catalogue. `high` marks a failure that can'
      + ' be lost or a method the runtime cannot observe; `medium` marks a failure that has somewhere to'
      + ' go but does not get there, or a documented convention the code does not follow.',
    '',
    '## Rules',
    '',
  ];

  for (const rule of RISK_RULES) {
    lines.push(
      `### \`${rule.id}\` — ${rule.title}`,
      '',
      `- **Category**: ${riskCategory(rule)}`,
      `- **Severity**: \`${rule.severity}\``,
      `- **What it means**: ${rule.statement}`,
      `- **It fires on**: ${rule.measure}`,
      `- **It points at**: ${rule.location}`,
      ...(rule.subject ? [`- **Subject**: \`${rule.subject}\` — the published convention the spot is` +
        ' judged against'] : []),
      '- **Source**:',
      ...sourceLines(rule.sources),
      '',
    );
  }

  return join(lines);
}

/* ------------------------------------------------------------------ cleanup */

/**
 * The cleanup glossary: the five findings the graph can report, how each was decided, and how to read
 * the fields a findings export carries.
 */
export function cleanupGlossary(): string {
  const lines: string[] = [
    GLOSSARY_MARKER,
    '',
    '# C#/XAML Dependency Graph glossary — cleanup findings',
    '',
    'This is the dictionary for the **cleanup findings** the C#/XAML Dependency Graph extension'
      + ' reports. Read it before acting on a `cleanup-findings.*` export, or on the `findings` array of'
      + ' a dependency-graph export.',
    '',
    'A cleanup finding judges the graph — how types depend on each other — not the text. The'
      + ' conventions glossary judges the text; the two are kept apart so neither count dilutes the'
      + ' other.',
    '',
    '## How a finding appears in an export',
    '',
    '`cleanup-findings.json` carries `counts` (this file), `modelTotals` (the whole analysed'
      + ' workspace, so a small export is not mistaken for a quiet codebase), `findings[]` and only the'
      + ' `edges` its findings cite.',
    '',
    '| Export | Where | What it carries |',
    '| --- | --- | --- |',
    '| `cleanup-findings.json` | `findings[]` | `id`, `kind`, `severity`, `title`, `detail`,'
      + ' `nodeIds`, `edgeIds` (a cycle), `location` (`file`, `line`), and `suppressed` /'
      + ' `suppressionReason` when a documented exception covers it |',
    '| `cleanup-findings.json` | `counts` | `cycles`, `deadBindings`, `unboundViews`, `unusedTypes`,'
      + ' `unusedMembers` |',
    '| `cleanup-findings.csv` | columns | `kind`, `severity`, `title`, `detail`, `file`, `line`,'
      + ' `types` |',
    '| `cleanup-findings.md` | sections | counts per kind, then one row per finding |',
    '| `dependency-graph*.json` | `findings`, `cleanup` | the same findings and counts over what that'
      + ' file covers |',
    '',
    'A **suppressed** finding stays in the report with the reason the repository recorded: the'
      + ' extension reports it rather than hiding it, so silence never stands in for a decision. The'
      + ' `kind` is the stable id; the title is a sentence about the particular type or line.',
    '',
    '## Kinds',
    '',
  ];

  for (const rule of CLEANUP_RULES) {
    lines.push(
      `### \`${rule.id}\` — ${rule.title}`,
      '',
      `- **What it means**: ${rule.statement}`,
      `- **How it is decided**: ${rule.measure}`,
      `- **How to read it**: ${rule.reading}`,
      '',
    );
  }

  return join(lines);
}

/** The three files the AI glossary writes, in the order an assistant should read them. */
export function glossaryFiles(): GlossaryFile[] {
  return [
    { name: GLOSSARY_CONVENTIONS_FILE, content: conventionsGlossary(), marker: GLOSSARY_MARKER },
    { name: GLOSSARY_RISKS_FILE, content: risksGlossary(), marker: GLOSSARY_MARKER },
    { name: GLOSSARY_CLEANUP_FILE, content: cleanupGlossary(), marker: GLOSSARY_MARKER },
  ];
}

export interface GlossaryPlan {
  writes: GlossaryFile[];
  unchanged: string[];
  /** Files that exist without the generated marker, so a reader edited them and they are left alone. */
  owned: string[];
}

export type GlossaryReader = (name: string) => string | undefined | Promise<string | undefined>;

/**
 * Works out which glossary files to write.
 *
 * A file that already holds what would be written is skipped, so the command reports "unchanged"
 * rather than touching bytes for nothing; a file without the marker is treated as hand-written and
 * left completely alone, the same rule the installed AI resources follow.
 */
export async function planGlossary(read: GlossaryReader): Promise<GlossaryPlan> {
  const plan: GlossaryPlan = { writes: [], unchanged: [], owned: [] };
  for (const file of glossaryFiles()) {
    const existing = await read(file.name);
    if (existing !== undefined && !existing.includes(file.marker)) {
      plan.owned.push(file.name);
      continue;
    }
    if (existing === file.content) {
      plan.unchanged.push(file.name);
      continue;
    }
    plan.writes.push(file);
  }
  return plan;
}
