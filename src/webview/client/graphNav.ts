/**
 * Moving around the dependency graph: the view-state history, and the arrow-key neighbours.
 *
 * Both are plain data in and plain data out, so the rules are checked without a canvas. The history
 * records the view a reader was looking at, so `Back` returns them to it, pan and zoom included.
 */
import type { GraphEdge } from '../../graph/model';

/** One recorded view: what was on screen, and where the canvas was looking. */
export interface GraphViewState {
  scope: readonly string[] | null;
  scopeExact: boolean;
  scopeLabel: string | null;
  focus: string | null;
  focusDepth: number;
  module: string;
  unpacked: readonly string[];
  pan: { x: number; y: number };
  zoom: number;
}

/** A bounded stack of recorded views with a position the reader moves along. */
export interface ViewHistory {
  /** Records a view, dropping anything the reader had moved forward past. */
  record(state: GraphViewState): void;
  /** The view before the current one, or undefined when there is none. */
  back(): GraphViewState | undefined;
  /** The view after the current one, or undefined when there is none. */
  forward(): GraphViewState | undefined;
  canBack(): boolean;
  canForward(): boolean;
  current(): GraphViewState | undefined;
}

/** How many views are kept. A session's worth is enough; an unbounded stack only costs memory. */
export const HISTORY_LIMIT = 60;

export function createHistory(limit: number = HISTORY_LIMIT): ViewHistory {
  const entries: GraphViewState[] = [];
  let at = -1;

  return {
    record(state) {
      entries.splice(at + 1);
      entries.push(state);
      if (entries.length > limit) {
        entries.shift();
      }
      at = entries.length - 1;
    },
    back() {
      if (at <= 0) {
        return undefined;
      }
      at -= 1;
      return entries[at];
    },
    forward() {
      if (at < 0 || at >= entries.length - 1) {
        return undefined;
      }
      at += 1;
      return entries[at];
    },
    canBack() {
      return at > 0;
    },
    canForward() {
      return at >= 0 && at < entries.length - 1;
    },
    current() {
      return at >= 0 ? entries[at] : undefined;
    },
  };
}

/** Which way an arrow key travels. */
export type TravelDirection = 'down' | 'up' | 'left' | 'right';

/**
 * The node an arrow key moves to, or undefined when that direction has nothing to offer.
 *
 * `Down` follows a dependency the current node has, `Up` follows a caller, and `Left`/`Right` step
 * through the nodes that call it or are called by it, in a stable order, so a cycle can be walked.
 */
export function travelTarget(
  direction: TravelDirection,
  currentId: string,
  edges: readonly GraphEdge[],
): string | undefined {
  if (direction === 'down') {
    return edges.find((edge) => edge.source === currentId)?.target;
  }
  if (direction === 'up') {
    return edges.find((edge) => edge.target === currentId)?.source;
  }

  const siblings = new Set<string>();
  for (const edge of edges) {
    if (edge.source === currentId) {
      siblings.add(edge.target);
    }
    if (edge.target === currentId) {
      siblings.add(edge.source);
    }
  }
  const ordered = [...siblings].sort((left, right) => left.localeCompare(right));
  if (ordered.length === 0) {
    return undefined;
  }

  // Repeated presses have to move, so the step is remembered per node rather than searched for.
  const key = currentId;
  const previous = siblingAt.get(key) ?? -1;
  const next = direction === 'right'
    ? (previous + 1) % ordered.length
    : (previous - 1 + ordered.length) % ordered.length;
  siblingAt.set(key, next);
  return ordered[next];
}

/** Where the reader has stepped to among one node's siblings. */
const siblingAt = new Map<string, number>();
