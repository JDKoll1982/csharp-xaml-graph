import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWorkflowHtml } from '../../src/webview/workflowHtml';

/**
 * The page builds its cytoscape core while the module is imported, so the core is captured the way
 * the other workflow page tests capture it.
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

const markup = renderWorkflowHtml({
  webview: { cspSource: 'vscode-webview:' } as never,
  scriptUri: { toString: () => 'vscode-webview://workflow.js' } as never,
  styleUri: { toString: () => 'vscode-webview://workflow.css' } as never,
});

const deliver = (message: unknown): void => {
  window.dispatchEvent(new MessageEvent('message', { data: message }));
};

const tick = (ms = 0): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const selectOf = (id: string): HTMLSelectElement => document.getElementById(id) as HTMLSelectElement;

const choose = async (id: string, value: string): Promise<void> => {
  const control = selectOf(id);
  control.value = value;
  control.dispatchEvent(new Event('change'));
  await tick();
};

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
    { id: 'step-0', label: 'Load', type: 'step', method: 'Load', file: 'Services/Store.cs', line: 10, boundary: false, unresolved: false, repeats: false, callerCount: 1, riskIds: [] },
    { id: 'step-1', label: 'Save', type: 'step', method: 'Save', file: 'Views/Window.cs', line: 20, boundary: true, unresolved: false, repeats: false, callerCount: 2, riskIds: [] },
  ],
  forks: [],
  truncated: false,
  riskSpots: [],
};

/** A refresh: the host re-reads the folder, then re-sends the sequence it read. */
const refresh = (): void => {
  deliver({ type: 'state', folder: 'Sample', builtAt: Date.UTC(2026, 0, 1), tree: [] });
  deliver({ type: 'sequence', sequence });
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
  await choose('layout', 'layered-tb');
  await choose('ranker', 'network-simplex');
  refresh();
  await tick();
});

describe('the served workflow toolbar', () => {
  it('still renders exactly five rows, in the pinned order', () => {
    const rows = [...document.querySelectorAll<HTMLElement>('#toolbar > .row')];

    expect(rows).toHaveLength(5);
    expect(rows.map((row) => row.className)).toEqual([
      'row modes',
      'row overview',
      'row inputs',
      'row actions',
      'row navigation',
    ]);
    expect(rows.map((row) => row.id || null))
      .toEqual([null, 'overview-strip', null, null, 'navigation']);
  });
});

describe('the ranker control', () => {
  it('sits in the existing inputs row, beside the layout select', () => {
    const ranker = document.getElementById('ranker');

    expect(ranker).not.toBeNull();
    expect(ranker?.closest('.row.inputs')).not.toBeNull();
    expect(ranker?.closest('label.field')?.textContent?.trim().startsWith('Ranker')).toBe(true);
  });

  it('offers exactly the three ranking strategies, defaulting to network simplex', () => {
    const options = [...selectOf('ranker').options];

    expect(options.map((option) => option.value))
      .toEqual(['network-simplex', 'tight-tree', 'longest-path']);
    expect(options.map((option) => option.textContent))
      .toEqual(['Network simplex', 'Tight tree', 'Longest path']);
    expect(selectOf('ranker').value).toBe('network-simplex');
    expect(options.every((option) => (option.title ?? '').length > 0)).toBe(true);
  });

  it('says it is inapplicable when the chosen layout does not rank', async () => {
    expect(selectOf('ranker').disabled).toBe(false);

    await choose('layout', 'force');
    expect(selectOf('ranker').disabled).toBe(true);
    expect(selectOf('ranker').title).toContain('layered layouts only');

    await choose('layout', 'layered-lr');
    expect(selectOf('ranker').disabled).toBe(false);
  });
});

describe('the layout catalogue the toolbar serves', () => {
  it('offers the breadth-first layout and the risk spine beside the existing ones', () => {
    const values = [...selectOf('layout').options].map((option) => option.value);

    expect(values).toContain('breadthfirst');
    expect(values).toContain('risk-spine');
    for (const existing of ['layered-tb', 'layered-lr', 'force', 'radial', 'grid', 'circle']) {
      expect(values).toContain(existing);
    }

    const labelOf = (value: string): string | undefined =>
      [...selectOf('layout').options].find((option) => option.value === value)?.textContent ?? undefined;
    expect(labelOf('breadthfirst')).toBe('Breadth-first');
    expect(labelOf('risk-spine')).toBe('Risk Spine');
  });

  it('keeps offering a title for every option it lists', () => {
    const options = [...selectOf('layout').options];

    expect(options.every((option) => (option.title ?? '').length > 0)).toBe(true);
  });
});

describe('a refresh', () => {
  it('keeps the chosen layout and ranker', async () => {
    await choose('layout', 'risk-spine');
    await choose('ranker', 'tight-tree');

    refresh();
    await tick();

    expect(selectOf('layout').value).toBe('risk-spine');
    expect(selectOf('ranker').value).toBe('tight-tree');
    expect(selectOf('ranker').disabled).toBe(false);
  });

  it('keeps a non-layered layout and the ranker it was left with', async () => {
    await choose('layout', 'breadthfirst');
    refresh();
    await tick();

    expect(selectOf('layout').value).toBe('breadthfirst');
    expect(selectOf('ranker').value).toBe('network-simplex');
    expect(selectOf('ranker').disabled).toBe(true);
  });
});

describe('the lane basis control', () => {
  it('sits in the existing inputs row and offers exactly the three bases', () => {
    const control = document.getElementById('lane-basis');

    expect(control).not.toBeNull();
    expect(control?.closest('.row.inputs')).not.toBeNull();
    expect([...selectOf('lane-basis').options].map((option) => option.value))
      .toEqual(['declaring-type', 'file', 'layer']);
    expect([...selectOf('lane-basis').options].map((option) => option.textContent))
      .toEqual(['By declaring type', 'By file', 'By layer']);
  });

  it('keeps the chosen basis across a refresh', async () => {
    await choose('lane-basis', 'layer');

    refresh();
    await tick();

    expect(selectOf('lane-basis').value).toBe('layer');
  });
});
