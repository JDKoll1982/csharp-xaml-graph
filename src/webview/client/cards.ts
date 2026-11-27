import type { EdgeKind } from '../../graph/model';
import { EDGE_COLOUR, edgeStroke } from './tooltip';

/**
 * The cards a module grid is drawn as, and the cable between them.
 *
 * Each card carries one connector, fixed at its bottom centre: a port per line type, each with a
 * glyph, a count, and — inside the card — up to three branches back to the types on that line type.
 * Cable leaves the bottom of a port, runs the empty band under its row, and climbs into the far
 * card's port the same way, so no run is ever drawn over a card.
 *
 * Everything is DOM and SVG over the canvas, for the same reason the overlay is: a compound parent
 * node would change the layout it is meant to annotate, and cytoscape has no text-only element. The
 * cable and branch geometry is built once in model coordinates inside a transformed group, so a pan
 * costs a transform rather than a rebuild.
 */

/** One port: a line type, how many links it carries across one terminal, and where it lands inside the card. */
export interface CardPortSpec {
  kind: EdgeKind;
  /** Links crossing the card on this line type, through this terminal. */
  count: number;
  /** Positions, in model coordinates, of the types this port reaches inside the card. */
  members: { id: string; x: number; y: number }[];
  /** The line type is filtered out: the port is shown dimmed so it can be switched back on. */
  hidden?: boolean;
}

/** Which terminal of a card a port belongs to: the links arriving, or the links leaving. */
export type PortSide = 'in' | 'out';

export interface CardSpec {
  key: string;
  label: string;
  /** Rectangle in model coordinates. */
  x: number;
  y: number;
  width: number;
  height: number;
  nodeCount: number;
  problems: number;
  layers: { layer: string; count: number }[];
  collapsed: boolean;
  /** One port per line type arriving at this card. */
  inputs: CardPortSpec[];
  /** One port per line type leaving this card. */
  outputs: CardPortSpec[];
  /** Faded because a selection elsewhere dimmed every type this card holds. */
  dimmed?: boolean;
}

/** One counted crossing between two cards. */
export interface CardFlowSpec {
  from: string;
  to: string;
  kind: EdgeKind;
  count: number;
  /** Faded because neither end holds a type the selection left at full strength. */
  dimmed?: boolean;
}

export interface CardTransform {
  zoom: number;
  panX: number;
  panY: number;
}

export interface CardSize {
  width: number;
  height: number;
}

/** What a paint found: whether the reserved band had room for every lane it needed. */
export interface CardPaintResult {
  overflow: boolean;
  /** The busiest lane count in any one band. */
  lanes: number;
  /** Lanes one band holds at the current height. */
  capacity: number;
}

export interface CardHooks {
  onClick(key: string): void;
  onMenu(key: string, clientX: number, clientY: number): void;
  onToggleCollapse(key: string): void;
  /** A header drag, in model units. */
  onDrag(key: string, dx: number, dy: number): void;
  onHover(key: string | null): void;
  /** A port was clicked: toggle that line type in the filter. */
  onPortClick(kind: EdgeKind): void;
  /** The pointer reached a cable or a branch. */
  onLineHover?(target: CardLineTarget, clientX: number, clientY: number): void;
  /** The pointer moved along that line, so its tooltip can follow. */
  onLineMove?(target: CardLineTarget, clientX: number, clientY: number): void;
  onLineLeave?(): void;
  /** A cable or branch was double-clicked, which opens the code that creates it. */
  onLineOpen?(target: CardLineTarget): void;
}

/**
 * A line the cards drew, named by what it joins rather than by where it was routed.
 *
 * A `cable` runs between two cards; a `branch` runs from a terminal into the card, and reaches one
 * type. Both are the same information the line tooltip gives for a line inside a card, so the reader
 * gets the same answer wherever the pointer lands.
 */
export interface CardLineTarget {
  line: 'cable' | 'branch';
  kind: EdgeKind;
  /** The card the line belongs to: the one it leaves, or the one whose terminal it starts at. */
  card: string;
  /** A cable's far card, or the type a branch reaches. */
  other: string;
  /** Which terminal the branch starts at, so a two-way pair can be told apart. */
  side?: PortSide;
}

export interface CardLayer {
  paint(
    cards: readonly CardSpec[],
    flows: readonly CardFlowSpec[],
    band: number,
    transform: CardTransform,
    size: CardSize,
  ): CardPaintResult;
  clear(): void;
  cardKeys(): string[];
}

export interface Rect { x: number; y: number; w: number; h: number }
export interface Point { x: number; y: number }

const HEADER = 20;
/**
 * The chip box, in model units, and the gap between two of them.
 *
 * These must match `.card-port-cell` in `style.css` exactly. They did not: the chip grew past the
 * cell when the direction arrow was added, so fewer chips fitted a row than the geometry assumed.
 * The extra rows fell outside the strip's reserved height and `overflow: hidden` swallowed them
 * whole — a chip nobody can see sends no branch to its shape.
 */
const CELL = 38;
const CELL_H = 19;
const CELL_GAP = 4;
/** Padding inside a strip, all four sides. Matched by `.card-connector` in `style.css`. */
const PAD = 5;
/** Distance between two runs sharing a band or a gutter. */
const LANE_PITCH = 5.5;
/** Room kept either side of the lanes inside a band. */
const BAND_PADDING = 14;
const MIN_BRANCH_WIDTH = 96;
const MAX_BRANCHES = 3;
/** Room a run keeps between itself and a card it has to go round. */
const CARD_CLEARANCE = 8;

/**
 * The strip's own border, both sides, in model units.
 *
 * Reserved in the arithmetic because the strip is `box-sizing: border-box`: a row that fitted the
 * padding exactly still wrapped by the width of its own border, and the extra row fell outside the
 * reserved height where `overflow: hidden` swallowed it.
 */
const BORDER = 4;

/** How many chips of the given box fit across `capacity` units, allowing for the gaps between them. */
function chipsPerRow(capacity: number): number {
  return Math.max(1, Math.floor((capacity - BORDER + CELL_GAP) / (CELL + CELL_GAP)));
}

/** The width `columns` chips occupy, padding and border included. */
function rowWidth(columns: number): number {
  return columns * CELL + (columns - 1) * CELL_GAP + PAD * 2 + BORDER;
}

/** The height `rows` chips occupy, padding and border included. */
function columnHeight(rows: number): number {
  return rows * CELL_H + (rows - 1) * CELL_GAP + PAD * 2 + BORDER;
}

/** How many chips the terminal puts on a row, which the paint needs to lay them out. */
export function terminalColumns(count: number, rect: Rect): number {
  return Math.min(Math.max(1, count), chipsPerRow(rect.w - PAD * 2));
}

/**
 * The two terminals under a card: Inputs at the left edge, Outputs at the right edge.
 *
 * Outside the card for the same reason the single connector was: the card is full of types, and a
 * strip docked inside it had to be given a reserved band that a card could still fill with its last
 * row. Docked below the frame it covers nothing, and the bottom edge it hangs from is exactly where
 * the cable already leaves.
 *
 * Split rather than shared because direction is the one thing a link cannot say for itself: a run
 * that touches the left strip is arriving, one that touches the right strip is leaving, and a pair of
 * modules that depend on each other draws one of each instead of a single `out/in` chip that has to
 * be read carefully.
 */
export function terminalsFor(
  card: Rect,
  inCount: number,
  outCount: number,
): { inputs: Rect; outputs: Rect } {
  const full = Math.max(CELL + PAD * 2, card.w - TERMINAL_INSET * 2);
  const half = Math.max(CELL + PAD * 2, (card.w - TERMINAL_GAP - TERMINAL_INSET * 2) / 2);
  // A side with nothing to report leaves its half to the other side, so a card whose links all run
  // one way gets one wide strip rather than a narrow one and an empty gap.
  const shared = inCount > 0 && outCount > 0;
  return {
    inputs: terminalRect(card, inCount, shared ? half : full, 'in'),
    outputs: terminalRect(card, outCount, shared ? half : full, 'out'),
  };
}

function terminalRect(card: Rect, count: number, maxWidth: number, side: PortSide): Rect {
  const columns = Math.min(Math.max(1, count), chipsPerRow(maxWidth - PAD * 2));
  const rows = Math.ceil(Math.max(1, count) / columns);
  const w = rowWidth(columns);
  const h = columnHeight(rows);
  const x = side === 'in' ? card.x + TERMINAL_INSET : card.x + card.w - TERMINAL_INSET - w;
  return { x, y: card.y + card.h + CONNECTOR_GAP, w, h };
}

/**
 * How deep the terminals under a card of the smallest size would hang, in model units.
 *
 * Two terminals share the card's width, so a module that both receives and sends on several line
 * types needs more rows than the single strip did. The band under a row is exactly the space the next
 * row keeps clear, so it has to be at least this deep or the next row's cards land on this row's chips.
 */
export function terminalsDepth(inKinds: number, outKinds: number, cardWidth: number): number {
  const { inputs, outputs } = terminalsFor({ x: 0, y: 0, w: cardWidth, h: 0 }, inKinds, outKinds);
  return Math.max(inputs.h, outputs.h) + CONNECTOR_GAP;
}

/** Space between a card's bottom edge and its terminals. */
export const CONNECTOR_GAP = 6;

/** Room kept between the two terminals under one card. */
const TERMINAL_GAP = 10;

/** Room kept between a terminal and the card's own edge. */
const TERMINAL_INSET = 8;

/** The centre of each port cell, in the order the ports were given. */
export function portPoints(rect: Rect, count: number): Point[] {
  const columns = terminalColumns(count, rect);
  return Array.from({ length: count }, (_, index) => ({
    x: rect.x + PAD + CELL / 2 + (index % columns) * (CELL + CELL_GAP),
    y: rect.y + PAD + CELL_H / 2 + Math.floor(index / columns) * (CELL_H + CELL_GAP),
  }));
}

/** Rows and columns of a laid-out map, and the empty space between them. */
export interface CardGrid {
  rowOf: Map<string, number>;
  columnOf: Map<string, number>;
  rows: number;
  /** The centre of the band under a row. */
  bandOf: (row: number) => number;
  /** The centre of the gap between two columns, or round the outside of one column. */
  gutterOf: (from: number, to: number) => number;
}

/** Cards whose tops are within this distance of each other are in the same row. */
const ROW_TOLERANCE = 60;
/** Cards whose lefts are within this distance of each other are in the same column. */
const COLUMN_TOLERANCE = 48;

/** Groups nearly-equal coordinates, keeping the lowest of each group. */
function cluster(values: readonly number[], tolerance: number): number[] {
  const sorted = [...new Set(values)].sort((left, right) => left - right);
  const groups: number[] = [];
  for (const value of sorted) {
    const last = groups[groups.length - 1];
    if (last === undefined || value - last > tolerance) {
      groups.push(value);
    }
  }
  return groups;
}

/** The nearest group to a value: a dragged card still belongs to the row it was dragged from. */
function nearestGroup(groups: readonly number[], value: number): number {
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  groups.forEach((group, index) => {
    const distance = Math.abs(group - value);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  });
  return best;
}

/**
 * Derives the empty space a map of cards offers, from the rectangles rather than from the layout, so
 * a dragged or folded card does not need anything recomputed.
 *
 * Rows and columns are clustered by proximity rather than by exact coordinate: a card dragged twenty
 * pixels still belongs to its row, and — the bug this replaced — a card whose top no longer matched
 * any row produced a `-1` index, an infinite band and a run drawn straight through the picture.
 */
export function cardGrid(cards: readonly (Rect & { key: string })[], band: number): CardGrid {
  const rowGroups = cluster(cards.map((card) => card.y), ROW_TOLERANCE);
  const columnGroups = cluster(cards.map((card) => card.x), COLUMN_TOLERANCE);

  const rowOf = new Map<string, number>();
  const columnOf = new Map<string, number>();
  for (const card of cards) {
    rowOf.set(card.key, nearestGroup(rowGroups, card.y));
    columnOf.set(card.key, nearestGroup(columnGroups, card.x));
  }

  const inRow = (row: number): typeof cards => cards.filter((card) => rowOf.get(card.key) === row);
  const inColumn = (column: number): typeof cards => cards.filter((card) => columnOf.get(card.key) === column);

  const rowBottom = (row: number): number => {
    const members = inRow(row);
    return members.length === 0
      ? (rowGroups[row] ?? 0) + band
      : Math.max(...members.map((card) => card.y + card.h));
  };
  const columnRight = (column: number): number => {
    const members = inColumn(column);
    return members.length === 0
      ? (columnGroups[column] ?? 0)
      : Math.max(...members.map((card) => card.x + card.w));
  };

  return {
    rowOf,
    columnOf,
    rows: rowGroups.length,
    bandOf: (row) => rowBottom(row) + band / 2,
    gutterOf: (from, to) => {
      const left = Math.min(from, to);
      const right = Math.max(from, to);
      const rightEdge = columnRight(left);
      if (left === right) {
        // A run that stays in one column goes round the outside of it.
        return right + 1 < columnGroups.length
          ? (rightEdge + columnGroups[right + 1]!) / 2
          : (columnGroups[left] ?? rightEdge) - band / 2;
      }
      return (rightEdge + (columnGroups[right] ?? rightEdge)) / 2;
    },
  };
}

/** Whether a horizontal span at `y` clears every obstacle. */
function horizontalFree(
  minX: number,
  maxX: number,
  y: number,
  obstacles: readonly Rect[],
  margin: number,
): boolean {
  return obstacles.every((obstacle) => !(
    maxX > obstacle.x - margin && minX < obstacle.x + obstacle.w + margin
    && y > obstacle.y - margin && y < obstacle.y + obstacle.h + margin
  ));
}

/** Whether a vertical span at `x` clears every obstacle. */
function verticalFree(
  x: number,
  minY: number,
  maxY: number,
  obstacles: readonly Rect[],
  margin: number,
): boolean {
  return obstacles.every((obstacle) => !(
    maxY > obstacle.y - margin && minY < obstacle.y + obstacle.h + margin
    && x > obstacle.x - margin && x < obstacle.x + obstacle.w + margin
  ));
}

/**
 * Nudges a rectilinear run out of every card it would otherwise cross.
 *
 * The map already reserves a band under each row, but that is not enough once cards differ in height
 * or the reader has dragged one: a run that looks like it is in the gap can still be inside a card.
 *
 * Each segment moves to the nearest free *channel* rather than to the far side of whichever card
 * blocked it. Moving past one blocker can land in the next one, and a segment that simply hops to the
 * far side of each blocker in turn ping-pongs between two neighbours and never settles — the tray has
 * to be found, not guessed at.
 */
export function avoidCards(
  points: readonly Point[],
  obstacles: readonly Rect[],
  margin: number,
): Point[] {
  const result = points.map((point) => ({ ...point }));
  if (result.length < 2 || obstacles.length === 0) {
    return result;
  }

  // Escapes that always exist: above everything, below everything, and either side of everything.
  const top = Math.min(...obstacles.map((obstacle) => obstacle.y)) - margin;
  const bottom = Math.max(...obstacles.map((obstacle) => obstacle.y + obstacle.h)) + margin;
  const left = Math.min(...obstacles.map((obstacle) => obstacle.x)) - margin;
  const right = Math.max(...obstacles.map((obstacle) => obstacle.x + obstacle.w)) + margin;

  for (let pass = 0; pass < 4; pass += 1) {
    let moved = false;

    for (let index = 0; index < result.length - 1; index += 1) {
      const start = result[index]!;
      const end = result[index + 1]!;
      const horizontal = Math.abs(start.y - end.y) < 0.01 && Math.abs(start.x - end.x) >= 0.01;
      const vertical = Math.abs(start.x - end.x) < 0.01 && Math.abs(start.y - end.y) >= 0.01;
      if (!horizontal && !vertical) {
        continue;
      }

      if (horizontal) {
        const minX = Math.min(start.x, end.x);
        const maxX = Math.max(start.x, end.x);
        if (horizontalFree(minX, maxX, start.y, obstacles, margin)) {
          continue;
        }
        const candidates = [
          start.y,
          ...obstacles.flatMap((obstacle) => [
            obstacle.y - margin,
            obstacle.y + obstacle.h + margin,
          ]),
          top,
          bottom,
        ];
        const free = candidates
          .filter((candidate) => horizontalFree(minX, maxX, candidate, obstacles, margin))
          .sort((first, second) => Math.abs(first - start.y) - Math.abs(second - start.y))[0];
        if (free !== undefined && Math.abs(free - start.y) > 0.01) {
          start.y = free;
          end.y = free;
          moved = true;
        }
      } else {
        const minY = Math.min(start.y, end.y);
        const maxY = Math.max(start.y, end.y);
        if (verticalFree(start.x, minY, maxY, obstacles, margin)) {
          continue;
        }
        const candidates = [
          start.x,
          ...obstacles.flatMap((obstacle) => [
            obstacle.x - margin,
            obstacle.x + obstacle.w + margin,
          ]),
          left,
          right,
        ];
        const free = candidates
          .filter((candidate) => verticalFree(candidate, minY, maxY, obstacles, margin))
          .sort((first, second) => Math.abs(first - start.x) - Math.abs(second - start.x))[0];
        if (free !== undefined && Math.abs(free - start.x) > 0.01) {
          start.x = free;
          end.x = free;
          moved = true;
        }
      }
    }

    if (!moved) {
      break;
    }
  }

  return result;
}

/** Every segment of a run that passes through any of the given cards. */
export function collidingCards(
  points: readonly Point[],
  cards: readonly (Rect & { key: string })[],
): string[] {
  const hits = new Set<string>();
  for (let index = 0; index < points.length - 1; index += 1) {
    const start = points[index]!;
    const end = points[index + 1]!;
    const minX = Math.min(start.x, end.x);
    const maxX = Math.max(start.x, end.x);
    const minY = Math.min(start.y, end.y);
    const maxY = Math.max(start.y, end.y);
    for (const card of cards) {
      if (maxX > card.x && minX < card.x + card.w && maxY > card.y && minY < card.y + card.h) {
        hits.add(card.key);
      }
    }
  }
  return [...hits];
}

/** How many lanes one band holds at a given height. */
export function bandCapacity(band: number): number {
  return Math.max(1, Math.floor((band - BAND_PADDING) / LANE_PITCH));
}

/** Where one lane sits inside a band of `count` lanes. */
export function laneOffset(index: number, count: number, capacity: number): number {
  // Overflowing lanes are packed tighter rather than pushed into the next row's cable.
  const pitch = count > capacity ? Math.max(2, (capacity * LANE_PITCH) / count) : LANE_PITCH;
  return (index - (count - 1) / 2) * pitch;
}

/** The polyline a run takes, in model coordinates. */
export function routeFlow(
  from: { port: Point; card: Rect; row: number; column: number },
  to: { port: Point; card: Rect; row: number; column: number },
  grid: CardGrid,
  offset: number,
): Point[] {
  // A run starts and ends at the underside of its port, which hangs below its card.
  const start = { x: from.port.x, y: from.port.y + CELL_H / 2 };
  const end = { x: to.port.x, y: to.port.y + CELL_H / 2 };
  const bandFrom = Math.max(grid.bandOf(from.row), start.y + LANE_PITCH) + offset;

  if (from.row === to.row) {
    return [start, { x: start.x, y: bandFrom }, { x: end.x, y: bandFrom }, end];
  }

  const gutter = grid.gutterOf(from.column, to.column) + offset;
  const bandTo = Math.max(grid.bandOf(to.row), end.y + LANE_PITCH) + offset;
  return [
    start,
    { x: start.x, y: bandFrom },
    { x: gutter, y: bandFrom },
    { x: gutter, y: bandTo },
    { x: end.x, y: bandTo },
    end,
  ];
}

/** Below this zoom the per-kind split is too small to read, so one run stands for a whole card pair. */
const MERGE_BELOW_ZOOM = 0.55;

/**
 * Collapses the flows to one run per card pair when the picture is too small to read a colour.
 *
 * At overview zoom a card pair joined by four line types produced four parallel runs through the same
 * band, which is where the hairball came from. The run keeps the dominant kind's colour and the pair's
 * total count, so it still says who is coupled to whom.
 */
export function mergeFlows(flows: readonly CardFlowSpec[]): CardFlowSpec[] {
  const merged = new Map<string, CardFlowSpec>();
  for (const flow of flows) {
    const key = `${flow.from}>${flow.to}`;
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, { ...flow });
    } else if (flow.count > existing.count) {
      // The dominant kind names the run; the count is still the pair's total.
      merged.set(key, { ...flow, count: existing.count + flow.count });
    } else {
      existing.count += flow.count;
    }
  }
  return [...merged.values()];
}
export function cablePath(points: readonly Point[], radius: number): string {
  if (points.length < 2) {
    return '';
  }
  const parts: string[] = [`M ${round(points[0]!.x)} ${round(points[0]!.y)}`];
  for (let index = 1; index < points.length - 1; index += 1) {
    const previous = points[index - 1]!;
    const corner = points[index]!;
    const next = points[index + 1]!;
    const inLength = Math.hypot(corner.x - previous.x, corner.y - previous.y) || 1;
    const outLength = Math.hypot(next.x - corner.x, next.y - corner.y) || 1;
    const trim = Math.min(radius, inLength / 2, outLength / 2);
    parts.push(
      `L ${round(corner.x - ((corner.x - previous.x) / inLength) * trim)} ${round(corner.y - ((corner.y - previous.y) / inLength) * trim)}`,
      `Q ${round(corner.x)} ${round(corner.y)} ${round(corner.x + ((next.x - corner.x) / outLength) * trim)} ${round(corner.y + ((next.y - corner.y) / outLength) * trim)}`,
    );
  }
  const last = points[points.length - 1]!;
  parts.push(`L ${round(last.x)} ${round(last.y)}`);
  return parts.join(' ');
}

const round = (value: number): number => Math.round(value * 10) / 10;

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Gives a drawn line the shape its kind is drawn with everywhere else.
 *
 * The colour was already here; the dash was not, so a cable on a XAML binding was solid while the same
 * binding inside a card was dashed and the legend promised dashes. Width stays the element's own: a
 * cable is a counted trunk, and its weight is what says so.
 */
function applyStroke(path: SVGPathElement, kind: EdgeKind): void {
  const stroke = edgeStroke(kind);
  path.setAttribute('stroke', stroke.colour);
  path.setAttribute('fill', 'none');
  if (stroke.dash) {
    path.setAttribute('stroke-dasharray', stroke.dash);
  }
}

/**
 * Makes a drawn line answer the pointer, and reports it in the terms the tooltip speaks.
 *
 * `pointer-events` is set on the element rather than the layer because the layer is transparent to the
 * pointer: a thin line would otherwise only be reachable on its fill, which it does not have.
 */
function makeLineInteractive(
  path: SVGPathElement,
  hooks: CardHooks,
  target: CardLineTarget,
  hoverClass: string,
): void {
  path.style.pointerEvents = 'stroke';
  path.addEventListener('mouseenter', (event) => {
    path.classList.add(hoverClass);
    hooks.onLineHover?.(target, event.clientX, event.clientY);
  });
  path.addEventListener('mousemove', (event) => {
    hooks.onLineMove?.(target, event.clientX, event.clientY);
  });
  path.addEventListener('mouseleave', () => {
    path.classList.remove(hoverClass);
    hooks.onLineLeave?.();
  });
  path.addEventListener('dblclick', (event) => {
    event.stopPropagation();
    hooks.onLineOpen?.(target);
  });
}

/** The glyph that identifies a line type, so a port is not just a colour. */
function glyphMarkup(kind: EdgeKind, colour: string, size = 10): string {
  switch (kind) {
    case 'getservice':
      return `<svg width="${size}" height="${size}" viewBox="0 0 10 10"><rect x="2" y="2" width="6" height="6" rx="1" fill="${colour}"/></svg>`;
    case 'binds':
      return `<svg width="${size}" height="${size}" viewBox="0 0 10 10"><rect x="2.4" y="2.4" width="5.2" height="5.2" rx="0.7" fill="${colour}" transform="rotate(45 5 5)"/></svg>`;
    case 'injects':
      return `<svg width="${size}" height="${size}" viewBox="0 0 10 10"><polygon points="5,1.2 8.4,3.1 8.4,6.9 5,8.8 1.6,6.9 1.6,3.1" fill="${colour}"/></svg>`;
    case 'constructs':
      return `<svg width="${size}" height="${size}" viewBox="0 0 10 10"><polygon points="5,1.4 8.6,7.6 1.4,7.6" fill="${colour}"/></svg>`;
    case 'composes':
      return `<svg width="${size}" height="${size}" viewBox="0 0 10 10"><circle cx="5" cy="5" r="2.8" fill="none" stroke="${colour}" stroke-width="1.9"/></svg>`;
    case 'field':
      return `<svg width="${size}" height="${size}" viewBox="0 0 10 10"><rect x="1.2" y="3.6" width="7.6" height="2.8" rx="1.4" fill="${colour}"/></svg>`;
    case 'reference':
      return `<svg width="${size}" height="${size}" viewBox="0 0 10 10"><path d="M 2.4 2 L 7.4 5 L 2.4 8" fill="none" stroke="${colour}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    case 'resolves':
    default:
      return `<svg width="${size}" height="${size}" viewBox="0 0 10 10"><circle cx="5" cy="5" r="3.2" fill="${colour}"/></svg>`;
  }
}

interface PaintedCard {
  root: HTMLDivElement;
  header: HTMLDivElement;
  title: HTMLSpanElement;
  count: HTMLSpanElement;
  problems: HTMLSpanElement;
  mix: HTMLSpanElement;
  /** The two terminals, both docked below the frame: links arriving on the left, leaving on the right. */
  inputs: HTMLDivElement;
  outputs: HTMLDivElement;
  inCells: HTMLButtonElement[];
  outCells: HTMLButtonElement[];
  text: { title: string; count: string; problems: string; mix: string };
  collapsed: boolean;
  tiny: boolean;
  titleless: boolean;
  dimmed: boolean;
}

interface PaintedCable {
  path: SVGPathElement;
  kind: EdgeKind;
}

/** A port list as one comparable string, so a paint can tell whether the chips changed. */
function portStamp(ports: readonly CardPortSpec[]): string {
  return ports.map((port) => `${port.kind}${port.count}${port.members.length}${port.hidden ? 'h' : ''}`).join(',');
}

/**
 * Creates the card layer inside `host`.
 *
 * The layer never takes a pointer event; the header and the port cells opt back in, because those are
 * the two parts of a card that are not sitting on a type the reader may want to click.
 */
export function createCards(host: HTMLElement, hooks: CardHooks): CardLayer {
  const layer = document.createElement('div');
  layer.className = 'card-layer';
  layer.style.position = 'absolute';
  layer.style.inset = '0';
  layer.style.pointerEvents = 'none';
  layer.style.overflow = 'hidden';
  host.appendChild(layer);

  const cableSvg = document.createElementNS(SVG_NS, 'svg');
  cableSvg.setAttribute('class', 'card-cable-layer');
  cableSvg.style.position = 'absolute';
  cableSvg.style.inset = '0';
  cableSvg.style.width = '100%';
  cableSvg.style.height = '100%';
  cableSvg.style.pointerEvents = 'none';
  cableSvg.style.zIndex = '0';
  const cableRoot = document.createElementNS(SVG_NS, 'g');
  cableSvg.appendChild(cableRoot);
  layer.appendChild(cableSvg);

  // Branches belong to the card's own contents, so they are painted before the cards: a branch that
  // covered the connector or a name was the worst of both.
  const branchSvg = document.createElementNS(SVG_NS, 'svg');
  branchSvg.setAttribute('class', 'card-branch-layer');
  branchSvg.style.position = 'absolute';
  branchSvg.style.inset = '0';
  branchSvg.style.width = '100%';
  branchSvg.style.height = '100%';
  branchSvg.style.pointerEvents = 'none';
  branchSvg.style.zIndex = '0';
  const branchRoot = document.createElementNS(SVG_NS, 'g');
  branchSvg.appendChild(branchRoot);
  layer.appendChild(branchSvg);

  const cards = new Map<string, PaintedCard>();
  const cables = new Map<string, PaintedCable>();
  /** Identity of the geometry currently built, so a pan does not rebuild it. */
  let signature = '';
  /** What the geometry currently drawn found, so a pan does not report an empty result. */
  let lastResult: CardPaintResult = { overflow: false, lanes: 0, capacity: 1 };
  let currentZoom = 1;

  const cardFor = (spec: CardSpec): PaintedCard => {
    const existing = cards.get(spec.key);
    if (existing) {
      return existing;
    }

    const root = document.createElement('div');
    root.className = 'card';

    const header = document.createElement('div');
    header.className = 'card-header';
    header.style.pointerEvents = 'auto';

    const chevron = document.createElement('button');
    chevron.type = 'button';
    chevron.className = 'card-chevron';
    chevron.title = 'Collapse or expand this card';
    chevron.textContent = '▾';

    const title = document.createElement('span');
    title.className = 'card-title';

    const count = document.createElement('span');
    count.className = 'card-badge';

    const problems = document.createElement('span');
    problems.className = 'card-badge card-badge-problem';
    problems.hidden = true;

    const mix = document.createElement('span');
    mix.className = 'card-mix';

    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'card-more';
    more.title = 'Card actions';
    more.textContent = '⋯';

    header.append(chevron, title, count, problems, more, mix);
    root.appendChild(header);

    // Two terminals, not one: links arriving land on the left strip, links leaving start from the
    // right one. Both hang below the frame, so neither covers a type.
    const inputs = document.createElement('div');
    inputs.className = 'card-connector card-inputs';
    inputs.style.pointerEvents = 'none';
    root.appendChild(inputs);

    const outputs = document.createElement('div');
    outputs.className = 'card-connector card-outputs';
    outputs.style.pointerEvents = 'none';
    root.appendChild(outputs);

    layer.appendChild(root);

    const key = spec.key;
    chevron.addEventListener('click', (event) => {
      event.stopPropagation();
      hooks.onToggleCollapse(key);
    });
    more.addEventListener('click', (event) => {
      event.stopPropagation();
      const bounds = more.getBoundingClientRect();
      hooks.onMenu(key, bounds.left, bounds.bottom + 2);
    });
    header.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      event.stopPropagation();
      hooks.onMenu(key, event.clientX, event.clientY);
    });

    let press: { x: number; y: number; moved: boolean; zoom: number; pointerId: number } | undefined;

    /**
     * Ends a press, however it ends.
     *
     * A press used to be ended only by a `pointerup` on the header itself. When the pointer outran
     * the header and capture had not taken, that event went elsewhere and `press` stayed set — so the
     * card kept following the pointer with no button held, and only a fresh click released it. The
     * press now listens on the window, gives up when no button is down, and gives up when capture is
     * lost, so it cannot outlive the gesture.
     */
    function finishPress(options: { click: boolean }): void {
      if (!press) {
        return;
      }
      const wasDrag = press.moved;
      const pointerId = press.pointerId;
      press = undefined;
      window.removeEventListener('pointermove', onWindowMove);
      window.removeEventListener('pointerup', onWindowUp);
      window.removeEventListener('pointercancel', onWindowUp);
      window.removeEventListener('blur', onWindowBlur);
      try {
        header.releasePointerCapture?.(pointerId);
      } catch {
        // Nothing was captured.
      }
      if (options.click && !wasDrag) {
        hooks.onClick(key);
      }
    };

    const onWindowMove = (event: PointerEvent): void => {
      if (!press) {
        return;
      }
      // No button down means the release happened somewhere this header never heard about.
      if (event.buttons === 0) {
        finishPress({ click: true });
        return;
      }
      const dx = event.clientX - press.x;
      const dy = event.clientY - press.y;
      if (!press.moved && Math.hypot(dx, dy) < 4) {
        return;
      }
      press.moved = true;
      press.x = event.clientX;
      press.y = event.clientY;
      hooks.onDrag(key, dx / press.zoom, dy / press.zoom);
    };
    const onWindowUp = (): void => finishPress({ click: true });
    const onWindowBlur = (): void => finishPress({ click: false });

    header.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || (event.target as HTMLElement).closest('button')) {
        return;
      }
      press = {
        x: event.clientX,
        y: event.clientY,
        moved: false,
        zoom: Math.max(0.01, currentZoom),
        pointerId: event.pointerId,
      };
      try {
        header.setPointerCapture?.(event.pointerId);
      } catch {
        // Capture is an optimisation; the window listeners are what make the drag reliable.
      }
      window.addEventListener('pointermove', onWindowMove);
      window.addEventListener('pointerup', onWindowUp);
      window.addEventListener('pointercancel', onWindowUp);
      window.addEventListener('blur', onWindowBlur);
      event.preventDefault();
    });

    // Loss of capture is deliberately NOT the end of the press. Re-appending a card to the layer
    // moves that DOM node, and moving a node releases its pointer capture — so during a drag, which
    // repaints every frame, `lostpointercapture` fired on the first pixel and the card stopped
    // following the pointer while the button was still down. The window listeners plus the
    // `buttons === 0` check are the authority on when the gesture is over.

    header.addEventListener('mouseenter', () => hooks.onHover(key));
    header.addEventListener('mouseleave', () => hooks.onHover(null));

    const entry: PaintedCard = {
      root,
      header,
      title,
      count,
      problems,
      mix,
      inputs,
      outputs,
      inCells: [],
      outCells: [],
      text: { title: '', count: '', problems: '', mix: '' },
      collapsed: false,
      tiny: false,
      titleless: false,
      dimmed: false,
    };
    cards.set(spec.key, entry);
    return entry;
  };

  /** Rebuilds one terminal's port cells: colour, glyph, count, hover and the click that filters. */
  const paintTerminal = (spec: CardSpec, card: PaintedCard, side: PortSide): void => {
    const ports = side === 'in' ? spec.inputs : spec.outputs;
    const host = side === 'in' ? card.inputs : card.outputs;
    const stamp = ports.map((port) => `${port.kind}:${port.count}${port.hidden ? 'h' : ''}`).join('|');
    if (host.dataset.ports === stamp) {
      return;
    }
    host.dataset.ports = stamp;
    host.innerHTML = '';
    const cells: HTMLButtonElement[] = [];

    for (const port of ports) {
      const colour = EDGE_COLOUR[port.kind] ?? '#8a8a8a';
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = `card-port-cell card-port-${side}${port.hidden ? ' card-port-hidden' : ''}`;
      cell.style.pointerEvents = 'auto';
      cell.style.setProperty('--port-colour', colour);
      cell.innerHTML = `<span class="card-port-glyph">${glyphMarkup(port.kind, colour)}</span>`
        + `<span class="card-port-count">${port.count}</span>`;
      cell.title = port.hidden
        ? `${port.kind} — filtered out: ${port.count} ${side === 'in' ? 'arriving' : 'leaving'}. Click to show it again.`
        : `${port.kind} — ${port.count} ${side === 'in' ? 'arriving here' : 'leaving here'}. Click to hide this line type.`;
      cell.addEventListener('click', (event) => {
        event.stopPropagation();
        hooks.onPortClick(port.kind);
      });
      cell.addEventListener('mouseenter', () => {
        layer.classList.add('card-kind-focused');
        for (const cable of cables.values()) {
          cable.path.classList.toggle('card-cable-active', cable.kind === port.kind);
        }
      });
      cell.addEventListener('mouseleave', () => {
        layer.classList.remove('card-kind-focused');
        for (const cable of cables.values()) {
          cable.path.classList.remove('card-cable-active');
        }
      });
      host.appendChild(cell);
      cells.push(cell);
    }

    if (side === 'in') {
      card.inCells = cells;
    } else {
      card.outCells = cells;
    }
  };

  /** Places one terminal under the card and scales it with the canvas transform. */
  const placeTerminal = (
    terminal: HTMLDivElement,
    source: Rect,
    spec: CardSpec,
    scale: number,
    count: number,
  ): void => {
    // The chips are laid out as a grid of exactly this many columns, so the row breaks come from the
    // same arithmetic that reserved the strip's height rather than from how wide a chip happened to
    // render. Flex-wrap disagreed with the geometry and hid the last rows.
    terminal.style.setProperty('--terminal-columns', String(terminalColumns(count, source)));
    terminal.style.left = `${Math.round((source.x - spec.x) * scale)}px`;
    terminal.style.top = `${Math.round((source.y - spec.y) * scale)}px`;
    terminal.style.width = `${source.w}px`;
    terminal.style.height = `${source.h}px`;
    terminal.style.transform = `scale(${scale})`;
    terminal.style.transformOrigin = 'top left';
  };

  const applyCard = (spec: CardSpec, card: PaintedCard, box: Rect): void => {
    card.root.style.left = `${Math.round(box.x)}px`;
    card.root.style.top = `${Math.round(box.y)}px`;
    card.root.style.width = `${Math.round(box.w)}px`;
    card.root.style.height = `${Math.round(box.h)}px`;

    const tiny = box.w < 130;
    const titleless = box.w < 54;
    if (tiny !== card.tiny) {
      card.root.classList.toggle('card-tiny', tiny);
      card.tiny = tiny;
    }
    if (titleless !== card.titleless) {
      card.root.classList.toggle('card-titleless', titleless);
      card.titleless = titleless;
    }
    // The frame, the header and the connector step back together: a card whose types are all faded
    // but whose chrome stayed bright would read as the one thing worth looking at.
    const dimmed = spec.dimmed === true;
    if (dimmed !== card.dimmed) {
      card.root.classList.toggle('card-dimmed', dimmed);
      card.dimmed = dimmed;
    }
    if (card.collapsed !== spec.collapsed) {
      card.root.classList.toggle('card-collapsed', spec.collapsed);
      card.collapsed = spec.collapsed;
      (card.header.querySelector('.card-chevron') as HTMLElement | null)?.replaceChildren(
        document.createTextNode(spec.collapsed ? '▸' : '▾'),
      );
      // The mix of layers is a property of the types, which a folded card is not showing.
      card.mix.hidden = spec.collapsed;
    }

    if (card.text.title !== spec.label) {
      card.title.textContent = spec.label;
      card.title.title = `${spec.label} — click to show only this module`;
      card.text.title = spec.label;
    }
    const countText = String(spec.nodeCount);
    if (card.text.count !== countText) {
      card.count.textContent = countText;
      card.count.title = `${spec.nodeCount} type${spec.nodeCount === 1 ? '' : 's'}`;
      card.text.count = countText;
    }
    const problemText = spec.problems > 0 ? String(spec.problems) : '';
    if (card.text.problems !== problemText) {
      card.problems.textContent = problemText;
      card.problems.hidden = problemText === '';
      card.text.problems = problemText;
    }
    const mixText = spec.layers.map((entry) => `${entry.count} ${entry.layer}`).join(' · ');
    if (card.text.mix !== mixText) {
      card.mix.textContent = mixText;
      card.mix.title = mixText;
      card.text.mix = mixText;
    }

    paintTerminal(spec, card, 'in');
    paintTerminal(spec, card, 'out');

    // No crossing means no terminal: a card whose every link stays inside itself has nothing to
    // report, and an empty strip hanging under it would suggest otherwise.
    card.inputs.hidden = spec.inputs.length === 0;
    card.outputs.hidden = spec.outputs.length === 0;

    // Each terminal is laid out in model units and then scaled as a whole, so its chips keep their
    // proportions at every zoom. Sizing the chips in screen pixels instead made them outgrow the
    // scaled box, wrap into a column and cover the card's own types.
    const scale = box.w / spec.width;
    const cardRect = { x: spec.x, y: spec.y, w: spec.width, h: spec.height };
    const terminals = terminalsFor(cardRect, spec.inputs.length, spec.outputs.length);
    placeTerminal(card.inputs, terminals.inputs, spec, scale, spec.inputs.length);
    placeTerminal(card.outputs, terminals.outputs, spec, scale, spec.outputs.length);
  };

  /** Rebuilds every cable and branch from the current cards and flows. */
  const buildGeometry = (
    specs: readonly CardSpec[],
    flows: readonly CardFlowSpec[],
    band: number,
    zoom: number,
  ): CardPaintResult => {
    const drawnFlows = zoom < MERGE_BELOW_ZOOM ? mergeFlows(flows) : flows;
    const rects = specs.map((spec) => ({ key: spec.key, x: spec.x, y: spec.y, w: spec.width, h: spec.height }));
    const grid = cardGrid(rects, band);
    const rectOf = new Map(rects.map((rect) => [rect.key, rect]));
    const specOf = new Map(specs.map((spec) => [spec.key, spec]));

    const perBand = new Map<number, number>();
    const perGutter = new Map<number, number>();
    for (const flow of drawnFlows) {
      const fromRow = grid.rowOf.get(flow.from) ?? 0;
      const toRow = grid.rowOf.get(flow.to) ?? 0;
      const bandKey = Math.min(fromRow, toRow);
      perBand.set(bandKey, (perBand.get(bandKey) ?? 0) + 1);
      if (fromRow !== toRow) {
        const gutterKey = fromRow * 100 + toRow;
        perGutter.set(gutterKey, (perGutter.get(gutterKey) ?? 0) + 1);
      }
    }

    const lanes = Math.max(0, ...perBand.values());
    const capacity = bandCapacity(band);

    cableRoot.innerHTML = '';
    branchRoot.innerHTML = '';
    cables.clear();

    const usedBand = new Map<number, number>();
    const usedGutter = new Map<number, number>();

    for (const flow of drawnFlows) {
      const fromSpec = specOf.get(flow.from);
      const toSpec = specOf.get(flow.to);
      const fromRect = rectOf.get(flow.from);
      const toRect = rectOf.get(flow.to);
      if (!fromSpec || !toSpec || !fromRect || !toRect) {
        continue;
      }
      // A run leaves the Outputs terminal of its source and arrives at the Inputs terminal of its
      // target, so its direction is readable from the end it touches rather than from an arrowhead.
      const outStrip = terminalsFor(fromRect, fromSpec.inputs.length, fromSpec.outputs.length).outputs;
      const inStrip = terminalsFor(toRect, toSpec.inputs.length, toSpec.outputs.length).inputs;
      const fromIndex = fromSpec.outputs.findIndex((port) => port.kind === flow.kind);
      const toIndex = toSpec.inputs.findIndex((port) => port.kind === flow.kind);
      const fromPoint = portPoints(outStrip, fromSpec.outputs.length)[fromIndex];
      const toPoint = portPoints(inStrip, toSpec.inputs.length)[toIndex];
      if (!fromPoint || !toPoint) {
        continue;
      }

      const fromRow = grid.rowOf.get(flow.from) ?? 0;
      const toRow = grid.rowOf.get(flow.to) ?? 0;
      const bandKey = Math.min(fromRow, toRow);
      const bandIndex = usedBand.get(bandKey) ?? 0;
      usedBand.set(bandKey, bandIndex + 1);
      let offset = laneOffset(bandIndex, perBand.get(bandKey) ?? 1, capacity);

      if (fromRow !== toRow) {
        const gutterKey = fromRow * 100 + toRow;
        const gutterIndex = usedGutter.get(gutterKey) ?? 0;
        usedGutter.set(gutterKey, gutterIndex + 1);
        offset += laneOffset(gutterIndex, perGutter.get(gutterKey) ?? 1, capacity) * 0.4;
      }

      const routed = routeFlow(
        {
          port: fromPoint,
          card: fromRect,
          row: fromRow,
          column: grid.columnOf.get(flow.from) ?? 0,
        },
        {
          port: toPoint,
          card: toRect,
          row: toRow,
          column: grid.columnOf.get(flow.to) ?? 0,
        },
        grid,
        offset,
      );

      // The band under a row is only a first guess. A card taller than its neighbours, or one the
      // reader dragged, can sit where the band runs, so the run is pushed round every card it would
      // otherwise cross — a cable over a card is the one thing this picture must never do.
      // Every card is an obstacle, including the run's own two: it starts and ends below them, so it
      // has no business entering their rectangles either.
      const points = avoidCards(routed, rects, CARD_CLEARANCE);

      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('class', flow.dimmed ? 'card-cable card-cable-dimmed' : 'card-cable');
      path.setAttribute('d', cablePath(points, 9));
      // The routed polyline, kept on the element so a test (or a debug report) can check the
      // geometry instead of guessing it back out of the path's curves.
      path.setAttribute('data-route', points.map((point) => `${round(point.x)},${round(point.y)}`).join(' '));
      applyStroke(path, flow.kind);
      makeLineInteractive(path, hooks, {
        line: 'cable',
        kind: flow.kind,
        card: flow.from,
        other: flow.to,
      }, 'card-cable-hover');
      cableRoot.appendChild(path);
      cables.set(`${flow.from}>${flow.to}:${flow.kind}`, { path, kind: flow.kind });
    }

    // Branches: a port reaches back to the types it touches, capped so a big card stays readable.
    for (const spec of specs) {
      const rect = rectOf.get(spec.key);
      if (!rect || spec.collapsed || (spec.inputs.length === 0 && spec.outputs.length === 0)) {
        continue;
      }
      const terminals = terminalsFor(rect, spec.inputs.length, spec.outputs.length);
      for (const side of ['in', 'out'] as const) {
        const strip = side === 'in' ? terminals.inputs : terminals.outputs;
        const ports = side === 'in' ? spec.inputs : spec.outputs;
        const points = portPoints(strip, ports.length);
        ports.forEach((port, index) => {
          const point = points[index];
          if (!point || port.members.length === 0) {
            return;
          }
          const colour = EDGE_COLOUR[port.kind] ?? '#8a8a8a';
          // A member on top of a terminal has nothing to join: the branch would be a stub inside the
          // strip, so it is skipped rather than drawn as a meaningless dot.
          const reachable = port.members
            .filter((member) => member.y < strip.y - 6)
            .slice(0, MAX_BRANCHES);
          for (const member of reachable) {
            const path = document.createElementNS(SVG_NS, 'path');
            path.setAttribute('class', spec.dimmed ? 'card-branch card-branch-dimmed' : 'card-branch');
            applyStroke(path, port.kind);
            makeLineInteractive(path, hooks, {
              line: 'branch',
              kind: port.kind,
              card: spec.key,
              other: member.id,
              side,
            }, 'card-branch-hover');
            // The terminal hangs below the card, so the branch enters through the bottom edge and
            // stops at the type. It is drawn behind the card, which is what keeps it faint. It is not
            // inside the card element, so it has to be dimmed on its own when the card fades.
            path.setAttribute(
              'd',
              `M ${round(point.x)} ${round(point.y - CELL_H / 2)} L ${round(point.x)} ${round(rect.y + rect.h - 4)}`
              + ` Q ${round(point.x)} ${round(member.y + 8)} ${round(member.x)} ${round(member.y + 5)}`,
            );
            branchRoot.appendChild(path);

            const ring = document.createElementNS(SVG_NS, 'circle');
            ring.setAttribute('class', spec.dimmed ? 'card-branch-end card-branch-dimmed' : 'card-branch-end');
            ring.setAttribute('cx', String(round(member.x)));
            ring.setAttribute('cy', String(round(member.y)));
            ring.setAttribute('r', '3.6');
            ring.setAttribute('stroke', colour);
            ring.setAttribute('fill', 'none');
            branchRoot.appendChild(ring);
          }
        });
      }
    }

    return { overflow: lanes > capacity, lanes, capacity };
  };

  const clear = (): void => {
    for (const card of cards.values()) {
      card.root.remove();
    }
    cards.clear();
    cables.clear();
    cableRoot.innerHTML = '';
    branchRoot.innerHTML = '';
    signature = '';
    lastResult = { overflow: false, lanes: 0, capacity: 1 };
  };

  const paint = (
    specs: readonly CardSpec[],
    flows: readonly CardFlowSpec[],
    band: number,
    transform: CardTransform,
    size: CardSize,
  ): CardPaintResult => {
    currentZoom = transform.zoom;
    if (specs.length === 0 || !Number.isFinite(transform.zoom) || transform.zoom <= 0
      || !Number.isFinite(size.width) || size.width <= 0) {
      clear();
      return { overflow: false, lanes: 0, capacity: bandCapacity(band) };
    }

    const next = `${band}|${Math.round(transform.zoom * 100) / 100 >= MERGE_BELOW_ZOOM ? 'k' : 'm'}|`
      + specs.map((spec) => `${spec.key}:${round(spec.x)},${round(spec.y)},${spec.collapsed},${spec.dimmed ? '!' : ''}`
        + `${portStamp(spec.inputs)}/${portStamp(spec.outputs)}`).join(';')
      + `|${flows.map((flow) => `${flow.from}>${flow.to}:${flow.kind}:${flow.count}${flow.dimmed ? '!' : ''}`).join(';')}`;

    let result: CardPaintResult = { overflow: false, lanes: 0, capacity: bandCapacity(band) };
    if (next !== signature) {
      signature = next;
      result = buildGeometry(specs, flows, band, transform.zoom);
      lastResult = result;
    } else {
      // Nothing changed, so the answer is whatever the geometry already on screen found.
      result = lastResult;
    }

    // Cable and branch geometry lives in model coordinates, so a pan or zoom is one transform.
    const matrix = `translate(${round(transform.panX)} ${round(transform.panY)}) scale(${round(transform.zoom * 1000) / 1000})`;
    cableRoot.setAttribute('transform', matrix);
    branchRoot.setAttribute('transform', matrix);
    // A card too small to read anything inside it needs no branches either.
    branchSvg.style.display = specs.some((spec) => spec.width * transform.zoom >= MIN_BRANCH_WIDTH) ? '' : 'none';

    const drawn = new Set<string>();
    const order: HTMLDivElement[] = [];
    for (const spec of specs) {
      const box: Rect = {
        x: spec.x * transform.zoom + transform.panX,
        y: spec.y * transform.zoom + transform.panY,
        w: spec.width * transform.zoom,
        h: spec.height * transform.zoom,
      };
      // Every card is painted, on screen or not. A card left out of the DOM still has a cable drawn
      // to it, so skipping the ones outside the viewport left those cables ending in mid-air. A card
      // is one element per module, which is cheap enough to keep.
      drawn.add(spec.key);
      const card = cardFor(spec);
      applyCard(spec, card, box);
      order.push(card.root);
    }

    // Only re-order when the order actually changed. `appendChild` on a node already in the tree
    // moves it, and moving a node ends any pointer capture it holds — which is exactly what a drag
    // must not do, since every drag frame repaints.
    const current = [...layer.children].filter((child): child is HTMLDivElement =>
      child instanceof HTMLElement && child.classList.contains('card'));
    const inOrder = current.length === order.length && current.every((child, index) => child === order[index]);
    if (!inOrder) {
      for (const root of order) {
        layer.appendChild(root);
      }
    }

    for (const [key, card] of [...cards]) {
      if (drawn.has(key)) {
        continue;
      }
      card.root.remove();
      cards.delete(key);
    }

    return result;
  };

  return {
    paint,
    clear,
    cardKeys: (): string[] => [...cards.keys()],
  };
}
