import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Core } from 'cytoscape';

/**
 * The page builds its cytoscape core inside a module that runs on import, so every core is captured
 * the way `main.test.ts` captures the graph panel's.
 */
const captured = vi.hoisted(() => ({ cores: [] as unknown[] }));

vi.mock('cytoscape', async (importOriginal) => {
  const actual = await importOriginal<typeof import('cytoscape')>() as unknown as {
    default: typeof import('cytoscape');
  };
  const real = actual.default;
  const wrapper = ((options: never) => {
    const core = real(options);
    captured.cores.push(core);
    return core;
  }) as unknown as typeof real;
  Object.assign(wrapper, real);
  return { ...actual, default: wrapper };
});

const posted = vi.fn();

const markup = `
<div id="shell">
  <div id="toolbar">
    <label><input id="risky-only" type="checkbox" />Risky only</label>
    <button id="refresh" type="button">Refresh</button>
  </div>
  <div id="main">
    <div id="tree"></div>
    <div id="canvas"><div id="cy"></div></div>
    <div id="side"></div>
  </div>
  <div id="status"></div>
  <div id="banner" hidden></div>
</div>`;

interface StateMessage {
  type: string;
  tree?: unknown;
  folder?: string;
  builtAt?: number;
  sequence?: unknown;
}

const deliver = (message: StateMessage) => {
  window.dispatchEvent(new MessageEvent('message', { data: message }));
};

const state = {
  type: 'state',
  folder: 'MTM_Waitlist',
  builtAt: Date.UTC(2026, 10, 30, 12, 0, 0),
  tree: [
    {
      folder: 'Views',
      total: 2,
      kinds: [{
        kind: 'UI event',
        count: 2,
        sequences: [
          { id: 'Views/MainPage.xaml.cs#App.MainPage.OnSave', entry: { label: 'OnSave' }, folder: 'Views', startKind: 'UI event', stepCount: 0 },
          { id: 'Views/MainPage.xaml.cs#App.MainPage.OnCancel', entry: { label: 'OnCancel' }, folder: 'Views', startKind: 'UI event', stepCount: 0 },
        ],
      }],
    },
  ],
};

const sequence = {
  id: 'Views/MainPage.xaml.cs#App.MainPage.OnSave',
  entry: { type: 'App.MainPage', method: 'OnSave', file: 'Views/MainPage.xaml.cs', line: 5, kind: 'UI event', evidence: 'xaml-handler', label: 'OnSave' },
  steps: [
    { id: 'step-0', label: 'Save', type: 'step', method: 'Save', file: 'Services/Store.cs', line: 6, boundary: false, unresolved: false, repeats: false, callerCount: 1, riskIds: [] },
    { id: 'step-1', label: 'Notify', type: 'step', method: 'Notify', file: 'Services/Store.cs', line: 9, boundary: false, unresolved: false, repeats: false, callerCount: 1, riskIds: ['workflow.catch-all'] },
  ],
  forks: [{
    id: 'fork-0',
    guard: 'flag',
    file: 'Services/Store.cs',
    line: 7,
    arms: [
      { id: 'arm-0', label: 'flag', targetStepId: 'step-0', rejoins: true },
      { id: 'arm-1', label: 'else', targetStepId: 'step-1', rejoins: true },
    ],
  }],
  truncated: true,
  truncatedAt: 'Notify',
  riskSpots: [{
    ruleId: 'workflow.catch-all',
    stepId: 'step-1',
    file: 'Services/Store.cs',
    line: 11,
    detail: 'This catch names no exception type, so it catches everything.',
  }],
};

const core = () => captured.cores.at(-1) as unknown as Core;
const text = (id: string) => document.getElementById(id)?.textContent ?? '';

let readyAtImport = false;

beforeAll(async () => {
  (globalThis as unknown as { acquireVsCodeApi: () => unknown }).acquireVsCodeApi = () => ({ postMessage: posted });
  document.body.innerHTML = markup;
  await import('../../src/webview/client/workflow');
  readyAtImport = posted.mock.calls.some((call) => (call[0] as { type?: string }).type === 'ready');
});

beforeEach(() => {
  posted.mockClear();
  // The page keeps the filter in module state, so reset it through the control it listens to.
  const box = document.getElementById('risky-only') as HTMLInputElement;
  box.checked = false;
  box.dispatchEvent(new Event('change'));
  posted.mockClear();
});

describe('the workflow page: the tree', () => {
  it('announces itself so the host can send the tree', () => {
    expect(readyAtImport).toBe(true);
  });

  it('lists folders, start kinds and sequences with a count on every branch', () => {
    deliver(state);

    expect(text('tree')).toContain('Views');
    expect(text('tree')).toContain('UI event');
    expect(text('tree')).toContain('OnSave');
    expect(document.querySelectorAll('#tree .tree-count')).toHaveLength(2);
  });

  it('asks for a sequence when one is chosen', () => {
    deliver(state);
    const row = [...document.querySelectorAll<HTMLElement>('#tree .tree-sequence')]
      .find((element) => element.textContent?.includes('OnCancel'));

    row?.click();

    expect(posted).toHaveBeenCalledWith({ type: 'select', id: 'Views/MainPage.xaml.cs#App.MainPage.OnCancel' });
  });

  it('says which folder was analysed and when', () => {
    deliver(state);
    expect(text('status')).toContain('MTM_Waitlist');
  });
});

describe('the workflow page: the drawing', () => {
  it('draws a node per step and a labelled edge per arm, and marks the boundary of nothing it should not', () => {
    deliver({ type: 'sequence', sequence });

    expect(core().nodes().length).toBe(3);
    const armLabels = core().edges('.arm').map((edge) => edge.data('label'));
    expect(armLabels).toEqual(['flag', 'else']);
  });

  it('says on screen where a truncated sequence stopped', () => {
    deliver({ type: 'sequence', sequence });
    expect(text('banner')).toContain('Notify');
    expect(document.getElementById('banner')?.hidden).toBe(false);
  });

  it('lists the decision point with what each arm leads to', () => {
    deliver({ type: 'sequence', sequence });
    expect(text('side')).toContain('flag');
    expect(text('side')).toContain('→ Save');
  });

  it('selects the fork a decision row names', () => {
    deliver({ type: 'sequence', sequence });
    document.querySelector<HTMLButtonElement>('#side button.decision')?.click();

    expect(core().$(':selected').map((element) => element.id())).toContain('fork-0');
  });

  it('lists the risk spot with its rule and explanation', () => {
    deliver({ type: 'sequence', sequence });
    expect(text('side')).toContain('workflow.catch-all');
    expect(text('side')).toContain('catches everything');
  });

  it('opens the source at a step when the step is tapped', () => {
    deliver({ type: 'sequence', sequence });
    core().getElementById('step-0').emit('tap');

    expect(posted).toHaveBeenCalledWith({ type: 'reveal', file: 'Services/Store.cs', line: 6 });
  });
});

describe('the workflow page: the filter and refresh', () => {
  it('narrows the drawing and the lists to risky steps when Risky only is on', () => {
    deliver({ type: 'sequence', sequence });

    const box = document.getElementById('risky-only') as HTMLInputElement;
    box.checked = true;
    box.dispatchEvent(new Event('change'));

    expect(core().nodes().filter((node) => !node.hasClass('fork')).map((node) => node.id())).toEqual(['step-1']);
    expect(text('side')).not.toContain('→ Save');
  });

  it('asks for a re-read when Refresh is chosen', () => {
    document.getElementById('refresh')?.click();
    expect(posted).toHaveBeenCalledWith({ type: 'reanalyze' });
  });
});

describe('the workflow page: failures and empty states', () => {
  it('says what failed instead of leaving the page blank', () => {
    deliver({ type: 'error', message: 'grammar missing' } as StateMessage);
    expect(text('status')).toContain('grammar missing');
  });

  it('ignores a message it does not know', () => {
    expect(() => deliver({ type: 'something-else' })).not.toThrow();
  });

  it('says when a sequence has no risk spots', () => {
    deliver({ type: 'sequence', sequence: { ...sequence, riskSpots: [], truncated: false } });
    expect(text('side')).toContain('No risk spots');
    expect(document.getElementById('banner')?.hidden).toBe(true);
  });

  it('collapses and expands a folder when its row is chosen', () => {
    deliver(state);
    const folder = document.querySelector<HTMLElement>('#tree .tree-folder');
    const children = folder?.nextElementSibling as HTMLElement | null;

    folder?.click();
    expect(children?.hidden).toBe(true);
    folder?.click();
    expect(children?.hidden).toBe(false);
  });
});

describe('the workflow page: an event handler expands in place', () => {
  const withOn = {
    ...sequence,
    steps: [
      { id: 'step-0', label: '_button.Click → OnClick', type: 'on', method: 'OnClick', file: 'Views/MainPage.xaml.cs', line: 9, boundary: false, unresolved: false, repeats: false, callerCount: 1, riskIds: [],
        children: [{ id: 'step-0-0', label: 'Save', type: 'step', method: 'Save', file: 'Services/Store.cs', line: 6, boundary: true, unresolved: false, repeats: false, callerCount: 1, riskIds: [] }] },
    ],
    forks: [],
    riskSpots: [],
    truncated: false,
  };

  it('draws the handler only once its step is chosen, and folds it away again', () => {
    deliver({ type: 'sequence', sequence: withOn });
    expect(core().nodes().filter((node) => !node.hasClass('fork')).length).toBe(1);

    core().getElementById('step-0').emit('tap');
    expect(core().nodes().filter((node) => !node.hasClass('fork')).length).toBe(2);

    core().getElementById('step-0').emit('tap');
    expect(core().nodes().filter((node) => !node.hasClass('fork')).length).toBe(1);
  });

  it('opens the source for a plain step instead of expanding it', () => {
    deliver({ type: 'sequence', sequence: withOn });
    core().getElementById('step-0').emit('tap');
    posted.mockClear();
    core().getElementById('step-0-0').emit('tap');

    expect(posted).toHaveBeenCalledWith({ type: 'reveal', file: 'Services/Store.cs', line: 6 });
  });
});
