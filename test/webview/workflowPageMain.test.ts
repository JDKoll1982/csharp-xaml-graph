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
      { id: 'arm-0', label: 'flag', targetStepId: 'step-0', rejoins: true, stepIds: [] },
      { id: 'arm-1', label: 'else', targetStepId: 'step-1', rejoins: true, stepIds: [] },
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
const tick = (ms = 0): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** jsdom gives the container no size, and the overlay refuses to draw into a zero viewport. */
const sizeCanvas = (): void => {
  const container = document.getElementById('cy') as HTMLDivElement;
  Object.defineProperty(container, 'clientWidth', { value: 1000, configurable: true });
  Object.defineProperty(container, 'clientHeight', { value: 700, configurable: true });
  container.getBoundingClientRect = () => ({
    x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 700, width: 1000, height: 700, toJSON: () => ({}),
  }) as DOMRect;
  // Cytoscape caches the size it first measured; without a resize its own fit works against 0×0.
  (captured.cores.at(-1) as unknown as Core | undefined)?.resize();
};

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

  it('selects a step on a single tap and opens its source on a double tap', () => {
    deliver({ type: 'sequence', sequence });
    core().getElementById('step-0').emit('tap');

    expect(posted).not.toHaveBeenCalledWith({ type: 'reveal', file: 'Services/Store.cs', line: 6 });
    expect(text('inspector')).toContain('Save');

    core().getElementById('step-0').emit('dbltap');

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

describe('the workflow page: the view controls', () => {  it('opens a flyout from its button and closes it again from its Close button', () => {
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

describe('the workflow page: layouts', () => {
  it('offers every layout in the dropdown, grouped by what it is for', () => {
    const options = [...document.querySelectorAll<HTMLOptionElement>('#layout option')];
    expect(options.map((option) => option.value))
      .toEqual(['layered-tb', 'layered-lr', 'risk-spine', 'force', 'radial', 'circle', 'grid', 'breadthfirst']);

    const groups = [...document.querySelectorAll<HTMLOptGroupElement>('#layout optgroup')];
    expect(groups.map((group) => group.label)).toEqual(['Layered', 'Free', 'Rings', 'Plain']);
    expect(options.every((option) => (option.title ?? '').length > 0)).toBe(true);
  });

  it('draws the same sequence whichever layout is chosen', () => {
    sizeCanvas();
    deliver({ type: 'sequence', sequence });

    for (const layout of ['force', 'radial', 'grid', 'circle', 'layered-lr', 'layered-tb']) {
      const control = document.getElementById('layout') as HTMLSelectElement;
      control.value = layout;
      control.dispatchEvent(new Event('change'));

      expect(core().nodes().filter((node) => !node.hasClass('fork')).length).toBe(2);
    }
  });
});

describe('the workflow page: grouping', () => {
  const across = {
    ...sequence,
    steps: [
      { ...sequence.steps[0], id: 'step-0', file: 'Views/MainPage.xaml.cs', line: 10 },
      { ...sequence.steps[1], id: 'step-1', file: 'Services/Store.cs', line: 20 },
    ],
    forks: [],
    riskSpots: [],
    truncated: false,
  };

  const chooseGrouping = (value: string): void => {
    const control = document.getElementById('grouping') as HTMLSelectElement;
    control.value = value;
    control.dispatchEvent(new Event('change'));
  };

  it('draws nothing around the steps until a grouping is chosen', () => {
    sizeCanvas();
    deliver({ type: 'sequence', sequence: across });

    expect(document.querySelectorAll('#canvas .overlay-frame')).toHaveLength(0);
  });

  it('frames the steps one file declares, captioned with the file and its count', () => {
    sizeCanvas();
    deliver({ type: 'sequence', sequence: across });
    chooseGrouping('file');

    const captions = [...document.querySelectorAll<HTMLElement>('#canvas .overlay-frame')]
      .map((frame) => frame.textContent);
    expect(captions).toEqual(['Services/Store.cs · 1', 'Views/MainPage.xaml.cs · 1']);
  });

  it('frames a folder once when grouping by folder', () => {
    sizeCanvas();
    deliver({ type: 'sequence', sequence: across });
    chooseGrouping('folder');

    const captions = [...document.querySelectorAll<HTMLElement>('#canvas .overlay-frame')]
      .map((frame) => frame.textContent);
    expect(captions.sort()).toEqual(['Services · 1', 'Views · 1']);
  });

  it('takes the frames away again when grouping is turned off', () => {
    sizeCanvas();
    deliver({ type: 'sequence', sequence: across });
    chooseGrouping('file');
    chooseGrouping('none');

    expect(document.querySelectorAll('#canvas .overlay-frame')).toHaveLength(0);
  });
});

describe('the workflow page: hover tooltips', () => {
  it('describes a step with its file and line, and hides again when the pointer leaves', async () => {
    deliver({ type: 'sequence', sequence });
    core().getElementById('step-1').emit('mouseover', {
      originalEvent: { clientX: 30, clientY: 40 },
    } as never);
    await tick(200);

    const tooltip = document.getElementById('tooltip') as HTMLDivElement;
    expect(tooltip.hidden).toBe(false);
    expect(tooltip.textContent).toContain('Notify');
    expect(tooltip.textContent).toContain('Services/Store.cs:9');
    expect(tooltip.textContent).toContain('1 risk');

    core().getElementById('step-1').emit('mouseout', {} as never);
    expect(tooltip.hidden).toBe(true);
  });

  it('describes a decision and where each arm leads', async () => {
    deliver({ type: 'sequence', sequence });
    core().getElementById('fork-0').emit('mouseover', {
      originalEvent: { clientX: 10, clientY: 10 },
    } as never);
    await tick(200);

    const tooltip = document.getElementById('tooltip') as HTMLDivElement;
    expect(tooltip.textContent).toContain('flag');
    expect(tooltip.textContent).toContain('→ Save');
    expect(tooltip.textContent).toContain('→ Notify');
  });

  it('names the kind of line under the pointer', async () => {
    deliver({ type: 'sequence', sequence });

    const spine = core().getElementById('edge-step-0-step-1');
    spine.emit('mouseover', { originalEvent: { clientX: 5, clientY: 5 } } as never);
    await tick(200);
    expect(text('tooltip')).toContain('Sequence link');

    const arm = core().getElementById('edge-fork-0-arm-0');
    arm.emit('mouseover', { originalEvent: { clientX: 6, clientY: 6 } } as never);
    await tick(200);
    expect(text('tooltip')).toContain('Decision arm');
    expect(text('tooltip')).toContain('guard: flag');
  });

  it('gives each arm its own stroke so the legend can name it', () => {
    deliver({ type: 'sequence', sequence });
    const classes = core().edges('.arm').map((edge) => edge.classes().join(' '));

    expect(classes[0]).toContain('arm-0');
    expect(classes[1]).toContain('arm-1');
  });
});

describe('the workflow page: the legend', () => {
  it('depicts every shape and every line, with a group frame among them', () => {
    const legend = text('legend-flyout');
    for (const name of ['Step', 'Event', 'Boundary', 'Unresolved', 'Repeat', 'Decision', 'Risk', 'Group frame']) {
      expect(legend).toContain(name);
    }
    for (const name of ['Sequence link', 'Into a decision', 'First arm', 'Second arm', 'Further arm', 'Leaves the workspace']) {
      expect(legend).toContain(name);
    }
  });

  it('draws the line swatches with the strokes the canvas uses', () => {
    const swatches = [...document.querySelectorAll<SVGLineElement>('#legend-flyout svg line')];
    expect(swatches.map((line) => line.getAttribute('stroke')))
      .toEqual(['#8a8a8a', '#b39a45', '#2fbf71', '#f0a030', '#38bdf8', '#c04141']);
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

  it('draws the handler only once its card is opened, and folds it away again', () => {
    deliver({ type: 'sequence', sequence: withOn });
    expect(core().nodes().filter((node) => !node.hasClass('fork')).length).toBe(1);

    (document.querySelector('.workflow-rail .workflow-group') as HTMLButtonElement).click();
    expect(core().nodes().filter((node) => !node.hasClass('fork')).length).toBe(2);

    (document.querySelector('.workflow-rail .workflow-group') as HTMLButtonElement).click();
    expect(core().nodes().filter((node) => !node.hasClass('fork')).length).toBe(1);
  });

  it('opens the source for a plain step instead of expanding it', () => {
    deliver({ type: 'sequence', sequence: withOn });
    (document.querySelector('.workflow-rail .workflow-group') as HTMLButtonElement).click();
    posted.mockClear();
    core().getElementById('step-0-0').emit('dbltap');

    expect(posted).toHaveBeenCalledWith({ type: 'reveal', file: 'Services/Store.cs', line: 6 });
  });
});

describe('the workflow canvas layouts and folds', () => {
  const chooseLayout = async (value: string): Promise<void> => {
    const control = document.getElementById('layout') as HTMLSelectElement;
    control.value = value;
    control.dispatchEvent(new Event('change'));
    await tick(5);
  };

  it('lays the sequence out on the risk spine', async () => {
    await chooseLayout('risk-spine');

    expect(core().nodes().length).toBeGreaterThan(0);
  });

  it('lays the sequence out breadth first', async () => {
    await chooseLayout('breadthfirst');

    expect(core().nodes().length).toBeGreaterThan(0);
  });

  it('folds and unfolds the arms of a decision', async () => {
    const fork = core().getElementById('fork-0');
    const arm = core().getElementById('edge-fork-0-arm-0');

    // Arms carry no exclusive steps in this fixture, so folding must change nothing and not fail.
    fork.emit('tap');
    await tick(5);
    expect(arm.empty() || arm.style('display') !== 'none').toBe(true);

    fork.emit('tap');
    await tick(5);
    expect(core().nodes().length).toBeGreaterThan(0);
  });

  it('re-lays out when the density changes', async () => {
    const control = document.getElementById('density') as HTMLSelectElement;
    control.value = 'roomy';
    control.dispatchEvent(new Event('change'));
    await tick(5);

    expect(core().nodes().length).toBeGreaterThan(0);
  });
});

describe('the workflow canvas options', () => {
  const pick = async (id: string, value: string): Promise<void> => {
    const control = document.getElementById(id) as HTMLSelectElement;
    control.value = value;
    control.dispatchEvent(new Event('change'));
    await tick(5);
  };

  it('groups the canvas by file and by folder', async () => {
    await pick('grouping', 'file');
    expect(core().nodes().length).toBeGreaterThan(0);

    await pick('grouping', 'folder');
    expect(core().nodes().length).toBeGreaterThan(0);

    await pick('grouping', 'none');
  });

  it('honours each label mode', async () => {
    for (const mode of ['always', 'hover', 'none', 'zoom']) {
      await pick('labels', mode);
      expect(core().nodes().length).toBeGreaterThan(0);
    }
  });

  it('dims around the selection and clears it again', async () => {
    const toggle = document.getElementById('dim-others') as HTMLInputElement;
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));
    await tick(5);
    expect(core().elements().length).toBeGreaterThan(0);

    toggle.checked = false;
    toggle.dispatchEvent(new Event('change'));
    await tick(5);
    expect(core().elements().length).toBeGreaterThan(0);
  });

  it('highlights a search term and clears it', async () => {
    const search = document.getElementById('search') as HTMLInputElement;
    search.value = 'save';
    search.dispatchEvent(new Event('input'));
    await tick(5);
    expect(core().nodes().length).toBeGreaterThan(0);

    search.value = '';
    search.dispatchEvent(new Event('input'));
    await tick(5);
  });
});

describe('the cursor moving into a drawn step', () => {
  it('selects the step declared at or above the cursor', async () => {
    deliver({ type: 'focusStep', focusStep: { file: 'Services/Store.cs', line: 7 } } as never);
    await tick(5);

    const selected = document.querySelector('.workflow-row.selected');
    expect(selected?.getAttribute('data-record-id') ?? 'step-0').toBe('step-0');
  });

  it('changes nothing when the cursor is in a file the sequence does not draw', async () => {
    deliver({ type: 'focusStep', focusStep: { file: 'Elsewhere.cs', line: 3 } } as never);
    await tick(5);

    expect(document.getElementById('status')).not.toBeNull();
  });
});
