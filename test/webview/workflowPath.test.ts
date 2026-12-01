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
    { id: 'step-1', label: 'Save', type: 'step', method: 'Save', declaringType: 'Sample.Store', file: 'Services/Store.cs', line: 20, boundary: false, unresolved: false, repeats: false, callerCount: 1, riskIds: [] },
    { id: 'step-2', label: 'Notify', type: 'step', method: 'Notify', declaringType: 'Sample.Store', file: 'Services/Store.cs', line: 30, boundary: false, unresolved: false, repeats: false, callerCount: 1, riskIds: ['workflow.catch-all'] },
  ],
  forks: [{
    id: 'fork-0',
    kind: 'if',
    guard: 'ready',
    file: 'Services/Store.cs',
    line: 8,
    arms: [
      { id: 'arm-0', label: 'ready', targetStepId: 'step-1', rejoins: true, stepIds: [] },
      { id: 'arm-1', label: 'else', targetStepId: null, rejoins: false, stepIds: [] },
    ],
  }],
  truncated: false,
  riskSpots: [{
    ruleId: 'workflow.catch-all',
    stepId: 'step-2',
    file: 'Services/Store.cs',
    line: 31,
    detail: 'Catches everything.',
  }],
};

const view = () => document.querySelector('.mode-decisions-view');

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
  (document.getElementById('view-mode') as HTMLSelectElement).value = 'decisions';
  document.getElementById('view-mode')?.dispatchEvent(new Event('change'));
  deliver({ type: 'sequence', sequence });
  await tick();
});

describe('the Decisions view', () => {
  it('states the guard and each recorded arm', () => {
    expect(view()?.textContent).toContain('ready');
    expect(view()?.textContent).toContain('leads to Save');
  });

  it('never invents a target for an arm that reached no step', () => {
    expect(view()?.textContent).toContain('leads to an unknown step');
  });

  it('opens a stretch to the exact steps it stands for', async () => {
    expect(view()?.textContent).not.toContain('Load · Services/Store.cs:10');

    const firstSegment = document.querySelector<HTMLButtonElement>('.mode-decisions-view [data-node-id^="path-segment-"]');
    firstSegment?.click();
    await tick();

    expect(view()?.textContent).toContain('Load · Services/Store.cs:10');
  });

  it('selects the decision a card names', async () => {
    document.querySelector<HTMLButtonElement>('.mode-decisions-view [data-record-id="fork-0"]')?.click();
    await tick();

    expect(text('inspector')).toContain('Decision (if): ready');
  });

  it('returns to the Flow view with the same selection', async () => {
    document.querySelector<HTMLButtonElement>('.mode-decisions-view [data-record-id="fork-0"]')?.click();
    await tick();

    document.getElementById('show-complete-sequence')?.click();
    await tick();

    expect((document.getElementById('view-mode') as HTMLSelectElement).value).toBe('flow');
    expect(text('inspector')).toContain('Decision (if)');
  });

  it('keeps risk focus in step with the risk list', async () => {
    document.getElementById('focus-risk')?.click();
    await tick();

    expect(text('tab-risks-count')).toBe('1');
  });
});
