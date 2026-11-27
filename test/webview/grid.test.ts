import { afterEach, describe, expect, it } from 'vitest';
import cytoscape, { type Core } from 'cytoscape';
import { estimateLabelWidth, gridLayout, MIN_CELL_HEIGHT, MIN_CELL_WIDTH, packRows } from '../../src/webview/client/grid';
import { createCore, edgeData, nodeData } from '../support/cytoscape';

let core: Core | undefined;

afterEach(() => {
  core?.destroy();
  core = undefined;
});

const position = (id: string): { x: number; y: number } => core!.getElementById(id).position();

/** Ids in the order a reader meets them: row by row, left to right. */
const readingOrder = (ids: readonly string[]): string[] =>
  [...ids].sort((left, right) => {
    const a = position(left);
    const b = position(right);
    return a.y - b.y || a.x - b.x;
  });

describe('packRows', () => {
  it('returns nothing for no boxes', () => {
    expect(packRows([], 10, 10, 1)).toEqual([]);
  });

  it('places a single box at the origin', () => {
    expect(packRows([{ width: 100, height: 50 }], 10, 10, 1)).toEqual([{ x: 0, y: 0 }]);
  });

  it('fills a row until it would overflow, then starts a new one', () => {
    const boxes = Array.from({ length: 4 }, () => ({ width: 100, height: 100 }));
    expect(packRows(boxes, 10, 10, 1)).toEqual([
      { x: 0, y: 0 },
      { x: 110, y: 0 },
      { x: 0, y: 110 },
      { x: 110, y: 110 },
    ]);
  });

  it('keeps the given order, so the first box is always top left', () => {
    const placements = packRows([{ width: 40, height: 10 }, { width: 40, height: 90 }], 0, 0, 3.2);
    expect(placements[0]).toEqual({ x: 0, y: 0 });
    expect(placements[1]).toEqual({ x: 40, y: 0 });
  });

  it('keeps a very wide box on its own row', () => {
    const placements = packRows([{ width: 500, height: 20 }, { width: 20, height: 20 }], 10, 10, 1);
    expect(placements[0]).toEqual({ x: 0, y: 0 });
    expect(placements[1].y).toBe(30);
  });

  it('gives the row gap its own height, so a cable band is not the space between two cards', () => {
    const placements = packRows([{ width: 500, height: 20 }, { width: 20, height: 20 }], 10, 90, 1);
    expect(placements[1]!.y).toBe(110);
  });
});

describe('gridLayout', () => {
  it('reports nothing for an empty canvas', () => {
    core = createCore([]);
    expect(gridLayout(core)).toEqual({ cells: [] });
  });

  it('gives every node a finite position', () => {
    core = createCore([
      nodeData('N.A1', { module: 'Alpha' }), nodeData('N.A2', { module: 'Alpha' }),
      nodeData('N.B1', { module: 'Beta' }), edgeData('N.A1', 'N.B1'),
    ]);
    gridLayout(core);

    for (const node of core.nodes()) {
      const at = node.position();
      expect(Number.isFinite(at.x) && Number.isFinite(at.y)).toBe(true);
    }
  });

  it('makes one cell per module, in module-name order so a module is always in the same place', () => {
    core = createCore([
      nodeData('N.Z1', { module: 'Zeta' }), nodeData('N.Z2', { module: 'Zeta' }),
      nodeData('N.A1', { module: 'Alpha' }), nodeData('N.A2', { module: 'Alpha' }),
    ]);
    const result = gridLayout(core);

    expect(result.cells.map((cell) => cell.key)).toEqual(['Alpha', 'Zeta']);
    expect(result.cells[0].nodeIds).toEqual(['N.A1', 'N.A2']);
  });

  it('puts every type of a module inside that module’s own cell', () => {
    core = createCore([
      nodeData('N.A1', { module: 'Alpha' }), nodeData('N.A2', { module: 'Alpha' }),
      nodeData('N.A3', { module: 'Alpha' }), nodeData('N.B1', { module: 'Beta' }),
      nodeData('N.B2', { module: 'Beta' }), nodeData('N.B3', { module: 'Beta' }),
      edgeData('N.A1', 'N.A2'), edgeData('N.B1', 'N.B2'),
    ]);
    const result = gridLayout(core);

    for (const cell of result.cells) {
      for (const id of cell.nodeIds) {
        const at = position(id);
        expect(at.x).toBeGreaterThanOrEqual(cell.x);
        expect(at.x).toBeLessThanOrEqual(cell.x + cell.width);
        expect(at.y).toBeGreaterThanOrEqual(cell.y);
        expect(at.y).toBeLessThanOrEqual(cell.y + cell.height);
      }
    }
  });

  it('tiles the cells without letting one module spill into another', () => {
    core = createCore([
      nodeData('N.A1', { module: 'Alpha' }), nodeData('N.A2', { module: 'Alpha' }),
      nodeData('N.A3', { module: 'Alpha' }), nodeData('N.B1', { module: 'Beta' }),
      nodeData('N.B2', { module: 'Beta' }), nodeData('N.B3', { module: 'Beta' }),
      nodeData('N.C1', { module: 'Gamma' }), nodeData('N.C2', { module: 'Gamma' }),
    ]);
    const cells = gridLayout(core).cells;

    for (const [index, cell] of cells.entries()) {
      for (const other of cells.slice(index + 1)) {
        const overlapX = Math.min(cell.x + cell.width, other.x + other.width) - Math.max(cell.x, other.x);
        const overlapY = Math.min(cell.y + cell.height, other.y + other.height) - Math.max(cell.y, other.y);
        expect(overlapX > 0 && overlapY > 0).toBe(false);
      }
    }
  });

  it('stacks a module’s layers top to bottom, screens first', () => {
    core = createCore([
      nodeData('N.Model', { module: 'M', layer: 'model' }),
      nodeData('N.Service', { module: 'M', layer: 'service' }),
      nodeData('N.View', { module: 'M', layer: 'view' }),
      nodeData('N.VM', { module: 'M', layer: 'viewmodel' }),
      edgeData('N.View', 'N.VM'),
      edgeData('N.VM', 'N.Service'),
      edgeData('N.VM', 'N.Model'),
    ]);
    gridLayout(core);

    expect(readingOrder(['N.Model', 'N.Service', 'N.View', 'N.VM']))
      .toEqual(['N.View', 'N.VM', 'N.Service', 'N.Model']);
  });

  it('keeps a chain of types together instead of interleaving it by name', () => {
    // Two chains whose ids interleave alphabetically: element order would alternate between them,
    // so only an order that follows the edges can keep each chain in one run.
    const elements = [];
    for (const name of ['a', 'b']) {
      for (let index = 0; index < 3; index += 1) {
        elements.push(nodeData(`N.M.${name}${index}`, { module: 'M', layer: 'viewmodel' }));
        if (index > 0) {
          elements.push(edgeData(`N.M.${name}${index - 1}`, `N.M.${name}${index}`));
        }
      }
    }
    core = createCore(elements);
    gridLayout(core);

    const order = readingOrder(['N.M.a0', 'N.M.a1', 'N.M.a2', 'N.M.b0', 'N.M.b1', 'N.M.b2']);
    for (const name of ['a', 'b']) {
      const members = order.filter((id) => id.includes(`.${name}`));
      const start = order.indexOf(members[0]);
      expect(order.slice(start, start + members.length)).toEqual(members);
    }
  });

  it('groups by whatever the caller asks for', () => {
    core = createCore([
      nodeData('N.View1', { module: 'M', layer: 'view' }),
      nodeData('N.View2', { module: 'N', layer: 'view' }),
      nodeData('N.Service', { module: 'M', layer: 'service' }),
    ]);
    const result = gridLayout(core, { groupOf: (node) => String(node.data('layer')) });

    expect(result.cells.map((cell) => cell.key).sort()).toEqual(['service', 'view']);
    expect(result.cells.find((cell) => cell.key === 'view')?.nodeIds).toEqual(['N.View1', 'N.View2']);
  });

  it('reports each card’s size, problem count and layer mix', () => {
    core = createCore([
      nodeData('N.A.View', { module: 'Alpha', layer: 'view' }),
      nodeData('N.A.VM', { module: 'Alpha', layer: 'viewmodel', problemCount: 2 }),
      nodeData('N.A.Srv', { module: 'Alpha', layer: 'service' }),
      nodeData('N.B.View', { module: 'Beta', layer: 'view' }),
    ]);
    const alpha = gridLayout(core).cells.find((cell) => cell.key === 'Alpha');

    expect(alpha?.nodeCount).toBe(3);
    expect(alpha?.problems).toBe(2);
    expect(alpha?.layers).toEqual([
      { layer: 'view', count: 1 },
      { layer: 'viewmodel', count: 1 },
      { layer: 'service', count: 1 },
    ]);
  });

  it('orders the cells by name, size or problem count', () => {
    const build = (): Core => createCore([
      nodeData('N.Big1', { module: 'Big' }), nodeData('N.Big2', { module: 'Big' }),
      nodeData('N.Big3', { module: 'Big' }),
      nodeData('N.Bad1', { module: 'Aardvark', problemCount: 5 }),
      nodeData('N.Small1', { module: 'Middle' }),
    ]);

    core = build();
    expect(gridLayout(core, { order: 'name' }).cells.map((cell) => cell.key))
      .toEqual(['Aardvark', 'Big', 'Middle']);

    core.destroy();
    core = build();
    expect(gridLayout(core, { order: 'size' }).cells.map((cell) => cell.key))
      .toEqual(['Big', 'Aardvark', 'Middle']);

    core.destroy();
    core = build();
    expect(gridLayout(core, { order: 'problems' }).cells.map((cell) => cell.key))
      .toEqual(['Aardvark', 'Big', 'Middle']);
  });

  it('reserves a band under the last row so its cable is inside the picture', () => {
    core = createCore([
      nodeData('N.A', { module: 'Alpha', layer: 'view' }),
      nodeData('N.B', { module: 'Alpha', layer: 'viewmodel' }),
    ]);
    const cell = gridLayout(core).cells[0]!;
    expect(cell.height).toBeGreaterThanOrEqual(MIN_CELL_HEIGHT);
  });

  it('keeps a two-type card at least the minimum size, so its chrome cannot clip it', () => {
    core = createCore([
      nodeData('N.Only', { module: 'Tiny', layer: 'view' }),
      nodeData('N.Other', { module: 'Tiny', layer: 'viewmodel' }),
    ]);
    const cell = gridLayout(core).cells[0]!;
    expect(cell.width).toBeGreaterThanOrEqual(MIN_CELL_WIDTH);
    expect(cell.height).toBeGreaterThanOrEqual(MIN_CELL_HEIGHT);
  });

  it('places the first row of types below the header band', () => {
    core = createCore([
      nodeData('N.Top', { module: 'M', layer: 'view' }),
      nodeData('N.Below', { module: 'M', layer: 'viewmodel' }),
    ]);
    gridLayout(core);
    const cell = gridLayout(core).cells[0]!;
    const top = Math.min(...cell.nodeIds.map((id) => core!.getElementById(id).position().y));
    // A dot at the very top of the card would be hidden behind the header.
    expect(top - cell.y).toBeGreaterThan(20);
  });

  it('leaves the bottom band of a card clear, so the connector never covers a type', () => {
    core = createCore([
      nodeData('N.A.View', { module: 'Alpha', layer: 'view' }),
      nodeData('N.A.VM', { module: 'Alpha', layer: 'viewmodel' }),
      nodeData('N.A.Srv', { module: 'Alpha', layer: 'service' }),
      nodeData('N.A.Model', { module: 'Alpha', layer: 'model' }),
      nodeData('N.A.Other', { module: 'Alpha', layer: 'model' }),
    ]);
    const cell = gridLayout(core).cells.find((entry) => entry.key === 'Alpha')!;

    // The connector occupies the bottom of the card: 27 model units tall, inset 10 from the edge.
    const connectorTop = cell.y + cell.height - 10 - 27;
    for (const id of cell.nodeIds) {
      const at = core!.getElementById(id).position();
      // A label hangs ~12 units below the dot, so nothing may reach into the connector's strip.
      expect(at.y + 12).toBeLessThanOrEqual(connectorTop);
    }
  });

  it('reserves room for a label the canvas is not currently drawing', () => {
    // The webview blanks the label style when zoomed out. Cytoscape then reports the dot alone, so a
    // layout sized from the canvas would pack the tiles into each other and the names would collide as
    // soon as the reader zoomed back in. The estimate is what keeps the room.
    expect(estimateLabelWidth('SomeConsiderablyLongViewModelName', 11, 200))
      .toBeGreaterThan(estimateLabelWidth('SomeConsiderablyLongViewModelName', 11, 24));
    expect(estimateLabelWidth('SomeConsiderablyLongViewModelName', 11, 24)).toBe(24);
    expect(estimateLabelWidth('', 11, 200)).toBe(0);

    // Sixteen long names: with no room for them the tiles pack narrow, and with room the card grows.
    const unlabelled = (): Core => cytoscape({
      headless: true,
      elements: Array.from({ length: 16 }, (_, index) => ({
        group: 'nodes' as const,
        data: {
          id: `N.SomeConsiderablyLongViewModelName${index}`,
          module: 'M',
          label: `SomeConsiderablyLongViewModelName${index}`,
        },
      })),
      style: [{ selector: 'node', style: { width: 16, height: 16, label: '' } }],
    });

    core = unlabelled();
    const narrow = gridLayout(core, { fontSize: 11, labelLimit: 24, nodeGap: 10 }).cells[0].width;
    core.destroy();

    core = unlabelled();
    const wide = gridLayout(core, { fontSize: 11, labelLimit: 200, nodeGap: 10 }).cells[0].width;
    expect(wide).toBeGreaterThan(narrow);
  });
});
