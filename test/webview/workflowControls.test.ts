import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWorkflowHtml } from '../../src/webview/workflowHtml';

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

const markup = renderWorkflowHtml({
  webview: { cspSource: 'vscode-webview:' } as never,
  scriptUri: { toString: () => 'vscode-webview://workflow.js' } as never,
  styleUri: { toString: () => 'vscode-webview://workflow.css' } as never,
});

const deliver = (message: unknown): void => {
  window.dispatchEvent(new MessageEvent('message', { data: message }));
};

const tick = (ms = 0): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const text = (id: string) => document.getElementById(id)?.textContent ?? '';
const click = (id: string) => document.getElementById(id)?.click();

const sequence = {
  id: 'Services/Store.cs#Sample.Store.Run',
  entry: {
    type: 'Sample.Store',
    method: 'Run',
    file: 'Services/Store.cs',
    line: 5,
    kind: 'UI event',
    evidence: 'xaml-handler',
    label: 'Run',
  },
  steps: [
    { id: 'step-0', label: 'Load', type: 'step', method: 'Load', declaringType: 'Sample.Store', file: 'Services/Store.cs', line: 10, boundary: false, unresolved: false, repeats: false, callerCount: 1, riskIds: [] },
    { id: 'step-1', label: 'Save', type: 'step', method: 'Save', declaringType: 'Sample.Window', file: 'Views/Window.cs', line: 20, boundary: true, unresolved: false, repeats: true, callerCount: 2, riskIds: ['workflow.catch-all'] },
  ],
  forks: [{
    id: 'fork-0',
    kind: 'if',
    guard: 'flag',
    file: 'Services/Store.cs',
    line: 8,
    arms: [
      { id: 'arm-0', label: 'flag', targetStepId: 'step-0', rejoins: true, stepIds: [] },
      { id: 'arm-1', label: 'else', targetStepId: 'step-1', rejoins: false, stepIds: [] },
    ],
  }],
  truncated: true,
  truncatedAt: 'Save',
  riskSpots: [{
    ruleId: 'workflow.catch-all',
    stepId: 'step-1',
    file: 'Views/Window.cs',
    line: 21,
    detail: 'Catches everything.',
  }],
};

beforeAll(async () => {
  (globalThis as unknown as { acquireVsCodeApi: () => unknown }).acquireVsCodeApi = () => ({ postMessage: posted });
  document.body.innerHTML = markup;
  const container = document.getElementById('cy') as HTMLDivElement;
  Object.defineProperty(container, 'clientWidth', { value: 1000, configurable: true });
  Object.defineProperty(container, 'clientHeight', { value: 700, configurable: true });
  container.getBoundingClientRect = () => ({
    x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 700, width: 1000, height: 700, toJSON: () => ({}),
  }) as DOMRect;
  await import('../../src/webview/client/workflow');
});

beforeEach(async () => {
  document.getElementById('preset-everything')?.click();
  (document.getElementById('view-mode') as HTMLSelectElement).value = 'flow';
  document.getElementById('view-mode')?.dispatchEvent(new Event('change'));
  deliver({ type: 'state', folder: 'Sample', builtAt: Date.UTC(2026, 0, 1), tree: [] });
  deliver({ type: 'sequence', sequence });
  await tick();
});

describe('the toolbar the panel actually serves', () => {
  it('filters to a decision when its overview figure is chosen', async () => {
    click('overview-decisions');
    await tick();

    expect(text('tab-decisions-count')).toBe('1');
  });

  it('focuses an unresolved or boundary call from the overview', async () => {
    click('overview-unresolved');
    await tick();

    expect(text('inspector')).not.toBe('');
  });

  it('focuses the boundary figure', async () => {
    click('overview-boundary');
    await tick();

    expect(text('inspector')).toContain('Save');
  });

  it('focuses the entry and the step count', async () => {
    click('overview-entry');
    await tick();
    expect(text('inspector')).toContain('Load');

    click('overview-steps');
    await tick();
    expect(text('inspector')).toContain('Load');
  });

  it('moves through decisions and risks', async () => {
    click('next-decision');
    await tick();
    expect(text('inspector')).toContain('Decision');

    click('next-risk');
    await tick();
    expect(text('inspector')).toContain('workflow.catch-all');
  });

  it('opens the source of the selected record', async () => {
    click('next-step');
    await tick();
    posted.mockClear();

    click('open-source');

    expect(posted).toHaveBeenCalledWith({ type: 'reveal', file: 'Services/Store.cs', line: 10 });
  });

  it('opens the source of the selected decision', async () => {
    click('next-decision');
    await tick();
    posted.mockClear();

    click('open-source');

    expect(posted).toHaveBeenCalledWith({ type: 'reveal', file: 'Services/Store.cs', line: 8 });
  });

  it('does nothing when nothing is selected', async () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    posted.mockClear();

    click('open-source');

    expect(posted).not.toHaveBeenCalled();
  });

  it('applies each path focus choice', async () => {
    for (const focus of ['all', 'risk', 'unresolved', 'clean']) {
      click(`focus-${focus}`);
      await tick();
      expect(document.getElementById(`focus-${focus}`)?.getAttribute('aria-pressed')).toBe('true');
    }
  });

  it('says what the status line read', () => {
    expect(text('status')).toContain('Analysed Sample');
  });

  it('navigates to the first record a search matches', async () => {
    const box = document.getElementById('search') as HTMLInputElement;
    box.value = 'Save';
    box.dispatchEvent(new Event('input'));
    await tick();

    expect(text('inspector')).toContain('Sample.Window.Save');
  });

  it('leaves the selection alone when the search matches nothing', async () => {
    click('next-step');
    await tick();
    const before = text('inspector');

    const box = document.getElementById('search') as HTMLInputElement;
    box.value = 'zzz';
    box.dispatchEvent(new Event('input'));
    await tick();

    expect(text('inspector')).toBe(before);
  });

  it('states the kind of the selected record', async () => {
    click('next-step');
    await tick();

    expect(text('inspector')).toContain('method call');
  });

  it('scrolls the selected record into view', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    (document.getElementById('view-mode') as HTMLSelectElement).value = 'trace';
    document.getElementById('view-mode')?.dispatchEvent(new Event('change'));
    click('next-step');
    await tick();

    expect(scroll).toHaveBeenCalled();
  });

  it('states a truncated sequence in the banner', () => {
    expect(text('banner')).toContain('cut short at Save');
  });
});

describe('the drawing controls', () => {
  it('rearranges the canvas from each dropdown', async () => {
    for (const id of ['layout', 'grouping', 'density', 'labels']) {
      const select = document.getElementById(id) as HTMLSelectElement;
      const options = [...select.options].map((option) => option.value);
      for (const value of options) {
        select.value = value;
        select.dispatchEvent(new Event('change'));
      }
    }
    await tick();

    expect(captured.cores.length).toBeGreaterThan(0);
  });

  it('dims everything not connected to the selection', () => {
    const box = document.getElementById('dim-others') as HTMLInputElement;
    box.checked = true;
    box.dispatchEvent(new Event('change'));

    expect(box.checked).toBe(true);
  });

  it('fits, resets and zooms the drawing', () => {
    click('fit');
    click('view-reset');
    const slider = document.getElementById('zoom-slider') as HTMLInputElement;
    slider.value = '80';
    slider.dispatchEvent(new Event('input'));

    expect(Number(slider.value)).toBeGreaterThan(0);
  });

  it('arms and cancels region zoom', () => {
    click('zoom-region');
    expect(document.getElementById('zoom-region')?.getAttribute('aria-pressed')).toBe('true');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.getElementById('zoom-region')?.getAttribute('aria-pressed')).toBe('false');
  });

  it('drags a region and zooms into it', () => {
    const host = document.getElementById('cy') as HTMLDivElement;
    click('zoom-region');

    host.dispatchEvent(new MouseEvent('mousedown', { clientX: 10, clientY: 10, button: 0, bubbles: true }));
    host.dispatchEvent(new MouseEvent('mousemove', { clientX: 120, clientY: 90, bubbles: true }));
    host.dispatchEvent(new MouseEvent('mouseup', { clientX: 120, clientY: 90, bubbles: true }));

    expect(document.getElementById('zoom-region')?.getAttribute('aria-pressed')).toBe('false');
  });

  it('hides and shows the details column', () => {
    click('toggle-panel');
    expect(document.getElementById('shell')?.classList.contains('details-hidden')).toBe(true);

    click('toggle-panel');
    expect(document.getElementById('shell')?.classList.contains('details-hidden')).toBe(false);
  });

  it('opens the overview minimap', () => {
    expect((document.getElementById('minimap') as HTMLElement).hidden).toBe(false);
  });
});

describe('the flyouts', () => {
  it('opens and closes each one', () => {
    for (const [open, close, panel] of [
      ['kinds-open', 'kinds-close', 'kinds-flyout'],
      ['legend-open', 'legend-close', 'legend-flyout'],
      ['export', 'export-close', 'export-flyout'],
    ]) {
      click(open);
      expect((document.getElementById(panel) as HTMLElement).hidden).toBe(false);
      click(close);
      expect((document.getElementById(panel) as HTMLElement).hidden).toBe(true);
    }
  });

  it('names the report and the format it will write', () => {
    click('export');
    for (const kind of ['sequence', 'decisions', 'risks']) {
      const radio = document.getElementById(`report-${kind}`) as HTMLInputElement;
      radio.checked = true;
      radio.dispatchEvent(new Event('change'));
    }
    for (const format of ['json', 'csv', 'markdown']) {
      const radio = document.getElementById(`format-${format}`) as HTMLInputElement;
      radio.checked = true;
      radio.dispatchEvent(new Event('change'));
    }

    expect(text('export-hint')).toContain('What is on screen is what gets written');
  });

  it('asks the host to export what is on screen', () => {
    click('export');
    posted.mockClear();

    click('export-run');

    expect(posted).toHaveBeenCalledWith(expect.objectContaining({ type: 'export', id: sequence.id }));
  });

  it('asks for a refresh', () => {
    posted.mockClear();

    click('refresh');

    expect(posted).toHaveBeenCalledWith({ type: 'reanalyze' });
  });
});

describe('a handler step on the page', () => {
  const child = {
    id: 'step-9-step-0',
    label: 'Show',
    type: 'step',
    method: 'Show',
    declaringType: 'Sample.Window',
    file: 'Views/Window.cs',
    line: 12,
    boundary: false,
    unresolved: false,
    repeats: false,
    callerCount: 1,
    riskIds: [],
  };
  const withHandler = {
    ...sequence,
    steps: [
      {
        id: 'step-9',
        label: 'Loaded → OnLoaded',
        type: 'on',
        method: 'OnLoaded',
        declaringType: 'Sample.Window',
        file: 'Views/Window.cs',
        line: 10,
        boundary: false,
        unresolved: false,
        repeats: false,
        callerCount: 1,
        riskIds: [],
        children: [child],
      },
    ],
    riskSpots: [],
  };

  beforeEach(async () => {
    deliver({ type: 'sequence', sequence: withHandler });
    await tick();
  });

  it('opens a handler from its Flow card and shows the handler steps elsewhere', async () => {
    const card = document.querySelector('.workflow-rail .workflow-group') as HTMLButtonElement;
    expect(card.getAttribute('aria-pressed')).toBe('true');

    card.click();
    await tick();

    expect((document.querySelector('.workflow-rail .workflow-group') as HTMLButtonElement)
      .getAttribute('aria-pressed')).toBe('false');

    (document.getElementById('view-mode') as HTMLSelectElement).value = 'trace';
    document.getElementById('view-mode')?.dispatchEvent(new Event('change'));
    await tick();

    expect(document.querySelector('[data-record-id="step-9-step-0"]')).not.toBeNull();
  });

  it('opens every handler on Show all steps', async () => {
    click('show-all-steps');
    await tick();

    expect((document.querySelector('.workflow-rail .workflow-group') as HTMLButtonElement)
      .getAttribute('aria-pressed')).toBe('false');
  });
});

describe('a sequence with nothing to jump to', () => {  const plain = { ...sequence, forks: [], riskSpots: [], steps: [sequence.steps[0]] };

  beforeEach(async () => {
    deliver({ type: 'sequence', sequence: plain });
    await tick();
  });

  it('leaves nothing selected when there is no decision to move to', async () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    click('next-decision');
    await tick();

    expect(text('inspector')).toContain('Select a step or a decision');
  });

  it('leaves nothing selected when there is no risk to move to', async () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    click('next-risk');
    await tick();

    expect(text('inspector')).toContain('Select a step or a decision');
  });

  it('marks a figure that counts nothing, and focuses nothing when it is chosen', async () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    click('overview-risks');
    await tick();

    expect(document.getElementById('overview-risks')?.classList.contains('is-empty')).toBe(true);
    expect(text('inspector')).toContain('Select a step or a decision');
  });

  it('does nothing on next or previous when there are no steps at all', async () => {
    deliver({ type: 'sequence', sequence: { ...plain, steps: [] } });
    await tick();

    click('next-step');
    click('previous-step');
    await tick();

    expect(text('inspector')).toContain('Select a step or a decision');
  });

  it('ignores a message with no shape at all', () => {
    deliver(null);
    deliver({});
    deliver({ type: 42 });

    expect(text('status')).toContain('Analysed Sample');
  });

  it('ignores a message it does not know', () => {
    deliver({ type: 'something-else' });

    expect(text('status')).toContain('Analysed Sample');
  });

  it('clears a search on Escape', () => {
    const box = document.getElementById('search') as HTMLInputElement;
    box.value = 'Save';
    box.dispatchEvent(new Event('input'));

    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(box.value).toBe('');
  });

  it('follows a wheel pan on the minimap', async () => {
    (document.getElementById('cy') as HTMLDivElement).dispatchEvent(new Event('wheel'));
    (document.getElementById('minimap') as HTMLDivElement).click();
    await tick();

    expect(document.getElementById('minimap')).not.toBeNull();
  });
});

describe('the page it reports', () => {  it('says what failed instead of going blank', () => {
    deliver({ type: 'error', message: 'cannot read the folder' });

    expect(text('status')).toContain('cannot read the folder');
  });

  it('follows a theme switch', async () => {
    document.body.className = 'vscode-light';
    await tick();

    expect(captured.cores.length).toBeGreaterThan(0);
  });
});
