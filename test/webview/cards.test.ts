import { describe, expect, it } from 'vitest';
import {
  avoidCards,
  bandCapacity,
  cablePath,
  cardGrid,
  collidingCards,
  laneOffset,
  mergeFlows,
  portPoints,
  routeFlow,
  terminalColumns,
  terminalsDepth,
  terminalsFor,
} from '../../src/webview/client/cards';

const card = (key: string, x: number, y: number, w = 200, h = 140) => ({ key, x, y, w, h });

describe('terminalsFor', () => {
  const rect = { x: 100, y: 50, w: 200, h: 140 };

  it('hangs two strips below the card, inputs left and outputs right', () => {
    const { inputs, outputs } = terminalsFor(rect, 2, 3);
    // Outside the card: below its bottom edge, never over its contents.
    expect(inputs.y).toBeGreaterThan(rect.y + rect.h);
    expect(outputs.y).toBe(inputs.y);
    // Left strip against the left edge, right strip against the right edge.
    expect(inputs.x).toBeGreaterThanOrEqual(rect.x);
    expect(inputs.x).toBeLessThan(rect.x + 40);
    expect(outputs.x + outputs.w).toBeLessThanOrEqual(rect.x + rect.w);
    expect(outputs.x + outputs.w).toBeGreaterThan(rect.x + rect.w - 40);
    // And they do not overlap each other.
    expect(inputs.x + inputs.w).toBeLessThanOrEqual(outputs.x);
  });

  it('gives a one-way card the whole width, so it wraps less than a shared card would', () => {
    const only = terminalsFor(rect, 0, 6);
    const shared = terminalsFor(rect, 6, 6);
    expect(only.outputs.w).toBeGreaterThan(shared.outputs.w);
    expect(only.outputs.h).toBeLessThanOrEqual(shared.outputs.h);
    expect(only.inputs.h).toBeLessThanOrEqual(shared.inputs.h);
  });

  it('wraps to another row instead of growing wider than its half', () => {
    const { inputs, outputs } = terminalsFor(rect, 9, 9);
    expect(inputs.w + outputs.w).toBeLessThanOrEqual(rect.w);
    expect(inputs.h).toBeGreaterThan(19 + 8);
  });

  it('measures the depth the band has to clear', () => {
    expect(terminalsDepth(1, 1, 200)).toBeLessThan(terminalsDepth(9, 9, 200));
  });

  it('keeps every chip inside its strip, however many kinds it holds', () => {
    // The strip is box-sizing: border-box with a border, padding and gaps between chips. Every one of
    // those was missing from the arithmetic at some point, and a chip that falls outside its strip is
    // clipped by `overflow: hidden` — invisible, and therefore with no branch to its shape.
    const failures: string[] = [];
    for (const width of [240, 320, 400, 520]) {
      for (let count = 1; count <= 12; count += 1) {
        for (const both of [true, false]) {
          const strips = terminalsFor({ x: 0, y: 0, w: width, h: 200 }, count, both ? count : 0);
          const sides = [
            { side: 'in', rect: strips.inputs, chips: count },
            { side: 'out', rect: strips.outputs, chips: both ? count : 0 },
          ] as const;
          for (const { side, rect, chips } of sides) {
            // An empty side keeps a cell-sized box but holds nothing; there is nothing to place.
            if (chips === 0) {
              continue;
            }
            for (const point of portPoints(rect, chips)) {
              const inside = point.x - 10 >= rect.x && point.x + 10 <= rect.x + rect.w
                && point.y - 9 >= rect.y && point.y + 9 <= rect.y + rect.h;
              if (!inside) {
                failures.push(`${side} ${chips}@${width}: ${Math.round(point.x)},${Math.round(point.y)} outside ${JSON.stringify(rect)}`);
              }
            }
          }
        }
      }
    }
    expect(failures.slice(0, 4)).toEqual([]);
  });

  it('reports the column count the points are actually laid out in', () => {
    for (const count of [1, 2, 3, 4, 5, 8, 12]) {
      const rect = terminalsFor({ x: 0, y: 0, w: 400, h: 200 }, count, count).inputs;
      const columns = terminalColumns(count, rect);
      const points = portPoints(rect, count);
      // Every point in the first row shares the top row's y, and there are exactly `columns` of them.
      const firstRow = points.filter((point) => point.y === points[0]!.y);
      expect(firstRow).toHaveLength(Math.min(count, columns));
      // Every terminal the paint lays out uses the same count, so the CSS grid and the routing agree.
      expect(columns * Math.ceil(count / columns)).toBeGreaterThanOrEqual(count);
    }
  });
});

describe('portPoints', () => {
  const rect = { x: 0, y: 0, w: 200, h: 140 };

  it('gives every port a point inside its terminal, in order', () => {
    const strip = terminalsFor(rect, 4, 0).inputs;
    const points = portPoints(strip, 4);
    expect(points).toHaveLength(4);
    for (const point of points) {
      expect(point.x).toBeGreaterThan(strip.x);
      expect(point.x).toBeLessThan(strip.x + strip.w);
      expect(point.y).toBeGreaterThan(strip.y);
      expect(point.y).toBeLessThan(strip.y + strip.h);
    }
    expect(points[1]!.x).toBeGreaterThan(points[0]!.x);
  });

  it('starts the second row back at the left', () => {
    const strip = terminalsFor(rect, 0, 9).outputs;
    const points = portPoints(strip, 9);
    const perRow = terminalColumns(9, strip);
    expect(perRow).toBeGreaterThan(1);
    expect(points[perRow]!.x).toBeCloseTo(points[0]!.x, 5);
    expect(points[perRow]!.y).toBeGreaterThan(points[0]!.y);
  });
});

describe('cardGrid', () => {
  const cards = [
    card('A', 0, 0),
    card('B', 400, 0),
    card('C', 0, 300),
    card('D', 400, 300),
  ];

  it('numbers the rows and columns a card belongs to', () => {
    const grid = cardGrid(cards, 80);
    expect(grid.rowOf.get('A')).toBe(0);
    expect(grid.rowOf.get('C')).toBe(1);
    expect(grid.columnOf.get('B')).toBe(1);
    expect(grid.rows).toBe(2);
  });

  it('puts a band in the middle of the space the layout reserved under a row', () => {
    const grid = cardGrid(cards, 80);
    // Row 0 ends at 140; the band is half the reserved height below it.
    expect(grid.bandOf(0)).toBeCloseTo(180, 5);
  });

  it('gives the last row a band of its own below the picture', () => {
    const grid = cardGrid(cards, 80);
    expect(grid.bandOf(1)).toBeCloseTo(440 + 40, 5);
  });

  it('finds the gutter between two columns', () => {
    const grid = cardGrid(cards, 80);
    // B starts at 400 and A ends at 200, so the gap's centre is 300.
    expect(grid.gutterOf(0, 1)).toBe(300);
    expect(grid.gutterOf(1, 0)).toBe(300);
  });

  it('sends a same-column run round the outside of that column', () => {
    const grid = cardGrid(cards, 80);
    // Column 0 has a right neighbour, so it goes round its right side.
    expect(grid.gutterOf(0, 0)).toBe(300);
    // The last column has no right neighbour, so it goes round its left side.
    expect(grid.gutterOf(1, 1)).toBeCloseTo(400 - 40, 5);
  });
});

describe('bandCapacity', () => {
  it('holds fewer lanes in a shorter band', () => {
    expect(bandCapacity(120)).toBeGreaterThan(bandCapacity(60));
  });

  it('always holds at least one lane', () => {
    expect(bandCapacity(1)).toBe(1);
  });
});

describe('laneOffset', () => {
  it('spreads the runs of a band either side of its centre', () => {
    const offsets = [0, 1, 2].map((index) => laneOffset(index, 3, 8));
    expect(offsets[1]).toBe(0);
    expect(offsets[0]).toBeLessThan(0);
    expect(offsets[2]).toBeGreaterThan(0);
  });

  it('packs lanes tighter rather than spilling out of the band', () => {
    const crowded = [0, 1, 2, 3].map((index) => laneOffset(index, 40, 4));
    const span = Math.max(...crowded) - Math.min(...crowded);
    expect(span).toBeLessThanOrEqual(bandCapacity(60));
  });
});

describe('routeFlow', () => {
  const cards = [card('A', 0, 0), card('B', 400, 0), card('C', 0, 300)];
  const grid = cardGrid(cards, 80);

  it('drops into the band, runs across it, and climbs into the far card', () => {
    const points = routeFlow(
      { port: { x: 100, y: 170 }, card: { x: 0, y: 0, w: 200, h: 140 }, row: 0, column: 0 },
      { port: { x: 500, y: 170 }, card: { x: 400, y: 0, w: 200, h: 140 }, row: 0, column: 1 },
      grid,
      0,
    );
    expect(points[0]).toEqual({ x: 100, y: 170 + 19 / 2 });
    expect(points[points.length - 1]).toEqual({ x: 500, y: 170 + 19 / 2 });
    // The middle of the run is the band under the row, and below both cards.
    expect(points[1]!.y).toBeGreaterThan(140);
  });

  it('goes through a gutter when the run changes rows', () => {
    const points = routeFlow(
      { port: { x: 100, y: 170 }, card: { x: 0, y: 0, w: 200, h: 140 }, row: 0, column: 0 },
      { port: { x: 100, y: 470 }, card: { x: 0, y: 300, w: 200, h: 140 }, row: 1, column: 0 },
      grid,
      0,
    );
    // Down, out to a gutter, down the gutter, back, and into the far card.
    expect(points.length).toBe(6);
    expect(points.some((point) => Math.abs(point.x - grid.gutterOf(0, 0)) < 0.01)).toBe(true);
  });

  it('never draws a run above the bottom edge of either card', () => {
    const points = routeFlow(
      { port: { x: 100, y: 170 }, card: { x: 0, y: 0, w: 200, h: 140 }, row: 0, column: 0 },
      { port: { x: 500, y: 170 }, card: { x: 400, y: 0, w: 200, h: 140 }, row: 0, column: 1 },
      grid,
      0,
    );
    for (const point of points) {
      expect(point.y).toBeGreaterThanOrEqual(140);
    }
  });
});

describe('avoidCards', () => {
  const obstacle = { x: 100, y: 100, w: 200, h: 120 };

  it('leaves a run that already avoids everything alone', () => {
    const points = [{ x: 0, y: 0 }, { x: 0, y: 40 }, { x: 400, y: 40 }];
    expect(avoidCards(points, [obstacle], 8)).toEqual(points);
  });

  it('pushes a horizontal run out of a card it would cross', () => {
    const points = [{ x: 0, y: 160 }, { x: 60, y: 160 }, { x: 400, y: 160 }];
    const routed = avoidCards(points, [obstacle], 8);

    // The run either goes under the card or over it, and no segment is inside it any more.
    expect(collidingCards(routed, [{ key: 'blocker', ...obstacle }])).toEqual([]);
  });

  it('takes the shorter way round', () => {
    // A run just above the obstacle's middle goes under, because that is nearer.
    const nearBottom = [{ x: 0, y: 210 }, { x: 60, y: 210 }, { x: 400, y: 210 }];
    const routed = avoidCards(nearBottom, [obstacle], 8);
    expect(routed[1]!.y).toBeGreaterThanOrEqual(obstacle.y + obstacle.h);
  });

  it('pushes a vertical run out of a card sideways', () => {
    const points = [{ x: 150, y: 0 }, { x: 150, y: 60 }, { x: 150, y: 400 }];
    const routed = avoidCards(points, [obstacle], 8);
    expect(collidingCards(routed, [{ key: 'blocker', ...obstacle }])).toEqual([]);
  });

  it('re-routes round several cards stacked in the way', () => {
    const second = { x: 100, y: 260, w: 200, h: 120 };
    const points = [{ x: 0, y: 160 }, { x: 60, y: 160 }, { x: 400, y: 160 }];
    const routed = avoidCards(points, [obstacle, second], 8);
    expect(collidingCards(routed, [
      { key: 'one', ...obstacle },
      { key: 'two', ...second },
    ])).toEqual([]);
  });

  it('reports the cards a run still crosses', () => {
    expect(collidingCards(
      [{ x: 0, y: 160 }, { x: 400, y: 160 }],
      [{ key: 'blocker', ...obstacle }],
    )).toEqual(['blocker']);
  });

  it('reports every card a run passes through, including one it ends beside', () => {
    // A run that finishes inside a card's rectangle is still a run over that card: the card's own
    // connector sits below it, so nothing legitimate ends inside one.
    expect(collidingCards(
      [{ x: 0, y: 0 }, { x: 0, y: 100 }],
      [{ key: 'start', x: -50, y: 90, w: 100, h: 40 }],
    )).toEqual(['start']);
  });
});

describe('cardGrid: a dragged card', () => {
  it('keeps a slightly dragged card in its own row instead of breaking the grid', () => {
    const cards = [
      { key: 'A', x: 0, y: 0, w: 200, h: 140 },
      { key: 'B', x: 400, y: 0, w: 200, h: 140 },
      // Dragged 24 units down: still the same row.
      { key: 'C', x: 0, y: 24, w: 200, h: 140 },
    ];
    const grid = cardGrid(cards, 80);
    expect(grid.rowOf.get('C')).toBe(grid.rowOf.get('A'));
    expect(Number.isFinite(grid.bandOf(grid.rowOf.get('A')!))).toBe(true);
  });

  it('gives a badly dragged card its own row with a finite band', () => {
    const cards = [
      { key: 'A', x: 0, y: 0, w: 200, h: 140 },
      { key: 'B', x: 0, y: 600, w: 200, h: 140 },
    ];
    const grid = cardGrid(cards, 80);
    expect(grid.rowOf.get('B')).not.toBe(grid.rowOf.get('A'));
    for (const key of ['A', 'B']) {
      expect(Number.isFinite(grid.bandOf(grid.rowOf.get(key)!))).toBe(true);
    }
  });
});

describe('cablePath', () => {  it('rounds a corner instead of drawing a hard turn', () => {
    const path = cablePath([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }], 10);
    expect(path).toContain('Q');
    expect(path.startsWith('M 0 0')).toBe(true);
    expect(path.endsWith('L 100 50')).toBe(true);
  });

  it('draws a straight run as a single line', () => {
    expect(cablePath([{ x: 0, y: 0 }, { x: 50, y: 0 }], 10)).toBe('M 0 0 L 50 0');
  });

  it('draws nothing for a single point', () => {
    expect(cablePath([{ x: 0, y: 0 }], 10)).toBe('');
  });
});

describe('mergeFlows', () => {
  it('collapses a card pair to one run, keeping the dominant kind and the total count', () => {
    const merged = mergeFlows([
      { from: 'A', to: 'B', kind: 'injects', count: 9 },
      { from: 'A', to: 'B', kind: 'binds', count: 1 },
      { from: 'A', to: 'B', kind: 'resolves', count: 2 },
    ]);

    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ from: 'A', to: 'B', kind: 'injects', count: 12 });
  });

  it('keeps each direction and each pair apart', () => {
    const merged = mergeFlows([
      { from: 'A', to: 'B', kind: 'injects', count: 2 },
      { from: 'B', to: 'A', kind: 'binds', count: 3 },
      { from: 'A', to: 'C', kind: 'field', count: 1 },
    ]);
    expect(merged).toHaveLength(3);
  });

  it('leaves a single flow untouched', () => {
    expect(mergeFlows([{ from: 'A', to: 'B', kind: 'field', count: 4 }]))
      .toEqual([{ from: 'A', to: 'B', kind: 'field', count: 4 }]);
  });
});
