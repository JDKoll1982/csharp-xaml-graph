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

/** A sequence long enough that walking it needs the outline rather than the drawing (SC-005). */
function longSequence() {
  const steps = Array.from({ length: 67 }, (_, index) => ({
    id: `step-${index}`,
    label: `Call${index}`,
    type: 'step' as const,
    method: `Call${index}`,
    declaringType: 'Sample.Service',
    file: 'Services/Service.cs',
    line: 10 + index,
    boundary: false,
    unresolved: index === 40,
    repeats: false,
    callerCount: 1,
    riskIds: index === 30 ? ['workflow.catch-all'] : [],
  }));

  return {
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
    steps,
    forks: [{
      id: 'fork-0',
      kind: 'if',
      guard: 'ready',
      file: 'Services/Service.cs',
      line: 25,
      arms: [
        { id: 'arm-0', label: 'ready', targetStepId: 'step-15', rejoins: true, stepIds: [] },
        { id: 'arm-1', label: 'else', targetStepId: null, rejoins: false, stepIds: [] },
      ],
    }],
    truncated: false,
    riskSpots: [{
      ruleId: 'workflow.catch-all',
      stepId: 'step-30',
      file: 'Services/Service.cs',
      line: 40,
      detail: 'Catches everything.',
    }],
  };
}

const rows = () => [...document.querySelectorAll<HTMLButtonElement>('.mode-trace-view .workflow-row')];
const text = (id: string) => document.getElementById(id)?.textContent ?? '';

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
  (document.getElementById('view-mode') as HTMLSelectElement).value = 'trace';
  document.getElementById('view-mode')?.dispatchEvent(new Event('change'));
  deliver({ type: 'state', folder: 'Sample', builtAt: 0, tree: [] });
  deliver({ type: 'sequence', sequence: longSequence() });
  await tick();
});

describe('the Trace view on a long sequence', () => {
  it('lists one row per record in walk order', () => {
    expect(rows().length).toBe(68);
    expect(rows()[0].dataset.recordId).toBe('step-0');
  });

  it('walks the sequence with the next and previous step actions only', async () => {
    for (let press = 0; press < 3; press += 1) {
      document.getElementById('next-step')?.click();
      await tick();
    }

    expect(text('inspector')).toContain('Call2');

    document.getElementById('previous-step')?.click();
    await tick();

    expect(text('inspector')).toContain('Call1');
  });

  it('jumps to the next decision and states its arms', async () => {
    document.getElementById('next-decision')?.click();
    await tick();

    expect(text('inspector')).toContain('ready');
    expect(document.querySelector('.mode-trace-view')?.textContent).toContain('leads to an unknown step');
  });

  it('jumps to the next step a risk rule flagged', async () => {
    document.getElementById('next-risk')?.click();
    await tick();

    expect(text('inspector')).toContain('Call30');
    expect(text('inspector')).toContain('workflow.catch-all');
  });

  it('marks a row as selected when it is chosen', async () => {
    rows()[2].click();
    await tick();

    expect(document.querySelectorAll('.mode-trace-view .workflow-row.is-selected').length).toBeGreaterThan(0);
  });

  it('offers rows a keyboard user can focus and press', () => {
    expect(rows().every((row) => row.tagName === 'BUTTON' && row.type === 'button')).toBe(true);
  });

  it('clears the selection on Escape', async () => {
    rows()[2].click();
    await tick();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await tick();

    expect(text('inspector')).toContain('Select a step or a decision');
  });

  it('marks a call the walk could not resolve with a badge, not a missing row', () => {
    expect(document.querySelector('.mode-trace-view')?.textContent).toContain('unresolved');
  });
});

describe('the Trace view: the drawing it leaves behind', () => {
  it('does not keep the minimap over the outline', () => {
    expect((document.getElementById('minimap') as HTMLElement).hidden).toBe(true);
  });
});
