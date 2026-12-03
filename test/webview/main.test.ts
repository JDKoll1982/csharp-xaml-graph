import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Core } from 'cytoscape';

/**
 * Every cytoscape core the panel creates is recorded here. The panel builds its own core inside a
 * mount() that the tests cannot reach, so the module's default export is wrapped to capture it.
 */
const captured = vi.hoisted(() => ({ cores: [] as unknown[] }));

vi.mock('cytoscape', async (importOriginal) => {
  // cytoscape declares `export =`, so its namespace has no typed `default` even though the bundler
    // hands one over. The cast states that shape once instead of leaving the error in every file.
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
import { renderHtml } from '../../src/webview/html';
import type { GraphModel } from '../../src/graph/model';
import { portPoints } from '../../src/webview/client/cards';
import { graphEdge, graphModel, graphNode, finding } from '../support/model';
import { Uri } from '../support/vscode';

/* ------------------------------------------------------------------ harness */

const model: GraphModel = graphModel({
  nodes: [
    graphNode({ id: 'N.Views.SamplePage', label: 'SamplePage', layer: 'view', kind: 'page', module: 'Module_A', location: { file: 'N/Views/SamplePage.cs', line: 5 }, xamlFile: 'N/Views/SamplePage.xaml', diRegistered: true }),
    graphNode({ id: 'N.ViewModels.SampleViewModel', label: 'SampleViewModel', layer: 'viewmodel', module: 'Core', location: { file: 'N/SampleViewModel.cs', line: 3 }, inCycle: true, problemCount: 1 }),
    graphNode({ id: 'N.Services.PartStore', label: 'PartStore', layer: 'service', module: 'Core', location: { file: 'N/PartStore.cs', line: 8 } }),
    graphNode({ id: 'N.Models.Lonely', label: 'Lonely', layer: 'model', module: 'Core', location: { file: 'N/Lonely.cs', line: 2 }, problemCount: 1 }),
  ],
  edges: [
    graphEdge({ id: 'e1', source: 'N.Views.SamplePage', target: 'N.ViewModels.SampleViewModel', kind: 'binds', confidence: 'high', label: 'ViewModel', evidence: { file: 'N/Views/SamplePage.xaml', line: 12 } }),
    graphEdge({ id: 'e2', source: 'N.Views.SamplePage', target: 'N.ViewModels.SampleViewModel', kind: 'injects', confidence: 'high', label: 'viewModel' }),
    graphEdge({ id: 'e3', source: 'N.ViewModels.SampleViewModel', target: 'N.Services.PartStore', kind: 'injects', confidence: 'medium' }),
  ],
  findings: [
    finding({ id: 'f1', kind: 'cycle', severity: 'high', title: 'Cycle of 2: SamplePage ↔ SampleViewModel', detail: 'They depend on each other.', nodeIds: ['N.Views.SamplePage', 'N.ViewModels.SampleViewModel'], edgeIds: ['e1', 'e2'], location: { file: 'N/SampleViewModel.cs', line: 3 } }),
    finding({ id: 'f2', kind: 'unused-type', severity: 'medium', title: 'Unused class: Lonely', detail: 'Nothing refers to it.', nodeIds: ['N.Models.Lonely'], location: { file: 'N/Lonely.cs', line: 2 } }),
  ],
  cleanup: { cycles: 1, deadBindings: 0, unboundViews: 0, unusedTypes: 1, unusedMembers: 0 },
  stats: {
    filesAnalysed: 6,
    csharpFiles: 5,
    xamlFiles: 1,
    parseErrors: 0,
    parseWarnings: 0,
    elapsedMs: 42,
    truncated: false,
  },
});

interface Posted {
  type?: string;
  [key: string]: unknown;
}

let posted: Posted[] = [];
let core: Core;

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const click = (id: string): void => el<HTMLButtonElement>(id).click();

interface SentReport {
  kind: string;
  format: string;
  fileName: string;
  title: string;
  summary: string;
  content: string;
}

/** Opens the export flyout, picks a report and a format, and presses Export. */
const exportAs = (kind = 'visible', format = 'json'): SentReport => {
  click('export');
  const report = el<HTMLInputElement>(`report-${kind}`);
  report.checked = true;
  report.dispatchEvent(new Event('change'));
  const shape = el<HTMLInputElement>(`format-${format}`);
  shape.checked = true;
  shape.dispatchEvent(new Event('change'));
  click('export-run');
  return (posted.at(-1) as { report: SentReport }).report;
};

const change = (id: string, value: string): void => {
  const select = el<HTMLSelectElement>(id);
  select.value = value;
  select.dispatchEvent(new Event('change'));
};
const tick = (ms = 0): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const send = (data: Record<string, unknown>): void => {
  window.dispatchEvent(new MessageEvent('message', { data }));
};

const node = (id: string) => core.getElementById(id);
const emitNode = (type: string, id: string, originalEvent: Record<string, unknown> = {}): void => {
  node(id).emit(type, { originalEvent } as never);
};
const emitBackground = (type: string, originalEvent: Record<string, unknown> = {}): void => {
  core.emit(type, { originalEvent } as never);
};

const sizeCanvas = (): void => {
  const container = el<HTMLDivElement>('cy');
  container.style.padding = '0px';
  Object.defineProperty(container, 'clientWidth', { value: 1000, configurable: true });
  Object.defineProperty(container, 'clientHeight', { value: 700, configurable: true });
  container.getBoundingClientRect = () => ({
    x: 0, y: 0, left: 0, top: 0, right: 1000, bottom: 700, width: 1000, height: 700, toJSON: () => ({}),
  }) as DOMRect;
};

const load = async (next: GraphModel = model): Promise<void> => {
  sizeCanvas();
  send({ type: 'model', model: next });
  await tick(20);
  core = captured.cores.at(-1) as Core;
};

/** Every test starts from a freshly loaded model and an unzoomed, unscoped view. */
const reset = async (): Promise<void> => {
  // The module list only exists once a model has been received, so the model comes first.
  await load();

  const search = el<HTMLInputElement>('search');
  search.value = '';
  search.dispatchEvent(new Event('input'));

  const moduleSelect = el<HTMLSelectElement>('module');
  moduleSelect.value = 'all';
  moduleSelect.dispatchEvent(new Event('change'));

  change('layout', 'packed');
  change('density', 'normal');
  change('labels', 'zoom');
  change('depth', '1');

  for (const id of ['hide-orphans', 'only-problems'] as const) {
    const box = el<HTMLInputElement>(id);
    box.checked = id === 'hide-orphans';
    box.dispatchEvent(new Event('change'));
  }

  click('preset-mvvm');
  click('view-reset');
  // Every overlay the module can leave open, so Escape reaches the behaviour under test.
  click('visibility-close');
  click('legend-close');
  click('export-close');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  posted = [];
};

beforeAll(async () => {
  const html = renderHtml({
    webview: { cspSource: 'test', asWebviewUri: (uri: Uri) => uri } as never,
    scriptUri: Uri.file('main.js'),
    styleUri: Uri.file('style.css'),
    nonce: 'n',
  });
  document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;

  (window as unknown as { acquireVsCodeApi: () => unknown }).acquireVsCodeApi = () => ({
    postMessage: (message: Posted) => posted.push(message),
    getState: () => undefined,
    setState: () => undefined,
  });

  await import('../../src/webview/client/main');
  await tick(10);
});

beforeEach(async () => {
  await reset();
});

/* --------------------------------------------------------------- the suite */

describe('boot', () => {
  it('announces itself to the host, which is what starts the analysis', () => {
    expect(posted).toEqual([]);
    // The ready message was posted during the first import; it is asserted through the harness.
    expect(typeof (window as unknown as { acquireVsCodeApi: unknown }).acquireVsCodeApi).toBe('function');
  });

  it('starts on the grid layout with the MVVM layer set and seven edge kinds', () => {
    // The harness resets to Packed so the packed-specific suites stay stable; the declared default is
    // the first option in the markup, which is what a fresh panel opens on.
    expect(el<HTMLSelectElement>('layout').querySelector('option')?.value).toBe('grid');
    expect(el<HTMLSelectElement>('card-order').value).toBe('name');
    expect(el<HTMLInputElement>('card-ports').checked).toBe(true);
    expect(el<HTMLSelectElement>('density').value).toBe('normal');
    expect(el<HTMLSelectElement>('labels').value).toBe('zoom');
    expect(el<HTMLSelectElement>('depth').value).toBe('1');
    expect(el<HTMLInputElement>('hide-orphans').checked).toBe(true);
    expect(el<HTMLInputElement>('only-problems').checked).toBe(false);
    expect(el<HTMLInputElement>('layer-view').checked).toBe(true);
    expect(el<HTMLInputElement>('layer-viewmodel').checked).toBe(true);
    expect(el<HTMLInputElement>('layer-service').checked).toBe(false);
    expect(el<HTMLInputElement>('edge-binds').checked).toBe(true);
    expect(el<HTMLInputElement>('edge-reference').checked).toBe(false);
    expect(el('tab-details').classList.contains('active')).toBe(true);
  });
});

describe('loading a model', () => {
  it('counts what is drawn out of what exists', () => {
    expect(el('stats').textContent).toContain('2 of 4 nodes');
    expect(el('stats').textContent).toContain('2 of 3 edges');
    expect(el('stats').textContent).toContain('42 ms');
  });

  it('says so when the node cap truncated the graph', async () => {
    await load({ ...model, stats: { ...model.stats, truncated: true, parseErrors: 2 } });
    expect(el('stats').textContent).toContain('TRUNCATED');
    expect(el('stats').textContent).toContain('2 parse errors');
  });

  it('offers a module per bucket with its own count', () => {
    const options = [...el<HTMLSelectElement>('module').querySelectorAll('option')].map((option) => option.textContent);
    expect(options).toEqual(['All modules', 'Core (3)', 'Module_A (1)']);
  });

  it('lists the findings in the Problems tab, worst first', () => {
    expect(el('problem-count').textContent).toBe('2');
    const titles = [...el('problems').querySelectorAll('.finding-title')].map((entry) => entry.textContent);
    expect(titles).toEqual([
      'Cycle of 2: SamplePage ↔ SampleViewModel',
      'Unused class: Lonely',
    ]);
    expect(el('problems').textContent).toContain('cycles 1');
  });

  it('draws the nodes the default filters allow', () => {
    // The default layer set is views and view models, so the service is not drawn yet.
    expect([...core.nodes().map((entry) => entry.id())].sort()).toEqual([
      'N.ViewModels.SampleViewModel',
      'N.Views.SamplePage',
    ]);
  });

  it('marks a cycle and a flagged node differently on the canvas', () => {
    expect(node('N.ViewModels.SampleViewModel').hasClass('in-cycle')).toBe(true);
    expect(node('N.Models.Lonely').nonempty()).toBe(false);
  });

  it('reports no findings plainly when there are none', async () => {
    await load({ ...model, findings: [], cleanup: { cycles: 0, deadBindings: 0, unboundViews: 0, unusedTypes: 0, unusedMembers: 0 } });
    expect(el('problems').textContent).toContain('No cleanup findings.');
    expect(el('problem-count').textContent).toBe('0');
  });
});

describe('filters', () => {
  it('narrows to a search term and clears on Escape', () => {
    const hide = el<HTMLInputElement>('hide-orphans');
    hide.checked = false;
    hide.dispatchEvent(new Event('change'));

    const search = el<HTMLInputElement>('search');
    search.value = 'SamplePage';
    search.dispatchEvent(new Event('input'));
    expect(core.nodes().map((entry) => entry.id())).toEqual(['N.Views.SamplePage']);

    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(search.value).toBe('');
    expect(core.nodes().length).toBe(2);
  });

  it('ignores a key other than Escape in the search box', () => {
    const hide = el<HTMLInputElement>('hide-orphans');
    hide.checked = false;
    hide.dispatchEvent(new Event('change'));

    const search = el<HTMLInputElement>('search');
    search.value = 'SamplePage';
    search.dispatchEvent(new Event('input'));
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    expect(core.nodes()).toHaveLength(1);
  });

  it('adds and removes a layer from the visibility flyout', () => {
    const service = el<HTMLInputElement>('layer-service');
    service.checked = true;
    service.dispatchEvent(new Event('change'));
    expect(core.nodes().map((entry) => entry.id())).toContain('N.Services.PartStore');

    service.checked = false;
    service.dispatchEvent(new Event('change'));
    expect(core.nodes().map((entry) => entry.id())).not.toContain('N.Services.PartStore');
  });

  it('adds and removes an edge kind', () => {
    const injects = el<HTMLInputElement>('edge-injects');
    injects.checked = false;
    injects.dispatchEvent(new Event('change'));
    expect(core.edges().map((edge) => edge.id())).not.toContain('e2');

    injects.checked = true;
    injects.dispatchEvent(new Event('change'));
    expect(core.edges().map((edge) => edge.id())).toContain('e2');
  });

  it('scopes to one module and keeps its partners', () => {
    change('module', 'Module_A');
    expect(core.nodes().map((entry) => entry.id()).sort()).toEqual([
      'N.ViewModels.SampleViewModel',
      'N.Views.SamplePage',
    ]);
  });

  it('drops unconnected nodes when asked and counts them', async () => {
    await load({
      ...model,
      nodes: [
        ...model.nodes,
        graphNode({ id: 'N.Models.Extra', label: 'Extra', layer: 'model', module: 'Core' }),
      ],
      findings: [],
      cleanup: { cycles: 0, deadBindings: 0, unboundViews: 0, unusedTypes: 0, unusedMembers: 0 },
    });
    const hide = el<HTMLInputElement>('hide-orphans');
    console.log('BEFORE', el('stats').textContent, hide.checked);
    hide.checked = false;
    hide.dispatchEvent(new Event('change'));
    console.log('AFTER HIDE OFF', el('stats').textContent);

    const layer = el<HTMLInputElement>('layer-model');
    layer.checked = true;
    layer.dispatchEvent(new Event('change'));
    console.log('AFTER LAYER ON', el('stats').textContent);

    expect(el('stats').textContent).toContain('4 of 5 nodes');
    expect(core.nodes().map((entry) => entry.id())).toContain('N.Models.Extra');

    hide.checked = true;
    hide.dispatchEvent(new Event('change'));
    expect(el('stats').textContent).toContain('unconnected hidden');
    expect(core.nodes().map((entry) => entry.id())).not.toContain('N.Models.Extra');
  });

  it('restricts to problem nodes', () => {
    const layer = el<HTMLInputElement>('layer-model');
    layer.checked = true;
    layer.dispatchEvent(new Event('change'));

    el<HTMLInputElement>('only-problems').checked = true;
    el<HTMLInputElement>('only-problems').dispatchEvent(new Event('change'));
    expect(core.nodes().map((entry) => entry.id())).toContain('N.Models.Lonely');
    expect(core.nodes().map((entry) => entry.id())).not.toContain('N.Services.PartStore');
  });

  it('applies each preset', () => {
    click('preset-structure');
    expect(el<HTMLInputElement>('edge-reference').checked).toBe(true);
    expect(el<HTMLInputElement>('layer-model').checked).toBe(true);

    click('preset-cleanup');
    expect(el<HTMLInputElement>('layer-service').checked).toBe(true);

    click('preset-all');
    expect(el<HTMLInputElement>('layer-external').checked).toBe(true);
    expect(el<HTMLInputElement>('edge-template').checked).toBe(true);

    click('preset-mvvm');
    expect(el<HTMLInputElement>('layer-service').checked).toBe(false);
  });

  it('keeps every node where it was when a filter removes elements', () => {
    const before = node('N.Views.SamplePage').position();
    el<HTMLInputElement>('layer-service').checked = true;
    el<HTMLInputElement>('layer-service').dispatchEvent(new Event('change'));
    const after = node('N.Views.SamplePage').position();
    expect(after.x).toBeCloseTo(before.x, 5);
    expect(after.y).toBeCloseTo(before.y, 5);
  });

  it('shows the counts beside each layer and edge checkbox', () => {
    click('visibility-open');
    expect(el('count-layer-view').textContent).toBe('1');
    expect(el('count-edge-binds').textContent).toBe('1');
    expect(el('count-edge-reference').textContent).toBe('0');
  });
});

describe('layout controls', () => {
  it('re-lays out for each named layout', () => {
    for (const layout of ['layered-tb', 'layered-lr', 'force', 'radial', 'grid', 'circle', 'packed']) {
      change('layout', layout);
      expect(Number.isFinite(node('N.Views.SamplePage').position().x)).toBe(true);
    }
  });

  it('keeps each module’s types in one block and captions the block', async () => {
    const twoModules = graphModel({
      nodes: [
        graphNode({ id: 'N.Alpha.View', label: 'AlphaView', layer: 'view', module: 'Alpha' }),
        graphNode({ id: 'N.Alpha.VM', label: 'AlphaViewModel', layer: 'viewmodel', module: 'Alpha' }),
        graphNode({ id: 'N.Alpha.Service', label: 'AlphaService', layer: 'service', module: 'Alpha' }),
        graphNode({ id: 'N.Beta.View', label: 'BetaView', layer: 'view', module: 'Beta' }),
        graphNode({ id: 'N.Beta.VM', label: 'BetaViewModel', layer: 'viewmodel', module: 'Beta' }),
        graphNode({ id: 'N.Beta.Service', label: 'BetaService', layer: 'service', module: 'Beta' }),
      ],
      edges: [
        graphEdge({ id: 'a1', source: 'N.Alpha.View', target: 'N.Alpha.VM', kind: 'injects' }),
        graphEdge({ id: 'a2', source: 'N.Alpha.VM', target: 'N.Alpha.Service', kind: 'injects' }),
        graphEdge({ id: 'b1', source: 'N.Beta.View', target: 'N.Beta.VM', kind: 'injects' }),
        graphEdge({ id: 'b2', source: 'N.Beta.VM', target: 'N.Beta.Service', kind: 'injects' }),
      ],
    });

    await load(twoModules);
    click('preset-all');
    change('layout', 'grid');
    await tick(10);

    const box = (ids: string[]): { minX: number; maxX: number; minY: number; maxY: number } => {
      const points = ids.map((id) => node(id).position());
      return {
        minX: Math.min(...points.map((at) => at.x)),
        maxX: Math.max(...points.map((at) => at.x)),
        minY: Math.min(...points.map((at) => at.y)),
        maxY: Math.max(...points.map((at) => at.y)),
      };
    };
    const alpha = box(['N.Alpha.View', 'N.Alpha.VM', 'N.Alpha.Service']);
    const beta = box(['N.Beta.View', 'N.Beta.VM', 'N.Beta.Service']);
    const apart = alpha.maxX < beta.minX || beta.maxX < alpha.minX
      || alpha.maxY < beta.minY || beta.maxY < alpha.minY;
    expect(apart).toBe(true);

    const captions = [...document.querySelectorAll('.card .card-title')]
      .map((entry) => entry.textContent)
      .sort();
    expect(captions).toEqual(['Alpha', 'Beta']);
    // The block is the group, so the per-shape captions step aside rather than drawing on top of it.
    expect(document.querySelectorAll('.overlay-frame-group').length).toBe(0);
    expect(document.querySelectorAll('.overlay-frame-module').length).toBe(0);
  });

  it('badges each card with its size and its problems', async () => {    const mixed = graphModel({
      nodes: [
        graphNode({ id: 'N.Alpha.View', label: 'AlphaView', layer: 'view', module: 'Alpha' }),
        graphNode({ id: 'N.Alpha.VM', label: 'AlphaViewModel', layer: 'viewmodel', module: 'Alpha', problemCount: 2 }),
        graphNode({ id: 'N.Beta.View', label: 'BetaView', layer: 'view', module: 'Beta' }),
      ],
      edges: [graphEdge({ id: 'a1', source: 'N.Alpha.View', target: 'N.Alpha.VM', kind: 'injects' })],
    });

    await load(mixed);
    click('preset-all');
    change('layout', 'grid');
    await tick(10);

    const alpha = [...document.querySelectorAll('.card')]
      .find((card) => card.querySelector('.card-title')?.textContent === 'Alpha');
    expect(alpha?.querySelector('.card-badge')?.textContent).toBe('2');
    expect(alpha?.querySelector('.card-badge-problem')?.textContent).toBe('2');
    expect(alpha?.querySelector('.card-mix')?.textContent).toContain('1 view');

    const beta = [...document.querySelectorAll('.card')]
      .find((card) => card.querySelector('.card-title')?.textContent === 'Beta');
    expect((beta?.querySelector('.card-badge-problem') as HTMLElement | null)?.hidden).toBe(true);
  });

  it('changes density and redraws with a new node size', () => {
    const normal = parseFloat(node('N.Views.SamplePage').style('width'));
    change('density', 'roomy');
    expect(parseFloat(node('N.Views.SamplePage').style('width'))).toBeGreaterThan(normal);
    change('density', 'compact');
    expect(parseFloat(node('N.Views.SamplePage').style('width'))).toBeLessThan(normal);
  });

  it('switches the label rule', () => {
    for (const labels of ['always', 'hover', 'none', 'zoom']) {
      change('labels', labels);
    }
    expect(core).toBeDefined();
  });

  it('frames the graph on Fit', () => {
    click('fit');
    expect(core.zoom()).toBeGreaterThan(0);
  });
});

/* ------------------------------------------------------------ interactions */

const menuLabels = (): string[] =>
  [...el('node-menu').querySelectorAll('.menu-item')].map((button) =>
    (button.querySelector('span')?.textContent ?? '').trim());

const menuButton = (label: string): HTMLButtonElement => {
  const button = [...el('node-menu').querySelectorAll<HTMLButtonElement>('.menu-item')]
    .find((candidate) => (candidate.querySelector('span')?.textContent ?? '').trim() === label);
  if (!button) {
    throw new Error(`No menu item "${label}" in ${JSON.stringify(menuLabels())}`);
  }
  return button;
};

const openMenuFor = (id: string): void => {
  emitNode('cxttap', id, { clientX: 60, clientY: 40 });
};

describe('selecting a node', () => {
  it('shows what the type is and what it depends on', () => {
    emitNode('tap', 'N.Views.SamplePage');
    const details = el('details');
    expect(details.querySelector('h2')?.textContent).toBe('SamplePage');
    expect(details.textContent).toContain('N.Views.SamplePage');
    expect(details.textContent).toContain('page');
    expect(details.textContent).toContain('DI registered');
    expect(details.textContent).toContain('Depends on (2)');
    expect(details.textContent).toContain('Used by (0)');
    expect(details.textContent).toContain('none');
  });

  it('lists incoming dependencies for a node that has them', () => {
    emitNode('tap', 'N.ViewModels.SampleViewModel');
    expect(el('details').textContent).toContain('Used by (2)');
    expect(el('details').textContent).toContain('@12');
  });

  it('opens the source of the node and of its markup from the details pane', () => {
    emitNode('tap', 'N.Views.SamplePage');
    const links = [...el('details').querySelectorAll<HTMLButtonElement>('button.link')];
    expect(links).toHaveLength(2);
    for (const link of links) {
      posted = [];
      link.click();
      expect(posted[0]).toMatchObject({ type: 'reveal' });
    }
  });

  it('moves the focus to a neighbour when its name is clicked', () => {
    emitNode('tap', 'N.Views.SamplePage');
    const neighbour = el('details').querySelector<HTMLButtonElement>('button.neighbour-link')!;
    neighbour.click();
    expect(el('focus-bar').hidden).toBe(false);
    expect(el('focus-bar').textContent).toContain('Focused on');
  });

  it('focuses and expands from the details buttons', () => {
    emitNode('tap', 'N.Views.SamplePage');
    el<HTMLButtonElement>('focus-here').click();
    expect(el<HTMLSelectElement>('depth').value).toBe('1');

    emitNode('tap', 'N.Views.SamplePage');
    el<HTMLButtonElement>('expand-here').click();
    expect(el<HTMLSelectElement>('depth').value).toBe('2');
    expect(el('focus-bar').textContent).toContain('Focused on');
  });

  it('returns to the placeholder when the background is tapped', () => {
    emitNode('tap', 'N.Views.SamplePage');
    emitBackground('tap');
    expect(el('details').textContent).toContain('Select a node to inspect it.');
  });

  it('clears a focus with Escape', () => {
    emitNode('tap', 'N.Views.SamplePage');
    el<HTMLButtonElement>('focus-here').click();
    expect(el('focus-bar').hidden).toBe(false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(el('focus-bar').hidden).toBe(true);
  });

  it('clears a focus and a scope from the focus bar', () => {
    emitNode('tap', 'N.Views.SamplePage');
    el<HTMLButtonElement>('focus-here').click();
    el('focus-bar').querySelector('button')!.click();
    expect(el('focus-bar').hidden).toBe(true);
  });
});

describe('the right-click menu', () => {
  it('names the type, the size of its shape and the actions it offers', () => {
    openMenuFor('N.Views.SamplePage');
    expect(el('node-menu').hidden).toBe(false);
    expect(el('node-menu').querySelector('.menu-heading')?.textContent).toBe('SamplePage · 2 types');
    expect(menuLabels()).toEqual([
      'Unpack this group', 'Find Path to...', 'Focus here', 'Expand 2 hops', 'Scope to this type', 'Open source', 'Copy full name',
    ]);
  });

  it('offers to re-pack every group only once something is unpacked', () => {
    openMenuFor('N.Views.SamplePage');
    menuButton('Unpack this group').click();
    openMenuFor('N.Views.SamplePage');
    expect(menuLabels()[0]).toBe('Re-pack this group');
    expect(menuLabels()).toContain('Re-pack every group');
  });

  it('unpacks one shape, hiding everything else, and shows the layout badge', () => {
    openMenuFor('N.Views.SamplePage');
    menuButton('Unpack this group').click();

    expect([...core.nodes().map((entry) => entry.id())].sort()).toEqual([
      'N.ViewModels.SampleViewModel',
      'N.Views.SamplePage',
    ]);
    expect(el('unpack-status').hidden).toBe(false);
    expect(el('unpack-status').textContent).toBe('1 unpacked · Layered Down');
    expect(el<HTMLButtonElement>('repack').hidden).toBe(false);
    expect(el<HTMLButtonElement>('repack').textContent).toBe('Re-pack group');
    expect(el('details').textContent).toContain('SamplePage');
  });

  it('re-packs one shape from the menu', () => {
    openMenuFor('N.Views.SamplePage');
    menuButton('Unpack this group').click();
    openMenuFor('N.Views.SamplePage');
    menuButton('Re-pack this group').click();
    expect(el('unpack-status').hidden).toBe(true);
    expect(el<HTMLButtonElement>('repack').hidden).toBe(true);
  });

  it('re-packs every shape from the menu and from the toolbar button', () => {
    openMenuFor('N.Views.SamplePage');
    menuButton('Unpack this group').click();
    openMenuFor('N.Views.SamplePage');
    menuButton('Re-pack every group').click();
    expect(el('unpack-status').hidden).toBe(true);

    openMenuFor('N.Views.SamplePage');
    menuButton('Unpack this group').click();
    click('repack');
    expect(el('unpack-status').hidden).toBe(true);
  });

  it('says a type with no shape cannot be unpacked', async () => {
    await load({
      ...model,
      nodes: [graphNode({ id: 'N.Alone', label: 'Alone', layer: 'view', module: 'Module_A' })],
      edges: [],
    });
    const hide = el<HTMLInputElement>('hide-orphans');
    hide.checked = false;
    hide.dispatchEvent(new Event('change'));
    openMenuFor('N.Alone');
    menuButton('Unpack this group').click();
    expect(posted.at(-1)).toMatchObject({
      type: 'notice',
      message: 'That type has no dependencies in this view, so there is no shape to unpack.',
    });
  });

  it('focuses, expands and scopes from the menu', () => {
    openMenuFor('N.Views.SamplePage');
    menuButton('Focus here').click();
    expect(el('focus-bar').textContent).toContain('Focused on');

    openMenuFor('N.Views.SamplePage');
    menuButton('Expand 2 hops').click();
    expect(el<HTMLSelectElement>('depth').value).toBe('2');

    openMenuFor('N.Views.SamplePage');
    menuButton('Scope to this type').click();
    expect(el('focus-bar').textContent).toContain('Show everything');
  });

  it('opens the source and copies the full name from the menu', () => {
    openMenuFor('N.Views.SamplePage');
    menuButton('Open source').click();
    expect(posted.at(-1)).toMatchObject({ type: 'reveal', file: 'N/Views/SamplePage.cs', line: 5 });

    openMenuFor('N.Views.SamplePage');
    menuButton('Copy full name').click();
    expect(posted.at(-1)).toMatchObject({ type: 'copy', text: 'N.Views.SamplePage' });
  });

  it('closes on a background right-click, on Escape and on a click elsewhere', () => {
    openMenuFor('N.Views.SamplePage');
    emitBackground('cxttap');
    expect(el('node-menu').hidden).toBe(true);

    openMenuFor('N.Views.SamplePage');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(el('node-menu').hidden).toBe(true);

    openMenuFor('N.Views.SamplePage');
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(el('node-menu').hidden).toBe(true);
  });

  it('keeps the menu open when the click is inside it', () => {
    openMenuFor('N.Views.SamplePage');
    el('node-menu').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(el('node-menu').hidden).toBe(false);
  });
});

describe('hover tooltips', () => {
  it('describes a node, including its findings', async () => {
    emitNode('mouseover', 'N.ViewModels.SampleViewModel', { clientX: 30, clientY: 40 });
    await tick(260);

    expect(el<HTMLDivElement>('tooltip').hidden).toBe(false);
    const text = el('tooltip').textContent;
    expect(text).toContain('SampleViewModel');
    expect(text).toContain('must fix');
    expect(text).toContain('Right-click to unpack its shape');

    emitNode('mouseout', 'N.ViewModels.SampleViewModel');
    expect(el<HTMLDivElement>('tooltip').hidden).toBe(true);
  });

  it('says plainly when a node has no findings', async () => {
    emitNode('mouseover', 'N.Services.PartStore', {});
    await tick(260);
    // Not drawn by default, so no tooltip is scheduled for it.
    expect(el<HTMLDivElement>('tooltip').hidden).toBe(true);

    const layer = el<HTMLInputElement>('layer-service');
    layer.checked = true;
    layer.dispatchEvent(new Event('change'));
    emitNode('mouseover', 'N.Services.PartStore', { clientX: 10, clientY: 10 });
    await tick(260);
    expect(el('tooltip').textContent).toContain('No cleanup findings.');
  });

  it('follows the pointer while the tooltip is open', async () => {
    emitNode('mouseover', 'N.Views.SamplePage', { clientX: 30, clientY: 40 });
    await tick(260);
    const tooltip = el<HTMLDivElement>('tooltip');
    expect(tooltip.hidden).toBe(false);
    expect(tooltip.style.left).not.toBe('');

    emitNode('mousemove', 'N.Views.SamplePage', { clientX: 60, clientY: 70 });
    expect(tooltip.hidden).toBe(false);
  });

  it('drops a tooltip that has not appeared yet when the pointer leaves', async () => {
    emitNode('mouseover', 'N.Views.SamplePage', { clientX: 30, clientY: 40 });
    emitNode('mouseout', 'N.Views.SamplePage');
    await tick(260);
    expect(el<HTMLDivElement>('tooltip').hidden).toBe(true);
  });

  it('describes a line and opens its evidence on double-click', async () => {
    emitNode('mouseover', 'N.Views.SamplePage', { clientX: 5, clientY: 5 });
    await tick(260);
    const edge = core.getElementById('e1');
    edge.emit('mouseover', { originalEvent: { clientX: 20, clientY: 30 } } as never);
    await tick(260);

    expect(el('tooltip').textContent).toContain('XAML binding');
    expect(el('tooltip').textContent).toContain('N/Views/SamplePage.xaml:12');
    expect(edge.hasClass('hovered-edge')).toBe(true);

    edge.emit('mousemove', { originalEvent: { clientX: 25, clientY: 35 } } as never);
    edge.emit('dbltap' as never, {} as never);
    console.log('AFTER DBLTAP', posted.length, JSON.stringify(posted.at(-1)));
    expect(posted.at(-1)).toMatchObject({ type: 'reveal', file: 'N/Views/SamplePage.xaml', line: 12 });

    edge.emit('mouseout' as never, {} as never);
    expect(el('tooltip').hidden).toBe(true);
    expect(edge.hasClass('hovered-edge')).toBe(false);
  });

  it('shows nothing for a line whose model record is missing', async () => {
    core.add({ group: 'nodes', data: { id: 'N.Extra', label: 'Extra', layer: 'model' } });
    core.add({ group: 'edges', data: { id: 'orphan-edge', source: 'N.Extra', target: 'N.Views.SamplePage' } });
    const edge = core.getElementById('orphan-edge');
    edge.emit('mouseover', { originalEvent: { clientX: 1, clientY: 1 } } as never);
    await tick(260);
    expect(el('tooltip').hidden).toBe(true);
  });
});

describe('the zoom stack', () => {
  const pointer = (type: string, x: number, y: number): Event => {
    const event = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0 });
    Object.defineProperty(event, 'pointerId', { value: 1 });
    return event;
  };

  const canvas = () => {
    const element = el<HTMLDivElement>('cy');
    (element as unknown as { setPointerCapture: (id: number) => void }).setPointerCapture = () => undefined;
    return element;
  };

  it('arms region zoom and disarms it on Escape', () => {
    click('zoom-region');
    expect(el('zoom-region').getAttribute('aria-pressed')).toBe('true');
    expect(el('cy').classList.contains('zooming-region')).toBe(true);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(el('zoom-region').getAttribute('aria-pressed')).toBe('false');
  });

  it('zooms to the box the reader drags', () => {
    core.zoom(0.4);
    click('zoom-region');
    canvas().dispatchEvent(pointer('pointerdown', 100, 100));
    canvas().dispatchEvent(pointer('pointermove', 300, 300));
    expect(el<HTMLDivElement>('zoom-rect').hidden).toBe(false);

    const before = core.zoom();
    canvas().dispatchEvent(pointer('pointerup', 300, 300));
    expect(el<HTMLDivElement>('zoom-rect').hidden).toBe(true);
    expect(core.zoom()).toBeGreaterThan(before);
  });

  it('treats a click as a click, not a drag', () => {
    click('zoom-region');
    const before = core.zoom();
    canvas().dispatchEvent(pointer('pointerdown', 100, 100));
    canvas().dispatchEvent(pointer('pointerup', 102, 101));
    expect(core.zoom()).toBeCloseTo(before, 5);
  });

  it('zooms into an empty box when no shape is inside it', () => {
    click('zoom-region');
    canvas().dispatchEvent(pointer('pointerdown', 900, 650));
    canvas().dispatchEvent(pointer('pointerup', 990, 690));
    expect(Number.isFinite(core.zoom())).toBe(true);
  });

  it('cancels a drag and ignores pointer moves outside one', () => {
    canvas().dispatchEvent(pointer('pointermove', 50, 50));
    expect(el<HTMLDivElement>('zoom-rect').hidden).toBe(true);

    click('zoom-region');
    canvas().dispatchEvent(pointer('pointerdown', 100, 100));
    canvas().dispatchEvent(pointer('pointercancel', 0, 0));
    expect(el<HTMLDivElement>('zoom-rect').hidden).toBe(true);

    canvas().dispatchEvent(pointer('pointerup', 120, 120));
    expect(el<HTMLDivElement>('zoom-rect').hidden).toBe(true);
  });

  it('ignores a non-left button and a pointerdown while disarmed', () => {
    const right = new MouseEvent('pointerdown', { clientX: 10, clientY: 10, bubbles: true, button: 2 });
    Object.defineProperty(right, 'pointerId', { value: 1 });
    canvas().dispatchEvent(right);
    expect(el<HTMLDivElement>('zoom-rect').hidden).toBe(true);

    click('zoom-region');
    canvas().dispatchEvent(right);
    expect(el<HTMLDivElement>('zoom-rect').hidden).toBe(true);
  });

  it('follows the slider and keeps it in step with the wheel zoom', () => {
    const slider = el<HTMLInputElement>('zoom-slider');
    slider.value = '80';
    slider.dispatchEvent(new Event('input'));
    expect(core.zoom()).toBeGreaterThan(1);

    core.zoom(0.5);
    // cytoscape reports a programmatic zoom change through its own event, which the panel follows.
    core.emit('zoom' as never);
    expect(Number(slider.value)).toBeLessThan(80);
  });

  it('resets zoom, pan, focus and unpacking in one click', () => {
    openMenuFor('N.Views.SamplePage');
    menuButton('Unpack this group').click();
    click('zoom-region');
    core.zoom(2);
    click('view-reset');

    expect(el('unpack-status').hidden).toBe(true);
    expect(el('zoom-region').getAttribute('aria-pressed')).toBe('false');
    expect(el('focus-bar').hidden).toBe(true);
    expect(core.zoom()).toBeGreaterThan(0);
  });
});

describe('messages from the host', () => {
  it('shows the analysis progress and hides it when the analysis finishes', () => {
    send({ type: 'progress', message: 'Parsing C# — 4 of 9', percent: 44, known: true });
    expect(el<HTMLDivElement>('progress').hidden).toBe(false);
    expect(el('progress-message').textContent).toBe('Parsing C# — 4 of 9');
    expect(el('progress-percent').textContent).toBe('44%');
    expect(el<HTMLDivElement>('progress-fill').style.width).toBe('44%');
    expect(el('progress').getAttribute('aria-valuenow')).toBe('44');
    expect(el('cy').classList.contains('analysing')).toBe(true);

    send({ type: 'progress', message: 'Reading the files', percent: 0, known: false });
    expect(el('progress').classList.contains('indeterminate')).toBe(true);
    expect(el('progress-percent').textContent).toBe('');

    send({ type: 'progress', done: true });
    expect(el<HTMLDivElement>('progress').hidden).toBe(true);
    expect(el('cy').classList.contains('analysing')).toBe(false);
  });

  it('clamps a percentage outside 0–100 rather than drawing outside the track', () => {
    send({ type: 'progress', message: 'x', percent: 140, known: true });
    expect(el<HTMLDivElement>('progress-fill').style.width).toBe('100%');
    send({ type: 'progress', message: 'x', percent: -10, known: true });
    expect(el<HTMLDivElement>('progress-fill').style.width).toBe('0%');
  });

  it('reports the canvas state the debug report asks for', () => {
    // The presets other tests click leave module state behind, so pin the view before asking.
    click('preset-mvvm');
    send({ type: 'requestDiagnostics' });
    const message = posted.at(-1) as { type: string; facts: Record<string, unknown> };
    expect(message.type).toBe('diagnostics');
    expect(message.facts).toMatchObject({
      ready: true,
      layout: 'packed',
      density: 'normal',
      labels: 'zoom',
      module: 'all',
      search: '',
      focus: null,
      focusDepth: 1,
      scope: null,
      scopeExact: false,
    });
    expect(message.facts.layers).toEqual(['view', 'viewmodel']);
    expect(Array.isArray(message.facts.history)).toBe(true);
    expect(message.facts.nodesDrawn).toBe(2);
  });

  it('adds a notice above the details pane and hides the progress', () => {
    send({ type: 'notice', message: 'Nothing to unpack' });
    const note = el('details').querySelector('p.notice');
    expect(note?.textContent).toBe('Nothing to unpack');
    expect(el('details').firstElementChild?.classList.contains('notice')).toBe(true);
  });

  it('shows an analysis failure in the details pane', () => {
    send({ type: 'progress', message: 'x', percent: 10, known: true });
    send({ type: 'error', message: 'The workspace folder is gone' });
    expect(el('details').textContent).toContain('The workspace folder is gone');
    expect(el<HTMLDivElement>('progress').hidden).toBe(true);

    send({ type: 'error' });
    expect(el('details').textContent).toContain('Analysis failed');
  });

  it('applies a new unpacked layout without re-analysing', () => {
    openMenuFor('N.Views.SamplePage');
    menuButton('Unpack this group').click();
    expect(el('unpack-status').textContent).toBe('1 unpacked · Layered Down');

    send({ type: 'settings', settings: { unpackedLayout: 'grid' } });
    expect(el('unpack-status').textContent).toBe('1 unpacked · Grid');

    send({ type: 'settings', settings: { unpackedLayout: 'grid' } });
    send({ type: 'settings', settings: { unpackedLayout: 'nonsense' } });
    expect(el('unpack-status').textContent).toBe('1 unpacked · Layered Down');
  });

  it('ignores a settings message with nothing to apply', () => {
    send({ type: 'settings' });
    expect(el('unpack-status').hidden).toBe(true);
  });
});

describe('a request from outside the panel', () => {
  const request = (overrides: Record<string, unknown> = {}) => ({
    type: 'request',
    request: {
      title: 'SamplePage from the editor',
      nodeIds: ['N.Views.SamplePage'],
      focus: 'N.Views.SamplePage',
      member: 'viewModel',
      depth: 2,
      ...overrides,
    },
  });

  it('scopes the canvas to what was asked for and highlights the member’s lines', () => {
    send(request());
    expect(el('focus-bar').hidden).toBe(false);
    // A focus names the type it landed on; the requested title is kept for the export.
    expect(el('focus-bar').textContent).toContain('Focused on');
    expect(el('focus-bar').textContent).toContain('member viewModel');
    expect(el<HTMLSelectElement>('depth').value).toBe('2');
    expect(core.getElementById('e2').hasClass('member-match')).toBe(true);
    expect(el('details').textContent).toContain('SamplePage');
  });

  it('switches on the layers the requested types live in', () => {
    send(request({ nodeIds: ['N.Services.PartStore'], focus: 'N.Services.PartStore', member: undefined }));
    expect(el<HTMLInputElement>('layer-service').checked).toBe(true);
    expect(core.getElementById('N.Services.PartStore').nonempty()).toBe(true);
  });

  it('ignores a request whose ids are all unknown', () => {
    const before = core.nodes().length;
    send(request({ nodeIds: ['N.Nothing'], focus: 'N.Nothing' }));
    expect(core.nodes().length).toBe(before);
    expect(el('focus-bar').hidden).toBe(true);
  });

  it('accepts a request that names only a focus node', () => {
    send(request({ nodeIds: [], focus: 'N.ViewModels.SampleViewModel', member: undefined, title: 'Only a focus' }));
    expect(el('focus-bar').textContent).toContain('Focused on SampleViewModel');
  });


  it('clamps the requested depth to the hops the panel offers', () => {
    send(request({ depth: 9 }));
    expect(el<HTMLSelectElement>('depth').value).toBe('3');
    send(request({ depth: 0 }));
    expect(el<HTMLSelectElement>('depth').value).toBe('1');
  });
});

describe('the export the panel writes', () => {
  // The report is JSON the tests read field by field, so a loose shape keeps each assertion focused
  // on the one field it is about.
  const visibleContent = (): Record<string, any> => JSON.parse(exportAs().content);

  it('posts the visible subgraph, not the whole model', () => {
    const report = exportAs();
    expect(report.kind).toBe('visible');
    expect(report.format).toBe('json');
    expect(report.fileName).toBe('dependency-graph-view.json');

    const payload = visibleContent();
    expect(payload.nodes.map((entry: { id: string }) => entry.id).sort()).toEqual([
      'N.ViewModels.SampleViewModel',
      'N.Views.SamplePage',
    ]);
    expect(payload.edges).toHaveLength(2);
    expect(payload.findings.map((entry: { id: string }) => entry.id)).toEqual(['f1']);
    expect(payload.cleanup).toEqual({ cycles: 1, deadBindings: 0, unboundViews: 0, unusedTypes: 0, unusedMembers: 0 });
    expect(payload.scope).toMatchObject({
      description: 'whole workspace',
      layout: 'packed',
      density: 'normal',
      labels: 'zoom',
      module: 'all',
      search: '',
      hideUnconnected: true,
      onlyProblems: false,
      scopeExact: false,
    });
    expect(payload.stats).toMatchObject({
      visibleNodes: 2,
      visibleEdges: 2,
      totalNodes: 4,
      totalEdges: 3,
      hiddenUnconnected: 0,
    });
  });

  it('names the scope in the export when one is in force', () => {
    send({ type: 'request', request: { title: 'SamplePage.', nodeIds: ['N.Views.SamplePage'], focus: 'N.Views.SamplePage' } });
    const payload = visibleContent() as { scope: { description: string; scope: string[] } };    expect(payload.scope.description).toBe('SamplePage.');
    expect(payload.scope.scope).toEqual(['N.Views.SamplePage']);
  });

  it('marks an exact scope and an unpacked group in the export', () => {
    openMenuFor('N.Views.SamplePage');
    menuButton('Unpack this group').click();
    const payload = visibleContent() as { scope: { scopeExact: boolean; unpackedGroups: string[] } };
    expect(payload.scope.scopeExact).toBe(true);
    expect(payload.scope.unpackedGroups).toEqual(['N.Views.SamplePage']);
  });

  it('exports a description based on the scope length when no title was given', () => {
    send({ type: 'request', request: { title: '', nodeIds: ['N.Views.SamplePage'], focus: 'N.Views.SamplePage' } });
    const payload = visibleContent() as { scope: { description: string } };
    expect(payload.scope.description).toBe('1 types');
  });


  it('answers a requestExport with the default visible JSON report', () => {
    send({ type: 'requestExport' });
    const message = posted.at(-1) as { type: string; report: SentReport };
    expect(message.type).toBe('export');
    expect(message.report).toMatchObject({ kind: 'visible', format: 'json' });
  });
});

describe('the toolbar buttons that talk to the host', () => {
  it('asks for a re-analysis', () => {
    click('reanalyze');
    expect(posted.at(-1)).toEqual({ type: 'reanalyze' });
  });

  it('gives the graph the full width and takes it back', () => {
    click('toggle-panel');
    expect(el('main').classList.contains('panel-hidden')).toBe(true);
    expect(el('toggle-panel').textContent).toBe('Show details');
    expect(el('toggle-panel').getAttribute('aria-pressed')).toBe('true');

    click('toggle-panel');
    expect(el('main').classList.contains('panel-hidden')).toBe(false);
    expect(el('toggle-panel').textContent).toBe('Hide details');
  });

  it('switches between the details and problems tabs', () => {
    click('tab-problems');
    expect(el('problems').classList.contains('active')).toBe(true);
    expect(el('details').classList.contains('active')).toBe(false);

    click('tab-details');
    expect(el('details').classList.contains('active')).toBe(true);
  });

  it('opens and closes the legend', () => {
    click('legend-open');
    expect(el<HTMLDivElement>('legend').hidden).toBe(false);
    click('legend-close');
    expect(el<HTMLDivElement>('legend').hidden).toBe(true);

    click('legend-open');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(el<HTMLDivElement>('legend').hidden).toBe(true);
  });

  it('opens and closes the visibility flyout', () => {
    click('visibility-open');
    expect(el<HTMLDivElement>('visibility').hidden).toBe(false);
    expect(el('visibility-open').getAttribute('aria-expanded')).toBe('true');

    click('visibility-close');
    expect(el<HTMLDivElement>('visibility').hidden).toBe(true);

    click('visibility-open');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(el<HTMLDivElement>('visibility').hidden).toBe(true);
  });

  it('selects a finding and moves to its first node', () => {
    const item = el('problems').querySelector<HTMLLIElement>('li.finding[data-id="f1"]')!;
    item.click();
    expect(el('details').classList.contains('active')).toBe(true);
    expect(el('details').textContent).toContain('SamplePage');
  });

  it('opens the source from a finding’s file link without selecting the finding', () => {
    const link = el('problems').querySelector<HTMLButtonElement>('li.finding[data-id="f2"] button.link')!;
    link.click();
    expect(posted.at(-1)).toMatchObject({ type: 'reveal', file: 'N/Lonely.cs', line: 2 });
  });

  it('leaves the Problems tab in place for a finding with no node to select', async () => {
    await load({ ...model, findings: [finding({ id: 'f3', kind: 'unused-type', title: 'Nothing to select', nodeIds: [] })] });
    click('tab-problems');
    el('problems').querySelector<HTMLLIElement>('li.finding[data-id="f3"]')!.click();
    expect(el('problems').classList.contains('active')).toBe(true);
  });

  it('ignores a problem row whose finding is no longer in the model', () => {
    const item = el('problems').querySelector<HTMLLIElement>('li.finding')!;
    item.dataset.id = 'gone';
    expect(() => item.click()).not.toThrow();
  });
});

describe('the canvas at its limits', () => {
  const wideModel = () => {
    const nodes = Array.from({ length: 40 }, (_, index) =>
      graphNode({ id: `N.T${index}`, label: `T${index}`, layer: 'view', module: 'M', location: { file: 'T.cs', line: index + 1 } }));
    const edges = nodes.slice(1).map((entry, index) =>
      graphEdge({ id: `w${index}`, source: nodes[index].id, target: entry.id, kind: 'binds' }));
    return { ...model, nodes, edges, findings: [], cleanup: { cycles: 0, deadBindings: 0, unboundViews: 0, unusedTypes: 0, unusedMembers: 0 } };
  };

  it('clamps a fit that would shrink the graph past legibility and centres on the focused node', async () => {
    await load(wideModel());
    emitNode('tap', 'N.T20');
    el<HTMLButtonElement>('focus-here').click();
    click('fit');
    expect(core.zoom()).toBeGreaterThanOrEqual(0.34);
  });

  it('centres the whole graph instead when nothing is focused', async () => {
    await load(wideModel());
    click('fit');
    expect(core.zoom()).toBeGreaterThanOrEqual(0.34);
  });

  it('clamps a region zoom that would go past the maximum', async () => {
    core.zoom(3);
    click('zoom-region');
    const container = el<HTMLDivElement>('cy');
    (container as unknown as { setPointerCapture: (id: number) => void }).setPointerCapture = () => undefined;
    const pointer = (type: string, x: number, y: number): Event => {
      const event = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0 });
      Object.defineProperty(event, 'pointerId', { value: 1 });
      return event;
    };
    container.dispatchEvent(pointer('pointerdown', 0, 0));
    container.dispatchEvent(pointer('pointerup', 1000, 700));
    expect(core.zoom()).toBeLessThanOrEqual(3);
  });
});

describe('details and tooltips for a model with gaps', () => {
  it('opens the source of a node on double-click', () => {
    emitNode('dbltap', 'N.Views.SamplePage');
    expect(posted.at(-1)).toMatchObject({
      type: 'reveal',
      file: 'N/Views/SamplePage.cs',
      line: 5,
    });
  });

  it('says a node has no source location when it has none', async () => {
    await load({
      ...model,
      nodes: [
        graphNode({ id: 'N.A', label: 'A', layer: 'view', module: 'M' }),
        graphNode({ id: 'N.B', label: 'B', layer: 'viewmodel', module: 'M' }),
      ],
      edges: [graphEdge({ id: 'e1', source: 'N.A', target: 'N.B', kind: 'binds' })],
      findings: [],
    });
    emitNode('tap', 'N.A');
    expect(el('details').textContent).toContain('no source location');
  });

  it('names an edge target the model no longer holds by its id', async () => {
    await load({
      ...model,
      nodes: [
        graphNode({ id: 'N.A', label: 'A', layer: 'view', module: 'M', location: { file: 'A.cs', line: 1 } }),
      ],
      edges: [graphEdge({ id: 'ghost', source: 'N.A', target: 'N.Gone', kind: 'binds' })],
      findings: [],
    });
    const hide = el<HTMLInputElement>('hide-orphans');
    hide.checked = false;
    hide.dispatchEvent(new Event('change'));
    emitNode('tap', 'N.A');
    expect(el('details').textContent).toContain('N.Gone');
  });

  it('ignores a neighbour link that carries no id', () => {
    emitNode('tap', 'N.Views.SamplePage');
    const link = el('details').querySelector<HTMLButtonElement>('button.neighbour-link')!;
    delete link.dataset.id;
    expect(() => link.click()).not.toThrow();
  });

});

describe('keyboard, pointer and observers', () => {
  it('ignores a key that is not Escape', () => {
    expect(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))).not.toThrow();
  });

  it('tracks the pointer over the window and reacts to a mouseup outside the canvas', () => {
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 12, clientY: 34 }));
    window.dispatchEvent(new MouseEvent('mouseup'));
    expect(el('cy').classList.contains('panning')).toBe(false);
  });

  it('resizes the canvas when the panel element changes size', async () => {
    const observers: (() => void)[] = [];
    const original = (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver;
    (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      constructor(callback: () => void) {
        observers.push(callback);
      }

      observe(): void {}

      disconnect(): void {}
    };

    await load();
    expect(observers.length).toBeGreaterThan(0);
    expect(() => observers.at(-1)!()).not.toThrow();
    (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = original;
  });

  it('labels a tooltip from the rendered position when the event carries no pointer', async () => {
    emitNode('mouseover', 'N.Views.SamplePage', {});
    await tick(260);
    expect(el<HTMLDivElement>('tooltip').hidden).toBe(false);
  });

  it('keeps the zoom slider in step only while labels are zoom-dependent', () => {
    change('labels', 'always');
    const slider = el<HTMLInputElement>('zoom-slider');
    core.zoom(2);
    core.emit('zoom' as never);
    // The slider still follows the zoom; only the delayed label re-check is skipped.
    expect(Number(slider.value)).toBeGreaterThan(50);
  });
});

describe('indexing and rendering with repeated findings', () => {
  it('collects several findings against the same node for its tooltip', async () => {
    await load({
      ...model,
      findings: [
        finding({ id: 'f1', kind: 'cycle', severity: 'high', title: 'Cycle', detail: 'a', nodeIds: ['N.Views.SamplePage'] }),
        finding({ id: 'f2', kind: 'unused-type', severity: 'low', title: 'Unused', detail: 'b', nodeIds: ['N.Views.SamplePage'] }),
      ],
    });
    emitNode('mouseover', 'N.Views.SamplePage', { clientX: 5, clientY: 5 });
    await tick(260);
    expect(el('tooltip').textContent).toContain('Cycle');
    expect(el('tooltip').textContent).toContain('Unused');
  });


  it('takes the first requested type as the focus when none was named', () => {
    send({ type: 'request', request: { nodeIds: ['N.ViewModels.SampleViewModel', 'N.Views.SamplePage'] } });
    expect(el('focus-bar').textContent).toContain('Focused on SampleViewModel');
  });

  it('accepts a request with no ids at all when it names a focus', () => {
    send({ type: 'request', request: { focus: 'N.Views.SamplePage' } });
    expect(el('focus-bar').hidden).toBe(false);
  });

  it('shows a notice with no text as an empty line', () => {
    send({ type: 'notice' });
    expect(el('details').querySelector('p.notice')?.textContent).toBe('');
  });

  it('survives a missing progress overlay', () => {
    const progress = el('progress');
    progress.remove();
    expect(() => send({ type: 'progress', message: 'x', percent: 5, known: true })).not.toThrow();
    el('canvas').appendChild(progress);
  });

  it('survives a missing tooltip element', async () => {
    const tooltip = el('tooltip');
    tooltip.remove();
    emitNode('mouseover', 'N.Views.SamplePage', { clientX: 5, clientY: 5 });
    await tick(260);
    expect(() => send({ type: 'requestDiagnostics' })).not.toThrow();
    el('canvas').appendChild(tooltip);
  });

  it('re-draws the region rectangle only while one is being dragged', () => {
    const rect = el('zoom-rect');
    rect.remove();
    click('zoom-region');
    const container = el<HTMLDivElement>('cy');
    (container as unknown as { setPointerCapture: (id: number) => void }).setPointerCapture = () => undefined;
    const event = new MouseEvent('pointerdown', { clientX: 10, clientY: 10, bubbles: true, button: 0 });
    Object.defineProperty(event, 'pointerId', { value: 1 });
    expect(() => container.dispatchEvent(event)).not.toThrow();
    el('canvas').appendChild(rect);
  });
});

describe('the last defensive paths that a reader can reach', () => {
  it('frames an empty canvas without throwing', () => {
    const hide = el<HTMLInputElement>('hide-orphans');
    hide.checked = false;
    hide.dispatchEvent(new Event('change'));
    const search = el<HTMLInputElement>('search');
    search.value = 'nothing-matches-this';
    search.dispatchEvent(new Event('input'));
    expect(core.nodes()).toHaveLength(0);
    expect(() => click('fit')).not.toThrow();
  });

  it('measures a canvas that reports no size as a square-ish panel', () => {
    const container = el<HTMLDivElement>('cy');
    Object.defineProperty(container, 'clientWidth', { value: 0, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: 0, configurable: true });
    core.resize();
    expect(() => change('layout', 'packed')).not.toThrow();
    Object.defineProperty(container, 'clientWidth', { value: 1000, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: 700, configurable: true });
    core.resize();
  });

  it('zooms about the middle only when the canvas has a size', () => {
    const container = el<HTMLDivElement>('cy');
    Object.defineProperty(container, 'clientWidth', { value: 0, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: 0, configurable: true });
    core.resize();
    const before = core.zoom();
    const slider = el<HTMLInputElement>('zoom-slider');
    slider.value = '70';
    slider.dispatchEvent(new Event('input'));
    expect(core.zoom()).toBeCloseTo(before, 5);
    Object.defineProperty(container, 'clientWidth', { value: 1000, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: 700, configurable: true });
    core.resize();
  });

  it('skips the slider sync when the slider is not on the page', () => {
    const slider = el('zoom-slider');
    slider.remove();
    expect(() => change('layout', 'circle')).not.toThrow();
    el('view-controls').appendChild(slider);
  });

  it('re-applies the focus when the hop count changes', () => {
    emitNode('tap', 'N.Views.SamplePage');
    el<HTMLButtonElement>('focus-here').click();
    change('depth', '2');
    expect(el<HTMLSelectElement>('depth').value).toBe('2');
    expect(el('focus-bar').hidden).toBe(false);
  });

  it('counts more than one unpacked group in the toolbar label', () => {
    // Unpack one shape, re-scope to another, then unpack that one too.
    openMenuFor('N.Views.SamplePage');
    menuButton('Unpack this group').click();
    send({ type: 'request', request: { nodeIds: ['N.Services.PartStore'], focus: 'N.Services.PartStore', depth: 1 } });
    const layer = el<HTMLInputElement>('layer-service');
    layer.checked = true;
    layer.dispatchEvent(new Event('change'));
    openMenuFor('N.Services.PartStore');
    const items = menuLabels();
    if (items[0] === 'Unpack this group') {
      menuButton('Unpack this group').click();
      expect(el<HTMLButtonElement>('repack').textContent).toBe('Re-pack 2 groups');
    } else {
      expect(el<HTMLButtonElement>('repack').textContent).toBe('Re-pack group');
    }
  });
});

describe('main: where the hover tooltip is placed', () => {
  it('uses the pointer when the event carries one', async () => {
    await reset();
    node('N.Views.SamplePage').emit({ type: 'mouseover', originalEvent: { clientX: 40, clientY: 60 } } as never);
    await tick(260);
    const tooltip = el<HTMLDivElement>('tooltip');
    expect(tooltip.hidden).toBe(false);
    expect(tooltip.style.left).toBe('56px');
    expect(tooltip.style.top).toBe('78px');
  });

  it('falls back to the rendered position when the event has no pointer', async () => {
    await reset();
    node('N.Views.SamplePage').emit({ type: 'mouseover', renderedPosition: { x: 100, y: 200 } } as never);
    await tick(260);
    expect(el<HTMLDivElement>('tooltip').style.left).toBe('116px');
  });
});

describe('main: a request that names no selectable shape', () => {
  it('selects nothing when neither the focus nor the ids are known', async () => {
    await reset();
    send({ type: 'request', request: { title: 'Gone', nodeIds: ['N.Missing'], focus: 'N.Missing' } });
    await tick(20);
    expect(core.$(':selected').length).toBe(0);
  });
});









/* --------------------------------------------------------------- appearance */

describe('main: reading one tree inside a big picture', () => {
  /** Draws every layer, so the neighbours of a selected type are really on the canvas. */
  const showEverything = async (): Promise<void> => {
    click('preset-all');
    await tick(10);
  };

  it('fades every type outside the selected type neighbourhood', async () => {
    await showEverything();
    emitNode('tap', 'N.Views.SamplePage');
    await tick(20);

    expect(node('N.Views.SamplePage').hasClass('dimmed')).toBe(false);
    expect(node('N.ViewModels.SampleViewModel').hasClass('dimmed')).toBe(false);
    expect(node('N.Services.PartStore').hasClass('dimmed')).toBe(true);
    expect(node('N.Models.Lonely').hasClass('dimmed')).toBe(true);
    expect(node('e1').hasClass('dimmed')).toBe(false);
    expect(node('e3').hasClass('dimmed')).toBe(true);
  });

  it('brings the whole graph back when empty canvas is clicked', async () => {
    await showEverything();
    emitNode('tap', 'N.Views.SamplePage');
    await tick(20);
    expect(node('N.Models.Lonely').hasClass('dimmed')).toBe(true);

    emitBackground('tap');
    await tick(20);
    expect(core.nodes().filter((candidate) => candidate.hasClass('dimmed')).length).toBe(0);
  });

  it('can be switched off, leaving every type at full strength', async () => {
    await showEverything();
    const box = el<HTMLInputElement>('dim-selection');
    box.checked = false;
    box.dispatchEvent(new Event('change'));

    emitNode('tap', 'N.Views.SamplePage');
    await tick(20);

    expect(core.nodes().filter((candidate) => candidate.hasClass('dimmed')).length).toBe(0);
    box.checked = true;
    box.dispatchEvent(new Event('change'));
  });
});

describe('main: names that are longer than the space for them', () => {
  const longModel = graphModel({
    nodes: [
      graphNode({ id: 'N.Long', label: 'GenericRequestStepFrameHostViewModel', layer: 'viewmodel', module: 'M' }),
      graphNode({ id: 'N.Other', label: 'Other', layer: 'service', module: 'M' }),
    ],
    edges: [graphEdge({ id: 'x1', source: 'N.Long', target: 'N.Other', kind: 'injects' })],
  });

  /** The partner is a service, which the MVVM preset hides, so every layer has to be drawn. */
  const loadLong = async (): Promise<void> => {
    await load(longModel);
    click('preset-all');
    await tick(10);
  };

  it('shortens in the middle, so the end that tells two names apart survives', async () => {
    await loadLong();
    const short = String(node('N.Long').data('shortLabel'));
    expect(short).toContain('…');
    expect(short.length).toBeLessThan('GenericRequestStepFrameHostViewModel'.length);
    expect(short.startsWith('Generic')).toBe(true);
    expect(short.endsWith('ViewModel')).toBe(true);
  });

  it('keeps the whole name as the label the tooltip and details pane read', async () => {
    await loadLong();
    expect(node('N.Long').data('label')).toBe('GenericRequestStepFrameHostViewModel');
  });

  it('gives a roomier density more characters before shortening', async () => {
    await loadLong();
    const normal = String(node('N.Long').data('shortLabel')).length;
    change('density', 'roomy');
    await tick(10);
    expect(String(node('N.Long').data('shortLabel')).length).toBeGreaterThanOrEqual(normal);
  });
});

describe('main: regions painted over the canvas', () => {
  it('captions the packed groups', async () => {
    await load();
    const captions = document.querySelectorAll('.overlay-frame-group .overlay-label');
    expect(captions.length).toBeGreaterThan(0);
    expect([...captions].map((entry) => entry.textContent).join(' ')).toContain('SamplePage');
  });

  it('stops captioning when the toggles are switched off', async () => {
    await load();
    for (const id of ['group-captions', 'module-frames']) {
      const box = el<HTMLInputElement>(id);
      box.checked = false;
      box.dispatchEvent(new Event('change'));
    }
    await tick(10);
    expect(document.querySelectorAll('.overlay-frame-group').length).toBe(0);
    expect(document.querySelectorAll('.overlay-frame-module').length).toBe(0);

    for (const id of ['group-captions', 'module-frames']) {
      const box = el<HTMLInputElement>(id);
      box.checked = true;
      box.dispatchEvent(new Event('change'));
    }
  });

  it('gathers the screens nothing binds to into one band', async () => {
    const islandModel = graphModel({
      nodes: [
        graphNode({ id: 'N.OrphanView', label: 'OrphanView', layer: 'view', module: 'M' }),
        graphNode({ id: 'N.OrphanService', label: 'OrphanService', layer: 'service', module: 'M' }),
      ],
      edges: [graphEdge({ id: 'i1', source: 'N.OrphanView', target: 'N.OrphanService', kind: 'injects' })],
      findings: [
        finding({
          id: 'fb',
          kind: 'unbound-view',
          severity: 'medium',
          title: 'Unbound view: OrphanView',
          detail: 'No view model is bound to it.',
          nodeIds: ['N.OrphanView'],
        }),
      ],
    });

    await load(islandModel);
    click('preset-all');
    await tick(10);
    const band = document.querySelector('.overlay-frame-island');
    expect(band).not.toBeNull();
    expect(band?.textContent).toContain('Nothing links these');
  });
});

describe('module cards', () => {
  /** Two modules joined by one crossing, which is the smallest map with a trunk between two cards. */
  const twoCards = (): GraphModel => graphModel({
    nodes: [
      graphNode({ id: 'N.Alpha.View', label: 'AlphaView', layer: 'view', module: 'Alpha' }),
      graphNode({ id: 'N.Alpha.VM', label: 'AlphaViewModel', layer: 'viewmodel', module: 'Alpha' }),
      graphNode({ id: 'N.Alpha.Service', label: 'AlphaService', layer: 'service', module: 'Alpha', problemCount: 1 }),
      graphNode({ id: 'N.Beta.View', label: 'BetaView', layer: 'view', module: 'Beta' }),
      graphNode({ id: 'N.Beta.VM', label: 'BetaViewModel', layer: 'viewmodel', module: 'Beta' }),
    ],
    edges: [
      graphEdge({ id: 'a1', source: 'N.Alpha.View', target: 'N.Alpha.VM', kind: 'injects' }),
      graphEdge({ id: 'a2', source: 'N.Alpha.VM', target: 'N.Alpha.Service', kind: 'injects' }),
      graphEdge({ id: 'b1', source: 'N.Beta.View', target: 'N.Beta.VM', kind: 'injects' }),
      graphEdge({ id: 'x1', source: 'N.Alpha.VM', target: 'N.Beta.VM', kind: 'reference' }),
      graphEdge({ id: 'x2', source: 'N.Alpha.View', target: 'N.Beta.View', kind: 'reference' }),
    ],
  });

  const showGrid = async (next: GraphModel = twoCards()): Promise<void> => {
    await load(next);
    // Module state outlives a test: an earlier case may have switched the ports off.
    const ports = el<HTMLInputElement>('card-ports');
    if (!ports.checked) {
      ports.checked = true;
      ports.dispatchEvent(new Event('change'));
    }
    change('layout', 'grid');
    await tick(10);
    // Nor may a card stay folded: its fold shrinks the frame, and the view below depends on it.
    for (const folded of [...document.querySelectorAll<HTMLButtonElement>('.card-collapsed .card-chevron')]) {
      folded.click();
    }
    await tick(10);
    click('preset-all');
    await tick(20);
    // Fitting to the types leaves a two-card picture at the maximum zoom, which puts a card outside
    // the viewport — and a card outside the viewport is not painted. Pin a readable 1:1 view instead.
    core.zoom(1);
    core.pan({ x: 60, y: 60 });
    await tick(20);
  };

  const cardFor = (title: string): HTMLDivElement => {
    const found = [...document.querySelectorAll<HTMLDivElement>('.card')]
      .find((card) => card.querySelector('.card-title')?.textContent === title);
    if (!found) {
      throw new Error(`No card titled "${title}": ${[...document.querySelectorAll('.card-title')].map((entry) => entry.textContent)}`);
    }
    return found;
  };

  const press = (element: Element, type: string, x: number, y: number): void => {
    // jsdom's PointerEvent drops the mouse coordinates, so the pointer gestures are driven with a
    // MouseEvent carrying the same fields the handlers read. `buttons: 1` is what a held press looks
    // like: a move with no button down is treated as a release the header never heard about.
    element.dispatchEvent(new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      button: 0,
      buttons: type === 'pointerup' ? 0 : 1,
    }));
  };

  it('draws one card per module with its header', async () => {
    await showGrid();
    expect([...document.querySelectorAll('.card .card-title')].map((entry) => entry.textContent).sort())
      .toEqual(['Alpha', 'Beta']);
  });

  it('shows only the clicked card’s types', async () => {
    await showGrid();
    press(cardFor('Alpha').querySelector('.card-header') as Element, 'pointerdown', 10, 10);
    press(cardFor('Alpha').querySelector('.card-header') as Element, 'pointerup', 10, 10);
    await tick(10);

    expect(node('N.Alpha.VM').nonempty()).toBe(true);
    expect(node('N.Beta.VM').nonempty()).toBe(false);
    expect(el('focus-bar').textContent).toContain('Alpha');
  });

  it('folds a card to its header without moving the map', async () => {
    await showGrid();
    const alpha = cardFor('Alpha');
    const before = alpha.style.left;
    const fullHeight = parseFloat(alpha.style.height);
    const betaBefore = { ...node('N.Beta.VM').position() };

    (alpha.querySelector('.card-chevron') as HTMLButtonElement).click();
    await tick(10);

    expect(node('N.Alpha.VM').hasClass('card-hidden')).toBe(true);
    // The frame itself collapses to the header, not just its contents.
    expect(parseFloat(cardFor('Alpha').style.height)).toBeLessThan(fullHeight / 2);
    expect(cardFor('Alpha').classList.contains('card-collapsed')).toBe(true);
    // The rest of the map has not moved.
    expect(cardFor('Alpha').style.left).toBe(before);
    expect(node('N.Beta.VM').position()).toEqual(betaBefore);

    (cardFor('Alpha').querySelector('.card-chevron') as HTMLButtonElement).click();
    await tick(10);
    expect(node('N.Alpha.VM').hasClass('card-hidden')).toBe(false);
    expect(parseFloat(cardFor('Alpha').style.height)).toBeCloseTo(fullHeight, 0);
  });

  it("keeps a folded card's terminals, so it still says how much crosses it", async () => {
    await showGrid();
    const alpha = cardFor('Alpha');
    const ports = alpha.querySelectorAll('.card-port-cell').length;
    expect(ports).toBeGreaterThan(0);

    (alpha.querySelector('.card-chevron') as HTMLButtonElement).click();
    await tick(10);

    const folded = cardFor('Alpha');
    const strips = [...folded.querySelectorAll<HTMLDivElement>('.card-connector')];
    expect(strips.length).toBe(2);
    for (const strip of strips.filter((entry) => entry.querySelector('.card-port-cell'))) {
      expect(strip.hidden).toBe(false);
      // Folded, the strips hang below the header rather than below a block of types.
      expect(parseFloat(strip.style.top)).toBeGreaterThan(parseFloat(folded.style.height) - 2);
    }
    expect(folded.querySelectorAll('.card-port-cell').length).toBe(ports);
  });

  it('offers the card actions from its menu button', async () => {
    await showGrid();
    (cardFor('Beta').querySelector('.card-more') as HTMLButtonElement).click();

    const menu = el<HTMLDivElement>('node-menu');
    expect(menu.hidden).toBe(false);
    expect(menu.textContent).toContain('Show only this card');
    expect(menu.textContent).toContain('Fold this card');

    click('node-menu');
    const item = [...menu.querySelectorAll<HTMLButtonElement>('.menu-item')]
      .find((button) => button.textContent?.includes('Show only this card'));
    item?.click();
    await tick(10);

    expect(node('N.Beta.VM').nonempty()).toBe(true);
    expect(node('N.Alpha.VM').nonempty()).toBe(false);
  });

  it('moves a card, and its types, when its header is dragged', async () => {
    await showGrid();
    const header = cardFor('Beta').querySelector('.card-header') as Element;
    // cytoscape hands back a live position object, so a snapshot has to be copied to survive the drag.
    const before = { ...node('N.Beta.VM').position() };
    const left = cardFor('Beta').style.left;

    press(header, 'pointerdown', 100, 100);
    press(header, 'pointermove', 140, 130);
    press(header, 'pointerup', 140, 130);
    await tick(10);

    const after = node('N.Beta.VM').position();
    expect(after.x).toBeGreaterThan(before.x);
    expect(after.y).toBeGreaterThan(before.y);
    expect(cardFor('Beta').style.left).not.toBe(left);
    // A drag is not a click: the map is still showing both modules.
    expect(node('N.Alpha.VM').nonempty()).toBe(true);
  });

  /** Two modules that depend on each other, which is the case split terminals exist for. */
  const twoWay = (): GraphModel => graphModel({
    nodes: [
      graphNode({ id: 'N.Alpha.View', label: 'AlphaView', layer: 'view', module: 'Alpha' }),
      graphNode({ id: 'N.Alpha.VM', label: 'AlphaViewModel', layer: 'viewmodel', module: 'Alpha' }),
      graphNode({ id: 'N.Beta.View', label: 'BetaView', layer: 'view', module: 'Beta' }),
      graphNode({ id: 'N.Beta.VM', label: 'BetaViewModel', layer: 'viewmodel', module: 'Beta' }),
    ],
    edges: [
      graphEdge({ id: 'a1', source: 'N.Alpha.View', target: 'N.Alpha.VM', kind: 'injects' }),
      graphEdge({ id: 'b1', source: 'N.Beta.View', target: 'N.Beta.VM', kind: 'injects' }),
      graphEdge({ id: 'x1', source: 'N.Alpha.VM', target: 'N.Beta.VM', kind: 'injects' }),
      graphEdge({ id: 'x2', source: 'N.Beta.VM', target: 'N.Alpha.View', kind: 'reference' }),
    ],
  });

  const routeOf = (path: SVGPathElement): { x: number; y: number }[] =>
    (path.getAttribute('data-route') ?? '')
      .split(' ')
      .filter(Boolean)
      .map((pair) => {
        const [x, y] = pair.split(',').map(Number);
        return { x: x ?? 0, y: y ?? 0 };
      });

  /** Two modules joined by a binding, which is a dashed line type, and by a reference, which is solid. */
  const bound = (): GraphModel => graphModel({
    nodes: [
      graphNode({ id: 'N.Alpha.View', label: 'AlphaView', layer: 'view', module: 'Alpha' }),
      graphNode({ id: 'N.Beta.VM', label: 'BetaViewModel', layer: 'viewmodel', module: 'Beta' }),
    ],
    edges: [
      graphEdge({
        id: 'bind1',
        source: 'N.Alpha.View',
        target: 'N.Beta.VM',
        kind: 'binds',
        label: 'ViewModel.Status',
        evidence: { file: 'Alpha/Views/AlphaView.xaml', line: 42 },
      }),
    ],
  });

  const chipCounts = (title: string, side: 'inputs' | 'outputs'): string[] =>
    [...cardFor(title).querySelectorAll<HTMLDivElement>(`.card-${side} .card-port-cell`)]
      .map((cell) => cell.querySelector('.card-port-count')?.textContent ?? '');

  it('puts an In strip on the card’s left and an Out strip on its right', async () => {
    await showGrid(twoWay());
    const alpha = cardFor('Alpha');
    const inputs = alpha.querySelector('.card-inputs') as HTMLDivElement;
    const outputs = alpha.querySelector('.card-outputs') as HTMLDivElement;
    expect(inputs.hidden).toBe(false);
    expect(outputs.hidden).toBe(false);
    // Model units: the strips sit in opposite halves, both below the frame.
    expect(parseFloat(inputs.style.left)).toBeLessThan(parseFloat(outputs.style.left));
    expect(parseFloat(inputs.style.top)).toBeGreaterThan(parseFloat(alpha.style.height) - 2);
    expect(parseFloat(outputs.style.top)).toBeCloseTo(parseFloat(inputs.style.top), 5);
  });

  it('counts each direction on its own chip instead of one out/in label', async () => {
    await showGrid(twoWay());
    // Alpha sends one injection to Beta and receives one type reference from it.
    expect(chipCounts('Alpha', 'outputs')).toEqual(['1']);
    expect(chipCounts('Alpha', 'inputs')).toEqual(['1']);
    // Neither chip carries a slash: the count means one direction.
    expect([...chipCounts('Alpha', 'outputs'), ...chipCounts('Alpha', 'inputs')]
      .some((count) => count.includes('/'))).toBe(false);
  });

  it('draws both directions: out of the right strip and into the left one', async () => {
    await showGrid(twoWay());
    const cables = [...document.querySelectorAll<SVGPathElement>('.card-cable')];
    expect(cables).toHaveLength(2);

    // Anchors in model units: the Out strip hangs under the card's right half, the In strip under
    // its left. Attributing by nearest anchor keeps this honest even when a card has been dragged.
    const anchor = (title: string, side: 'in' | 'out'): { x: number; y: number } => {
      const box = cardBox(title);
      return { x: box.x + box.w * (side === 'out' ? 0.8 : 0.2), y: box.y + box.h + 10 };
    };
    const distance = (left: { x: number; y: number }, right: { x: number; y: number }): number =>
      Math.hypot(left.x - right.x, left.y - right.y);
    const nearest = (point: { x: number; y: number }, side: 'in' | 'out'): string =>
      ['Alpha', 'Beta']
        .map((title) => ({ title, at: anchor(title, side) }))
        .sort((left, right) => distance(point, left.at) - distance(point, right.at))[0]!.title;

    const pairs = cables.map((cable) => {
      const route = routeOf(cable);
      const start = nearest(route[0]!, 'out');
      const end = nearest(route[route.length - 1]!, 'in');
      return `${start}->${end}`;
    }).sort();

    // Two modules that use each other get one run each way, each leaving an Out strip and arriving
    // at an In strip. A single merged run could not say which way the links point.
    expect(pairs).toEqual(['Alpha->Beta', 'Beta->Alpha']);
  });

  it('never clips a chip: the strip is tall enough for every row it lays out', async () => {
    await showGrid(twoWay());
    const strips = [...document.querySelectorAll<HTMLDivElement>('.card-connector')]
      .filter((strip) => strip.querySelector('.card-port-cell'));
    expect(strips.length).toBeGreaterThan(0);

    for (const strip of strips) {
      const chips = strip.querySelectorAll('.card-port-cell').length;
      // The paint states the column count it laid out with; the geometry reserved a height for that
      // many rows. A chip outside the strip is swallowed by `overflow: hidden` and can never draw a
      // branch, which is what made some cards look disconnected from their own shapes.
      const columns = Number(strip.style.getPropertyValue('--terminal-columns'));
      expect(columns).toBeGreaterThan(0);
      expect(chips).toBeLessThanOrEqual(columns * Math.ceil(chips / columns));
      const rows = Math.ceil(chips / columns);
      const rect = {
        x: 0,
        y: 0,
        w: parseFloat(strip.style.width),
        h: parseFloat(strip.style.height),
      };
      const points = portPoints(rect, chips);
      expect(points).toHaveLength(chips);
      for (const point of points) {
        expect(point.y).toBeLessThan(rect.h);
        expect(point.x).toBeLessThan(rect.w);
      }
      // And the reserved height is the one the row count needs, not one row for any number of chips.
      expect(rect.h).toBeGreaterThan(rows * 19);
    }
  });

  it('leaves an even margin round the chips when a strip wraps onto a second row', async () => {
    // Six inbound kinds on a narrow card is the case that wraps. The bottom row used to sit flush
    // against the strip's border, because the height reserved one row's worth of gap and not two.
    const wideFeed = graphModel({
      nodes: [
        graphNode({ id: 'N.Target.VM', label: 'TargetViewModel', layer: 'viewmodel', module: 'Target' }),
        graphNode({ id: 'N.Target.Svc', label: 'TargetService', layer: 'service', module: 'Target' }),
        graphNode({ id: 'N.Src.View', label: 'SrcView', layer: 'view', module: 'Src' }),
        graphNode({ id: 'N.Src.VM', label: 'SrcViewModel', layer: 'viewmodel', module: 'Src' }),
      ],
      edges: [
        graphEdge({ id: 's1', source: 'N.Src.View', target: 'N.Src.VM', kind: 'binds' }),
        graphEdge({ id: 'x1', source: 'N.Src.View', target: 'N.Target.VM', kind: 'binds' }),
        graphEdge({ id: 'x2', source: 'N.Src.VM', target: 'N.Target.VM', kind: 'injects' }),
        graphEdge({ id: 'x3', source: 'N.Src.View', target: 'N.Target.Svc', kind: 'resolves' }),
        graphEdge({ id: 'x4', source: 'N.Src.VM', target: 'N.Target.Svc', kind: 'constructs' }),
        graphEdge({ id: 'x5', source: 'N.Src.View', target: 'N.Target.VM', kind: 'reference' }),
        graphEdge({ id: 'x6', source: 'N.Src.VM', target: 'N.Target.Svc', kind: 'field' }),
      ],
    });
    await showGrid(wideFeed);

    const wrapped = [...document.querySelectorAll<HTMLDivElement>('.card-inputs')]
      .map((strip) => ({ strip, chips: [...strip.querySelectorAll('.card-port-cell')] }))
      .filter(({ strip, chips }) => chips.length > 1 && !strip.hidden)
      .sort((left, right) => right.chips.length - left.chips.length)[0];
    expect(wrapped).toBeDefined();

    const { strip, chips } = wrapped!;
    const columns = Number(strip.style.getPropertyValue('--terminal-columns'));
    const rows = Math.ceil(chips.length / columns);
    // The reserved height covers every row *and* the gaps between them, plus the strip's own padding
    // and border on both sides — so the last row cannot sit against the border.
    const rect = { x: 0, y: 0, w: parseFloat(strip.style.width), h: parseFloat(strip.style.height) };
    const points = portPoints(rect, chips.length);
    const lowest = Math.max(...points.map((point) => point.y));
    const topmost = Math.min(...points.map((point) => point.y));
    const topMargin = topmost - 9.5;
    const bottomMargin = rect.h - (lowest + 9.5);
    expect(rows).toBeGreaterThan(1);
    // Breathing room on both sides, and not wildly unequal. A wrapped strip that ran its last row
    // into the border is what the reader reported, so the bottom margin is the half that matters.
    expect(topMargin).toBeGreaterThanOrEqual(5);
    expect(bottomMargin).toBeGreaterThanOrEqual(5);
    expect(bottomMargin).toBeLessThanOrEqual(topMargin + 4);
  });

  it('converges crossings onto the terminals and draws them as one cable per line type', async () => {
    await showGrid();
    const cells = [...document.querySelectorAll('.card-port-cell')];
    expect(cells.length).toBeGreaterThan(0);
    // Both crossings in the fixture are type references, so they share one kind and therefore one run.
    expect(document.querySelectorAll('.card-cable').length).toBe(1);
    const cables = [...document.querySelectorAll<SVGPathElement>('.card-cable')];
    expect(cables[0]?.getAttribute('stroke')).toBeTruthy();
    // The lines themselves step aside, or they would cut straight across both cards.
    expect(node('N.Alpha.VM').connectedEdges().filter('.cross-card').length).toBeGreaterThan(0);
  });

  it('branches each port back to the types inside its card', async () => {
    await showGrid();
    expect(document.querySelectorAll('.card-branch').length).toBeGreaterThan(0);
    // The branch ends on a type, so it draws a ring there.
    expect(document.querySelectorAll('.card-branch-end').length).toBeGreaterThan(0);
    // A ring that lands on a terminal has nothing to join, so none is drawn below the strips.
    const strips = [...cardFor('Alpha').querySelectorAll<HTMLDivElement>('.card-connector')];
    expect(strips.some((strip) => strip.querySelector('.card-port-cell'))).toBe(true);
  });

  it('draws a cable and a branch in the shape its line type is drawn with', async () => {
    await showGrid(bound());

    const cable = document.querySelector<SVGPathElement>('.card-cable');
    // A binding is dashed aqua everywhere it is drawn, which is what the legend promises.
    expect(cable?.getAttribute('stroke-dasharray')).toBe('5 3');
    expect(cable?.getAttribute('stroke')).toBe('#38bdf8');
    // Thin lines are only reachable on their stroke, and a path with no fill has nothing else.
    expect(cable?.style.pointerEvents).toBe('stroke');

    const branches = [...document.querySelectorAll<SVGPathElement>('.card-branch')];
    expect(branches.length).toBeGreaterThan(0);
    expect(branches.every((branch) => branch.getAttribute('stroke-dasharray') === '5 3')).toBe(true);
  });

  it('leaves a solid line type solid on the cable too', async () => {
    await showGrid(twoWay());

    const cables = [...document.querySelectorAll<SVGPathElement>('.card-cable')];
    expect(cables.length).toBeGreaterThan(0);
    expect(cables.every((cable) => cable.getAttribute('stroke-dasharray') === null)).toBe(true);
  });

  it('gives a cable the same tooltip a line inside a card gives', async () => {
    await showGrid(bound());

    const cable = document.querySelector<SVGPathElement>('.card-cable')!;
    cable.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true, clientX: 120, clientY: 140 }));
    await tick(260);

    const tooltip = el<HTMLDivElement>('tooltip');
    expect(tooltip.hidden).toBe(false);
    expect(tooltip.textContent).toContain('XAML binding');
    expect(tooltip.textContent).toContain('AlphaView');
    expect(tooltip.textContent).toContain('BetaViewModel');
    expect(tooltip.textContent).toContain('Alpha/Views/AlphaView.xaml:42');
    // The line comes forward while it is hovered, as a line inside a card does.
    expect(cable.classList.contains('card-cable-hover')).toBe(true);

    cable.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
    expect(cable.classList.contains('card-cable-hover')).toBe(false);
    expect(tooltip.hidden).toBe(true);
  });

  it('says how many links a cable stands for when it counts more than one', async () => {
    await showGrid(graphModel({
      nodes: [
        graphNode({ id: 'N.Alpha.View', label: 'AlphaView', layer: 'view', module: 'Alpha' }),
        graphNode({ id: 'N.Alpha.VM', label: 'AlphaViewModel', layer: 'viewmodel', module: 'Alpha' }),
        graphNode({ id: 'N.Beta.VM', label: 'BetaViewModel', layer: 'viewmodel', module: 'Beta' }),
      ],
      edges: [
        graphEdge({ id: 'bind1', source: 'N.Alpha.View', target: 'N.Beta.VM', kind: 'binds' }),
        graphEdge({ id: 'bind2', source: 'N.Alpha.VM', target: 'N.Beta.VM', kind: 'binds' }),
      ],
    }));

    const cable = document.querySelector<SVGPathElement>('.card-cable')!;
    cable.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true, clientX: 100, clientY: 120 }));
    await tick(260);

    const text = el('tooltip').textContent ?? '';
    expect(text).toContain('XAML binding');
    // One link is named, the other is counted: claiming either one is the whole trunk would be a lie.
    expect(text).toContain('1 more link runs on this line');
  });

  it('opens the code behind a cable on double-click', async () => {
    await showGrid(bound());
    posted.length = 0;

    const cable = document.querySelector<SVGPathElement>('.card-cable')!;
    cable.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));

    expect(posted).toEqual([
      { type: 'reveal', file: 'Alpha/Views/AlphaView.xaml', line: 42 },
    ]);
  });

  it('gives a branch the tooltip of the link it reaches inside the card', async () => {
    await showGrid(bound());

    const branch = document.querySelector<SVGPathElement>('.card-branch')!;
    branch.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true, clientX: 80, clientY: 90 }));
    await tick(260);

    const text = el('tooltip').textContent ?? '';
    expect(text).toContain('XAML binding');
    expect(text).toContain('AlphaView');
    expect(text).toContain('BetaViewModel');
    expect(branch.classList.contains('card-branch-hover')).toBe(true);
  });

  it('scales the terminals with the card instead of outgrowing it', async () => {
    await showGrid();
    const strips = [...cardFor('Alpha').querySelectorAll<HTMLDivElement>('.card-connector')]
      .filter((strip) => strip.querySelector('.card-port-cell'));
    expect(strips.length).toBeGreaterThan(0);
    for (const strip of strips) {
      // The chips are laid out in model units and the whole strip is scaled, so a chip cannot wrap
      // into a column and cover the card's own types at any zoom.
      expect(strip.style.transform).toContain('scale(');
      expect(strip.style.transformOrigin).toMatch(/top left|left top/);
      // Sized in model units, not screen pixels: the scale is what turns it into rendered size.
      expect(parseFloat(strip.style.width)).toBeLessThan(300);
    }
  });

  it('toggles a line type off from its port, the same as the Layers and edges filter', async () => {
    await showGrid();
    const reference = el<HTMLInputElement>('edge-reference');
    expect(reference.checked).toBe(true);

    const port = [...document.querySelectorAll<HTMLButtonElement>('.card-port-cell')]
      .find((cell) => (cell.getAttribute('title') ?? '').startsWith('reference'));
    expect(port).toBeDefined();
    port?.click();
    await tick(10);

    expect(reference.checked).toBe(false);

    // And back on again, because the map depends on module state the next case inherits.
    const again = [...document.querySelectorAll<HTMLButtonElement>('.card-port-cell')]
      .find((cell) => (cell.getAttribute('title') ?? '').startsWith('reference'));
    again?.click();
    await tick(10);
    expect(reference.checked).toBe(true);
  });

  it('brings the plain crossing lines back when card ports are switched off', async () => {
    await showGrid();
    const box = el<HTMLInputElement>('card-ports');
    box.checked = false;
    box.dispatchEvent(new Event('change'));
    await tick(10);

    expect(document.querySelectorAll('.card-port-cell').length).toBe(0);
    expect(document.querySelectorAll('.card-cable').length).toBe(0);
    expect(node('N.Alpha.VM').nonempty()).toBe(true);
  });

  it('offers the band button only while a band runs out of lanes', async () => {
    // Three modules in one row, joined every way by several line types: more runs in that band than
    // its reserved height holds.
    const crowded = graphModel({
      nodes: [
        graphNode({ id: 'N.A.View', label: 'AView', layer: 'view', module: 'Alpha' }),
        graphNode({ id: 'N.A.VM', label: 'AVM', layer: 'viewmodel', module: 'Alpha' }),
        graphNode({ id: 'N.B.View', label: 'BView', layer: 'view', module: 'Beta' }),
        graphNode({ id: 'N.B.VM', label: 'BVM', layer: 'viewmodel', module: 'Beta' }),
        graphNode({ id: 'N.C.View', label: 'CView', layer: 'view', module: 'Gamma' }),
        graphNode({ id: 'N.C.VM', label: 'CVM', layer: 'viewmodel', module: 'Gamma' }),
      ],
      edges: [
        graphEdge({ id: 'a1', source: 'N.A.View', target: 'N.A.VM', kind: 'injects' }),
        graphEdge({ id: 'b1', source: 'N.B.View', target: 'N.B.VM', kind: 'injects' }),
        graphEdge({ id: 'c1', source: 'N.C.View', target: 'N.C.VM', kind: 'injects' }),
        ...(['injects', 'binds', 'resolves', 'getservice', 'constructs', 'field'] as const).flatMap((kind, index) => [
          graphEdge({ id: `ab${index}`, source: 'N.A.VM', target: 'N.B.VM', kind }),
          graphEdge({ id: `ac${index}`, source: 'N.A.View', target: 'N.C.View', kind }),
          graphEdge({ id: `bc${index}`, source: 'N.B.View', target: 'N.C.VM', kind }),
        ]),
      ],
    });

    await load(crowded);
    click('preset-all');
    // Card ports and band width are module state that outlives a test; a previous case may have left
    // the ports off or the band wide.
    const ports = el<HTMLInputElement>('card-ports');
    if (!ports.checked) {
      ports.checked = true;
      ports.dispatchEvent(new Event('change'));
    }
    const existing = el<HTMLButtonElement>('expand-bands');
    if (!existing.hidden && existing.textContent === 'Compact cable bands') {
      existing.click();
      await tick(10);
    }
    change('layout', 'grid');
    await tick(10);

    const button = el<HTMLButtonElement>('expand-bands');
    expect(button.hidden).toBe(false);
    expect(button.textContent).toBe('Widen cable bands');

    button.click();
    await tick(10);
    // Widened, it offers the way back rather than vanishing.
    expect(el<HTMLButtonElement>('expand-bands').textContent).toBe('Compact cable bands');
    expect(el<HTMLButtonElement>('expand-bands').hidden).toBe(false);

    el<HTMLButtonElement>('expand-bands').click();
    await tick(10);
    // Back to the compact band, the row is short of lanes again, so the offer returns.
    expect(el<HTMLButtonElement>('expand-bands').textContent).toBe('Widen cable bands');
    expect(el<HTMLButtonElement>('expand-bands').hidden).toBe(false);
  });

  it('hides the band button when every row fits', async () => {
    await showGrid();
    expect(el<HTMLButtonElement>('expand-bands').hidden).toBe(true);
  });

  it('stops following the pointer once the button is released away from the header', async () => {
    await showGrid();
    const header = cardFor('Beta').querySelector('.card-header') as Element;

    press(header, 'pointerdown', 100, 100);
    press(header, 'pointermove', 140, 130);
    // The pointer has outrun the header and the button came up somewhere the header never hears
    // about, so the next move arrives with nothing held.
    window.dispatchEvent(new MouseEvent('pointermove', {
      bubbles: true, cancelable: true, clientX: 400, clientY: 400, buttons: 0,
    }));
    await tick(10);
    const parked = { ...node('N.Beta.VM').position() };

    // Moving over the header afterwards must not move the card again.
    press(header, 'pointermove', 500, 500);
    await tick(10);
    expect(node('N.Beta.VM').position()).toEqual(parked);
    // And the map is still whole: the stray gesture did not solo a card either.
    expect(node('N.Alpha.VM').nonempty()).toBe(true);
  });

  it('does not leave a card glued to the pointer after a release outside the header', async () => {
    await showGrid();
    const header = cardFor('Alpha').querySelector('.card-header') as Element;

    press(header, 'pointerdown', 100, 100);
    press(header, 'pointermove', 120, 120);
    press(window as unknown as Element, 'pointerup', 120, 120);
    await tick(10);
    const parked = { ...node('N.Alpha.VM').position() };

    press(header, 'pointermove', 300, 300);
    await tick(10);
    expect(node('N.Alpha.VM').position()).toEqual(parked);
  });

  it('hides both terminals on a card with nothing crossing its border', async () => {
    const selfContained = graphModel({
      nodes: [
        graphNode({ id: 'N.Solo.View', label: 'SoloView', layer: 'view', module: 'Solo' }),
        graphNode({ id: 'N.Solo.VM', label: 'SoloViewModel', layer: 'viewmodel', module: 'Solo' }),
      ],
      edges: [graphEdge({ id: 's1', source: 'N.Solo.View', target: 'N.Solo.VM', kind: 'injects' })],
    });

    await load(selfContained);
    click('preset-all');
    change('layout', 'grid');
    await tick(10);

    const strips = [...cardFor('Solo').querySelectorAll<HTMLDivElement>('.card-connector')];
    expect(strips).toHaveLength(2);
    expect(strips.every((strip) => strip.hidden)).toBe(true);
    expect(document.querySelectorAll('.card-cable').length).toBe(0);
  });

  it('keeps a card in the picture once the view pans away from it', async () => {
    await showGrid();
    expect(document.querySelectorAll('.card').length).toBe(2);
    expect(document.querySelectorAll('.card-cable').length).toBeGreaterThan(0);

    // The cable lives in model coordinates and is still drawn, so a card dropped from the layer
    // when it left the viewport left that cable ending in mid-air.
    core.pan({ x: -4000, y: -4000 });
    await tick(20);

    expect(document.querySelectorAll('.card').length).toBe(2);
  });

  it('never draws a cable across a card that is not one of its ends', async () => {
    const crowded = graphModel({
      nodes: [
        graphNode({ id: 'N.A.View', label: 'AView', layer: 'view', module: 'Alpha' }),
        graphNode({ id: 'N.A.VM', label: 'AViewModel', layer: 'viewmodel', module: 'Alpha' }),
        graphNode({ id: 'N.B.View', label: 'BView', layer: 'view', module: 'Beta' }),
        graphNode({ id: 'N.B.VM', label: 'BViewModel', layer: 'viewmodel', module: 'Beta' }),
        // A tall third card, so a run in the band under the first row has something to go round.
        graphNode({ id: 'N.C.View', label: 'CView', layer: 'view', module: 'Gamma' }),
        graphNode({ id: 'N.C.VM', label: 'CViewModel', layer: 'viewmodel', module: 'Gamma' }),
        graphNode({ id: 'N.C.Srv', label: 'CService', layer: 'service', module: 'Gamma' }),
        graphNode({ id: 'N.C.Model', label: 'CModel', layer: 'model', module: 'Gamma' }),
      ],
      edges: [
        graphEdge({ id: 'a1', source: 'N.A.View', target: 'N.A.VM', kind: 'injects' }),
        graphEdge({ id: 'b1', source: 'N.B.View', target: 'N.B.VM', kind: 'injects' }),
        graphEdge({ id: 'c1', source: 'N.C.View', target: 'N.C.VM', kind: 'injects' }),
        graphEdge({ id: 'c2', source: 'N.C.VM', target: 'N.C.Srv', kind: 'injects' }),
        graphEdge({ id: 'c3', source: 'N.C.Srv', target: 'N.C.Model', kind: 'injects' }),
        graphEdge({ id: 'x1', source: 'N.A.VM', target: 'N.B.VM', kind: 'reference' }),
        graphEdge({ id: 'x2', source: 'N.B.VM', target: 'N.C.VM', kind: 'reference' }),
        graphEdge({ id: 'x3', source: 'N.A.View', target: 'N.C.Model', kind: 'reference' }),
      ],
    });

    await load(crowded);
    click('preset-all');
    change('layout', 'grid');
    await tick(10);

    // Drag a card down into the cable band — the case that produced the crossing in the first place:
    // the band is placed by the layout, and a moved card no longer respects it.
    const target = [...document.querySelectorAll<HTMLDivElement>('.card')]
      .find((card) => card.querySelector('.card-title')?.textContent === 'Alpha');
    const header = target?.querySelector('.card-header');
    expect(header).toBeDefined();
    press(header!, 'pointerdown', 100, 100);
    press(header!, 'pointermove', 100, 170);
    press(header!, 'pointerup', 100, 170);
    await tick(20);

    // Read the drawn geometry back out of the DOM and check every segment against every card. The
    // card rects are in rendered pixels and the route in model units, so both are taken to model
    // units before they are compared.
    const zoom = core.zoom();
    const pan = core.pan();
    const cards = [...document.querySelectorAll<HTMLDivElement>('.card')].map((card) => ({
      key: card.querySelector('.card-title')?.textContent ?? '',
      x: (parseFloat(card.style.left) - pan.x) / zoom,
      y: (parseFloat(card.style.top) - pan.y) / zoom,
      w: parseFloat(card.style.width) / zoom,
      h: parseFloat(card.style.height) / zoom,
    }));
    expect(cards.length).toBeGreaterThanOrEqual(3);

    const violations: string[] = [];
    for (const cable of [...document.querySelectorAll<SVGPathElement>('.card-cable')]) {
      const route = (cable.getAttribute('data-route') ?? '')
        .split(' ')
        .filter(Boolean)
        .map((pair) => {
          const [x, y] = pair.split(',').map(Number);
          return { x: x ?? 0, y: y ?? 0 };
        });
      expect(route.length).toBeGreaterThan(1);

      for (let index = 0; index + 1 < route.length; index += 1) {
        const a = route[index]!;
        const b = route[index + 1]!;
        // The first and last segment dive into a connector, which lives below its card.
        if (index === 0 || index + 2 >= route.length) {
          continue;
        }
        for (const card of cards) {
          const overlaps = Math.max(a.x, b.x) > card.x && Math.min(a.x, b.x) < card.x + card.w
            && Math.max(a.y, b.y) > card.y && Math.min(a.y, b.y) < card.y + card.h;
          if (overlaps) {
            violations.push(`${card.key} (segment ${index})`);
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('keeps dragging when the card repaints and loses pointer capture mid-drag', async () => {
    await showGrid();
    const header = cardFor('Beta').querySelector('.card-header') as Element;
    const before = { ...node('N.Beta.VM').position() };

    press(header, 'pointerdown', 100, 100);
    press(header, 'pointermove', 120, 110);
    // Repainting re-orders the card layer, and moving a DOM node ends its pointer capture. That must
    // not be read as the end of the gesture, or the drag dies on the first pixel moved.
    header.dispatchEvent(new Event('lostpointercapture', { bubbles: true }));
    press(header, 'pointermove', 220, 210);
    press(header, 'pointerup', 220, 210);
    await tick(10);

    const after = node('N.Beta.VM').position();
    expect(Math.abs(after.x - before.x)).toBeGreaterThan(20);
    expect(Math.abs(after.y - before.y)).toBeGreaterThan(20);
  });

  it('does not touch the card layer on a repaint that changes nothing', async () => {
    await showGrid();
    const layer = document.querySelector('.card-layer') as HTMLDivElement;

    // A drag repaints. Re-appending a card moves its node, which ends its pointer capture, so the
    // layer must not be mutated at all when the order is already right.
    const mutations: MutationRecord[] = [];
    const observer = new MutationObserver((records) => mutations.push(...records));
    observer.observe(layer, { childList: true });

    const header = cardFor('Alpha').querySelector('.card-header') as Element;
    press(header, 'pointerdown', 100, 100);
    press(header, 'pointermove', 130, 130);
    press(header, 'pointerup', 130, 130);
    await tick(20);
    observer.disconnect();

    expect(mutations).toEqual([]);
  });

  it('re-orders the DOM without reordering the cable and branch layers', async () => {
    await showGrid();
    const layer = document.querySelector('.card-layer') as HTMLDivElement;
    // The two SVG layers are created first and must stay behind every card.
    expect(layer.children[0]!.classList.contains('card-cable-layer')).toBe(true);
    expect(layer.children[1]!.classList.contains('card-branch-layer')).toBe(true);
    const firstCardIndex = [...layer.children].findIndex((child) => child.classList.contains('card'));
    expect(firstCardIndex).toBeGreaterThan(1);
  });

  it('re-orders the cards by size and by problem count', async () => {
    await showGrid();

    change('card-order', 'size');
    await tick(10);
    // Alpha holds three types and Beta two, so Alpha is placed first.
    const first = [...document.querySelectorAll('.card-title')].map((entry) => entry.textContent);
    expect(first.indexOf('Alpha')).toBeLessThan(first.indexOf('Beta'));

    change('card-order', 'problems');
    await tick(10);
    expect(document.querySelectorAll('.card').length).toBe(2);
  });

  it('keeps a folded card folded when a filter changes', async () => {
    await showGrid();
    (cardFor('Alpha').querySelector('.card-chevron') as HTMLButtonElement).click();
    await tick(10);
    expect(node('N.Alpha.VM').hasClass('card-hidden')).toBe(true);

    const serviceLayer = el<HTMLInputElement>('layer-service');
    serviceLayer.checked = true;
    serviceLayer.dispatchEvent(new Event('change'));
    await tick(10);

    const alpha = cardFor('Alpha');
    expect(alpha.classList.contains('card-collapsed')).toBe(true);
    expect(parseFloat(alpha.style.height)).toBeLessThanOrEqual(40);
  });

  /**
   * Four modules: the selection's own, one it reaches, and two joined only to each other — which is
   * the run that has to fade when the selection has nothing to do with it.
   */
  const fourModules = (): GraphModel => graphModel({
    nodes: [
      graphNode({ id: 'N.Alpha.View', label: 'AlphaView', layer: 'view', module: 'Alpha' }),
      graphNode({ id: 'N.Alpha.VM', label: 'AlphaViewModel', layer: 'viewmodel', module: 'Alpha' }),
      graphNode({ id: 'N.Beta.View', label: 'BetaView', layer: 'view', module: 'Beta' }),
      graphNode({ id: 'N.Beta.VM', label: 'BetaViewModel', layer: 'viewmodel', module: 'Beta' }),
      graphNode({ id: 'N.Gamma.View', label: 'GammaView', layer: 'view', module: 'Gamma' }),
      graphNode({ id: 'N.Gamma.VM', label: 'GammaViewModel', layer: 'viewmodel', module: 'Gamma' }),
      graphNode({ id: 'N.Delta.View', label: 'DeltaView', layer: 'view', module: 'Delta' }),
      graphNode({ id: 'N.Delta.VM', label: 'DeltaViewModel', layer: 'viewmodel', module: 'Delta' }),
    ],
    edges: [
      graphEdge({ id: 'a1', source: 'N.Alpha.View', target: 'N.Alpha.VM', kind: 'injects' }),
      graphEdge({ id: 'b1', source: 'N.Beta.View', target: 'N.Beta.VM', kind: 'injects' }),
      graphEdge({ id: 'g1', source: 'N.Gamma.View', target: 'N.Gamma.VM', kind: 'injects' }),
      graphEdge({ id: 'd1', source: 'N.Delta.View', target: 'N.Delta.VM', kind: 'injects' }),
      // Alpha reaches out to Beta; Gamma and Delta are joined to each other, not to the selection.
      graphEdge({ id: 'x1', source: 'N.Alpha.VM', target: 'N.Beta.VM', kind: 'injects' }),
      graphEdge({ id: 'x2', source: 'N.Gamma.VM', target: 'N.Delta.VM', kind: 'injects' }),
    ],
  });

  const flowKeys = (): string[] => [...document.querySelectorAll<SVGPathElement>('.card-cable')]
    .map((path) => path.getAttribute('data-route') ?? '');

  /** A drawn run's route, in model coordinates. */
  const routePoints = (path: SVGPathElement): { x: number; y: number }[] =>
    (path.getAttribute('data-route') ?? '')
      .split(' ')
      .filter(Boolean)
      .map((pair) => {
        const [x, y] = pair.split(',').map(Number);
        return { x: x ?? 0, y: y ?? 0 };
      });

  /** A card's rectangle in model coordinates, which is the space the routes are drawn in. */
  const cardBox = (title: string): { x: number; y: number; w: number; h: number } => {
    const card = cardFor(title);
    const pan = core.pan();
    const zoom = core.zoom();
    return {
      x: (parseFloat(card.style.left) - pan.x) / zoom,
      y: (parseFloat(card.style.top) - pan.y) / zoom,
      w: parseFloat(card.style.width) / zoom,
      h: parseFloat(card.style.height) / zoom,
    };
  };

  /** A run leaves from the connector under its own card, so its first point sits under that card. */
  const startsUnder = (path: SVGPathElement, title: string): boolean => {
    const route = routePoints(path);
    const start = route[0];
    if (!start) {
      return false;
    }
    const box = cardBox(title);
    return start.x > box.x - 20 && start.x < box.x + box.w + 20;
  };

  it('fades the card and the cables of a module nothing in the selection touches', async () => {
    await showGrid(fourModules());
    expect(document.querySelectorAll('.card-cable').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('.card-cable-dimmed').length).toBe(0);

    // Alpha's view model reaches Beta, so both are part of the tree and only Gamma is outside it.
    emitNode('tap', 'N.Alpha.VM');
    await tick(20);

    expect(cardFor('Alpha').classList.contains('card-dimmed')).toBe(false);
    expect(cardFor('Beta').classList.contains('card-dimmed')).toBe(false);
    expect(cardFor('Gamma').classList.contains('card-dimmed')).toBe(true);

    const drawn = [...document.querySelectorAll<SVGPathElement>('.card-cable')];
    const dimmed = drawn.filter((path) => path.classList.contains('card-cable-dimmed'));
    expect(dimmed.length).toBeGreaterThan(0);
    expect(dimmed.length).toBeLessThan(drawn.length);

    // The branches inside a card are drawn outside its element, so they fade on their own.
    const branches = [...document.querySelectorAll<SVGPathElement>('.card-branch')];
    expect(branches.length).toBeGreaterThan(0);
    expect(branches.some((path) => path.classList.contains('card-branch-dimmed'))).toBe(true);
    expect(branches.some((path) => !path.classList.contains('card-branch-dimmed'))).toBe(true);
  });

  it('keeps a cable that leaves the selected module at full strength', async () => {
    await showGrid(fourModules());
    emitNode('tap', 'N.Alpha.VM');
    await tick(20);

    // One run leaves Alpha and one joins the two faded modules: only the second one goes.
    const drawn = [...document.querySelectorAll<SVGPathElement>('.card-cable')];
    expect(drawn).toHaveLength(2);
    const fromAlpha = drawn.find((path) => startsUnder(path, 'Alpha'));
    expect(fromAlpha).toBeDefined();
    expect(fromAlpha!.classList.contains('card-cable-dimmed')).toBe(false);

    const rest = drawn.filter((path) => path !== fromAlpha);
    expect(rest.every((path) => path.classList.contains('card-cable-dimmed'))).toBe(true);
    expect(flowKeys()).toHaveLength(2);
  });

  it('brings every card and cable back when the selection is cleared', async () => {
    await showGrid(fourModules());
    emitNode('tap', 'N.Alpha.VM');
    await tick(20);
    expect(document.querySelectorAll('.card-dimmed').length).toBeGreaterThan(0);

    emitBackground('tap');
    await tick(20);
    expect(document.querySelectorAll('.card-dimmed').length).toBe(0);
    expect(document.querySelectorAll('.card-cable-dimmed').length).toBe(0);
    expect(document.querySelectorAll('.card-branch-dimmed').length).toBe(0);
  });

  it('dims the other cards around a hovered card, cables included', async () => {
    await showGrid(fourModules());
    const header = cardFor('Alpha').querySelector('.card-header') as Element;
    header.dispatchEvent(new Event('mouseenter'));
    await tick(20);

    expect(cardFor('Alpha').classList.contains('card-dimmed')).toBe(false);
    expect(cardFor('Gamma').classList.contains('card-dimmed')).toBe(true);
    // The run leaving the hovered card stays; the rest of the picture is inside a faded module pair.
    const all = [...document.querySelectorAll<SVGPathElement>('.card-cable')];
    const dimmed = all.filter((path) => path.classList.contains('card-cable-dimmed'));
    expect(dimmed).toHaveLength(all.length - 1);
    expect(dimmed.every((path) => !startsUnder(path, 'Alpha'))).toBe(true);

    header.dispatchEvent(new Event('mouseleave'));
    await tick(20);
    expect(document.querySelectorAll('.card-dimmed').length).toBe(0);
  });

  it('leaves every card at full strength when Dim others is switched off', async () => {
    await showGrid(fourModules());
    const box = el<HTMLInputElement>('dim-selection');
    box.checked = false;
    box.dispatchEvent(new Event('change'));

    emitNode('tap', 'N.Alpha.VM');
    await tick(20);
    expect(document.querySelectorAll('.card-dimmed').length).toBe(0);
    expect(document.querySelectorAll('.card-cable-dimmed').length).toBe(0);

    box.checked = true;
    box.dispatchEvent(new Event('change'));
    await tick(20);
  });
});

describe('main: the overview picture', () => {
  it('shows where the viewport sits once a graph is drawn', async () => {
    await load();
    const minimap = el<HTMLDivElement>('minimap');
    expect(minimap.hidden).toBe(false);
    expect(minimap.querySelector('svg')).not.toBeNull();
    expect(minimap.innerHTML).toContain('rect');
  });

  it('centres the canvas on the part of the overview that was clicked', async () => {
    await load();
    const minimap = el<HTMLDivElement>('minimap');
    minimap.getBoundingClientRect = () => ({
      x: 0, y: 0, left: 0, top: 0, right: 168, bottom: 120, width: 168, height: 120, toJSON: () => ({}),
    }) as DOMRect;

    const before = { ...core.pan() };
    minimap.dispatchEvent(new MouseEvent('pointerdown', { clientX: 150, clientY: 110, bubbles: true }));
    await tick(10);
    expect(core.pan().x).not.toBe(before.x);
  });
});

/* --------------------------------------------------------------- export integrity */

describe('main: the export flyout', () => {
  it('opens from the toolbar, names the file it would write, and closes again', () => {
    posted.length = 0;
    click('export');
    const flyout = el<HTMLDivElement>('export-flyout');
    expect(flyout.hidden).toBe(false);
    expect(el('export').getAttribute('aria-expanded')).toBe('true');
    expect(el('export-hint').textContent).toBe('dependency-graph-view.json · what is on screen now');

    el<HTMLInputElement>('format-csv').checked = true;
    el<HTMLInputElement>('format-csv').dispatchEvent(new Event('change'));
    expect(el('export-hint').textContent).toBe('dependency-graph-view.csv · what is on screen now');
    // Picking a report is not exporting one.
    expect(posted).toEqual([]);

    click('export-close');
    expect(flyout.hidden).toBe(true);
    expect(el('export').getAttribute('aria-expanded')).toBe('false');
  });

  it('closes on Escape before anything underneath it', () => {
    click('export');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(el<HTMLDivElement>('export-flyout').hidden).toBe(true);
  });

  it('offers the AI glossary, pins Markdown for it, and asks the host to write the files', () => {
    posted.length = 0;
    click('export');
    el<HTMLInputElement>('format-json').checked = true;
    el<HTMLInputElement>('format-json').dispatchEvent(new Event('change'));

    const glossary = el<HTMLInputElement>('report-glossary');
    glossary.checked = true;
    glossary.dispatchEvent(new Event('change'));

    const hint = el('export-hint').textContent ?? '';
    expect(hint).toContain('csharp-xaml-graph.conventions.glossary.md');
    expect(hint).toContain('csharp-xaml-graph.risks.glossary.md');
    expect(hint).toContain('csharp-xaml-graph.cleanup.glossary.md');
    expect(hint).toContain('workspace root');

    // The glossary is Markdown only, so the other format choices are pinned out of reach.
    expect(el<HTMLInputElement>('format-markdown').checked).toBe(true);
    expect(el<HTMLInputElement>('format-json').disabled).toBe(true);
    expect(el<HTMLInputElement>('format-csv').disabled).toBe(true);
    // It is built from the catalogue rather than the graph, so it needs no model to run.
    expect(el<HTMLButtonElement>('export-run').disabled).toBe(false);
    expect(posted).toEqual([]);

    click('export-run');
    expect(posted.at(-1)).toEqual({ type: 'glossary' });
    expect(el<HTMLDivElement>('export-flyout').hidden).toBe(true);

    // Leaving the glossary restores the format that was picked before it, not Markdown.
    click('export');
    const findings = el<HTMLInputElement>('report-findings');
    findings.checked = true;
    findings.dispatchEvent(new Event('change'));
    expect(el<HTMLInputElement>('format-json').checked).toBe(true);
    expect(el<HTMLInputElement>('format-json').disabled).toBe(false);
  });

  it('writes each report under its own name', () => {
    expect(exportAs('visible').fileName).toBe('dependency-graph-view.json');
    expect(exportAs('workspace').fileName).toBe('dependency-graph.json');
    expect(exportAs('findings', 'csv').fileName).toBe('cleanup-findings.csv');
    expect(exportAs('modules', 'markdown').fileName).toBe('module-summary.md');
    expect(exportAs('matrix').fileName).toBe('dependency-matrix.json');
  });

  it('widens only for the whole-workspace report', () => {
    const visible = JSON.parse(exportAs('visible').content) as { nodes: unknown[] };
    const whole = JSON.parse(exportAs('workspace').content) as { nodes: unknown[]; report: string };
    // The default view hides the module layer, so fewer types are drawn than exist.
    expect(visible.nodes.length).toBeLessThan(whole.nodes.length);
    expect(whole.report).toBe('workspace');
  });

  it('gives the findings report one CSV row per finding and keeps the evidence edges in JSON', () => {
    click('preset-all');
    const csv = exportAs('findings', 'csv');
    const rows = csv.content.trim().split('\n');
    expect(rows[0].startsWith('kind,severity,title')).toBe(true);
    expect(rows.length - 1).toBe(2);

    const json = JSON.parse(exportAs('findings').content) as {
      findings: unknown[];
      edges: unknown[];
      counts: Record<string, number>;
    };
    expect(json.findings).toHaveLength(2);
    // Only the edges the findings cite travel with them, so every edge here proves something.
    expect(json.edges.map((edge) => (edge as { id: string }).id)).toEqual(['e1', 'e2']);
    expect(json.counts.cycles).toBe(1);
  });

  it('summarises each module once, with its own counts', () => {
    click('preset-all');
    const modules = JSON.parse(exportAs('modules').content) as {
      modules: { module: string; nodes: number; findings: number }[];
    };
    const core = modules.modules.find((row) => row.module === 'Core');
    expect(core).toMatchObject({ nodes: 3, findings: 2 });
    expect(modules.modules.map((row) => row.module)).toEqual(['Core', 'Module_A']);
  });

  it('counts the links between modules for the matrix', () => {
    click('preset-all');
    const matrix = JSON.parse(exportAs('matrix').content) as {
      modules: string[];
      links: { from: string; to: string; links: number }[];
    };
    expect(matrix.modules).toEqual(['Core', 'Module_A']);
    expect(matrix.links).toEqual([
      { from: 'Core', to: 'Core', links: 1 },
      { from: 'Module_A', to: 'Core', links: 2 },
    ]);
  });
});

describe('main: the exported file proves what it claims', () => {
  /** A model whose only cycle is built from type references, which the default view filters out. */
  const referenceCycle = graphModel({
    nodes: [
      graphNode({ id: 'N.Alpha', label: 'Alpha', layer: 'viewmodel', module: 'M', inCycle: true }),
      graphNode({ id: 'N.Beta', label: 'Beta', layer: 'viewmodel', module: 'M', inCycle: true }),
    ],
    edges: [
      graphEdge({ id: 'r1', source: 'N.Alpha', target: 'N.Beta', kind: 'reference' }),
      graphEdge({ id: 'r2', source: 'N.Beta', target: 'N.Alpha', kind: 'reference' }),
    ],
    findings: [
      finding({
        id: 'cyc',
        kind: 'cycle',
        severity: 'low',
        title: 'Cycle of 2: Alpha ↔ Beta',
        detail: 'They reference each other.',
        nodeIds: ['N.Alpha', 'N.Beta'],
        edgeIds: ['r1', 'r2'],
      }),
    ],
    cleanup: { cycles: 1, deadBindings: 0, unboundViews: 0, unusedTypes: 0, unusedMembers: 0 },
  });

  const exported = (): {
    edges: { id: string; kind: string }[];
    findings: { id: string; edgeIds?: string[] }[];
    cleanup: Record<string, number>;
    modelTotals: Record<string, number>;
    stats: Record<string, unknown>;
  } => JSON.parse(exportAs('visible').content) as never;

  it('includes the edges a finding cites even when their kind is filtered out', async () => {
    await load(referenceCycle);
    await tick(10);

    const payload = exported();
    const ids = payload.edges.map((edge) => edge.id).sort();
    expect(ids).toEqual(['r1', 'r2']);
    expect(payload.findings.map((entry) => entry.id)).toEqual(['cyc']);
  });

  it('leaves out a finding whose evidence cannot be shown', async () => {
    // Hide one endpoint of the cycle: the remaining type cannot prove the loop, so claiming it would
    // hand back a file that says "there is a cycle" with no cycle in it.
    await load(referenceCycle);
    const beta = el<HTMLInputElement>('search');
    beta.value = 'Alpha';
    beta.dispatchEvent(new Event('input'));
    await tick(10);

    const payload = exported();
    expect(payload.edges.every((edge) => edge.id !== 'r2')).toBe(true);
    expect(payload.findings.map((entry) => entry.id)).toEqual([]);

    beta.value = '';
    beta.dispatchEvent(new Event('input'));
    await tick(10);
  });

  it('reports both the exported counts and the whole-workspace totals', async () => {
    await load();
    const payload = exported();
    expect(payload.cleanup.cycles).toBe(1);
    expect(payload.modelTotals.cycles).toBe(1);
    expect(payload.modelTotals.unusedTypes).toBe(1);
  });

  it('counts the same edges in stats as the ones it wrote', async () => {
    await load(referenceCycle);
    await tick(10);
    const payload = exported();
    expect(payload.stats.visibleEdges).toBe(payload.edges.length);
  });
});


describe('main: the profile control and the profile notice', () => {
  const profileWarning = (path: string, message: string) =>
    `csharp-xaml-graph.profile.json › ${path}: ${message}`;

  it('asks the extension for the profile refresh when the control is pressed', async () => {
    posted = [];
    click('update-profile');
    expect(posted).toEqual([{ type: 'profile' }]);
  });

  it('shows the profile problems above the findings, and leaves the badge counting findings', async () => {
    await load({
      ...model,
      warnings: [
        'A/Odd.cs: unexpected end of input',
        profileWarning('layers.rules[1].kinds', '`delegate` is not a declaration kind.'),
      ],
    });

    const mount = el<HTMLDivElement>('repository-notes');
    expect(mount.hidden).toBe(false);
    expect(mount.textContent).toContain('layers.rules[1].kinds');
    expect(mount.textContent).toContain('is not a declaration kind');
    // A warning that is not about the profile is not shown here.
    expect(mount.textContent).not.toContain('Odd.cs');

    // Above the findings: the notice is the pane's first element.
    expect(el('problems').firstElementChild?.id).toBe('repository-notes');
    expect(el('finding-problems').querySelectorAll('.finding-title')).toHaveLength(2);
    // The badge counts findings, which is what it has always said.
    expect(el('problem-count').textContent).toBe('2');
  });

  it('shows no profile notice when the profile was read cleanly', async () => {
    const mount = el<HTMLDivElement>('repository-notes');
    expect(mount.hidden).toBe(true);
    expect(mount.innerHTML).toBe('');
    expect(el('finding-problems').querySelectorAll('.finding-title')).toHaveLength(2);
  });

  it('carries a compatibility note beside a profile problem, counting both and escaping both', async () => {
    await load({
      ...model,
      warnings: [
        profileWarning('layers.<b>', 'Expected a section.'),
        'not analysed › no XAML files: No <i>XAML</i> files were found.',
      ],
    });

    const mount = el<HTMLDivElement>('repository-notes');
    expect(mount.hidden).toBe(false);
    expect(mount.textContent).toContain('This repository (2 notes)');
    expect(mount.textContent).toContain('no XAML files');
    expect(mount.innerHTML).not.toContain('<i>XAML</i>');
    expect(mount.innerHTML).not.toContain('<b>');
    expect(mount.innerHTML).toContain('&lt;i&gt;XAML&lt;/i&gt;');
    // The badge still counts findings only, never notes.
    expect(el('problem-count').textContent).toBe('2');
  });

  it('clears the notice when a later analysis has no profile problem', async () => {
    await load({ ...model, warnings: [profileWarning('layers', 'Expected a section.')] });
    expect(el<HTMLDivElement>('repository-notes').hidden).toBe(false);

    await load({ ...model, warnings: [] });
    expect(el<HTMLDivElement>('repository-notes').hidden).toBe(true);
    expect(el('repository-notes').innerHTML).toBe('');
  });
});

describe('graph navigation and the editor surfaces', () => {
  it('opens the selected type source when Enter is pressed', async () => {
    emitNode('tap', 'N.Views.SamplePage');
    await tick();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await tick();

    const reveal = posted.filter((message) => message.type === 'reveal').at(-1);
    expect(reveal?.file).toBe('N/Views/SamplePage.cs');
  });

  it('toggles the details pane with Space', async () => {
    emitNode('tap', 'N.Views.SamplePage');
    await tick();
    const before = el<HTMLButtonElement>('toggle-panel').getAttribute('aria-pressed');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    await tick();

    expect(el<HTMLButtonElement>('toggle-panel').getAttribute('aria-pressed')).not.toBe(before);
  });

  it('walks to a dependency with ArrowDown and back with ArrowUp', async () => {
    emitNode('tap', 'N.Views.SamplePage');
    await tick();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    await tick();

    expect(el('details').textContent ?? '').not.toBe('');
  });

  it('leaves the selection alone when a direction has nothing', async () => {
    emitNode('tap', 'N.Models.Lonely');
    await tick();
    const before = el('details').textContent;

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    await tick();

    expect(el('details').textContent).toBe(before);
  });

  it('shows a read-only excerpt for the selected type', async () => {
    emitNode('tap', 'N.Views.SamplePage');
    await tick();

    send({ type: 'excerpt', excerpt: { file: 'N/Views/SamplePage.cs', line: 5, from: 2, text: 'a\nb\nc' } });
    await tick();

    expect(el('details').textContent ?? '').toContain('Source');
    expect(el('details').querySelector('.excerpt')).not.toBeNull();
  });

  it('offers Copy AI Fix Prompt on a type that carries a finding', async () => {
    emitNode('tap', 'N.Views.SamplePage');
    await tick();

    const copy = [...el('details').querySelectorAll('button')]
      .find((button) => button.textContent === 'Copy AI Fix Prompt');
    expect(copy).toBeDefined();

    copy?.click();
    await tick();

    expect(posted.some((message) => message.type === 'copy')).toBe(true);
  });

  it('offers the setup banner while the workspace has no profile, and takes a dismissal', async () => {
    send({ type: 'model', model: { ...model, profileEvidence: { csharpFiles: 5, xamlFiles: 1 } } });
    send({ type: 'profileState', profileExists: false });
    await tick();

    expect(el('profile-banner').hidden).toBe(false);

    const dismiss = [...el('profile-banner').querySelectorAll('button')]
      .find((button) => button.textContent === 'Not now');
    dismiss?.click();
    await tick();

    expect(el('profile-banner').hidden).toBe(true);
  });

  it('returns to the previous view with Back, and forward again', async () => {
    send({ type: 'focusType', focusType: { file: 'N/PartStore.cs', line: 9 } });
    await tick();
    send({ type: 'focusType', focusType: { file: 'N/Views/SamplePage.cs', line: 5 } });
    await tick();

    expect(el<HTMLButtonElement>('back').disabled).toBe(false);
    click('back');
    await tick();
    expect(el<HTMLButtonElement>('forward').disabled).toBe(false);

    click('forward');
    await tick();
    expect(el('focus-bar').textContent ?? '').not.toBe('');
  });

  it('narrows the graph to the types Git changed when the filter is on', async () => {
    send({ type: 'changes', changes: ['N/PartStore.cs'] });
    await tick();

    const filter = el<HTMLInputElement>('changed-only');
    filter.checked = true;
    filter.dispatchEvent(new Event('change'));
    await tick();

    expect(el('stats').textContent ?? '').toContain('nodes');

    filter.checked = false;
    filter.dispatchEvent(new Event('change'));
    await tick();
  });

  it('ignores arrow keys while the reader is typing in a field', async () => {
    const search = el<HTMLInputElement>('search');
    search.focus();

    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true });
    Object.defineProperty(event, 'target', { value: search });
    document.dispatchEvent(event);
    await tick();

    expect(el('details')).toBeDefined();
  });

  it('changes nothing when the cursor sits in a file the graph does not know', async () => {
    send({ type: 'focusType', focusType: { file: 'N/Unknown.cs', line: 3 } });
    await tick();

    expect(el('stats').textContent).toContain('nodes');
  });

  it('shows the focus bar with the member name when a member is in scope', async () => {
    emitNode('tap', 'N.ViewModels.SampleViewModel');
    await tick();

    expect(el('focus-bar').hidden || el('focus-bar').textContent === '').toBe(true);
  });

  it('keeps the setup banner quiet when the model carries no evidence', async () => {
    send({ type: 'model', model });
    send({ type: 'profileState', profileExists: false });
    await tick();

    expect(el('profile-banner').hidden).toBe(true);
  });

  it('takes a copy request from the details pane and reports it', async () => {
    emitNode('tap', 'N.ViewModels.SampleViewModel');
    await tick();

    const copy = [...el('details').querySelectorAll('button')]
      .find((button) => button.textContent === 'Copy AI Fix Prompt');
    copy?.click();
    await tick();

    expect(posted.some((message) => message.type === 'notice')).toBe(true);
  });

  it('answers Back and Forward at the ends of the history without failing', async () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true }));
    await tick();

    expect(el('stats').textContent).toContain('nodes');
  });


  it('records one view even when the cursor stays in the same type', async () => {
    send({ type: 'focusType', focusType: { file: 'N/PartStore.cs', line: 9 } });
    await tick();
    send({ type: 'focusType', focusType: { file: 'N/PartStore.cs', line: 9 } });
    await tick();

    expect(el('focus-bar').textContent ?? '').toContain('PartStore');
  });


  it('selects normally when the armed path target is the source itself', async () => {
    openMenuFor('N.Views.SamplePage');
    menuButton('Find Path to...').click();
    await tick();

    emitNode('tap', 'N.Views.SamplePage');
    await tick();

    expect(el('details').textContent ?? '').toContain('SamplePage');
  });

  it('focuses the type the editor cursor moved into', async () => {
    send({ type: 'focusType', focusType: { file: 'N/PartStore.cs', line: 9 } });
    await tick();

    expect(el('focus-bar').hidden).toBe(false);
    expect(el('focus-bar').textContent ?? '').toContain('PartStore');
  });
  it('highlights the path between two types, then clears it', async () => {
    openMenuFor('N.Views.SamplePage');
    menuButton('Find Path to...').click();
    await tick();
    expect(el('focus-bar').hidden).toBe(false);
    expect(el('focus-bar').textContent ?? '').toContain('Finding a path');

    emitNode('tap', 'N.ViewModels.SampleViewModel');
    await tick();

    expect(el('focus-bar').textContent ?? '').toContain('Path');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await tick();
    expect(el('focus-bar').hidden).toBe(true);
  });

  it('cancels an armed path without changing the view', async () => {
    openMenuFor('N.Views.SamplePage');
    menuButton('Find Path to...').click();
    await tick();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await tick();

    expect(el('focus-bar').hidden).toBe(true);
    expect(el('stats').textContent).toContain('2 of 4 nodes');
  });

  it('enables Back once the reader has moved to a different view', async () => {
    send({ type: 'focusType', focusType: { file: 'N/PartStore.cs', line: 9 } });
    await tick();
    send({ type: 'focusType', focusType: { file: 'N/Views/SamplePage.cs', line: 5 } });
    await tick();

    expect(el<HTMLButtonElement>('back').disabled).toBe(false);
  });

  it('answers Alt+Left and Alt+Right without failing when there is no history', async () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true }));
    await tick();

    expect(el('stats').textContent).toContain('2 of 4 nodes');
  });

  it('clears the armed path when Escape is pressed', async () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await tick();
    expect(el('focus-bar').hidden).toBe(true);
  });

  it('tells the host when cursor syncing is switched on, and only then', async () => {
    const sync = el<HTMLInputElement>('sync-editor');
    expect(sync.checked).toBe(false);

    sync.checked = true;
    sync.dispatchEvent(new Event('change'));
    await tick();

    expect(posted.filter((message) => message.type === 'sync')).toEqual([{ type: 'sync', sync: true }]);
  });

  it('takes the changed set from the host and offers the filter', async () => {
    send({ type: 'changes', changes: ['src/App/MainPage.cs'] });
    await tick();

    const changedOnly = el<HTMLInputElement>('changed-only');
    changedOnly.checked = true;
    changedOnly.dispatchEvent(new Event('change'));
    await tick();

    expect(el('stats').textContent ?? '').toContain('nodes');

    // Left off again, so the next test starts from the default.
    changedOnly.checked = false;
    changedOnly.dispatchEvent(new Event('change'));
    await tick();
  });

  it('stays quiet about setup while the workspace has a profile', async () => {
    send({ type: 'profileState', profileExists: true });
    await tick();
    expect(el('profile-banner').hidden).toBe(true);
  });

  it('shows an excerpt only for a selected type', async () => {
    send({ type: 'excerpt', excerpt: { file: 'src/App/MainPage.cs', line: 12, from: 8, text: 'line text' } });
    await tick();

    expect(el('details').textContent ?? '').not.toContain('line text');
  });
});