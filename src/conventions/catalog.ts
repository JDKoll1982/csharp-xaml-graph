/**
 * The conventions this extension checks, taken from Microsoft's own published guidance.
 *
 * Every rule cites Microsoft: the C# and .NET style canon (`Common C# code conventions`, `C# identifier
 * naming rules and conventions`, the `Framework Design Guidelines`), the asynchronous-programming
 * guidance, the WinUI and Windows App SDK documentation, the .NET architecture guidance, and the NuGet
 * documentation. A practice that Microsoft does not state is not in the catalogue, however common it is
 * elsewhere: the scan reports what the platform owner writes down, not what one team prefers.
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

export interface ConventionSource {
  /** The Microsoft publication, so a rule can say whose words it carries. */
  publisher: string;
  /** The page title, so a citation reads as a document rather than a URL. */
  title: string;
  /** The page's canonical address. */
  url: string;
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
  /** The Microsoft documents that state it. */
  sources: ConventionSource[];
  /** What a violation is measured as, so the scanner and the docs cannot drift apart. */
  measure: string;
}

const LEARN = 'Microsoft Learn';
const RUNTIME = 'dotnet/runtime';

const CODING_CONVENTIONS = 'https://learn.microsoft.com/dotnet/csharp/fundamentals/coding-style/coding-conventions';
const IDENTIFIER_NAMES = 'https://learn.microsoft.com/dotnet/csharp/fundamentals/coding-style/identifier-names';
const CAPITALIZATION = 'https://learn.microsoft.com/dotnet/standard/design-guidelines/capitalization-conventions';
const ASYNC_SCENARIOS = 'https://learn.microsoft.com/dotnet/csharp/asynchronous-programming/async-scenarios';
const ASYNC_KEYWORD = 'https://learn.microsoft.com/dotnet/csharp/language-reference/keywords/async';
const TAP = 'https://learn.microsoft.com/dotnet/standard/asynchronous-programming-patterns/task-based-asynchronous-pattern-tap';
const UNIT_TESTING = 'https://learn.microsoft.com/dotnet/core/testing/unit-testing-best-practices';
const RUNTIME_STYLE = 'https://github.com/dotnet/runtime/blob/main/docs/coding-guidelines/coding-style.md';
const UWP_MIGRATION = 'https://learn.microsoft.com/dotnet/maui/migration/uwp-projects';
const THEME_RESOURCES = 'https://learn.microsoft.com/windows/apps/develop/platform/xaml/xaml-theme-resources';
const TYPOGRAPHY = 'https://learn.microsoft.com/windows/apps/design/signature-experiences/typography';
const ALIGNMENT = 'https://learn.microsoft.com/windows/apps/design/layout/alignment-margin-padding';
const NAVIGATION_VIEW = 'https://learn.microsoft.com/windows/apps/develop/ui/controls/navigationview';
const MVVM = 'https://learn.microsoft.com/dotnet/architecture/maui/mvvm';
const OBSERVABLE_PROPERTY = 'https://learn.microsoft.com/dotnet/communitytoolkit/mvvm/generators/observableproperty';
const DI_USAGE = 'https://learn.microsoft.com/dotnet/core/extensions/dependency-injection/usage';
const APP_SECRETS = 'https://learn.microsoft.com/aspnet/core/security/app-secrets';
const CENTRAL_PACKAGES = 'https://learn.microsoft.com/nuget/consume-packages/central-package-management';
const NULLABLE_TYPES = 'https://learn.microsoft.com/dotnet/csharp/fundamentals/null-safety/nullable-reference-types';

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

export const CONVENTION_RULES: ConventionRule[] = [
  /* ---------------------------------------------------------------- naming */
  {
    id: 'naming.interface-prefix',
    title: 'Interface names begin with I',
    category: 'naming',
    severity: 'high',
    statement: 'An interface is named `I` followed by a PascalCase word.',
    measure: 'a declared interface whose name does not begin with `I`',
    sources: [
      {
        publisher: LEARN,
        title: 'C# identifier naming rules and conventions',
        url: IDENTIFIER_NAMES,
        quote: 'Interface names start with a capital `I`.',
      },
      {
        publisher: LEARN,
        title: 'C# identifier naming rules and conventions',
        url: IDENTIFIER_NAMES,
        quote: 'When naming an `interface`, use pascal casing in addition to prefixing the name with an `I`.',
      },
    ],
  },
  {
    id: 'naming.type-pascal',
    title: 'Type names are PascalCase',
    category: 'naming',
    severity: 'high',
    statement: 'Types are named in PascalCase.',
    measure: 'a declared type whose name is not PascalCase',
    sources: [
      {
        publisher: LEARN,
        title: 'C# identifier naming rules and conventions',
        url: IDENTIFIER_NAMES,
        quote: 'Use pascal casing ("PascalCasing") when naming a `class`, `interface`, `struct`, or `delegate` type.',
      },
      {
        publisher: LEARN,
        title: 'Capitalization Conventions',
        url: CAPITALIZATION,
        quote: 'DO use PascalCasing for all public member, type, and namespace names consisting of multiple words.',
      },
    ],
  },
  {
    id: 'naming.private-field-underscore',
    title: 'Private fields are `_camelCase`',
    category: 'naming',
    severity: 'high',
    statement: 'A private instance field is an underscore followed by camelCase.',
    measure: 'a private instance field that is not written `_camelCase`',
    sources: [
      {
        publisher: LEARN,
        title: 'C# identifier naming rules and conventions',
        url: IDENTIFIER_NAMES,
        quote: 'Use camel casing ("camelCasing") when naming `private` or `internal` non-constant fields, and prefix them with `_`.',
      },
      {
        publisher: RUNTIME,
        title: 'dotnet/runtime coding style',
        url: RUNTIME_STYLE,
        quote: 'We use `_camelCase` for internal and private fields and use `readonly` where possible.',
      },
    ],
  },
  {
    id: 'naming.static-field-s',
    title: 'Private static fields are `s_camelCase`',
    category: 'naming',
    severity: 'medium',
    statement: 'A private static field is `s_` followed by camelCase.',
    measure: 'a private static field that is neither `s_camelCase` nor a constant',
    sources: [
      {
        publisher: LEARN,
        title: 'C# identifier naming rules and conventions',
        url: IDENTIFIER_NAMES,
        quote: 'When working with `static` fields that are `private` or `internal`, use the `s_` prefix and for thread static use `t_`.',
      },
    ],
  },
  {
    id: 'naming.constant-pascal',
    title: 'Constants are PascalCase',
    category: 'naming',
    severity: 'medium',
    statement: 'A constant is named in PascalCase, without an underscore prefix.',
    measure: 'a const field whose name is not PascalCase',
    sources: [
      {
        publisher: LEARN,
        title: 'C# identifier naming rules and conventions',
        url: IDENTIFIER_NAMES,
        quote: 'To maintain consistency across all access modifiers, use PascalCase for constant names, both fields and local constants, including `private` and `internal` constants.',
      },
    ],
  },
  {
    id: 'naming.async-suffix',
    title: 'Async methods end with Async',
    category: 'naming',
    severity: 'high',
    statement: 'A method that returns a task and awaits asynchronous flow ends with `Async`.',
    measure: 'an awaited, task-returning method whose name does not end with `Async`',
    sources: [
      {
        publisher: LEARN,
        title: 'Asynchronous programming scenarios',
        url: ASYNC_SCENARIOS,
        quote: 'The .NET style convention is to add the "Async" suffix to all asynchronous method names.',
      },
      {
        publisher: LEARN,
        title: 'Task-based asynchronous pattern (TAP)',
        url: TAP,
        quote: 'Asynchronous methods in TAP include the `Async` suffix after the operation name for methods that return awaitable types',
      },
    ],
  },
  {
    id: 'naming.banned-abbreviation',
    title: 'No abbreviations in names',
    category: 'naming',
    severity: 'low',
    statement: 'Identifiers spell words out; Microsoft allows only widely known abbreviations, and the scan'
      + ' treats `cfg`, `usr`, `msg`, `auth`, `sess`, `rpt` and `ws` as abbreviations rather than words.',
    measure: 'a type or member whose name carries a banned abbreviation',
    sources: [
      {
        publisher: LEARN,
        title: 'C# identifier naming rules and conventions',
        url: IDENTIFIER_NAMES,
        quote: 'Avoid using abbreviations or acronyms in names, except for widely known and accepted abbreviations.',
      },
    ],
  },
  {
    id: 'naming.test-method',
    title: 'Test names state the method, scenario and expectation',
    category: 'naming',
    severity: 'medium',
    statement: 'A test method name states the method being tested, the scenario, and the expected behaviour,'
      + ' in underscore-separated parts.',
    measure: 'a test method whose name has fewer than three underscore-separated parts',
    sources: [
      {
        publisher: LEARN,
        title: 'Unit testing best practices for .NET',
        url: UNIT_TESTING,
        quote: 'The name of your test should consist of three parts:',
      },
    ],
  },
  {
    id: 'naming.acronym-casing',
    title: 'Acronyms are capitalised as words',
    category: 'naming',
    severity: 'medium',
    statement: 'An acronym inside a type name is written as a word — `HtmlTag`, not `HTMLTag` — while a'
      + ' two-letter acronym keeps both capitals (`IOStream`).',
    measure: 'a type name with a run of three or more capital letters',
    sources: [
      {
        publisher: LEARN,
        title: 'Capitalization Conventions',
        url: CAPITALIZATION,
        quote: 'The PascalCasing convention, used for all identifiers except parameter names, capitalizes the first character of each word (including acronyms over two letters in length)',
      },
      {
        publisher: LEARN,
        title: 'Capitalization Conventions',
        url: CAPITALIZATION,
        quote: 'A special case is made for two-letter acronyms in which both letters are capitalized',
      },
    ],
  },

  /* ---------------------------------------------------------------- layout */
  {
    id: 'layout.file-scoped-namespace',
    title: 'Namespaces are file-scoped',
    category: 'layout',
    severity: 'low',
    statement: 'A file declares its namespace with a file-scoped declaration (`namespace X;`).',
    measure: 'a block-scoped `namespace` declaration',
    sources: [
      {
        publisher: LEARN,
        title: 'Common C# code conventions',
        url: CODING_CONVENTIONS,
        quote: 'Most code files declare a single namespace. Therefore, our examples should use the file scoped namespace declarations:',
      },
    ],
  },
  {
    id: 'layout.usings-outside-namespace',
    title: '`using` directives sit outside the namespace',
    category: 'layout',
    severity: 'medium',
    statement: '`using` directives sit outside the namespace declaration.',
    measure: 'a `using` directive inside a namespace block',
    sources: [
      {
        publisher: LEARN,
        title: 'Common C# code conventions',
        url: CODING_CONVENTIONS,
        quote: 'Place the using directives outside the namespace declaration',
      },
    ],
  },

  /* ---------------------------------------------------------------- async */
  {
    id: 'async.no-async-void',
    title: '`async void` is for event handlers only',
    category: 'async',
    severity: 'high',
    statement: '`async void` is used only for an event handler.',
    measure: 'an `async void` method whose signature is not an event handler\'s',
    sources: [
      {
        publisher: LEARN,
        title: 'Asynchronous programming scenarios',
        url: ASYNC_SCENARIOS,
        quote: "Return 'async void' only from event handlers",
      },
      {
        publisher: LEARN,
        title: 'async (C# reference)',
        url: ASYNC_KEYWORD,
        quote: 'Generally, avoid using `async void` methods for code other than event handlers',
      },
    ],
  },

  /* ---------------------------------------------------------------- xaml */
  {
    id: 'xaml.no-windows-ui-xaml',
    title: 'Only `Microsoft.UI.Xaml`',
    category: 'xaml',
    severity: 'high',
    statement: 'WinUI 3 code uses `Microsoft.UI.Xaml` namespaces; `Windows.UI.Xaml` is never introduced.',
    measure: 'a reference to `Windows.UI.Xaml`',
    sources: [
      {
        publisher: LEARN,
        title: 'Xamarin.Forms UWP project migration',
        url: UWP_MIGRATION,
        quote: "you'll need to replace the `Windows.UI.Xaml` namespace with the `Microsoft.UI.Xaml` namespace.",
      },
    ],
  },
  {
    id: 'xaml.themeresource-colours',
    title: 'Colours come from theme resources',
    category: 'xaml',
    severity: 'high',
    statement: 'A colour a page *uses* is a `{ThemeResource}` brush; a literal `#RRGGBB` or `Colors.X`'
      + ' assigned to an attribute that carries a colour is a defect. Showing one — a hex code in'
      + ' `Text` — is not a use, and defining a brush — a keyed `SolidColorBrush`, or any brush inside'
      + ' a resource dictionary — is where the theme itself lives.',
    measure: 'a literal colour used in markup, not one shown as text or defined for the theme',
    sources: [
      {
        publisher: LEARN,
        title: 'XAML theme resources',
        url: THEME_RESOURCES,
        quote: 'Theme resources in XAML are a set of resources that apply different values depending on which system theme is active.',
      },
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
    measure: 'a numeric `FontSize` in markup, text or glyph',
    sources: [
      {
        publisher: LEARN,
        title: 'Typography',
        url: TYPOGRAPHY,
        quote: 'To create a clear visual hierarchy in your app, follow the Windows type ramp.',
      },
    ],
  },
  {
    id: 'xaml.spacing-scale',
    title: 'Spacing is on the 4 epx scale',
    category: 'xaml',
    severity: 'medium',
    statement: 'Every margin, padding and spacing is a whole multiple of 4 epx.',
    measure: 'a margin, padding or spacing value that is not a multiple of 4',
    sources: [
      {
        publisher: LEARN,
        title: 'Alignment, margin, and padding for layout',
        url: ALIGNMENT,
        quote: 'all dimensions, margins, and padding should be in increments of 4 epx',
      },
    ],
  },
  {
    id: 'xaml.pane-display-auto',
    title: '`PaneDisplayMode` stays at `Auto`',
    category: 'xaml',
    severity: 'medium',
    statement: 'A `NavigationView` leaves `PaneDisplayMode` at its default `Auto`, so the pane adapts to the'
      + ' window.',
    measure: 'a `NavigationView` that pins `PaneDisplayMode` to something other than `Auto`',
    sources: [
      {
        publisher: LEARN,
        title: 'NavigationView',
        url: NAVIGATION_VIEW,
        quote: 'To disable the automatic adaptive behavior, set PaneDisplayMode to a value other than `Auto`.',
      },
    ],
  },

  /* ---------------------------------------------------------------- mvvm */
  {
    id: 'mvvm.thin-codebehind',
    title: 'Code-behind is UI lifecycle only',
    category: 'mvvm',
    severity: 'high',
    statement: 'A page\'s `.xaml.cs` holds lifecycle boilerplate; a branch that chooses between outcomes, a loop,'
      + ' a `try`, a `catch` or a data call in one is a defect. An event handler\'s body and a guard clause'
      + ' that refuses an input are boilerplate, not logic. The application and the shell window are the'
      + ' composition root, not a page behind markup, and are out of scope.',
    measure: 'a loop, `try`/`catch`, data call, or a non-guard branch, outside an event handler, in a page\'s code-behind',
    sources: [
      {
        publisher: LEARN,
        title: 'Model-View-ViewModel (MVVM)',
        url: MVVM,
        quote: 'Ideally, each view is defined in XAML, with a limited code-behind that does not contain business logic.',
      },
    ],
  },
  {
    id: 'mvvm.observable-partial',
    title: 'A generated-members class is `partial`',
    category: 'mvvm',
    severity: 'high',
    statement: 'A type using `[ObservableProperty]` or `[RelayCommand]` is declared `partial`, or it will not build.',
    measure: 'a type with generated members that is not `partial`',
    sources: [
      {
        publisher: LEARN,
        title: 'ObservableProperty attribute',
        url: OBSERVABLE_PROPERTY,
        quote: 'annotated fields need to be in a partial class with the necessary `INotifyPropertyChanged` infrastructure.',
      },
    ],
  },

  /* ------------------------------------------------------- dependency injection */
  {
    id: 'di.centralised-registration',
    title: 'Services are registered where the host is composed',
    category: 'dependency-injection',
    severity: 'high',
    statement: 'Services are registered where the host is composed, not scattered through the application.',
    measure: 'a service registration outside a dependency-injection file',
    sources: [
      {
        publisher: LEARN,
        title: 'Tutorial: Use dependency injection in .NET',
        url: DI_USAGE,
        quote: 'Each `services.Add{LIFETIME}<{SERVICE}>` extension method adds (and potentially configures) services. We recommend that apps follow this convention.',
      },
    ],
  },

  /* ---------------------------------------------------------------- data */
  {
    id: 'data.no-credentials',
    title: 'No credentials or connection strings in source',
    category: 'data',
    severity: 'high',
    statement: 'A credential, token, salt, key or connection string is never written into source.',
    measure: 'a connection string or password written into source',
    sources: [
      {
        publisher: LEARN,
        title: 'Safe storage of app secrets in development in ASP.NET Core',
        url: APP_SECRETS,
        quote: 'Never store passwords or other sensitive data in source code or configuration files.',
      },
    ],
  },

  /* ---------------------------------------------------------------- project */
  {
    id: 'project.central-package-versions',
    title: 'Package versions are central',
    category: 'project',
    severity: 'high',
    statement: 'With central package management in place, a `PackageReference` carries no `Version`.',
    measure: 'a `PackageReference` that pins its own version beside `Directory.Packages.props`',
    sources: [
      {
        publisher: LEARN,
        title: 'Central Package Management',
        url: CENTRAL_PACKAGES,
        quote: 'define `<PackageReference />` elements without the `Version` attribute.',
      },
    ],
  },
  {
    id: 'project.nullable-enabled',
    title: 'Nullable reference types are enabled',
    category: 'project',
    severity: 'medium',
    statement: 'The project enables nullable reference types.',
    measure: 'a project that does not enable nullable reference types',
    sources: [
      {
        publisher: LEARN,
        title: 'Nullable reference types',
        url: NULLABLE_TYPES,
        quote: "If you're working in an older project, open the `.csproj` and check that the `<PropertyGroup>` contains the following line; add it if it's missing:",
      },
    ],
  },
];

const RULES_BY_ID = new Map(CONVENTION_RULES.map((rule) => [rule.id, rule]));

export function conventionRule(id: string): ConventionRule | undefined {
  return RULES_BY_ID.get(id);
}
