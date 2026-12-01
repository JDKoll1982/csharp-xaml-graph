import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as path from 'node:path';
import { initCSharpGrammar, parseCSharpFile } from '../../src/graph/csharp/parser';
import { parseXamlFile } from '../../src/graph/xaml/parser';
import { discoverEntryPoints } from '../../src/workflow/entrypoints';
import { buildTree } from '../../src/workflow/tree';
import type { WorkflowTree } from '../../src/workflow/model';
import { WorkflowPanel, type WorkflowHost } from '../../src/webview/workflowPanel';
import { makeContext, resetVscodeState, state, Uri } from '../support/vscode';

function host(overrides: Partial<WorkflowHost> = {}): WorkflowHost {
  return {
    state: vi.fn(async () => ({ type: 'state', tree: [], folder: 'work', builtAt: 1 })),
    openSequence: vi.fn(async (id: string) => ({ type: 'sequence', id })),
    refresh: vi.fn(async () => ({ type: 'state', tree: [], folder: 'work', builtAt: 1 })),
    exportReport: vi.fn(async () => undefined),
    repoRisks: vi.fn(async () => ({ type: 'repoRisks', riskSpots: [], filesScanned: 0, truncated: false })),
    ...overrides,
  };
}

function open(withHost: WorkflowHost = host()): WorkflowPanel {
  return WorkflowPanel.show(makeContext('/ext') as never, withHost);
}

beforeEach(() => {
  for (const panel of [...state.panels]) {
    panel.dispose();
  }
  resetVscodeState();
  state.folders = [{ uri: Uri.file('/work'), name: 'work', index: 0 }];
});

describe('WorkflowPanel.show', () => {
  it('creates one script-enabled panel rooted at the extension output', () => {
    open();
    const created = state.panels[0];
    expect(created.viewType).toBe('csharpXamlGraphWorkflow');
    expect(created.title).toBe('Logic Workflows');
    expect(created.options).toMatchObject({ enableScripts: true, retainContextWhenHidden: true });
    expect(created.webview.html).toContain('<div id="cy"></div>');
  });

  it('reuses and reveals the open panel rather than creating a second one', () => {
    const first = open();
    const second = WorkflowPanel.show(makeContext('/ext') as never, host());
    expect(second).toBe(first);
    expect(state.panels).toHaveLength(1);
    expect(state.panels[0].revealed).toBe(1);
  });

  it('forgets the panel when it is disposed', () => {
    open();
    state.panels[0].dispose();
    expect(WorkflowPanel.instance()).toBeUndefined();
  });
});

describe('WorkflowPanel messages', () => {
  it('pushes the state when the page announces it is ready', async () => {
    const withHost = host();
    open(withHost);
    await state.panels[0].send({ type: 'ready' });

    expect(withHost.state).toHaveBeenCalledTimes(1);
    expect(state.panels[0].posted).toEqual([{ type: 'state', tree: [], folder: 'work', builtAt: 1 }]);
  });

  it('opens the chosen sequence and posts what the host returned', async () => {
    const withHost = host();
    open(withHost);
    await state.panels[0].send({ type: 'ready' });
    await state.panels[0].send({ type: 'select', id: 'seq-1' });

    expect(withHost.openSequence).toHaveBeenCalledWith('seq-1');
    expect(state.panels[0].posted.at(-1)).toEqual({ type: 'sequence', id: 'seq-1' });
  });

  it('ignores a selection with no id', async () => {
    const withHost = host();
    open(withHost);
    await state.panels[0].send({ type: 'select' });
    expect(withHost.openSequence).not.toHaveBeenCalled();
    expect(state.panels[0].posted).toEqual([]);
  });

  it('asks the host to re-read the folder when the reader refreshes', async () => {
    const withHost = host();
    open(withHost);
    await state.panels[0].send({ type: 'ready' });
    await state.panels[0].send({ type: 'reanalyze' });

    expect(withHost.refresh).toHaveBeenCalledTimes(1);
  });

  it('reports a host failure to the page instead of leaving it blank', async () => {
    open(host({
      state: vi.fn(async () => {
        throw new Error('grammar missing');
      }),
    }));
    await state.panels[0].send({ type: 'ready' });

    expect(state.panels[0].posted.at(-1)).toEqual({ type: 'error', message: 'grammar missing' });
  });

  it('forwards an export with the sequence, report, format and the kinds on screen', async () => {
    const withHost = host();
    open(withHost);
    await state.panels[0].send({
      type: 'export',
      id: 'seq-1',
      report: 'decisions',
      format: 'markdown',
      kinds: ['plain', 'risk'],
    });

    expect(withHost.exportReport).toHaveBeenCalledWith({
      scope: 'sequence',
      id: 'seq-1',
      report: 'decisions',
      format: 'markdown',
      kinds: ['plain', 'risk'],
    });
  });

  it('forwards a repository-wide risk export without needing a sequence', async () => {
    const withHost = host();
    open(withHost);
    await state.panels[0].send({ type: 'export', scope: 'repo', report: 'risks', format: 'csv' });

    expect(withHost.exportReport).toHaveBeenCalledWith({
      scope: 'repo',
      report: 'risks',
      format: 'csv',
      kinds: [],
    });
  });

  it('posts every repository risk spot when the page asks for them', async () => {
    const repoRisks = {
      type: 'repoRisks',
      riskSpots: [{ ruleId: 'workflow.catch-all', file: 'Services/Other.cs', line: 4, detail: 'Catches everything.' }],
      filesScanned: 3,
      truncated: false,
    };
    const withHost = host({ repoRisks: vi.fn(async () => repoRisks) });
    open(withHost);
    await state.panels[0].send({ type: 'ready' });
    await state.panels[0].send({ type: 'repoRisks' });

    expect(withHost.repoRisks).toHaveBeenCalledTimes(1);
    expect(state.panels[0].posted.at(-1)).toEqual(repoRisks);
  });

  it('refuses an export with no sequence chosen, rather than exporting nothing', async () => {
    const withHost = host();
    open(withHost);
    await state.panels[0].send({ type: 'export', report: 'sequence', format: 'json', kinds: ['plain'] });

    expect(withHost.exportReport).not.toHaveBeenCalled();
    expect(state.messages.some((message) => message.message.includes('Choose a sequence'))).toBe(true);
  });

  it('falls back to the sequence report in JSON when the page sends neither', async () => {
    const withHost = host();
    open(withHost);
    await state.panels[0].send({ type: 'export', id: 'seq-9' });

    expect(withHost.exportReport).toHaveBeenCalledWith({
      scope: 'sequence',
      id: 'seq-9',
      report: 'sequence',
      format: 'json',
      kinds: [],
    });
  });

  it('ignores a message it does not know', async () => {
    const withHost = host();
    open(withHost);
    await state.panels[0].send({ type: 'something-else' });
    expect(withHost.state).not.toHaveBeenCalled();
  });

  it('posts nothing before the page is ready', async () => {
    const panel = open();
    await panel.post({ type: 'state' });
    expect(state.panels[0].posted).toEqual([]);
  });
});

describe('WorkflowPanel host: a tree a reader can trust', () => {
  beforeAll(async () => {
    await initCSharpGrammar(path.join(process.cwd(), 'media', 'tree-sitter-c_sharp.wasm'));
  });

  it('posts a state message whose tree counts match the sequences beneath', async () => {
    const csharp = parseCSharpFile('src/Views/MainWindow.cs', `namespace N.Views
{
  public class MainWindow
  {
    public void OnSave() { }
    public void OnCancel() { }
  }
}`);
    const page = parseXamlFile('src/Views/MainWindow.xaml', `<Window x:Class="N.Views.MainWindow">
  <Button Click="OnSave" />
  <Button Click="OnCancel" />
  <Button Command="{Binding SaveCommand}" />
</Window>`);

    const tree = buildTree(
      discoverEntryPoints([csharp], [page]),
      ['src/Views/MainWindow.cs', 'src/Views/MainWindow.xaml'],
    );

    const withHost = host({
      state: vi.fn(async () => ({ type: 'state', tree, folder: 'work', builtAt: 123 })),
    });
    open(withHost);
    await state.panels[0].send({ type: 'ready' });

    const posted = state.panels[0].posted[0] as { type: string; tree: WorkflowTree; folder: string };
    expect(posted.type).toBe('state');
    expect(posted.folder).toBe('work');

    const views = posted.tree.find((folder) => folder.folder === 'src/Views');
    expect(views).toBeDefined();
    expect(views?.kinds.map((kind) => kind.kind)).toEqual(['Command', 'UI event']);

    const sum = views!.kinds.reduce((total, kind) => total + kind.count, 0);
    expect(views!.total).toBe(sum);
    expect(views!.total).toBe(3);
    for (const kind of views!.kinds) {
      expect(kind.count).toBe(kind.sequences.length);
    }
  });
});

describe('WorkflowPanel: what the page says about the analysis', () => {
  it('carries the analysed folder and when it was built', async () => {
    open(host());
    await state.panels[0].send({ type: 'ready' });

    const posted = state.panels[0].posted[0] as Record<string, unknown>;
    expect(posted.type).toBe('state');
    expect(posted.folder).toBe('work');
    expect(typeof posted.builtAt).toBe('number');
  });

  it('asks for a re-read when the reader refreshes, and posts the new state', async () => {
    const withHost = host({
      refresh: vi.fn(async () => ({ type: 'state', tree: [], folder: 'work', builtAt: 42 })),
    });
    open(withHost);
    await state.panels[0].send({ type: 'ready' });
    await state.panels[0].send({ type: 'reanalyze' });

    expect(withHost.refresh).toHaveBeenCalledTimes(1);
    expect(state.panels[0].posted.at(-1)).toMatchObject({ type: 'state', builtAt: 42 });
  });
});

describe('WorkflowPanel: opening source', () => {
  it('opens the file a step names at its line', async () => {
    open(host());
    await state.panels[0].send({ type: 'ready' });
    await state.panels[0].send({ type: 'reveal', file: 'Services/Store.cs', line: 12 });

    expect(state.shownDocuments).toHaveLength(1);
    expect(state.shownDocuments[0].path).toBe('/work/Services/Store.cs');
  });

  it('reports a file it cannot open instead of failing silently', async () => {
    open(host());
    await state.panels[0].send({ type: 'ready' });
    state.openDocumentError = new Error('gone');
    await state.panels[0].send({ type: 'reveal', file: 'Services/Missing.cs', line: 1 });

    expect(state.messages.some((message) => message.message.includes('Could not open'))).toBe(true);
  });

  it('does nothing when there is no file to open', async () => {
    open(host());
    await state.panels[0].send({ type: 'ready' });
    await state.panels[0].send({ type: 'reveal' });
    expect(state.shownDocuments).toEqual([]);
  });
});
