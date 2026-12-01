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
  deliver({ type: 'sequence', sequence });
  await tick();
});

describe('the Decisions and Risks tabs', () => {
  it('carries the count of what it lists', () => {
    expect(text('tab-decisions-count')).toBe('1');
    expect(text('tab-risks-count')).toBe('1');
  });

  it('switches the list under the tabs', () => {
    document.getElementById('tab-risks')?.click();

    expect((document.getElementById('risks') as HTMLElement).hidden).toBe(false);
    expect((document.getElementById('decisions') as HTMLElement).hidden).toBe(true);
    expect(document.getElementById('tab-risks')?.getAttribute('aria-selected')).toBe('true');

    document.getElementById('tab-decisions')?.click();

    expect((document.getElementById('decisions') as HTMLElement).hidden).toBe(false);
  });

  it('selects the step a risk row names', async () => {
    document.getElementById('tab-risks')?.click();
    (document.querySelector('#risks button.risk') as HTMLButtonElement | null)?.click();
    await tick();

    expect(text('inspector')).toContain('workflow.catch-all');
    expect(text('inspector')).toContain('Catches everything.');
  });

  it('selects the decision a row names', async () => {
    (document.querySelector('#decisions button.decision') as HTMLButtonElement | null)?.click();
    await tick();

    expect(text('inspector')).toContain('Decision (if)');
  });

  it('names the spots a filter hides instead of implying the sequence is clean', async () => {
    document.getElementById('focus-clean')?.click();
    await tick();

    expect(text('risk-hidden-note')).toContain('1 spot belongs to steps the current filter hides');
  });

  it('asks for every risk in the repository when the scope switches, then lists them all', async () => {
    posted.mockClear();
    document.getElementById('tab-risks')?.click();
    document.getElementById('risk-scope-repo')?.click();
    await tick();

    expect(posted).toHaveBeenCalledWith({ type: 'repoRisks' });

    deliver({
      type: 'repoRisks',
      riskSpots: [{
        ruleId: 'workflow.placeholder',
        file: 'Services/Other.cs',
        line: 4,
        detail: 'This step is still a placeholder.',
      }],
      filesScanned: 6,
      truncated: false,
    });
    await tick();

    expect(document.getElementById('risk-scope-repo')?.getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('#risks button.risk')?.textContent).toContain('Services/Other.cs:4');
    expect(text('risk-repo-note')).toBe('1 risk in 6 C# files.');
    expect(text('tab-risks-count')).toBe('1');

    posted.mockClear();
    (document.querySelector('#risks button.risk') as HTMLButtonElement | null)?.click();
    expect(posted).toHaveBeenCalledWith({ type: 'reveal', file: 'Services/Other.cs', line: 4 });
  });

  it('exports the whole repository rather than the open sequence when that scope is picked', async () => {
    posted.mockClear();
    document.getElementById('export')?.click();
    (document.getElementById('scope-repo') as HTMLInputElement).click();

    expect((document.getElementById('report-sequence') as HTMLInputElement).disabled).toBe(true);
    (document.getElementById('export-run') as HTMLButtonElement).click();

    expect(posted).toHaveBeenCalledWith({
      type: 'export',
      scope: 'repo',
      report: 'risks',
      format: 'json',
    });
  });
});
