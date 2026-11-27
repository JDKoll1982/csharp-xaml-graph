import { describe, expect, it } from 'vitest';
import * as path from 'node:path';
import { analyzeWorkspace, type AnalyzeInput } from '../../src/graph/analyze';
import { CONVENTION_RULES } from '../../src/conventions/catalog';
import type { ConventionViolation } from '../../src/conventions/scan';

const grammarWasmPath = path.join(process.cwd(), 'media', 'tree-sitter-c_sharp.wasm');

const inputs = (files: Record<string, string>): AnalyzeInput[] =>
  Object.entries(files).map(([file, text]) => ({ path: file, text }));

/**
 * Runs the real pipeline over a set of in-memory files.
 *
 * Going through `analyzeWorkspace` rather than calling the scanner directly is deliberate: the parser
 * is what decides whether a field is `const`, whether a type is `public` and whether a method carries
 * an attribute, and a scanner tested against hand-built declarations would pass while the parse the
 * extension actually runs still got those wrong.
 */
async function scan(
  csharp: Record<string, string>,
  xaml: Record<string, string> = {},
  project: Record<string, string> = {},
): Promise<ConventionViolation[]> {
  const model = await analyzeWorkspace({
    workspaceRoot: '/workspace',
    csharp: inputs(csharp),
    xaml: inputs(xaml),
    grammarWasmPath,
    projectFiles: inputs(project),
  });
  return model.conventionViolations ?? [];
}

const only = (violations: ConventionViolation[], rule: string): ConventionViolation[] =>
  violations.filter((violation) => violation.rule === rule);

const rulesFound = (violations: ConventionViolation[]): string[] =>
  [...new Set(violations.map((violation) => violation.rule))].sort();

describe('convention catalogue', () => {
  it('gives every rule an identity, a measure and at least two sources', () => {
    const ids = CONVENTION_RULES.map((rule) => rule.id);
    expect(new Set(ids).size).toBe(ids.length);

    for (const rule of CONVENTION_RULES) {
      expect(rule.measure.length, rule.id).toBeGreaterThan(0);
      expect(rule.statement.length, rule.id).toBeGreaterThan(0);
      expect(rule.sources.length, rule.id).toBeGreaterThanOrEqual(2);

      // A rule is only in the catalogue because two repositories document it, and the agreement it
      // claims has to match the repositories it actually cites.
      const repositories = new Set(rule.sources.map((source) => source.repository));
      if (rule.agreement === 'all') {
        expect(repositories.size, rule.id).toBe(4);
      } else if (rule.agreement === 'most') {
        expect(repositories.size, rule.id).toBe(3);
      } else {
        expect(repositories.size, rule.id).toBe(2);
      }

      // A rule whose repositories disagree names the one whose wording was taken.
      if (rule.decisive) {
        expect(repositories.has(rule.decisive), rule.id).toBe(true);
        expect(new Set(rule.sources.map((source) => source.quote)).size, rule.id).toBeGreaterThan(1);
      }
    }
  });
});

describe('conventions: a clean project', () => {
  it('finds nothing in code that follows every rule', async () => {
    const violations = await scan(
      {
        'Module_Orders/ViewModels/OrderListViewModel.cs': [
          'namespace Module_Orders.ViewModels',
          '{',
          '    public partial class OrderListViewModel',
          '    {',
          '        private const int PageSize = 20;',
          '        private static readonly string s_cacheKey = "orders";',
          '        private int _page;',
          '',
          '        [ObservableProperty]',
          '        private string _title = string.Empty;',
          '',
          '        public async Task LoadAsync()',
          '        {',
          '            await Task.Delay(1);',
          '        }',
          '    }',
          '}',
        ].join('\n'),
        'Module_Orders/Views/OrderPage.xaml.cs': [
          'namespace Module_Orders.Views',
          '{',
          '    public sealed partial class OrderPage',
          '    {',
          '        public OrderPage()',
          '        {',
          '            InitializeComponent();',
          '        }',
          '    }',
          '}',
        ].join('\n'),
      },
      {
        'Module_Orders/Views/OrderPage.xaml': [
          '<Page',
          '    x:Class="Module_Orders.Views.OrderPage"',
          '    xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation">',
          '    <StackPanel Padding="16" Spacing="8">',
          '        <TextBlock x:Name="StatusText" Text="Ready" Style="{ThemeResource BodyTextBlockStyle}" />',
          '    </StackPanel>',
          '</Page>',
        ].join('\n'),
      },
      {
        'Directory.Build.props': '<Project><PropertyGroup><Nullable>enable</Nullable></PropertyGroup></Project>',
      },
    );

    expect(violations).toEqual([]);
  });
});

describe('conventions: naming', () => {
  it('flags an interface with no I prefix', async () => {
    const violations = await scan({ 'Src/OrderStore.cs': 'public interface OrderStore {}' });

    expect(only(violations, 'naming.interface-prefix')).toHaveLength(1);
    expect(only(violations, 'naming.interface-prefix')[0].detail).toContain('OrderStore');
    expect(only(violations, 'naming.interface-prefix')[0].nodeId).toBe('OrderStore');
  });

  it('flags a type that is not PascalCase', async () => {
    const violations = await scan({ 'Src/order_store.cs': 'public class order_store {}' });

    expect(only(violations, 'naming.type-pascal')).toHaveLength(1);
  });

  it('flags a private instance field with no underscore', async () => {
    const violations = await scan({ 'Src/Cart.cs': 'public class Cart { private int total; }' });

    expect(only(violations, 'naming.private-field-underscore')[0].detail).toContain('total');
  });

  it('flags a private static field that is not s_camelCase', async () => {
    const violations = await scan({ 'Src/Cart.cs': 'public class Cart { private static int _count; }' });

    expect(only(violations, 'naming.static-field-s')[0].detail).toContain('_count');
    // A static field is judged by the static rule only, not by both.
    expect(only(violations, 'naming.private-field-underscore')).toEqual([]);
  });

  it('flags a constant that is not PascalCase', async () => {
    const violations = await scan({ 'Src/Cart.cs': 'public class Cart { private const int maxItems = 3; }' });

    expect(only(violations, 'naming.constant-pascal')[0].detail).toContain('maxItems');
  });

  it('flags an awaited task-returning method with no Async suffix', async () => {
    const violations = await scan({
      'Src/Store.cs': [
        'public class Store',
        '{',
        '    public async Task Load() { await Task.Delay(1); }',
        '    public async Task SaveAsync() { await Task.Delay(1); }',
        '}',
      ].join('\n'),
    });

    const found = only(violations, 'naming.async-suffix');
    expect(found).toHaveLength(1);
    expect(found[0].detail).toContain('Load');
  });

  it('flags a banned abbreviation in a type name', async () => {
    const violations = await scan({ 'Src/UsrCfg.cs': 'public class UsrCfg {}' });

    expect(only(violations, 'naming.banned-abbreviation')[0].detail).toContain('usr');
  });

  it('flags a test method that is not Category_File_Method_TestName', async () => {
    const violations = await scan({
      'Tests/OrderTests.cs': [
        'public class OrderTests',
        '{',
        '    [TestMethod]',
        '    public void LoadsOrders_WhenEmpty_ReturnsNothing() { }',
        '    [TestMethod]',
        '    public void Service_OrderService_Load_Runs() { }',
        '}',
      ].join('\n'),
    });

    const found = only(violations, 'naming.test-method');
    expect(found).toHaveLength(1);
    expect(found[0].detail).toContain('LoadsOrders_WhenEmpty_ReturnsNothing');
  });

  it('flags an x:Name that is not PascalCase', async () => {
    const violations = await scan({}, {
      'Src/Page.xaml': '<Page><TextBlock x:Name="statusText" /></Page>',
    });

    expect(only(violations, 'naming.xname-pascal')[0].detail).toContain('statusText');
  });
});

describe('conventions: file layout', () => {
  it('flags a file that declares more than one public type', async () => {
    const violations = await scan({
      'Src/Order.cs': 'public class Order {}\npublic class OrderLine {}',
    });

    const found = only(violations, 'layout.one-public-type-per-file');
    expect(found).toHaveLength(1);
    expect(found[0].detail).toContain('2 public types');
  });

  it('flags a public type the file is not named after', async () => {
    const violations = await scan({ 'Src/Cart.cs': 'public class Basket {}' });

    expect(only(violations, 'layout.one-public-type-per-file')[0].detail).toContain('Basket');
  });

  it('accepts a code-behind named after the view, and a partial split across files', async () => {
    const violations = await scan({
      'Src/OrderPage.xaml.cs': 'public partial class OrderPage {}',
      'Src/OrderPage.Properties.cs': 'public partial class OrderPage {}',
    }, {
      'Src/OrderPage.xaml': '<Page x:Class="OrderPage"></Page>',
    });

    expect(only(violations, 'layout.one-public-type-per-file')).toEqual([]);
  });

  it('flags a view whose code-behind is missing', async () => {
    const violations = await scan({}, {
      'Src/OrderPage.xaml': '<Page x:Class="Src.OrderPage"></Page>',
    });

    expect(only(violations, 'layout.codebehind-pair')[0].detail).toContain('OrderPage.xaml.cs');
  });
});

describe('conventions: async and XAML', () => {
  it('flags ConfigureAwait on ShowAsync', async () => {
    const violations = await scan({
      'Src/Dialog.cs': 'public class D { void M() { var x = dialog.ShowAsync().ConfigureAwait(false); } }',
    });

    expect(only(violations, 'async.configureawait-dialog')).toHaveLength(1);
  });

  it('flags the legacy Windows.UI.Xaml namespace', async () => {
    const violations = await scan({ 'Src/Page.cs': 'using Windows.UI.Xaml;\npublic class Page {}' });

    expect(only(violations, 'xaml.no-windows-ui-xaml')[0].line).toBe(1);
  });

  it('flags a literal colour', async () => {
    const violations = await scan({}, {
      'Src/Page.xaml': '<Page>\n<Grid Background="#FF112233" />\n</Page>',
    });

    const found = only(violations, 'xaml.themeresource-colours');
    expect(found).toHaveLength(1);
    expect(found[0].line).toBe(2);
  });

  it('does not report a keyed brush, which is where the theme defines the literal', async () => {
    const violations = await scan({}, {
      'Src/Page.xaml': [
        '<Page.Resources>',
        '    <SolidColorBrush x:Key="HeaderStepCurrentBrush" Color="#FFF7630C" />',
        '</Page.Resources>',
        '<Page>',
        '    <Border Background="{ThemeResource HeaderStepCurrentBrush}" />',
        '</Page>',
      ].join('\n'),
    });

    // Defining the brush is the mechanism the rule asks for; using a literal on a control is not.
    expect(only(violations, 'xaml.themeresource-colours')).toEqual([]);

    const used = await scan({}, {
      'Src/Page.xaml': '<Page><Border Background="#FF000000" /></Page>',
    });
    expect(only(used, 'xaml.themeresource-colours')).toHaveLength(1);
  });

  it('does not report a hex string that is being displayed rather than used', async () => {
    const violations = await scan({}, {
      'Src/Page.xaml': '<Page><TextBlock Text="#FF4682B4" /></Page>',
    });

    // A colour-picker demo shows a hex code as text; a rule about brushes has nothing to say about it.
    expect(only(violations, 'xaml.themeresource-colours')).toEqual([]);
  });

  it('flags a literal on an attribute that carries a colour', async () => {
    const violations = await scan({}, {
      'Src/Page.xaml': [
        '<Page>',
        '    <Border Background="#FF4682B4" />',
        '    <Line Stroke="#FF0F6CBD" />',
        '    <LinearGradientBrush><GradientStop Color="#FF1B3A63" Offset="0" /></LinearGradientBrush>',
        '</Page>',
      ].join('\n'),
    });

    expect(only(violations, 'xaml.themeresource-colours')).toHaveLength(3);
  });

  it('does not report colours inside a resource dictionary, which is the theme itself', async () => {
    const violations = await scan({}, {
      'Src/Themes/Tooltip.xaml': [
        '<ResourceDictionary>',
        '    <SolidColorBrush x:Key="TooltipBackgroundBrush" Color="#FF141821" />',
        '    <SolidColorBrush x:Key="TooltipBorderBrush" Color="#FF60A5FA" />',
        '</ResourceDictionary>',
      ].join('\n'),
    });

    expect(only(violations, 'xaml.themeresource-colours')).toEqual([]);
  });

  it('flags a raw FontSize, but not inside a resource dictionary', async () => {
    const page = await scan({}, { 'Src/Page.xaml': '<Page><TextBlock FontSize="12" /></Page>' });
    expect(only(page, 'xaml.no-raw-fontsize')).toHaveLength(1);

    const dictionary = await scan({}, {
      'Src/Themes/Typography.xaml': '<ResourceDictionary><TextBlock FontSize="12" /></ResourceDictionary>',
    });
    expect(only(dictionary, 'xaml.no-raw-fontsize')).toEqual([]);
  });

  it('does not call a resource-backed or bound FontSize raw', async () => {
    const violations = await scan({}, {
      'Src/Page.xaml': [
        '<Page>',
        '    <NavigationViewItem FontSize="{StaticResource ShellNavItemFontSize}" />',
        '    <TextBlock FontSize="{Binding FontSize, ElementName=Root}" />',
        '</Page>',
      ].join('\n'),
    });

    // The rule is titled "no raw FontSize", and naming a resource is the mechanism it asks for.
    expect(only(violations, 'xaml.no-raw-fontsize')).toEqual([]);
  });

  it('counts a glyph size as a raw FontSize, because the rule covers the page', async () => {
    const violations = await scan({}, {
      'Src/Page.xaml': '<Page><FontIcon FontSize="14" Glyph="&#xE711;" /></Page>',
    });

    expect(only(violations, 'xaml.no-raw-fontsize')).toHaveLength(1);
  });

  it('flags spacing off the 4 epx scale, and leaves the scale alone', async () => {
    const off = await scan({}, { 'Src/Page.xaml': '<Page><StackPanel Padding="6" /></Page>' });
    expect(only(off, 'xaml.spacing-scale')[0].detail).toContain('6');

    const on = await scan({}, { 'Src/Page.xaml': '<Page><StackPanel Padding="12,0,24,0" /></Page>' });
    expect(only(on, 'xaml.spacing-scale')).toEqual([]);
  });

  it('flags every off-scale spacing attribute on a line, not the first', async () => {
    const violations = await scan({}, {
      'Src/Page.xaml': '<Page><Grid Margin="0,0,60,0" RowSpacing="6" /></Page>',
    });

    // Reporting only the margin left the reader fixing one value and wondering why the row remained.
    const found = only(violations, 'xaml.spacing-scale');
    expect(found).toHaveLength(2);
    expect(found.map((entry) => entry.detail).join(' ')).toContain('Margin');
    expect(found.map((entry) => entry.detail).join(' ')).toContain('RowSpacing');
  });

  it('rejects a fractional spacing value rather than rounding it onto the scale', async () => {
    const violations = await scan({}, { 'Src/Page.xaml': '<Page><Grid Margin="4.4" /></Page>' });

    // `4.4` is not `4`: "only these values" does not mean "these values, near enough".
    expect(only(violations, 'xaml.spacing-scale')[0].detail).toContain('4.4');
  });

  it('flags a pinned PaneDisplayMode', async () => {
    const violations = await scan({}, {
      'Src/Shell.xaml': '<Page><NavigationView PaneDisplayMode="Left" /></Page>',
    });

    expect(only(violations, 'xaml.pane-display-auto')[0].detail).toContain('Left');

    const auto = await scan({}, {
      'Src/Shell.xaml': '<Page><NavigationView PaneDisplayMode="Auto" /></Page>',
    });
    expect(only(auto, 'xaml.pane-display-auto')).toEqual([]);
  });
});

describe('conventions: MVVM and dependency injection', () => {
  it('flags logic in the code-behind', async () => {
    const violations = await scan({
      'Src/OrderPage.xaml.cs': [
        'public partial class OrderPage',
        '{',
        '    public OrderPage() { InitializeComponent(); }',
        '',
        '    private void OnSave(object sender, RoutedEventArgs e)',
        '    {',
        '        if (sender is null) { return; }',
        '    }',
        '}',
      ].join('\n'),
    });

    const found = only(violations, 'mvvm.thin-codebehind');
    expect(found).toHaveLength(1);
    expect(found[0].line).toBe(7);
  });

  it('flags a try block and a catch clause in the code-behind', async () => {
    const violations = await scan({
      'Src/OrderPage.xaml.cs': [
        'public partial class OrderPage',
        '{',
        '    private void OnSave()',
        '    {',
        '        try',
        '        {',
        '            Go();',
        '        }',
        '        catch (Exception ex)',
        '        {',
        '            Log(ex);',
        '        }',
        '    }',
        '}',
      ].join('\n'),
    });

    // A C# `try` block is `try {`, with no parenthesis, so a `try\s*\(` alternative never matched one.
    expect(only(violations, 'mvvm.thin-codebehind')).toHaveLength(1);
  });

  it('leaves the application and the shell window out, because neither is a page behind markup', async () => {
    const violations = await scan({
      'Src/App.xaml.cs': [
        'public partial class App : Application',
        '{',
        '    private void Init()',
        '    {',
        '        if (Host is null) { return; }',
        '    }',
        '}',
      ].join('\n'),
      'Src/MainWindow.xaml.cs': [
        'public sealed partial class MainWindow : WindowEx',
        '{',
        '    private void Apply()',
        '    {',
        '        foreach (var stage in stages) { }',
        '    }',
        '}',
      ].join('\n'),
      'Src/OrderPage.xaml.cs': [
        'public partial class OrderPage : Page',
        '{',
        '    private void OnSave()',
        '    {',
        '        if (Ready) { Go(); }',
        '    }',
        '}',
      ].join('\n'),
    });

    const found = only(violations, 'mvvm.thin-codebehind');
    expect(found).toHaveLength(1);
    expect(found[0].file).toBe('Src/OrderPage.xaml.cs');
  });

  it('does not count a name in a string or a trailing comment as a statement of logic', async () => {
    const violations = await scan({
      'Src/OrderPage.xaml.cs': [
        'public partial class OrderPage',
        '{',
        '    private void OnSave()',
        '    {',
        '        Go(); // ExecuteReader is fine here',
        '        var q = "ExecuteReader";',
        '    }',
        '}',
      ].join('\n'),
    });

    // The count in each message is presented as a count of statements, so it has to be one.
    expect(only(violations, 'mvvm.thin-codebehind')).toEqual([]);
  });

  it('flags a generated-members class that is not partial', async () => {
    const violations = await scan({
      'Src/OrderViewModel.cs': [
        'public class OrderViewModel',
        '{',
        '    [ObservableProperty]',
        '    private string _title = string.Empty;',
        '}',
      ].join('\n'),
    });

    expect(only(violations, 'mvvm.observable-partial')[0].detail).toContain('not declared `partial`');
  });

  it('flags a service registration outside the dependency-injection files', async () => {
    const violations = await scan({
      'Src/App.xaml.cs': 'public partial class App { void Init() { services.AddSingleton<IFoo, Foo>(); } }',
      'Src/Services/DependencyInjection/ServiceRegistrationExtensions.cs':
        'public static class R { public static void Add(IServiceCollection services) { services.AddSingleton<IFoo, Foo>(); } }',
    });

    const found = only(violations, 'di.centralised-registration');
    expect(found).toHaveLength(1);
    expect(found[0].file).toBe('Src/App.xaml.cs');
  });
});

describe('conventions: data access', () => {
  it('flags SQL held in a C# string', async () => {
    const violations = await scan({
      'Src/OrderDao.cs': [
        'public class OrderDao',
        '{',
        '    private const string Query = "SELECT OrderId FROM work_orders";',
        '    private const string Call = "CALL usp_order_save";',
        '}',
      ].join('\n'),
    });

    expect(only(violations, 'data.no-inline-sql')).toHaveLength(2);
  });

  it('flags a connection string written into source', async () => {
    const violations = await scan({
      'Src/Settings.cs': 'public class S { private const string C = "Server=db;Database=shop;User Id=app;Password=p"; }',
    });

    expect(only(violations, 'data.no-credentials')).toHaveLength(1);
  });

  it('does not read a lone key=value pair as a connection string', async () => {
    const violations = await scan({
      'Src/Settings.cs': 'public class S { private string _m = "Password is required"; }',
    });

    expect(only(violations, 'data.no-credentials')).toEqual([]);
  });

  it('flags a table that states no plural and has no purpose suffix', async () => {
    const violations = await scan({}, {}, {
      'Database/Tables/create.sql': 'CREATE TABLE work_order (id INT);',
    });

    const found = only(violations, 'sql.table-naming');
    expect(found).toHaveLength(1);
    expect(found[0].detail).toContain('states no plural');
  });

  it('accepts the documented {category}_{table}_{purpose} shape', async () => {
    // The rule is `{category}_{table}_{action_or_purpose}`, so the plural belongs to the table segment
    // and a purpose noun closes the name. Demanding the last letter be an `s` reported every one of
    // these, which is the shape the rule itself prescribes.
    const violations = await scan({}, {}, {
      'Database/Tables/create.sql': [
        'CREATE TABLE core_buildings_catalog (id INT);',
        'CREATE TABLE config_settings_history (id INT);',
        'CREATE TABLE waitlist_requests_queue (id INT);',
        'CREATE TABLE auth_user_management_audit (id INT);',
        'CREATE TABLE visual_die_search_result (id INT);',
        'CREATE TABLE visual_die_search_result_stage (id INT);',
        'CREATE TABLE seed_username_case_backup (id INT);',
        'CREATE TABLE ops_startup_logs (id INT);',
      ].join('\n'),
    });

    expect(only(violations, 'sql.table-naming')).toEqual([]);
  });

  it('flags a table whose last word ends in s without being plural', async () => {
    // The mirror of the fault above: `status` ends in `s`, so a detector that reads the last letter let
    // a genuinely singular name through.
    const violations = await scan({}, {}, {
      'Database/Tables/create.sql': [
        'CREATE TABLE waitlist_status (id INT);',
        'CREATE TABLE core_business (id INT);',
      ].join('\n'),
    });

    expect(only(violations, 'sql.table-naming')).toHaveLength(2);
  });

  it('reports a table once, at the script that creates it rather than the bundle that repeats it', async () => {
    const violations = await scan({}, {}, {
      'Database/Tables/02_core_orders/create.sql': 'CREATE TABLE core_orders_items (id INT);',
      'Database/Tables/AllTables.sql': 'CREATE TABLE core_orders_items (id INT);',
      'Database/Bootstrap/update_table_descriptions.sql': "SET @s = 'CREATE TABLE core_orders_items (id INT)';",
    });

    expect(only(violations, 'sql.table-naming')).toEqual([]);
  });

  it('flags a schema folder with no rollback once, naming the artifact', async () => {
    const violations = await scan({}, {}, {
      'Database/MTMReceivingApp/StoredProcedures/sp_Dunnage_Parts_Insert.sql': 'CREATE PROCEDURE a AS SELECT 1;',
      'Database/MTMReceivingApp/StoredProcedures/sp_Dunnage_Types_Insert.sql': 'CREATE PROCEDURE b AS SELECT 1;',
    });

    // One row for the folder, not one identical sentence per file.
    const found = only(violations, 'sql.rollback-sibling');
    expect(found).toHaveLength(1);
    expect(found[0].detail).toContain('sp_Dunnage_Parts_Insert.sql');
    expect(found[0].detail).toContain('2 schema scripts');
  });

  it('does not demand a rollback beside a bundle, which pairs with nothing by design', async () => {
    const violations = await scan({}, {}, {
      'Database/Tables/AllTables.sql': 'CREATE TABLE core_orders_items (id INT);',
      'Database/Views/AllViews.sql': 'CREATE VIEW v AS SELECT 1;',
    });

    expect(only(violations, 'sql.rollback-sibling')).toEqual([]);
  });

  it('flags a schema script with no rollback beside it', async () => {
    const violations = await scan({}, {}, {
      'Database/Tables/orders_create.sql': 'CREATE TABLE work_orders (id INT);',
    });

    expect(only(violations, 'sql.rollback-sibling')).toHaveLength(1);

    const paired = await scan({}, {}, {
      'Database/Tables/orders_create.sql': 'CREATE TABLE work_orders (id INT);',
      'Database/Tables/orders_rollback.sql': 'DROP TABLE work_orders;',
    });
    expect(only(paired, 'sql.rollback-sibling')).toEqual([]);
  });
});

describe('conventions: project files', () => {
  const centralProps = '<Project><PropertyGroup>'
    + '<ManagePackageVersionsCentrally>true</ManagePackageVersionsCentrally>'
    + '</PropertyGroup></Project>';

  it('flags a PackageReference that pins its own version under central package management', async () => {
    const violations = await scan({}, {}, {
      'Directory.Packages.props': centralProps,
      'App/App.csproj': '<Project><ItemGroup><PackageReference Include="Serilog" Version="3.0.0" /></ItemGroup></Project>',
    });

    expect(only(violations, 'project.central-package-versions')).toHaveLength(1);

    const central = await scan({}, {}, {
      'Directory.Packages.props': centralProps,
      'App/App.csproj': '<Project><ItemGroup><PackageReference Include="Serilog" /></ItemGroup></Project>',
    });
    expect(only(central, 'project.central-package-versions')).toEqual([]);
  });

  it('flags a project with nullable disabled, and accepts one enabled from a props file', async () => {
    const off = await scan({}, {}, {
      'App/App.csproj': '<Project><PropertyGroup><Nullable>disable</Nullable></PropertyGroup></Project>',
    });
    expect(only(off, 'project.nullable-enabled')).toHaveLength(1);

    const on = await scan({}, {}, {
      'App/App.csproj': '<Project><PropertyGroup /></Project>',
      'Directory.Build.props': '<Project><PropertyGroup><Nullable>enable</Nullable></PropertyGroup></Project>',
    });
    expect(only(on, 'project.nullable-enabled')).toEqual([]);
  });
});

describe('conventions: the scan never falls over', () => {
  it('reports usable violations with a file, a line and a sentence each', async () => {
    const violations = await scan({
      'Src/order_store.cs': 'public interface order_store { private int total; }',
    }, {
      'Src/Page.xaml': '<Page><TextBlock FontSize="12" x:Name="bad" /></Page>',
    });

    expect(rulesFound(violations)).toContain('naming.type-pascal');
    for (const violation of violations) {
      expect(violation.file.length).toBeGreaterThan(0);
      expect(violation.line).toBeGreaterThan(0);
      expect(violation.title.length).toBeGreaterThan(0);
      expect(violation.detail.length).toBeGreaterThan(0);
    }
  });

  it('drops the node reference when the type was cut, and keeps the violation', async () => {
    const model = await analyzeWorkspace({
      workspaceRoot: '/workspace',
      csharp: inputs({
        // The view model outranks the interface, so a cap of one node keeps the view model and cuts
        // the interface the violation is about.
        'Module_X/ViewModels/AppViewModel.cs': 'public class AppViewModel {}',
        'Src/AStore.cs': 'public interface AStore {}',
      }),
      xaml: [],
      grammarWasmPath,
      maxNodes: 1,
    });

    expect(model.nodes).toHaveLength(1);
    const found = (model.conventionViolations ?? [])
      .filter((violation) => violation.rule === 'naming.interface-prefix');
    expect(found).toHaveLength(1);
    expect(found[0].nodeId).toBeUndefined();
  });
});
