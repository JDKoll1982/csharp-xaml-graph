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
    { id: 'step-1', label: 'Save', type: 'step', method: 'Save', declaringType: 'Sample.Window', file: 'Views/Window.cs', line: 20, boundary: false, unresolved: false, repeats: false, callerCount: 1, riskIds: ['workflow.catch-all'] },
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
  truncated: false,
  riskSpots: [{
    ruleId: 'workflow.catch-all',
    stepId: 'step-1',
    file: 'Views/Window.cs',
    line: 21,
    detail: 'Catches everything.',
  }],
};

const chooseMode = async (mode: string): Promise<void> => {
  (document.getElementById('view-mode') as HTMLSelectElement).value = mode;
  document.getElementById('view-mode')?.dispatchEvent(new Event('change'));
  await tick();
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
  (document.getElementById('search') as HTMLInputElement).value = '';
  document.getElementById('search')?.dispatchEvent(new Event('input'));
  deliver({ type: 'state', folder: 'Sample', builtAt: 0, tree: [] });
  deliver({ type: 'sequence', sequence });
  await chooseMode('flow');
});

describe('switching modes keeps the reader’s place', () => {
  it('keeps the selected record selected in every mode', async () => {
    document.getElementById('next-step')?.click();
    await tick();
    expect(text('inspector')).toContain('Load');

    for (const mode of ['trace', 'decisions', 'sequence', 'flow']) {
      await chooseMode(mode);
      expect(text('inspector')).toContain('Sample.Store.Load');
    }
  });

  it('keeps a search and a kind filter applied across a switch', async () => {
    (document.getElementById('search') as HTMLInputElement).value = 'Save';
    document.getElementById('search')?.dispatchEvent(new Event('input'));
    document.getElementById('preset-risky')?.click();
    await tick();
    const before = text('tab-risks-count');

    await chooseMode('trace');

    expect((document.getElementById('search') as HTMLInputElement).value).toBe('Save');
    expect(text('tab-risks-count')).toBe(before);
  });

  it('opens the Flow view with the same selection from Show complete sequence', async () => {
    await chooseMode('decisions');
    document.getElementById('next-step')?.click();
    await tick();

    document.getElementById('show-complete-sequence')?.click();
    await tick();

    expect((document.getElementById('view-mode') as HTMLSelectElement).value).toBe('flow');
    expect(text('inspector')).toContain('Load');
  });

  it('says when the selection is hidden rather than clearing it', async () => {
    document.getElementById('next-step')?.click();
    document.getElementById('next-step')?.click();
    await tick();
    expect(text('inspector')).toContain('Save');

    document.getElementById('preset-risky')?.click();
    await tick();
    await chooseMode('flow');
    document.getElementById('preset-everything')?.click();
    await tick();
    document.getElementById('focus-clean')?.click();
    await tick();

    expect(text('inspector')).toContain('not shown under the current filter');
  });
});
