/**
 * The conventions this extension checks, drawn from what the four MTM repositories write down.
 *
 * A rule is only here when at least two of the four document it, and when it can be decided from files
 * the analysis can read. Where two repositories say different things, MTM_Waitlist is authoritative and
 * the others are expected to fail: that is the point of the scan, not a defect in it. `decisive` names
 * the repository whose wording was taken.
 *
 * The catalogue is fixed in the extension on purpose. A repository cannot turn a rule off, because a
 * rule that can be switched off stops being a convention and becomes a preference.
 */

export type ConventionCategory =
  | 'naming'
  | 'layout'
  | 'async'
  | 'xaml'
  | 'mvvm'
  | 'dependency-injection'
  | 'data'
  | 'project';

export type ConventionSeverity = 'high' | 'medium' | 'low';

/** How widely a rule is documented: all four repositories, three, or two. */
export type ConventionAgreement = 'all' | 'most' | 'some';

export interface ConventionSource {
  repository: string;
  path: string;
  line: number;
  /** The words the rule was taken from. */
  quote: string;
}

export interface ConventionRule {
  id: string;
  title: string;
  category: ConventionCategory;
  severity: ConventionSeverity;
  /** What the rule requires, in one sentence. */
  statement: string;
  agreement: ConventionAgreement;
  /** Every repository and document that states it. */
  sources: ConventionSource[];
  /** The repository whose wording was taken where the repositories disagree. */
  decisive?: string;
  /** What a violation is measured as, so the scanner and the docs cannot drift apart. */
  measure: string;
}

const WAITLIST = 'MTM_Waitlist';
const WIP = 'MTM_WIP';
const LAB = 'WinUI3LearningLab';
const RECEIVING = 'MTM_Receiving_Application';

export const CONVENTION_CATEGORIES: ConventionCategory[] = [
  'naming', 'layout', 'async', 'xaml', 'mvvm', 'dependency-injection', 'data', 'project',
];

export const CONVENTION_CATEGORY_LABEL: Record<ConventionCategory, string> = {
  naming: 'Naming',
  layout: 'File layout',
  async: 'Async',
  xaml: 'XAML',
  mvvm: 'MVVM',
  'dependency-injection': 'Dependency injection',
  data: 'Data access',
  project: 'Project files',
};

export const CONVENTION_SEVERITIES: ConventionSeverity[] = ['high', 'medium', 'low'];

export const CONVENTION_AGREEMENT_LABEL: Record<ConventionAgreement, string> = {
  all: 'All four repositories',
  most: 'Three of four',
  some: 'Two of four',
};

export const CONVENTION_RULES: ConventionRule[] = [
  /* ---------------------------------------------------------------- naming */
  {
    id: 'naming.interface-prefix',
    title: 'Interface names begin with I',
    category: 'naming',
    severity: 'high',
    statement: 'An interface is named `I` followed by a PascalCase word.',
    agreement: 'all',
    measure: 'a declared interface whose name does not begin with `I`',
    sources: [
      { repository: WAITLIST, path: '.github/instructions/csharp-xaml-naming-rules.instructions.md', line: 9, quote: 'Interfaces: must be I-prefixed.' },
      { repository: RECEIVING, path: '.editorconfig', line: 1, quote: 'dotnet_naming_rule.interface_should_be_begins_with_i.severity = error' },
      { repository: LAB, path: '.github/instructions/csharp-naming.instructions.md', line: 20, quote: 'Interfaces begin with `I`.' },
      { repository: WIP, path: 'docs/WinUI3Upgrade/constitution.md', line: 177, quote: '`Dao_{Category}_{Subject}` / `IDao_...`' },
    ],
  },
  {
    id: 'naming.type-pascal',
    title: 'Type names are PascalCase',
    category: 'naming',
    severity: 'high',
    statement: 'Types are named in PascalCase.',
    agreement: 'all',
    measure: 'a declared type whose name is not PascalCase',
    sources: [
      { repository: WAITLIST, path: '.github/instructions/csharp-xaml-naming-rules.instructions.md', line: 8, quote: 'Types: PascalCase.' },
      { repository: RECEIVING, path: '.editorconfig', line: 1, quote: 'dotnet_naming_rule.types_should_be_pascal_case.severity = error' },
      { repository: LAB, path: '.github/instructions/csharp-naming.instructions.md', line: 18, quote: '`PascalCase` for types, methods, properties, events, constants.' },
      { repository: WIP, path: 'docs/WinUI3Upgrade/constitution.md', line: 160, quote: 'Private fields `_camelCase`; parameters `camelCase`; properties `PascalCase`.' },
    ],
  },
  {
    id: 'naming.private-field-underscore',
    title: 'Private fields are `_camelCase`',
    category: 'naming',
    severity: 'high',
    statement: 'A private instance field is an underscore followed by camelCase.',
    agreement: 'all',
    measure: 'a private instance field that is not written `_camelCase`',
    sources: [
      { repository: WAITLIST, path: '.github/instructions/csharp-xaml-naming-rules.instructions.md', line: 13, quote: 'Private fields: _camelCase.' },
      { repository: RECEIVING, path: '.editorconfig', line: 1, quote: 'private_or_internal_field_should_be_underscore_camelcase … required_prefix = _' },
      { repository: LAB, path: '.github/instructions/csharp-naming.instructions.md', line: 19, quote: '`_camelCase` for private instance fields' },
      { repository: WIP, path: '.editorconfig', line: 73, quote: 'private/internal fields `_camelCase`' },
    ],
  },
  {
    id: 'naming.static-field-s',
    title: 'Private static fields are `s_camelCase`',
    category: 'naming',
    severity: 'medium',
    statement: 'A private static field is `s_` followed by camelCase.',
    agreement: 'most',
    measure: 'a private static field that is neither `s_camelCase` nor a constant',
    sources: [
      { repository: WAITLIST, path: '.github/instructions/csharp-xaml-naming-rules.instructions.md', line: 14, quote: 'Private static readonly fields: s_camelCase.' },
      { repository: LAB, path: '.github/instructions/csharp-naming.instructions.md', line: 19, quote: '`s_camelCase` for private static fields.' },
      { repository: WIP, path: '.editorconfig', line: 65, quote: 'static fields `s_` prefix' },
    ],
  },
  {
    id: 'naming.constant-pascal',
    title: 'Constants are PascalCase',
    category: 'naming',
    severity: 'medium',
    statement: 'A constant is named in PascalCase, without an underscore prefix.',
    agreement: 'all',
    measure: 'a const field whose name is not PascalCase',
    sources: [
      { repository: WAITLIST, path: '.github/instructions/csharp-xaml-naming-rules.instructions.md', line: 16, quote: 'Constants: PascalCase.' },
      { repository: RECEIVING, path: '.editorconfig', line: 1, quote: 'constant_fields_should_be_pascal_case.severity = warning' },
      { repository: LAB, path: '.github/instructions/csharp-naming.instructions.md', line: 18, quote: '`PascalCase` for … constants' },
      { repository: WIP, path: '.editorconfig', line: 60, quote: 'constants PascalCase' },
    ],
  },
  {
    id: 'naming.async-suffix',
    title: 'Async methods end with Async',
    category: 'naming',
    severity: 'high',
    statement: 'A method that returns a task and awaits asynchronous flow ends with `Async`.',
    agreement: 'some',
    measure: 'an awaited, task-returning method whose name does not end with `Async`',
    sources: [
      { repository: WAITLIST, path: '.github/instructions/csharp-xaml-naming-rules.instructions.md', line: 19, quote: 'Async methods with awaited async flow must end with Async.' },
      { repository: RECEIVING, path: '.editorconfig', line: 1, quote: 'async_methods_should_end_with_async.severity = error' },
    ],
  },
  {
    id: 'naming.banned-abbreviation',
    title: 'No banned abbreviations in names',
    category: 'naming',
    severity: 'low',
    statement: 'Identifiers spell words out: `cfg`, `usr`, `msg`, `auth`, `sess`, `rpt` and `ws` are not used.',
    agreement: 'most',
    measure: 'a type or member whose name carries a banned abbreviation',
    sources: [
      { repository: WAITLIST, path: '.github/instructions/csharp-xaml-naming-rules.instructions.md', line: 78, quote: 'Disallowed abbreviations: cfg, usr, msg, auth.' },
      { repository: RECEIVING, path: '.github/instructions/object-calisthenics.instructions.md', line: 1, quote: 'Use meaningful names for classes, methods, and variables. Avoid abbreviations.' },
      { repository: WIP, path: 'docs/WinUI3Upgrade/constitution.md', line: 160, quote: 'Every type name carries a category-and-role segment rather than a shortened word.' },
    ],
  },
  {
    id: 'naming.test-method',
    title: 'Test methods are `Category_File_Method_TestName`',
    category: 'naming',
    severity: 'high',
    statement: 'A test method has four segments and three underscores, and the first segment is one of'
      + ' `Database`, `UI`, `Model`, `ViewModel`, `Service`, `Helper`, `Audit`, `Converter`.',
    agreement: 'some',
    decisive: WAITLIST,
    measure: 'a test method whose name does not follow the four-segment form',
    sources: [
      { repository: WAITLIST, path: '.github/instructions/csharp-xaml-naming-rules.instructions.md', line: 27, quote: 'four segments, three underscores, and no other underscore anywhere in the name' },
      { repository: WAITLIST, path: '.github/instructions/csharp-xaml-naming-rules.instructions.md', line: 33, quote: 'closed category vocabulary: Database, UI, Model, ViewModel, Service, Helper, Audit, Converter' },
      { repository: RECEIVING, path: '.github/copilot-instructions.md', line: 1, quote: 'Use method names in the form MethodName_ShouldResult_WhenCondition' },
    ],
  },
  {
    id: 'naming.xname-pascal',
    title: '`x:Name` values are PascalCase',
    category: 'naming',
    severity: 'medium',
    statement: 'An element named in markup uses a PascalCase name that says what it is for.',
    agreement: 'most',
    measure: 'an `x:Name` value that is not PascalCase or that names the type instead of the role',
    sources: [
      { repository: WAITLIST, path: '.github/instructions/csharp-xaml-naming-rules.instructions.md', line: 55, quote: 'x:Name values use PascalCase.' },
      { repository: WIP, path: 'docs/WinUI3Upgrade/constitution.md', line: 147, quote: '`PascalCase`, and named only when code-behind or a binding actually needs them' },
      { repository: LAB, path: '.github/instructions/csharp-naming.instructions.md', line: 29, quote: 'Name the thing for its role, not its type: `StatusText`, not `TextBlock2`.' },
    ],
  },

  /* ---------------------------------------------------------------- layout */
  {
    id: 'layout.one-public-type-per-file',
    title: 'One public type per file, named after the file',
    category: 'layout',
    severity: 'high',
    statement: 'A file declares one public type, and the file is named after it.',
    agreement: 'all',
    measure: 'a file declaring more than one public type, or a public type the file is not named after',
    sources: [
      { repository: WAITLIST, path: '.github/instructions/csharp-xaml-naming-rules.instructions.md', line: 73, quote: 'One public type per .cs file; filename must match type name.' },
      { repository: LAB, path: '.github/instructions/csharp-naming.instructions.md', line: 10, quote: 'One public type per file, file named exactly after the type.' },
      { repository: WIP, path: 'docs/WinUI3Upgrade/constitution.md', line: 174, quote: 'The file name always equals the type name.' },
      { repository: RECEIVING, path: '.editorconfig', line: 1, quote: 'Declare each type in separate file' },
    ],
  },
  {
    id: 'layout.codebehind-pair',
    title: 'A XAML view has its code-behind beside it',
    category: 'layout',
    severity: 'medium',
    statement: 'Every `Xxx.xaml` that declares an `x:Class` has an `Xxx.xaml.cs` next to it.',
    agreement: 'some',
    measure: 'a XAML file with an `x:Class` and no code-behind file',
    sources: [
      { repository: WAITLIST, path: '.github/instructions/csharp-xaml-naming-rules.instructions.md', line: 74, quote: 'XAML/code-behind pairs must match strictly (XxxPage.xaml + XxxPage.xaml.cs).' },
      { repository: LAB, path: '.github/instructions/csharp-naming.instructions.md', line: 11, quote: 'A demo is a pair: `Demos/{Category}/{Demo}.xaml` and `Demos/{Category}/{Demo}.xaml.cs`.' },
    ],
  },

  /* ---------------------------------------------------------------- async */
  {
    id: 'async.configureawait-dialog',
    title: 'Never `ConfigureAwait` on `ShowAsync()`',
    category: 'async',
    severity: 'high',
    statement: '`ContentDialog.ShowAsync()` is awaited directly, because it must resume on the UI thread.',
    agreement: 'some',
    measure: 'a `ShowAsync()` call followed by `ConfigureAwait`',
    sources: [
      { repository: WAITLIST, path: '.github/instructions/winui3-api-rules.instructions.md', line: 14, quote: 'Do not call `ConfigureAwait()` on `ContentDialog.ShowAsync()`' },
      { repository: LAB, path: '.github/instructions/winui3-api-rules.instructions.md', line: 49, quote: 'Await `ShowAsync()` directly — never `.ConfigureAwait(false)`.' },
    ],
  },

  /* ---------------------------------------------------------------- xaml */
  {
    id: 'xaml.no-windows-ui-xaml',
    title: 'Only `Microsoft.UI.Xaml`',
    category: 'xaml',
    severity: 'high',
    statement: 'WinUI 3 code uses `Microsoft.UI.Xaml` namespaces; `Windows.UI.Xaml` is never introduced.',
    agreement: 'some',
    measure: 'a reference to `Windows.UI.Xaml`',
    sources: [
      { repository: WAITLIST, path: '.github/instructions/winui3-api-rules.instructions.md', line: 7, quote: 'Never introduce legacy `Windows.UI.Xaml` namespaces.' },
      { repository: LAB, path: '.github/instructions/winui3-api-rules.instructions.md', line: 13, quote: 'Always `Microsoft.UI.Xaml.*`. Never `Windows.UI.Xaml.*`' },
    ],
  },
  {
    id: 'xaml.themeresource-colours',
    title: 'Colours come from theme resources',
    category: 'xaml',
    severity: 'high',
    statement: 'A colour a page *uses* is a `{ThemeResource}` brush; a literal `#RRGGBB` or `Colors.X` on'
      + ' a page is a defect. Defining a brush — a keyed `SolidColorBrush`, or any brush inside a'
      + ' resource dictionary — is where the theme itself lives, and is not a use.',
    agreement: 'most',
    measure: 'a literal colour used in markup, not one defined for the theme',
    sources: [
      { repository: WAITLIST, path: '.github/skills/winui3-scaling-policy/references/rules.md', line: 1, quote: '`{ThemeResource}` brushes only; zero literal colors.' },
      { repository: WIP, path: 'docs/WinUI3Upgrade/constitution.md', line: 114, quote: 'A literal `#RRGGBB` or `Colors.X` in a View is a review defect.' },
      { repository: LAB, path: '.github/instructions/winui3-design-system.instructions.md', line: 95, quote: 'Always `{ThemeResource ...}`, never a literal colour' },
    ],
  },
  {
    id: 'xaml.no-raw-fontsize',
    title: 'No raw `FontSize` in markup',
    category: 'xaml',
    severity: 'high',
    statement: 'A page never sets a `FontSize` to a number — text and glyph alike take their size from the'
      + ' type ramp. A value that names a resource or a binding is not raw, and a resource dictionary is'
      + ' where the ramp is defined.',
    agreement: 'most',
    measure: 'a numeric `FontSize` in markup, text or glyph',
    sources: [
      { repository: WAITLIST, path: '.github/skills/winui3-scaling-policy/references/rules.md', line: 1, quote: 'Type ramp styles only; zero raw `FontSize` in pages.' },
      { repository: WIP, path: '.github/skills/winui3-scaling-policy/references/rules.md', line: 1, quote: 'Type-ramp styles, no raw `FontSize`' },
      { repository: LAB, path: '.github/instructions/winui3-design-system.instructions.md', line: 70, quote: 'Never set `FontSize` on body text.' },
    ],
  },
  {
    id: 'xaml.spacing-scale',
    title: 'Spacing is on the 4 epx scale',
    category: 'xaml',
    severity: 'medium',
    statement: 'Every margin, padding, spacing and size is 0 or one of 4, 8, 12, 16, 24, 32, 40, 48.',
    agreement: 'most',
    measure: 'a spacing value off the scale',
    sources: [
      { repository: WAITLIST, path: '.github/instructions/winui3-adoption.instructions.md', line: 1, quote: 'Only these gaps are allowed: 4, 8, 12, 16, 24, 32, 40, 48.' },
      { repository: WIP, path: '.github/skills/winui3-scaling-policy/references/rules.md', line: 1, quote: '4-epx grid for every dimension, margin, and padding.' },
      { repository: LAB, path: '.github/instructions/winui3-design-system.instructions.md', line: 48, quote: 'Spacing scale — only these values: `4 · 8 · 12 · 16 · 24 · 32 · 40 · 48`' },
    ],
  },
  {
    id: 'xaml.pane-display-auto',
    title: '`PaneDisplayMode` is `Auto`',
    category: 'xaml',
    severity: 'medium',
    statement: 'A `NavigationView` lets the pane decide its own mode instead of pinning it to `Left`.',
    agreement: 'some',
    measure: 'a `NavigationView` that pins `PaneDisplayMode` to something other than `Auto`',
    sources: [
      { repository: WAITLIST, path: '.github/skills/winui3-scaling-policy/references/rules.md', line: 1, quote: '`PaneDisplayMode="Auto"` with `CompactModeThresholdWidth="640"` / `ExpandedModeThresholdWidth="1008"`; avoid the `PaneDisplayMode="Left"` trap' },
      { repository: WIP, path: '.github/skills/winui3-scaling-policy/references/rules.md', line: 1, quote: 'the `PaneDisplayMode="Left"` trap is documented; use `Auto`' },
    ],
  },

  /* ---------------------------------------------------------------- mvvm */
  {
    id: 'mvvm.thin-codebehind',
    title: 'Code-behind is UI lifecycle only',
    category: 'mvvm',
    severity: 'high',
    statement: 'A page\'s `.xaml.cs` holds lifecycle boilerplate; a branch, a loop, a `try`, a `catch` or a'
      + ' data call in one is a defect. The application and the shell window are the composition root,'
      + ' not a page behind markup, and are out of scope.',
    agreement: 'some',
    measure: 'a branch, loop, `try`/`catch` or data call in a page\'s code-behind',
    sources: [
      { repository: WIP, path: 'docs/WinUI3Upgrade/constitution.md', line: 73, quote: 'Any `if`, `foreach`, `try`/`catch`, or database call in a `.xaml.cs` is a defect.' },
      { repository: RECEIVING, path: '.github/copilot-instructions.md', line: 1, quote: 'Keep business logic out of .xaml.cs.' },
    ],
  },
  {
    id: 'mvvm.observable-partial',
    title: 'A generated-members class is `partial`',
    category: 'mvvm',
    severity: 'high',
    statement: 'A type using `[ObservableProperty]` or `[RelayCommand]` is declared `partial`, or it will not build.',
    agreement: 'some',
    measure: 'a type with generated members that is not `partial`',
    sources: [
      { repository: RECEIVING, path: '.github/instructions/mvvm-pattern.instructions.md', line: 1, quote: 'Make ViewModels `partial` classes.' },
      { repository: LAB, path: 'demos/Mvvm/ObservablePropertyDemo.instructions.md', line: 1, quote: 'The containing class must be partial — a missing partial is a build error inside generated code' },
    ],
  },

  /* ------------------------------------------------------- dependency injection */
  {
    id: 'di.centralised-registration',
    title: 'Services are registered in one place',
    category: 'dependency-injection',
    severity: 'high',
    statement: '`AddSingleton`/`AddTransient`/`AddScoped` live in the dependency-injection files, not scattered or in `App.xaml.cs`.',
    agreement: 'most',
    measure: 'a service registration outside a dependency-injection file',
    sources: [
      { repository: WAITLIST, path: 'AGENTS.md', line: 1, quote: '`Services/DependencyInjection/ServiceRegistrationExtensions.cs` — register pages, view models and services here, not ad hoc.' },
      { repository: RECEIVING, path: '.github/copilot-instructions.md', line: 1, quote: 'DI registration belongs in Infrastructure/DependencyInjection/*. Do not register app services directly in App.xaml.cs.' },
      { repository: WIP, path: 'specs/003-crosscutting-services-and-theming/spec.md', line: 191, quote: 'register module services in centralized infrastructure wiring' },
    ],
  },

  /* ---------------------------------------------------------------- data */
  {
    id: 'data.no-inline-sql',
    title: 'No SQL text in C#',
    category: 'data',
    severity: 'high',
    statement: 'Data access goes through a stored procedure; statement text is never held in a C# string.',
    agreement: 'most',
    measure: 'a C# string literal holding a SQL statement',
    sources: [
      { repository: WAITLIST, path: '.specify/memory/constitution.md', line: 77, quote: 'inline or hard-coded SQL statement text MUST NOT remain in application code' },
      { repository: WIP, path: 'docs/WinUI3Upgrade/constitution.md', line: 63, quote: 'All data access is stored procedures' },
      { repository: RECEIVING, path: '.github/copilot-instructions.md', line: 1, quote: 'MySQL writes via stored procedures only; no raw MySQL SQL in C#' },
    ],
  },
  {
    id: 'data.no-credentials',
    title: 'No credentials or connection strings in source',
    category: 'data',
    severity: 'high',
    statement: 'A credential, token, salt, key or connection string is never written into source.',
    agreement: 'most',
    measure: 'a connection string or password written into source',
    sources: [
      { repository: WAITLIST, path: '.specify/memory/constitution.md', line: 166, quote: 'Credentials, connection strings, API keys, and shared tokens MUST NOT be hardcoded, committed, or logged.' },
      { repository: WIP, path: 'docs/WinUI3Upgrade/constitution.md', line: 91, quote: 'No log path is a source literal — the network path lives only in configuration.' },
      { repository: RECEIVING, path: 'AGENTS.md', line: 1, quote: 'Never commit credentials.' },
    ],
  },
  {
    id: 'sql.table-naming',
    title: 'Tables are plural, lowercase snake_case',
    category: 'data',
    severity: 'high',
    statement: 'A table is lowercase snake_case in the shape `{category}_{table}_{action_or_purpose}`:'
      + ' the plural belongs to the table segment, and a purpose noun may close the name'
      + ' (`core_buildings_catalog` is one catalogue of buildings).',
    agreement: 'some',
    decisive: WAITLIST,
    measure: 'a `CREATE TABLE` name that is not snake_case, states no plural and has no purpose suffix',
    sources: [
      { repository: WAITLIST, path: '.github/instructions/database-schema-rules.instructions.md', line: 21, quote: 'Tables are plural and follow structured module prefixes.' },
      { repository: WAITLIST, path: '.github/instructions/database-schema-rules.instructions.md', line: 22, quote: '`{category}_{table}_{action_or_purpose}`' },
      { repository: WAITLIST, path: '.github/instructions/database-schema-rules.instructions.md', line: 12, quote: 'Keep all SQL identifiers lowercase snake_case.' },
      { repository: RECEIVING, path: '.github/instructions/sql-schema-generation.instructions.md', line: 1, quote: 'New tables: singular names' },
    ],
  },
  {
    id: 'sql.rollback-sibling',
    title: 'Every schema artifact has a rollback',
    category: 'data',
    severity: 'high',
    statement: 'A schema change ships its rollback in the same change. A folder of artefacts that has no'
      + ' rollback is reported once, at the first artefact waiting; a bundle that concatenates the'
      + ' artefacts beside it is not an artefact.',
    agreement: 'some',
    measure: 'a folder of schema scripts with no rollback in it',
    sources: [
      { repository: WAITLIST, path: '.github/copilot-instructions.md', line: 1, quote: 'every schema artifact ships `create.sql` + `rollback.sql` in the same change' },
      { repository: WIP, path: 'docs/WinUI3Upgrade/constitution.md', line: 208, quote: 'numbered `NNN-{object}.sql` + `.Rollback.sql` sibling' },
    ],
  },

  /* ---------------------------------------------------------------- project */
  {
    id: 'project.central-package-versions',
    title: 'Package versions are central',
    category: 'project',
    severity: 'high',
    statement: 'With central package management in place, a `PackageReference` carries no `Version`.',
    agreement: 'some',
    measure: 'a `PackageReference` that pins its own version beside `Directory.Packages.props`',
    sources: [
      { repository: WAITLIST, path: 'Directory.Packages.props', line: 1, quote: 'NuGet raises NU1008 if a `PackageReference` in any project still carries a `Version`.' },
      { repository: WIP, path: 'Directory.Packages.props', line: 3, quote: 'ManagePackageVersionsCentrally=true' },
    ],
  },
  {
    id: 'project.nullable-enabled',
    title: 'Nullable reference types are enabled',
    category: 'project',
    severity: 'medium',
    statement: 'The project enables nullable reference types.',
    agreement: 'some',
    measure: 'a project that does not enable nullable reference types',
    sources: [
      { repository: WIP, path: 'Directory.Build.props', line: 5, quote: 'Nullable=enable, ImplicitUsings=enable' },
      { repository: LAB, path: 'Directory.Build.props', line: 7, quote: '<Nullable>enable</Nullable>' },
    ],
  },
];

const RULES_BY_ID = new Map(CONVENTION_RULES.map((rule) => [rule.id, rule]));

export function conventionRule(id: string): ConventionRule | undefined {
  return RULES_BY_ID.get(id);
}
