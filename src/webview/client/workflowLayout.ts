/**
 * What the sequence canvas arranges its steps with, before cytoscape sees them.
 *
 * Two questions, kept apart on purpose. The first is *order*: a drawn sequence is a list the walk
 * produced, and the picture has to read like the source, so the steps are sorted by their own line
 * and each fork's arms by the line of the step they first reach — stably, without touching the
 * sequence it was handed. The second is *shape*: which ranker a layered layout carries, what the
 * breadth-first layout is asked for, and the order the grid places its cells in.
 *
 * Nothing here touches the DOM or cytoscape, so every rule below is checked by a plain unit test.
 */
import type { DrawnForkArm, DrawnSequence, DrawnStep } from '../../workflow/model';
import { bandedOrder } from './grid';
import type { Ranker, SequenceLayout } from './workflowStyle';

/** The layouts that rank their steps, so the ranker applies to them (FR-005). */
export const LAYERED_LAYOUTS: readonly SequenceLayout[] = ['layered-tb', 'layered-lr', 'risk-spine'];

/** True when the chosen layout ranks, which is when the ranker control is live (FR-004, FR-005). */
export function isLayeredLayout(layout: SequenceLayout): boolean {
  return LAYERED_LAYOUTS.includes(layout);
}

/**
 * Ascending source line, then file, then the order the walk produced.
 *
 * The walk index is the last key rather than the first so two records on one line keep the order
 * they were drawn in, which is what makes a second run over the same sequence identical (FR-003).
 * `Array.prototype.sort` is stable in every runtime this page runs in, but the index makes the
 * tie-break explicit anyway.
 */
function bySourceLine<T extends { file: string; line: number }>(records: readonly T[]): T[] {
  return records
    .map((record, index) => ({ record, index }))
    .sort((left, right) => {
      if (left.record.line !== right.record.line) {
        return left.record.line - right.record.line;
      }
      if (left.record.file !== right.record.file) {
        return left.record.file.localeCompare(right.record.file);
      }
      return left.index - right.index;
    })
    .map((entry) => entry.record);
}

/** The steps in ascending source line order, without reordering the sequence the walk produced (FR-001). */
export function orderedSteps(steps: readonly DrawnStep[]): DrawnStep[] {
  return bySourceLine(steps);
}

/**
 * Where an arm starts in the source: the line of the step it reaches first.
 *
 * A drawn arm carries no line of its own, because the walk records the step it lands on rather than
 * the condition's text. That step's line is the arm's own position, and an arm that lands on nothing
 * falls back to the first step it exclusively reaches, so it still sorts where it is written.
 */
function armLine(arm: DrawnForkArm, lineOf: (stepId: string) => number | undefined): number {
  const reached = arm.targetStepId ? lineOf(arm.targetStepId) : undefined;
  if (reached !== undefined) {
    return reached;
  }
  let first = Number.POSITIVE_INFINITY;
  for (const id of arm.stepIds ?? []) {
    const line = lineOf(id);
    if (line !== undefined && line < first) {
      first = line;
    }
  }
  return first;
}

/** One fork's arms in ascending source line order, so an `if`/`else if`/`else` keeps its written order (FR-002). */
export function orderedArms(
  arms: readonly DrawnForkArm[],
  lineOf: (stepId: string) => number | undefined,
): DrawnForkArm[] {
  return arms
    .map((arm, index) => ({ arm, index, line: armLine(arm, lineOf) }))
    .sort((left, right) => {
      if (left.line !== right.line) {
        return left.line < right.line ? -1 : 1;
      }
      return left.index - right.index;
    })
    .map((entry) => entry.arm);
}

/**
 * The whole sequence with its steps and each fork's arms in source order.
 *
 * A new object is returned and every list inside it is new too, so a caller may keep drawing the
 * sequence it passed in — a redraw of an unchanged sequence therefore sorts the same way twice.
 */
export function orderedSequence(sequence: DrawnSequence): DrawnSequence {
  const steps = orderedSteps(sequence.steps);
  const lineOf = new Map(steps.map((step): [string, number] => [step.id, step.line]));
  return {
    ...sequence,
    steps,
    forks: sequence.forks.map((fork) => ({
      ...fork,
      arms: orderedArms(fork.arms, (id) => lineOf.get(id)),
    })),
  };
}

/**
 * The ranker field a layered layout carries, or nothing at all when the layout does not rank.
 *
 * Spread over the layout options, so `force`, `radial`, `grid`, `circle` and `breadthfirst` never
 * receive a value they would ignore (FR-005).
 */
export function layeredRankFields(
  layout: SequenceLayout,
  ranker: Ranker,
): { ranker?: Ranker } {
  return isLayeredLayout(layout) ? { ranker } : {};
}

/** What the breadth-first layout is asked for: edge direction alone, never an undirected walk (FR-006). */
export function breadthFirstFields(): { name: 'breadthfirst'; directed: true } {
  return { name: 'breadthfirst', directed: true };
}

/**
 * The order the grid places its cells in: each step beside the steps it calls (FR-007).
 *
 * The banded order walks the calls breadth first from the least-connected step, so an edge stays
 * between neighbouring cells instead of crossing the whole grid. `bandedOrder` only reads `id()`, so
 * plain records stand in for cytoscape elements here.
 */
export function gridOrder(
  ids: readonly string[],
  neighbours: (id: string) => readonly string[],
): string[] {
  const records = ids.map((id) => ({ id: (): string => id }));
  return bandedOrder(records, neighbours).map((record) => record.id());
}
