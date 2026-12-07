import { beforeAll, describe, expect, it } from 'vitest';
import * as path from 'node:path';
import { initCSharpGrammar, parseCSharpFile, type CSharpFile } from '../../src/graph/csharp/parser';
import { parseXamlFile, type XamlFile } from '../../src/graph/xaml/parser';
import { discoverEntryPoints } from '../../src/workflow/entrypoints';
import type { EntryPoint } from '../../src/workflow/model';

const grammarPath = path.join(process.cwd(), 'media', 'tree-sitter-c_sharp.wasm');

const csharp = (source: string, file = 'src/Views/MainWindow.cs'): CSharpFile => parseCSharpFile(file, source);
const xaml = (source: string, file = 'src/Views/MainWindow.xaml'): XamlFile => parseXamlFile(file, source);

const summary = (entry: EntryPoint) => ({
  type: entry.type,
  method: entry.method,
  file: entry.file,
  kind: entry.kind,
  evidence: entry.evidence,
  label: entry.label,
});

describe('discoverEntryPoints: XAML handlers and commands', () => {
  beforeAll(async () => {
    await initCSharpGrammar(grammarPath);
  });

  const windowSource = `namespace Sample.Views
{
  public class MainWindow
  {
    public void OnSave() { }
  }
}`;

  const page = `<Window x:Class="Sample.Views.MainWindow">
  <Button Content="Save" Click="OnSave" />
  <Button Content="Cancel" Click="OnMissing" />
  <Button Command="{Binding SaveCommand}" />
  <Button Command="{x:Bind ViewModel.ReloadCommand}" />
</Window>`;

  it('yields a UI event entry point for a handler the code-behind declares', () => {
    const entries = discoverEntryPoints([csharp(windowSource)], [xaml(page)]).map(summary);

    expect(entries).toContainEqual({
      type: 'Sample.Views.MainWindow',
      method: 'OnSave',
      file: 'src/Views/MainWindow.cs',
      kind: 'UI event',
      evidence: 'xaml-handler',
      label: 'OnSave',
    });
  });

  it('yields a Command entry point for each binding whose path ends in Command', () => {
    const entries = discoverEntryPoints([csharp(windowSource)], [xaml(page)]).map(summary);

    expect(entries).toContainEqual({
      type: 'Sample.Views.MainWindow',
      method: 'SaveCommand',
      file: 'src/Views/MainWindow.xaml',
      kind: 'Command',
      evidence: 'xaml-command',
      label: 'SaveCommand',
    });
    expect(entries).toContainEqual({
      type: 'Sample.Views.MainWindow',
      method: 'ReloadCommand',
      file: 'src/Views/MainWindow.xaml',
      kind: 'Command',
      evidence: 'xaml-command',
      label: 'ReloadCommand',
    });
  });

  it('skips a handler name that names no code-behind method', () => {
    const entries = discoverEntryPoints([csharp(windowSource)], [xaml(page)]);

    expect(entries.some((entry) => entry.method === 'OnMissing')).toBe(false);
    expect(entries.filter((entry) => entry.evidence === 'xaml-handler')).toHaveLength(1);
  });

  it('invents nothing when the code-behind type does not exist', () => {
    const orphan = `<Window x:Class="Sample.Views.Ghost">
  <Button Click="OnTap" />
</Window>`;

    expect(discoverEntryPoints([csharp(windowSource)], [xaml(orphan)])).toEqual([]);
  });

  it('lists one workflow when a handler is attached to several controls', () => {
    const many = `<Window x:Class="Sample.Views.MainWindow">
  <Button Click="OnSave" />
  <Button Click="OnSave" />
  <Button Click="OnSave" />
</Window>`;

    const entries = discoverEntryPoints([csharp(windowSource)], [xaml(many)]);
    expect(entries.filter((entry) => entry.method === 'OnSave')).toHaveLength(1);
  });

  it('does not read a property path ending in Command as a command of its own', () => {
    const shell = `<Window x:Class="Sample.Views.MainWindow">
  <Button Command="{x:Bind ShellActionBar.Save.Command, Mode=OneWay}" />
</Window>`;

    const entries = discoverEntryPoints([csharp(windowSource)], [xaml(shell)]);
    expect(entries.some((entry) => entry.method === 'Command')).toBe(false);
  });

  it('does not attribute a template binding to the page that declares the template', () => {
    const templated = `<Window x:Class="Sample.Views.MainWindow"
    xmlns:models="using:Sample.Models">
  <ListView>
    <ListView.ItemTemplate>
      <DataTemplate x:DataType="models:Row">
        <Button Command="{x:Bind ActionCommand}" />
      </DataTemplate>
    </ListView.ItemTemplate>
  </ListView>
</Window>`;

    const entries = discoverEntryPoints([csharp(windowSource)], [xaml(templated)]);
    expect(entries.some((entry) => entry.method === 'ActionCommand')).toBe(false);
  });
});

describe('discoverEntryPoints: handlers attached by code', () => {
  beforeAll(async () => {
    await initCSharpGrammar(grammarPath);
  });

  const wired = `namespace Sample.Views
{
  public class Panel
  {
    private readonly Timer _timer;

    public Panel()
    {
      _timer.Tick += OnTick;
    }

    private void OnTick(object? sender, EventArgs e) { }
  }
}`;

  it('yields a UI event entry point for a += handler the corpus declares', () => {
    const file = parseCSharpFile('src/Views/Panel.cs', wired, undefined, { collectMethodCalls: true });
    const entries = discoverEntryPoints([file], []).map(summary);

    expect(entries).toContainEqual({
      type: 'Sample.Views.Panel',
      method: 'OnTick',
      file: 'src/Views/Panel.cs',
      kind: 'UI event',
      evidence: 'code-subscription',
      label: 'OnTick',
    });
  });

  it('invents nothing for a += whose handler is not a workspace method', () => {
    const external = wired.replace('OnTick;', 'Framework.OnTick;');
    const file = parseCSharpFile('src/Views/Panel.cs', external, undefined, { collectMethodCalls: true });

    expect(discoverEntryPoints([file], [])).toEqual([]);
  });
});

describe('discoverEntryPoints: lifecycle, app constructor and background', () => {
  beforeAll(async () => {
    await initCSharpGrammar(grammarPath);
  });

  const appSource = `namespace Sample
{
  public class App : Application
  {
    public App() { }

    protected override void OnLaunched() { }
  }

  public class Worker : IHostedService
  {
    public Task StartAsync(CancellationToken token) { }
  }
}`;

  it('finds a lifecycle override by name', () => {
    const entries = discoverEntryPoints([csharp(appSource, 'App.xaml.cs')], []).map(summary);

    expect(entries).toContainEqual({
      type: 'Sample.App',
      method: 'OnLaunched',
      file: 'App.xaml.cs',
      kind: 'Lifecycle',
      evidence: 'lifecycle-override',
      label: 'Sample.App.OnLaunched',
    });
  });

  it('finds the application constructor', () => {
    const entries = discoverEntryPoints([csharp(appSource, 'App.xaml.cs')], []).map(summary);

    expect(entries).toContainEqual({
      type: 'Sample.App',
      method: 'ctor',
      file: 'App.xaml.cs',
      kind: 'Lifecycle',
      evidence: 'app-constructor',
      label: 'Sample.App.ctor',
    });
  });

  it('finds a hosted service at its StartAsync method', () => {
    const entries = discoverEntryPoints([csharp(appSource, 'App.xaml.cs')], []).map(summary);

    expect(entries).toContainEqual({
      type: 'Sample.Worker',
      method: 'StartAsync',
      file: 'App.xaml.cs',
      kind: 'Background',
      evidence: 'hosted-service',
      label: 'Sample.Worker.StartAsync',
    });
  });
});

describe('discoverEntryPoints: the profile’s entry types', () => {
  beforeAll(async () => {
    await initCSharpGrammar(grammarPath);
  });

  const bootstrapSource = `namespace Sample.Startup
{
  public class Bootstrapper
  {
    public Bootstrapper() { }

    public void Run() { }
  }

  public class Helper
  {
    public Helper() { }
  }
}`;

  it('starts a sequence at the constructor of each type the profile names', () => {
    const entries = discoverEntryPoints([csharp(bootstrapSource, 'Startup/Bootstrapper.cs')], [], ['Bootstrapper'])
      .map(summary);

    expect(entries).toContainEqual({
      type: 'Sample.Startup.Bootstrapper',
      method: 'ctor',
      file: 'Startup/Bootstrapper.cs',
      kind: 'Lifecycle',
      evidence: 'app-constructor',
      label: 'Sample.Startup.Bootstrapper.ctor',
    });
  });

  it('matches a fully qualified name as well as a simple one', () => {
    const entries = discoverEntryPoints([csharp(bootstrapSource, 'Startup/Bootstrapper.cs')], [], ['Sample.Startup.Bootstrapper']);

    expect(entries.map((entry) => entry.type)).toContain('Sample.Startup.Bootstrapper');
  });

  it('leaves a type the profile does not name alone', () => {
    const entries = discoverEntryPoints([csharp(bootstrapSource, 'Startup/Bootstrapper.cs')], [], ['Bootstrapper']);

    expect(entries.some((entry) => entry.type === 'Sample.Startup.Helper')).toBe(false);
  });

  it('changes nothing when no entry types are supplied', () => {
    const entries = discoverEntryPoints([csharp(bootstrapSource, 'Startup/Bootstrapper.cs')], []);

    expect(entries).toEqual([]);
  });
});
