import { describe, expect, it } from 'vitest';
import { buildTree, sequenceId } from '../../src/workflow/tree';
import type { EntryPoint } from '../../src/workflow/model';

const entry = (partial: Partial<EntryPoint> & { type: string; method: string }): EntryPoint => ({
  file: 'src/App/App.cs',
  line: 10,
  kind: 'Lifecycle',
  evidence: 'lifecycle-override',
  label: `${partial.type}.${partial.method}`,
  ...partial,
});

describe('buildTree: grouping and counts', () => {
  it('groups folder then start kind then sequence, with counts on every branch', () => {
    const tree = buildTree(
      [
        entry({ type: 'N.Views.MainWindow', method: 'OnSave', file: 'src/Views/MainWindow.cs', kind: 'UI event', evidence: 'xaml-handler', label: 'OnSave' }),
        entry({ type: 'N.Views.MainWindow', method: 'SaveCommand', file: 'src/Views/MainWindow.xaml', kind: 'Command', evidence: 'xaml-command', label: 'SaveCommand' }),
        entry({ type: 'N.Views.MainWindow', method: 'ReloadCommand', file: 'src/Views/MainWindow.xaml', kind: 'Command', evidence: 'xaml-command', label: 'ReloadCommand' }),
        entry({ type: 'N.App', method: 'OnLaunched', file: 'src/App/App.cs', kind: 'Lifecycle', evidence: 'lifecycle-override', label: 'N.App.OnLaunched' }),
      ],
      [],
    );

    expect(tree.map((folder) => folder.folder)).toEqual(['src/App', 'src/Views']);

    const views = tree[1];
    expect(views.total).toBe(3);
    expect(views.kinds.map((kind) => kind.kind)).toEqual(['Command', 'UI event']);

    const commands = views.kinds[0];
    expect(commands.count).toBe(2);
    expect(commands.sequences).toHaveLength(2);
    expect(commands.sequences.map((sequence) => sequence.entry.label)).toEqual(['ReloadCommand', 'SaveCommand']);

    const events = views.kinds[1];
    expect(events.count).toBe(1);
    expect(events.sequences.map((sequence) => sequence.entry.label)).toEqual(['OnSave']);

    const app = tree[0];
    expect(app.total).toBe(1);
    expect(app.kinds.map((kind) => kind.kind)).toEqual(['Lifecycle']);
  });

  it('keeps a count equal to the sequences beneath on every branch', () => {
    const tree = buildTree(
      [
        entry({ type: 'A', method: 'One', file: 'src/F/A.cs', kind: 'Command', evidence: 'xaml-command', label: 'One' }),
        entry({ type: 'A', method: 'Two', file: 'src/F/A.cs', kind: 'Command', evidence: 'xaml-command', label: 'Two' }),
        entry({ type: 'A', method: 'OnActivated', file: 'src/F/A.cs', kind: 'Lifecycle', evidence: 'lifecycle-override', label: 'A.OnActivated' }),
      ],
      [],
    );

    for (const folder of tree) {
      const sum = folder.kinds.reduce((total, kind) => total + kind.count, 0);
      expect(folder.total).toBe(sum);
      for (const kind of folder.kinds) {
        expect(kind.count).toBe(kind.sequences.length);
      }
    }
  });

  it('omits a folder with no entry point and never shows an empty UI event group', () => {
    const tree = buildTree(
      [
        entry({ type: 'N.App', method: 'OnLaunched', file: 'src/App/App.cs', kind: 'Lifecycle', evidence: 'lifecycle-override', label: 'N.App.OnLaunched' }),
      ],
      ['src/App/App.cs', 'src/Other/Unused.cs'],
    );

    expect(tree.map((folder) => folder.folder)).toEqual(['src/App']);
    expect(tree[0].kinds.map((kind) => kind.kind)).toEqual(['Lifecycle']);
  });

  it('orders kinds Command, UI event, Lifecycle, Background', () => {
    const tree = buildTree(
      [
        entry({ type: 'S', method: 'Start', file: 'src/S/S.cs', kind: 'Background', evidence: 'hosted-service', label: 'S.Start' }),
        entry({ type: 'S', method: 'OnLaunched', file: 'src/S/S.cs', kind: 'Lifecycle', evidence: 'lifecycle-override', label: 'S.OnLaunched' }),
        entry({ type: 'S', method: 'OnTap', file: 'src/S/S.cs', kind: 'UI event', evidence: 'xaml-handler', label: 'OnTap' }),
        entry({ type: 'S', method: 'Run', file: 'src/S/S.cs', kind: 'Command', evidence: 'xaml-command', label: 'Run' }),
      ],
      [],
    );

    expect(tree[0].kinds.map((kind) => kind.kind)).toEqual(['Command', 'UI event', 'Lifecycle', 'Background']);
  });

  it('names a top-level file (root)', () => {
    const tree = buildTree(
      [entry({ type: 'Top', method: 'Main', file: 'Top.cs', kind: 'Lifecycle', evidence: 'lifecycle-override', label: 'Top.Main' })],
      [],
    );

    expect(tree[0].folder).toBe('(root)');
  });

  it('builds a stable sequence id as <file>#<type>.<method>', () => {
    const tree = buildTree(
      [entry({ type: 'N.App', method: 'OnLaunched', file: 'src/App/App.cs' })],
      [],
    );

    expect(tree[0].kinds[0].sequences[0].id).toBe('src/App/App.cs#N.App.OnLaunched');
    expect(sequenceId('a.cs', 'T', 'M')).toBe('a.cs#T.M');
  });
});

describe('buildTree: one sequence per method', () => {
  it('lists a method once when it is both a lifecycle override and a XAML handler', () => {
    const entry = (kind: 'Lifecycle' | 'UI event') => ({
      type: 'App.MainPage',
      method: 'OnLoaded',
      file: 'Views/MainPage.xaml.cs',
      line: 5,
      kind,
      evidence: kind === 'Lifecycle' ? 'lifecycle-override' as const : 'xaml-handler' as const,
      label: 'OnLoaded',
    });

    const tree = buildTree([entry('Lifecycle'), entry('UI event')], []);

    expect(tree).toHaveLength(1);
    expect(tree[0].total).toBe(1);
  });
});
