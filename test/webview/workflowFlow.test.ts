import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Core } from 'cytoscape';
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

const state = { type: 'state', folder: 'Sample', builtAt: 0, tree: [] };

const deliver = (message: unknown): void => {
  window.dispatchEvent(new MessageEvent('message', { data: message }));
};

/** A sequence long enough to be unreadable when every step is drawn on its own (SC-001). */
function longSequence() {
  const steps = Array.from({ length: 80 }, (_, index) => ({
    id: `step-${index}`,
    label: `Call${index}`,
    type: 'step' as const,
    method: `Call${index}`,
    declaringType: 'Sample.Service',
    file: 'Services/Service.cs',
    line: 10 + index,
    boundary: false,
    unresolved: false,
    repeats: false,
    callerCount: 1,
    riskIds: index % 20 === 5 ? ['workflow.catch-all'] : [],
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
    forks: [],
    truncated: false,
    riskSpots: steps.filter((step) => step.riskIds.length > 0).map((step) => ({
      ruleId: 'workflow.catch-all',
      stepId: step.id,
      file: step.file,
      line: step.line,
      detail: 'Catches everything.',
    })),
  };
}

const core = () => captured.cores.at(-1) as unknown as Core;
const cards = () => [...document.querySelectorAll<HTMLButtonElement>('.workflow-rail .workflow-group')];
const tick = (ms = 0): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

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

beforeEach(() => {
  // The kind filter and the mode live in module state, so reset them through the controls that own them.
  document.getElementById('preset-everything')?.click();
  (document.getElementById('view-mode') as HTMLSelectElement).value = 'flow';
  document.getElementById('view-mode')?.dispatchEvent(new Event('change'));
  deliver(state);
  deliver({ type: 'sequence', sequence: longSequence() });
});

describe('the Flow view on a long sequence', () => {
  it('opens with cards standing for the long runs rather than one card per step', () => {
    expect(cards().length).toBeGreaterThan(0);
  });

  it('closes a card into one entry and opens it back to the same steps', async () => {
    const before = core().nodes().length;

    cards()[0].click();
    await tick();

    expect(cards()[0].getAttribute('aria-pressed')).toBe('true');
    expect(core().nodes().length).toBeLessThan(before);

    cards()[0].click();
    await tick();

    expect(cards()[0].getAttribute('aria-pressed')).toBe('false');
    expect(core().nodes().length).toBe(before);
  });

  it('leaves no step out when a card is closed and opened again', async () => {
    const ids = () => core().nodes().map((node) => node.id());

    const before = ids();
    cards()[0].click();
    await tick();
    cards()[0].click();
    await tick();

    expect(ids()).toEqual(before);
  });

  it('expands every card again through Show all steps', async () => {
    cards()[0].click();
    await tick();
    const collapsed = core().nodes().length;

    document.getElementById('show-all-steps')?.click();
    await tick();

    expect(core().nodes().length).toBeGreaterThan(collapsed);
  });

  it('filters through a click on an overview figure', async () => {
    const steps = document.getElementById('overview-steps-value')?.textContent;
    expect(steps).toBe('80');

    document.getElementById('overview-risks')?.click();
    await tick();

    expect(core().nodes().length).toBeLessThan(80);
  });

  it('keeps the selection when a card closes over it', async () => {
    document.getElementById('next-step')?.click();
    await tick();
    expect(document.getElementById('inspector')?.textContent ?? '').toContain('Call');

    cards()[0].click();
    await tick();

    expect(cards()[0].getAttribute('aria-pressed')).toBe('true');
    expect(document.getElementById('inspector')?.textContent ?? '').not.toBe('');
  });
});
