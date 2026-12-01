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

/** A sequence long enough to have a Flow card, a decision, two lanes and a risk (SC-007). */
const sequence = {
  id: 'Services/Service.cs#Sample.Service.Run',
  entry: {
    type: 'Sample.Service',
    method: 'Run',
    file: 'Services/Service.cs',
    line: 5,
    kind: 'UI event',
    evidence: 'xaml-handler',
    label: 'Run',
  },
  steps: [
    { id: 'step-0', label: 'Load', type: 'step', method: 'Load', declaringType: 'Sample.Service', file: 'Services/Service.cs', line: 10, boundary: false, unresolved: false, repeats: false, callerCount: 1, riskIds: [] },
    { id: 'step-1', label: 'Fetch', type: 'step', method: 'Fetch', declaringType: 'Sample.Service', file: 'Services/Service.cs', line: 11, boundary: false, unresolved: false, repeats: false, callerCount: 1, riskIds: [] },
    { id: 'step-2', label: 'Map', type: 'step', method: 'Map', declaringType: 'Sample.Service', file: 'Services/Service.cs', line: 12, boundary: false, unresolved: false, repeats: false, callerCount: 1, riskIds: [] },
    { id: 'step-3', label: 'Save', type: 'step', method: 'Save', declaringType: 'Sample.Service', file: 'Services/Service.cs', line: 13, boundary: false, unresolved: false, repeats: false, callerCount: 1, riskIds: ['workflow.catch-all'] },
    { id: 'step-4', label: 'Validate', type: 'step', method: 'Validate', declaringType: 'Sample.Service', file: 'Services/Service.cs', line: 14, boundary: false, unresolved: false, repeats: false, callerCount: 1, riskIds: [] },
    { id: 'step-5', label: 'Persist', type: 'step', method: 'Persist', declaringType: 'Sample.Service', file: 'Services/Service.cs', line: 15, boundary: false, unresolved: false, repeats: false, callerCount: 1, riskIds: [] },
    { id: 'step-6', label: 'Audit', type: 'step', method: 'Audit', declaringType: 'Sample.Service', file: 'Services/Service.cs', line: 16, boundary: false, unresolved: false, repeats: false, callerCount: 1, riskIds: [] },
    { id: 'step-7', label: 'Notify', type: 'step', method: 'Notify', declaringType: 'Sample.Window', file: 'Views/Window.cs', line: 20, boundary: false, unresolved: false, repeats: false, callerCount: 1, riskIds: [] },
  ],
  forks: [{
    id: 'fork-0',
    kind: 'if',
    guard: 'ready',
    file: 'Services/Service.cs',
    line: 9,
    arms: [
      { id: 'arm-0', label: 'ready', targetStepId: 'step-1', rejoins: true, stepIds: [] },
      { id: 'arm-1', label: 'else', targetStepId: 'step-2', rejoins: true, stepIds: [] },
    ],
  }],
  truncated: false,
  riskSpots: [{
    ruleId: 'workflow.catch-all',
    stepId: 'step-3',
    file: 'Services/Service.cs',
    line: 14,
    detail: 'Catches everything.',
  }],
};

const chooseMode = async (mode: string): Promise<void> => {
  (document.getElementById('view-mode') as HTMLSelectElement).value = mode;
  document.getElementById('view-mode')?.dispatchEvent(new Event('change'));
  await tick();
};

/** The records each mode can reach, so a theme or width change proves nothing disappeared. */
const reachable = async (mode: string): Promise<number> => {
  await chooseMode(mode);
  switch (mode) {
    case 'trace':
      return document.querySelectorAll('.mode-trace-view .workflow-row').length;
    case 'decisions':
      return document.querySelectorAll('.mode-decisions-view .workflow-row').length;
    case 'sequence':
      return document.querySelectorAll('.mode-sequence-view .workflow-row').length;
    default:
      return document.querySelectorAll('.workflow-rail .workflow-group').length;
  }
};

beforeAll(async () => {
  // A narrow viewport, so the side column has to behave as a drawer from the first render (FR-026).
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('720'),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));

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
  document.body.className = 'vscode-dark';
  deliver({ type: 'sequence', sequence });
  await tick();
});

describe('the panel in a narrow viewport', () => {
  it('starts with the side column closed so it does not cover the view', () => {
    expect(document.getElementById('shell')?.classList.contains('details-hidden')).toBe(true);
  });

  it('opens the side column on request and closes it again', () => {
    document.getElementById('toggle-panel')?.click();
    expect(document.getElementById('shell')?.classList.contains('details-hidden')).toBe(false);

    document.getElementById('toggle-panel')?.click();
    expect(document.getElementById('shell')?.classList.contains('details-hidden')).toBe(true);
  });
});

describe('every mode under both themes', () => {
  for (const theme of ['vscode-light', 'vscode-dark']) {
    it(`reaches the same records in every mode under ${theme}`, async () => {
      document.body.className = theme;
      await tick();

      const counts = {} as Record<string, number>;
      for (const mode of ['flow', 'trace', 'decisions', 'sequence']) {
        counts[mode] = await reachable(mode);
      }

      expect(counts.flow).toBeGreaterThan(0);
      expect(counts.trace).toBeGreaterThan(counts.flow);
      expect(counts.decisions).toBeGreaterThan(0);
      expect(counts.sequence).toBeGreaterThan(0);
    });

    it(`keeps the selected record in the inspector under ${theme}`, async () => {
      document.body.className = theme;
      await tick();
      await chooseMode('trace');
      document.getElementById('next-step')?.click();
      await tick();

      expect(document.getElementById('inspector')?.textContent ?? '').toContain('Sample.Service.Load');
    });
  }
});
