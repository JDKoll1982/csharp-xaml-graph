import type { Core, NodeSingular } from 'cytoscape';
import { NODE_LAYERS } from '../../graph/model';
import type { Box, Placement } from './packing';

/**
 * A grid that keeps each module's types together.
 *
 * Cytoscape's own grid fills row after row in element order, so on a workspace of a thousand types a
 * module's screens are spread over the whole picture and every edge has to cross it. This grid is
 * built the other way round: the types are split into one block per module, each block is ordered so
 * a type sits near the types it depends on, and the blocks are then tiled across the panel. The
 * module frames the overlay already draws line up with the blocks, so the picture reads as a map of
 * the repository rather than as a field of dots.
 */

/** One module's block: the types it holds and the rectangle they occupy. */
export interface GridCell {
  /** The module the block belongs to. */
  key: string;
  nodeIds: string[];
  /** Top-left corner and size of the block, in model coordinates. */
  x: number;
  y: number;
  width: number;
  height: number;
  nodeCount: number;
  /** Cleanup findings and cycles summed over the block, for the card's badge. */
  problems: number;
  /** How many types the block holds per layer, in layer order. */
  layers: { layer: string; count: number }[];
}

export interface GridResult {
  cells: GridCell[];
}

export interface GridOptions {
  /** Space between two types inside a block. */
  nodeGap?: number;
  /** Space between two blocks, across a row. */
  cellGap?: number;
  /** Height reserved under every row for the cable between the cards. */
  band?: number;
  /** Preferred width / height of the whole map, which is usually the panel's own shape. */
  aspect?: number;
  /** What a block groups. Defaults to the node's module, which is the project directory. */
  groupOf?: (node: NodeSingular) => string;
  /** Where the blocks are placed in the map. Name order keeps a module in a fixed corner. */
  order?: CardOrder;
  /** Font size labels are drawn at, so a tile reserves room for its own name. */
  fontSize?: number;
  /** Longest a label may be before the canvas elides it, matching `text-max-width`. */
  labelLimit?: number;
}

/** How the blocks are arranged in the map. */
export type CardOrder = 'name' | 'size' | 'problems';

/** How much wider than tall one block should be. */
const CELL_ASPECT = 1.15;

/**
 * Room kept at the top of every card for its header.
 *
 * The header is drawn over the card, not inside the layout, so without this the first row of types
 * sits under it and its shape is clipped — the card looked like it had cut its own content in half.
 */
const HEADER_BAND = 26;

/**
 * Room kept under every card for the connector, which now hangs outside it.
 *
 * The layout has to know about it, or the next row's cards start where this row's connector ends.
 */
const CONNECTOR_BAND = 42;

/** A card below this size cannot hold a header, a label and a connector without them colliding. */
export const MIN_CELL_WIDTH = 240;
export const MIN_CELL_HEIGHT = 168;

/**
 * The height a card folds to.
 *
 * A folded card is its header: the frame shrinks to that, the types leave the canvas, and the
 * connector stays attached below it with its counts — so the card still says what it is and how much
 * crosses it, in one line instead of a block.
 */
export const COLLAPSED_HEIGHT = HEADER_BAND + 8;

/** The rectangle a card is drawn at: its own height, or the header alone when it is folded. */
export function displayedRect(
  rect: { x: number; y: number; width: number; height: number },
  collapsed: boolean,
): { x: number; y: number; w: number; h: number } {
  return { x: rect.x, y: rect.y, w: rect.width, h: collapsed ? COLLAPSED_HEIGHT : rect.height };
}

/** Blocks inside a cell, top to bottom: the screens first, then what they lean on. */
const LAYER_RANK: ReadonlyMap<string, number> = new Map(
  NODE_LAYERS.map((layer, index): [string, number] => [layer, index]),
);

/**
 * Packs boxes into rows in the order given, aiming for `targetAspect`.
 *
 * `packBoxes` sorts by height first, which is right for tiling shapes of any size but wrong for a
 * map: alphabetical order is what lets a reader find a module without hunting for it, so the fill
 * follows the input order and only the row breaks are computed.
 *
 * The two gaps are separate because a row needs room above all for the cable running under it, while
 * the space beside a card only has to keep two cards apart.
 */
export function packRows(
  boxes: readonly Box[],
  gapX: number,
  gapY: number,
  targetAspect: number,
): Placement[] {
  if (boxes.length === 0) {
    return [];
  }

  const area = boxes.reduce((sum, box) => sum + (box.width + gapX) * (box.height + gapY), 0);
  const rowWidth = Math.max(
    Math.max(...boxes.map((box) => box.width)),
    Math.sqrt(area * Math.max(0.2, targetAspect)),
  );

  const placements: Placement[] = [];
  let cursorX = 0;
  let cursorY = 0;
  let rowHeight = 0;

  for (const box of boxes) {
    if (cursorX > 0 && cursorX + box.width > rowWidth) {
      cursorX = 0;
      cursorY += rowHeight + gapY;
      rowHeight = 0;
    }
    placements.push({ x: cursorX, y: cursorY });
    cursorX += box.width + gapX;
    rowHeight = Math.max(rowHeight, box.height);
  }

  return placements;
}

/** One canvas for text measurement, created on first use and reused. */
let measureCanvas: CanvasRenderingContext2D | null | undefined;

/**
 * Roughly how wide a label is drawn, in model units.
 *
 * Measured rather than borrowed from the canvas on purpose. Cytoscape reports a label's box only
 * while that label is switched on, and the canvas switches labels off below a zoom threshold — so a
 * layout run while zoomed out would size every tile from its dot alone and the labels would then
 * collide as soon as the reader zoomed back in. Asking the same string for its own width is the only
 * answer that does not depend on the current zoom.
 */
export function estimateLabelWidth(text: string, fontSize: number, limit: number): number {
  if (!text) {
    return 0;
  }
  if (measureCanvas === undefined) {
    measureCanvas = document.createElement('canvas').getContext?.('2d') ?? null;
  }
  let width: number;
  if (measureCanvas) {
    measureCanvas.font = `${fontSize}px sans-serif`;
    width = measureCanvas.measureText(text).width;
  } else {
    // jsdom has no 2d context. A proportional-font average is close enough to keep tiles apart.
    width = text.length * fontSize * 0.56;
  }
  return Math.min(width, limit);
}

/** Measures a type including its label, which is what keeps a row of names from overlapping. */
function measure(node: NodeSingular, fontSize: number, labelLimit: number): Box {
  const drawn = node.boundingBox({ includeLabels: true, includeOverlays: false });
  const dotWidth = Number.isFinite(drawn.w) && drawn.w > 0 ? drawn.w : node.outerWidth() || 20;
  const dotHeight = Number.isFinite(drawn.h) && drawn.h > 0 ? drawn.h : node.outerHeight() || 20;

  const text = String(node.data('shortLabel') ?? node.data('label') ?? '');
  const labelWidth = estimateLabelWidth(text, fontSize, labelLimit);
  return {
    width: Math.max(20, dotWidth, labelWidth + 4),
    height: Math.max(20, dotHeight),
  };
}

/** Every drawn edge as an undirected pair, keyed by node id. */
function neighbourhoods(core: Core): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const link = (from: string, to: string): void => {
    const list = map.get(from);
    if (list) {
      list.push(to);
    } else {
      map.set(from, [to]);
    }
  };

  for (const edge of core.edges()) {
    const source = edge.source().id();
    const target = edge.target().id();
    if (source === target) {
      continue;
    }
    link(source, target);
    link(target, source);
  }
  return map;
}

/**
 * Cuthill–McKee order over the edges inside one block.
 *
 * Each step takes the least-connected unvisited neighbour, which keeps the adjacency matrix banded:
 * read row by row, a type lands next to the types it depends on, so an edge stays inside a row or
 * between two neighbouring rows instead of crossing the block. Element order — what a plain grid
 * uses — has no such property at all.
 *
 * Exported, and typed against any identified record, so the workflow's own grid ordering can reuse
 * it without borrowing a cytoscape element: the helper only ever reads `id()`.
 */
export function bandedOrder<T extends { id(): string }>(
  nodes: readonly T[],
  neighbours: (id: string) => readonly string[],
): T[] {
  const inside = new Set(nodes.map((node) => node.id()));
  const byId = new Map(nodes.map((node) => [node.id(), node]));
  const seen = new Set<string>();
  const order: T[] = [];

  const degree = (id: string): number => neighbours(id).length;
  // Cuthill–McKee seeds each component at its least-connected type. Starting at a hub instead looks
  // tidier for a star but turns a chain into a zig-zag, doubling the distance between neighbours.
  const seeds = [...nodes].sort(
    (left, right) => degree(left.id()) - degree(right.id()) || left.id().localeCompare(right.id()),
  );

  for (const seed of seeds) {
    if (seen.has(seed.id())) {
      continue;
    }
    seen.add(seed.id());
    const queue = [seed.id()];
    while (queue.length > 0) {
      const id = queue.shift() as string;
      const node = byId.get(id);
      if (node) {
        order.push(node);
      }
      const next = neighbours(id)
        .filter((other) => inside.has(other) && !seen.has(other))
        .sort((left, right) => degree(left) - degree(right) || left.localeCompare(right));
      for (const other of next) {
        seen.add(other);
        queue.push(other);
      }
    }
  }

  return order;
}

function layerRank(node: NodeSingular): number {
  return LAYER_RANK.get(String(node.data('layer') ?? '')) ?? NODE_LAYERS.length;
}

interface Block {
  key: string;
  box: Box;
  /** Members in row-major order. */
  nodes: NodeSingular[];
  /** Each member's offset from the block's top-left corner. */
  local: Placement[];
}

/**
 * Arranges one module: a contiguous block of tiles, its layers stacked top to bottom and each layer
 * in the banded order, so the block reads like the module's own architecture.
 */
function arrange(
  key: string,
  members: readonly NodeSingular[],
  neighbours: (id: string) => readonly string[],
  nodeGap: number,
  fontSize: number,
  labelLimit: number,
): Block {
  const ranked = new Map(bandedOrder(members, neighbours).map((node, index) => [node.id(), index]));
  const ordered = [...members].sort((left, right) =>
    layerRank(left) - layerRank(right)
    || (ranked.get(left.id()) ?? 0) - (ranked.get(right.id()) ?? 0)
    || left.id().localeCompare(right.id()));

  const sizes = ordered.map((node) => measure(node, fontSize, labelLimit));
  const pitchX = Math.max(...sizes.map((size) => size.width)) + nodeGap;
  const pitchY = Math.max(...sizes.map((size) => size.height)) + nodeGap;

  // A tile is wider than it is tall, because a name hangs under a dot, so `sqrt(count)` columns make
  // every block a wide band. Weighting by the tile's own proportions keeps a block roughly square,
  // which is what lets many of them tile without leaving long empty strips.
  const columns = Math.max(
    1,
    Math.min(ordered.length, Math.round(Math.sqrt((ordered.length * pitchY * CELL_ASPECT) / pitchX))),
  );
  const rows = Math.ceil(ordered.length / columns);

  const local = ordered.map((_, index) => ({
    x: (index % columns) * pitchX + pitchX / 2,
    y: HEADER_BAND + Math.floor(index / columns) * pitchY + pitchY / 2,
  }));

  return {
    key,
    box: {
      width: Math.max(MIN_CELL_WIDTH, columns * pitchX),
      // The header and the connector are added to the height rather than taken out of the tiles: a
      // card is allowed to be tall, but it is not allowed to hide a type behind its own chrome.
      height: Math.max(MIN_CELL_HEIGHT, HEADER_BAND + rows * pitchY + CONNECTOR_BAND),
    },
    nodes: ordered,
    local,
  };
}

/**
 * Lays the canvas out as a grid of module blocks and returns the blocks it placed.
 *
 * Blocks are tiled either in module-name order — so the same module always sits in the same corner
 * of the map — or by size or by problem count, which puts the modules worth opening first.
 */
export function gridLayout(core: Core, options: GridOptions = {}): GridResult {
  const nodeGap = options.nodeGap ?? 30;
  const cellGap = options.cellGap ?? 80;
  const band = options.band ?? cellGap;
  const aspect = options.aspect ?? 1.7;
  const order = options.order ?? 'name';
  const fontSize = options.fontSize ?? 11;
  const labelLimit = options.labelLimit ?? 95;
  const groupOf = options.groupOf ?? ((node: NodeSingular): string =>
    String(node.data('module') ?? '') || '(no module)');

  const nodes = core.nodes().toArray() as NodeSingular[];
  if (nodes.length === 0) {
    return { cells: [] };
  }

  const links = neighbourhoods(core);
  const neighbours = (id: string): readonly string[] => links.get(id) ?? [];

  const members = new Map<string, NodeSingular[]>();
  for (const node of nodes) {
    const key = groupOf(node);
    const list = members.get(key);
    if (list) {
      list.push(node);
    } else {
      members.set(key, [node]);
    }
  }

  const problemsOf = (group: readonly NodeSingular[]): number =>
    group.reduce((sum, node) => sum + Number(node.data('problemCount') ?? 0), 0);

  const blocks = [...members.entries()]
    .sort(([leftKey, leftGroup], [rightKey, rightGroup]) => {
      if (order === 'size') {
        return rightGroup.length - leftGroup.length || leftKey.localeCompare(rightKey);
      }
      if (order === 'problems') {
        return problemsOf(rightGroup) - problemsOf(leftGroup) || leftKey.localeCompare(rightKey);
      }
      return leftKey.localeCompare(rightKey);
    })
    .map(([key, group]) => arrange(key, group, neighbours, nodeGap, fontSize, labelLimit));

  const placements = packRows(blocks.map((block) => block.box), cellGap, band, aspect);
  const cells: GridCell[] = blocks.map((block, index) => {
    const perLayer = new Map<string, number>();
    for (const node of block.nodes) {
      const layer = String(node.data('layer') ?? 'model');
      perLayer.set(layer, (perLayer.get(layer) ?? 0) + 1);
    }
    return {
      key: block.key,
      nodeIds: block.nodes.map((node) => node.id()),
      x: placements[index].x,
      y: placements[index].y,
      width: block.box.width,
      height: block.box.height,
      nodeCount: block.nodes.length,
      problems: block.nodes.reduce((sum, node) => sum + Number(node.data('problemCount') ?? 0), 0),
      layers: [...perLayer]
        .map(([layer, count]) => ({ layer, count }))
        .sort((left, right) => (LAYER_RANK.get(left.layer) ?? 99) - (LAYER_RANK.get(right.layer) ?? 99)),
    };
  });

  blocks.forEach((block, index) => {
    const at = placements[index];
    block.nodes.forEach((node, position) => {
      const offset = block.local[position];
      node.position({ x: at.x + offset.x, y: at.y + offset.y });
    });
  });

  return { cells };
}
