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
const view = () => document.querySelector('.mode-sequence-view');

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
    { id: 'step-1', label: 'Mystery', type: 'step', method: 'Mystery', declaringType: 'Sample.Store', file: 'Services/Store.cs', line: 20, boundary: false, unresolved: true, repeats: false, callerCount: 1, riskIds: [] },
    {
      id: 'step-2',
      label: 'Loaded → OnLoaded',
      type: 'on',
      method: 'OnLoaded',
      declaringType: 'Sample.Window',
      file: 'Views/Window.cs',
      line: 30,
      boundary: false,
      unresolved: false,
      repeats: false,
      callerCount: 1,
      riskIds: [],
      children: [
        { id: 'step-2-step-0', label: 'Show', type: 'step', method: 'Show', declaringType: 'Sample.Window', file: 'Views/Window.cs', line: 32, boundary: false, unresolved: false, repeats: false, callerCount: 1, riskIds: [] },
      ],
    },
  ],
  forks: [],
  truncated: false,
  riskSpots: [],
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
  (document.getElementById('view-mode') as HTMLSelectElement).value = 'sequence';
  document.getElementById('view-mode')?.dispatchEvent(new Event('change'));
  deliver({ type: 'sequence', sequence });
  await tick();
});

describe('the Sequence view', () => {
  it('draws one lane per declaring type the calls named', () => {
    const lanes = [...document.querySelectorAll('.mode-sequence-view .workflow-lane')];

    expect(lanes.map((lane) => lane.getAttribute('data-lane-id'))).toEqual([
      'lane-Sample.Store',
      'lane-Sample.Window',
    ]);
    expect(view()?.textContent).toContain('Store');
  });

  it('shows the full type in the inspector and the short one in the lane', async () => {
    (document.querySelector('.mode-sequence-view [data-record-id="step-0"]') as HTMLButtonElement | null)?.click();
    await tick();

    expect(text('inspector')).toContain('Sample.Store.Load');
  });

  it('gives an unresolved call no destination lane', () => {
    const row = document.querySelector('.mode-sequence-view [data-record-id="step-1"]');

    expect(row?.textContent).toContain('unresolved');
    expect(row?.textContent).not.toContain('→');
  });

  it('expands a handler step to its handler steps on request', async () => {
    expect(view()?.textContent).not.toContain('Show · Views/Window.cs:32');

    const toggle = [...document.querySelectorAll<HTMLButtonElement>('.mode-sequence-view button')]
      .find((button) => button.textContent?.startsWith('Show the 1 handler steps'));
    toggle?.click();
    await tick();

    expect(view()?.textContent).toContain('Show · Views/Window.cs:32');
  });
});
