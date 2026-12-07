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
  it('cites Microsoft for every rule, and states what each one measures', () => {
    const ids = CONVENTION_RULES.map((rule) => rule.id);
    expect(new Set(ids).size).toBe(ids.length);

    for (const rule of CONVENTION_RULES) {
      expect(rule.measure.length, rule.id).toBeGreaterThan(0);
      expect(rule.statement.length, rule.id).toBeGreaterThan(0);
      expect(rule.sources.length, rule.id).toBeGreaterThan(0);

      // A rule is only in the catalogue because Microsoft states it, so every citation has to be a
      // first-party page and carry the words the detector was written against.
      for (const source of rule.sources) {
        expect(source.publisher.length, rule.id).toBeGreaterThan(0);
        expect(source.title.length, rule.id).toBeGreaterThan(0);
        expect(source.quote.length, rule.id).toBeGreaterThan(0);
        expect(source.url, rule.id).toMatch(/^https:\/\/(?:learn\.microsoft\.com|github\.com\/dotnet)\//);
      }
    }
  });
});

describe('conventions: a clean project', () => {
  it('finds nothing in code that follows every rule', async () => {
    const violations = await scan(
      {
        'Module_Orders/ViewModels/OrderListViewModel.cs': [
          'namespace Module_Orders.ViewModels;',
          '',
          'public partial class OrderListViewModel',
          '{',
          '    private const int PageSize = 20;',
          '    private static readonly string s_cacheKey = "orders";',
          '    private int _page;',
          '',
          '    [ObservableProperty]',
          '    private string _title = string.Empty;',
          '',
          '    public async Task LoadAsync()',
          '    {',
          '        await Task.Delay(1);',
          '    }',
          '}',
        ].join('\n'),
        'Module_Orders/Views/OrderPage.xaml.cs': [
          'namespace Module_Orders.Views;',
          '',
          'public sealed partial class OrderPage',
          '{',
          '    public OrderPage()',
          '    {',
          '        InitializeComponent();',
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

  it('treats an all-capitals constant as not PascalCase, and accepts a real one', async () => {
    const violations = await scan({
      'Src/TitleBar.cs': [
        'public class TitleBar',
        '{',
        '    private const int WAINACTIVE = 0x00;',
        '    private const int MaxRetries = 3;',
        '}',
      ].join('\n'),
    });

    const found = only(violations, 'naming.constant-pascal');
    expect(found).toHaveLength(1);
    expect(found[0].detail).toContain('WAINACTIVE');
  });

  it('exempts a mediator Handle and a test method from the Async suffix rule', async () => {
    const violations = await scan({
      'Src/RemovePartHandler.cs': [
        'public class RemovePartHandler : IRequestHandler<Ping, Pong>',
        '{',
        '    public async Task Handle(Ping request, CancellationToken token) { await Task.Delay(1); }',
        '}',
      ].join('\n'),
      'App.Tests/OrderTests.cs': [
        'public class OrderTests',
        '{',
        '    [Fact]',
        '    public async Task LoadsRows_ShouldReturnOne_WhenTheRowExists() { await Task.Delay(1); }',
        '}',
      ].join('\n'),
    });

    expect(only(violations, 'naming.async-suffix')).toEqual([]);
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

  it('flags a test whose name does not state the method, the scenario and the expectation', async () => {
    const violations = await scan({
      'Tests/OrderTests.cs': [
        'public class OrderTests',
        '{',
        '    [TestMethod]',
        '    public void LoadsOrders_WhenEmpty_ReturnsNothing() { }',
        '    [TestMethod]',
        '    public void Runs() { }',
        '}',
      ].join('\n'),
    });

    // Microsoft's three parts are the method, the scenario and the expected behaviour; a name with
    // fewer than three underscore-separated parts states fewer than three of them.
    const found = only(violations, 'naming.test-method');
    expect(found).toHaveLength(1);
    expect(found[0].detail).toContain('Runs');
  });

  it('flags an acronym written in full capitals, but not a two-letter one', async () => {
    const violations = await scan({
      'Src/Tags.cs': [
        'namespace Shop;',
        'public class HTTPServer {}',
        'public class IOTarget {}',
      ].join('\n'),
    });

    // Two-letter acronyms keep both capitals; three or more are written as a word.
    const found = only(violations, 'naming.acronym-casing');
    expect(found).toHaveLength(1);
    expect(found[0].detail).toContain('HTTP');
  });

  it('leaves a product name and a native interop struct alone', async () => {
    const violations = await scan({
      'Src/MySql.cs': [
        'namespace Shop;',
        'public interface IService_MySQL_Orders {}',
        'public struct INPUT { public int Type; }',
      ].join('\n'),
    });

    expect(only(violations, 'naming.acronym-casing')).toEqual([]);
  });
});

describe('conventions: file layout', () => {
  it('flags a block-scoped namespace, and accepts the file-scoped form', async () => {
    const scoped = await scan({ 'Src/Order.cs': 'namespace Shop;\npublic class Order {}' });
    expect(only(scoped, 'layout.file-scoped-namespace')).toEqual([]);

    const block = await scan({
      'Src/Order.cs': ['namespace Shop', '{', 'public class Order {}', '}'].join('\n'),
    });
    const found = only(block, 'layout.file-scoped-namespace');
    expect(found).toHaveLength(1);
    expect(found[0].line).toBe(1);
  });

  it('flags a using directive inside the namespace', async () => {
    const outside = await scan({
      'Src/Order.cs': ['using System.Text;', '', 'namespace Shop;', 'public class Order {}'].join('\n'),
    });
    expect(only(outside, 'layout.usings-outside-namespace')).toEqual([]);

    const inside = await scan({
      'Src/Order.cs': [
        'namespace Shop',
        '{',
        '    using System.Text;',
        '    public class Order {}',
        '}',
      ].join('\n'),
    });

    const found = only(inside, 'layout.usings-outside-namespace');
    expect(found).toHaveLength(1);
    expect(found[0].line).toBe(3);
  });
});

describe('conventions: async', () => {
  it('flags async void that is not an event handler', async () => {
    const violations = await scan({
      'Src/OrderPage.xaml.cs': [
        'namespace Shop;',
        '',
        'public partial class OrderPage',
        '{',
        '    private async void FireAndForget() { await Task.Delay(1); }',
        '    private async void OnSave(object sender, RoutedEventArgs e) { await Task.Delay(1); }',
        '}',
      ].join('\n'),
    });

    // The handler's signature is the one shape the guidance allows `async void` to take.
    const found = only(violations, 'async.no-async-void');
    expect(found).toHaveLength(1);
    expect(found[0].detail).toContain('FireAndForget');
  });

  it('accepts the ContentDialog handler shape and a nullable sender', async () => {
    const violations = await scan({
      'Src/OrderPage.xaml.cs': [
        'namespace Shop;',
        '',
        'public partial class OrderPage',
        '{',
        '    private async void OnPrimaryButtonClick(ContentDialog sender, ContentDialogButtonClickEventArgs args) { await Task.Delay(1); }',
        '    private async void OnTick(object? sender, EventArgs e) { await Task.Delay(1); }',
        '    private async void OnWired(object sender, RoutedEventArgs e) { await Task.Delay(1); }',
        '}',
      ].join('\n'),
    });

    expect(only(violations, 'async.no-async-void')).toEqual([]);
  });
});

describe('conventions: XAML', () => {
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

  it('does not report a named colour that is only being displayed', async () => {
    const violations = await scan({}, {
      'Src/Page.xaml': [
        '<Page>',
        '    <TextBlock Text="Colors.Red" />',
        '    <Border Background="{x:Static Colors.Red}" />',
        '</Page>',
      ].join('\n'),
    });

    // As with a hex string, a name in a `Text` attribute is being shown, not used as a brush.
    const found = only(violations, 'xaml.themeresource-colours');
    expect(found).toHaveLength(1);
    expect(found[0].line).toBe(3);
  });

  it('flags every literal colour on a line, not the first', async () => {
    const violations = await scan({}, {
      'Src/Page.xaml': '<Page><Border Background="#FF000000" Foreground="#FFFFFFFF" /></Page>',
    });

    const found = only(violations, 'xaml.themeresource-colours');
    expect(found).toHaveLength(2);
    expect(found.map((entry) => entry.detail).join(' ')).toContain('#FF000000');
    expect(found.map((entry) => entry.detail).join(' ')).toContain('#FFFFFFFF');
  });

  it('does not report a keyed brush whose Color sits on the next line', async () => {
    const violations = await scan({}, {
      'Src/Page.xaml': [
        '<Page.Resources>',
        '    <SolidColorBrush',
        '        x:Key="HeaderStepCurrentBrush"',
        '        Color="#FFF7630C" />',
        '</Page.Resources>',
        '<Page>',
        '</Page>',
      ].join('\n'),
    });

    expect(only(violations, 'xaml.themeresource-colours')).toEqual([]);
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

  it('flags every raw FontSize on a line, not the first', async () => {
    const violations = await scan({}, {
      'Src/Page.xaml': '<Page><TextBlock FontSize="12" /><TextBlock FontSize="14" /></Page>',
    });

    const found = only(violations, 'xaml.no-raw-fontsize');
    expect(found).toHaveLength(2);
    expect(found.map((entry) => entry.detail).join(' ')).toContain('12');
    expect(found.map((entry) => entry.detail).join(' ')).toContain('14');
  });

  it('flags spacing off the 4 epx scale, and leaves the scale alone', async () => {
    const off = await scan({}, { 'Src/Page.xaml': '<Page><StackPanel Padding="6" /></Page>' });
    expect(only(off, 'xaml.spacing-scale')[0].detail).toContain('6');

    const on = await scan({}, { 'Src/Page.xaml': '<Page><StackPanel Padding="12,0,24,0" /></Page>' });
    expect(only(on, 'xaml.spacing-scale')).toEqual([]);
  });

  it('flags every off-scale spacing attribute on a line, not the first', async () => {
    const violations = await scan({}, {
      'Src/Page.xaml': '<Page><Grid Margin="0,0,58,0" RowSpacing="6" /></Page>',
    });

    // Reporting only the margin left the reader fixing one value and wondering why the row remained.
    const found = only(violations, 'xaml.spacing-scale');
    expect(found).toHaveLength(2);
    expect(found.map((entry) => entry.detail).join(' ')).toContain('Margin');
    expect(found.map((entry) => entry.detail).join(' ')).toContain('RowSpacing');
  });

  it('accepts any whole multiple of 4, not just the short scale', async () => {
    // 80, 220 and 260 are 20, 55 and 65 times 4: the guidance asks for increments of 4.
    const violations = await scan({}, {
      'Src/Page.xaml': '<Page><Grid Margin="0,0,260,0" /><Grid Margin="0,0,220,0" /><Grid Margin="0,0,80,0" /></Page>',
    });

    expect(only(violations, 'xaml.spacing-scale')).toEqual([]);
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
        '    private void Configure(Order order)',
        '    {',
        '        if (order.IsDraft) { Submit(order); } else { Save(order); }',
        '    }',
        '}',
      ].join('\n'),
    });

    const found = only(violations, 'mvvm.thin-codebehind');
    expect(found).toHaveLength(1);
    expect(found[0].line).toBe(7);
  });

  it('leaves an event handler body and a guard clause out of the measure', async () => {
    const violations = await scan({
      'Src/OrderPage.xaml.cs': [
        'public partial class OrderPage',
        '{',
        '    private void OnSave(object sender, RoutedEventArgs e)',
        '    {',
        '        if (sender is null) { return; }',
        '        if (e.Handled) { UpdateVisualState(); }',
        '    }',
        '',
        '    private void Load()',
        '    {',
        '        if (App.MainWindow is not { } owner)',
        '        {',
        '            return;',
        '        }',
        '    }',
        '}',
      ].join('\n'),
    });

    expect(only(violations, 'mvvm.thin-codebehind')).toEqual([]);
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

  it('flags a try block that shares its line with its body', async () => {
    const violations = await scan({
      'Src/OrderPage.xaml.cs': [
        'public partial class OrderPage',
        '{',
        '    private void OnSave()',
        '    {',
        '        try { Go(); } catch (Exception ex) { Log(ex); }',
        '    }',
        '}',
      ].join('\n'),
    });

    // A one-line `try { … }` is still a `try`; matching only a bare `try` on its own line missed it.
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

  it('does not count a name in a string or a comment as a statement of logic', async () => {
    const violations = await scan({
      'Src/OrderPage.xaml.cs': [
        'public partial class OrderPage',
        '{',
        '    private void OnSave()',
        '    {',
        '        Go(); // ExecuteReader is fine here',
        '        var q = "ExecuteReader";',
        '        var note = @"say ""ExecuteReader"" here";',
        '        /* ExecuteReader',
        '           belongs to the service */',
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

  it('leaves the throw-away service collection a test builds alone', async () => {
    const violations = await scan({
      'App.Tests/RegistrationTests.cs': [
        'public class RegistrationTests',
        '{',
        '    [Fact]',
        '    public void RegistersEverything()',
        '    {',
        '        var services = new ServiceCollection();',
        '        services.AddSingleton<IThing, Thing>();',
        '        Assert.NotEmpty(services);',
        '    }',
        '}',
      ].join('\n'),
    });

    expect(only(violations, 'di.centralised-registration')).toEqual([]);
  });
});

describe('conventions: data access', () => {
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

  it('does not read a runtime template with no secret key as a credential', async () => {
    const violations = await scan({
      'Src/Settings.cs': 'public class S { private string C(string s, string d) => $"Server={s};Database={d};"; }',
    });

    expect(only(violations, 'data.no-credentials')).toEqual([]);
  });

  it('does not read a password written as an interpolation hole as a credential', async () => {
    const violations = await scan({
      'Src/Settings.cs': 'public class S { private string C(string s, string d, string p) => $"Server={s};Database={d};Password={p}"; }',
    });

    expect(only(violations, 'data.no-credentials')).toEqual([]);
  });

  it('reads a literal password written into source as a credential', async () => {
    const violations = await scan({
      'Src/Settings.cs': 'public class S { private string C(string s) => $"Server={s};Database=app;User Id=sa;Password=Hunter2"; }',
    });

    expect(only(violations, 'data.no-credentials')).toHaveLength(1);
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
