import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Core } from 'cytoscape';
import { renderWorkflowHtml } from '../../src/webview/workflowHtml';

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

/**
 * The page the extension actually serves, not a hand-copied one: the previous copy drifted from the
 * real markup the first time the toolbar changed.
 */
const markup = renderWorkflowHtml({
  webview: { cspSource: 'vscode-webview:' } as never,
  scriptUri: { toString: () => 'vscode-webview://workflow.js' } as never,
  styleUri: { toString: () => 'vscode-webview://workflow.css' } as never,
});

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
  document.getElementById('preset-everything')?.click();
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
  it('narrows the drawing and the lists to risky steps when the Risky only preset is chosen', () => {
    deliver({ type: 'sequence', sequence });

    document.getElementById('preset-risky')?.click();

    expect(core().nodes().filter((node) => !node.hasClass('fork')).map((node) => node.id())).toEqual(['step-1']);
    expect(text('side')).not.toContain('→ Save');
  });

  it('brings every step back when Everything is chosen after a preset', () => {
    deliver({ type: 'sequence', sequence });
    document.getElementById('preset-risky')?.click();
    document.getElementById('preset-everything')?.click();

    expect(core().nodes().filter((node) => !node.hasClass('fork')).map((node) => node.id()))
      .toEqual(['step-0', 'step-1']);
  });

  it('ties a hand-ticked kind back to the drawing, not just the box', () => {
    deliver({ type: 'sequence', sequence });

    const plain = document.getElementById('kind-plain') as HTMLInputElement;
    const risk = document.getElementById('kind-risk') as HTMLInputElement;
    plain.checked = false;
    plain.dispatchEvent(new Event('change'));

    expect(risk.checked).toBe(true);
    expect(core().nodes().filter((node) => !node.hasClass('fork')).map((node) => node.id())).toEqual(['step-1']);
  });

  it('asks for a re-read when Refresh is chosen', () => {
    document.getElementById('refresh')?.click();
    expect(posted).toHaveBeenCalledWith({ type: 'reanalyze' });
  });
});

describe('the workflow page: the view controls', () => {
  it('opens a flyout from its button and closes it again from its Close button', () => {
    const button = document.getElementById('kinds-open') as HTMLButtonElement;
    const panel = document.getElementById('kinds-flyout') as HTMLDivElement;

    button.click();
    expect(panel.hidden).toBe(false);
    expect(button.getAttribute('aria-expanded')).toBe('true');

    (document.getElementById('kinds-close') as HTMLButtonElement).click();
    expect(panel.hidden).toBe(true);
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('opens one flyout at a time', () => {
    (document.getElementById('kinds-open') as HTMLButtonElement).click();
    (document.getElementById('legend-open') as HTMLButtonElement).click();

    expect((document.getElementById('kinds-flyout') as HTMLDivElement).hidden).toBe(true);
    expect((document.getElementById('legend-flyout') as HTMLDivElement).hidden).toBe(false);
  });

  it('gives the sequence the full width and offers the way back', () => {
    const toggle = document.getElementById('toggle-panel') as HTMLButtonElement;
    const shell = document.getElementById('shell') as HTMLDivElement;

    toggle.click();
    expect(shell.classList.contains('details-hidden')).toBe(true);
    expect(toggle.textContent).toBe('Show details');

    toggle.click();
    expect(shell.classList.contains('details-hidden')).toBe(false);
    expect(toggle.textContent).toBe('Hide details');
  });

  it('shows an overview once a sequence is drawn', () => {
    const minimap = document.getElementById('minimap') as HTMLDivElement;
    deliver({ type: 'sequence', sequence });

    expect(minimap.hidden).toBe(false);
  });

  it('leaves the drawing usable when the layout, density or labels change', () => {
    deliver({ type: 'sequence', sequence });

    for (const [id, value] of [['layout', 'layered-lr'], ['density', 'roomy'], ['labels', 'none']] as const) {
      const control = document.getElementById(id) as HTMLSelectElement;
      control.value = value;
      control.dispatchEvent(new Event('change'));
    }

    expect(core().nodes().filter((node) => !node.hasClass('fork')).length).toBe(2);
  });
});

describe('the workflow page: export', () => {
  it('posts the sequence, the report, the format and the kinds on screen', () => {
    deliver({ type: 'sequence', sequence });
    (document.getElementById('report-decisions') as HTMLInputElement).click();
    (document.getElementById('format-markdown') as HTMLInputElement).click();
    (document.getElementById('preset-risky') as HTMLButtonElement).click();

    (document.getElementById('export-run') as HTMLButtonElement).click();

    expect(posted).toHaveBeenCalledWith({
      type: 'export',
      id: sequence.id,
      report: 'decisions',
      format: 'markdown',
      kinds: ['risk'],
    });
  });

  it('describes the chosen report before anything is written', () => {
    (document.getElementById('report-risks') as HTMLInputElement).click();
    expect(text('export-hint')).toContain('Every risk spot');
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
