/**
 * The Trace view's projection: one numbered row per record, in the order the walk drew them.
 *
 * The outline is a reading of the same walk, not a second one. A row names the record it reproduces,
 * so selecting it anywhere selects that record everywhere (FR-009, FR-021).
 */
import type { DrawnFork, DrawnSequence, DrawnStep, TraceBadge, TraceRow } from '../model';

function badgesOf(step: DrawnStep): TraceBadge[] {
  const badges: TraceBadge[] = [];
  if (step.boundary) {
    badges.push('boundary');
  }
  if (step.unresolved) {
    badges.push('unresolved');
  }
  if (step.repeats) {
    badges.push('repeat');
  }
  if (step.riskIds.length > 0) {
    badges.push('risk');
  }
  if (step.children && step.children.length > 0) {
    badges.push('handler');
  }
  return badges;
}

function stepRow(step: DrawnStep, index: number, depth: number): TraceRow {
  return {
    id: `row-${step.id}`,
    recordId: step.id,
    kind: step.type === 'on' ? 'on' : 'step',
    index,
    label: step.label,
    file: step.file,
    line: step.line,
    badges: badgesOf(step),
    depth,
    children: [],
  };
}

function forkRow(fork: DrawnFork, index: number, depth: number): TraceRow {
  return {
    id: `row-${fork.id}`,
    recordId: fork.id,
    kind: 'fork',
    index,
    label: fork.guard,
    file: fork.file,
    line: fork.line,
    badges: [],
    depth,
    children: [],
  };
}

/** The step a decision opens at: the first arm that drew anything, never every arm (FR-009). */
function openingTarget(fork: DrawnFork): string | undefined {
  return fork.arms.map((arm) => arm.targetStepId).find((id): id is string => Boolean(id));
}

/** The decision that opens at a step, so the outline states the guard before the body it chooses. */
function forkOpeningAt(sequence: DrawnSequence, stepId: string): DrawnFork | undefined {
  return sequence.forks.find((fork) => !fork.parentStepId && openingTarget(fork) === stepId);
}

/** Every decision a handler step owns, which belong beneath that step rather than beside it. */
function forksOwnedBy(sequence: DrawnSequence, stepId: string): DrawnFork[] {
  return sequence.forks.filter((fork) => fork.parentStepId === stepId);
}

export interface TraceProjection {
  rows: TraceRow[];
  /** Every id the outline can select, in row order, for the navigation actions. */
  ids: string[];
}

/**
 * Projects the sequence into rows.
 *
 * A decision sits immediately above the step that opens its first arm and takes that step's number,
 * so adding a decision never renumbers the steps a reader already counted (FR-009). A handler's own
 * decisions sit beneath the handler, at the depth its children are drawn (FR-010).
 */
export function projectTrace(sequence: DrawnSequence, expanded?: ReadonlySet<string>): TraceProjection {
  const rows: TraceRow[] = [];
  const ids: string[] = [];
  let position = 0;

  const emitFork = (fork: DrawnFork, depth: number): void => {
    position += 1;
    rows.push(forkRow(fork, position, depth));
    ids.push(fork.id);
  };

  const pushStep = (step: DrawnStep, depth: number): void => {
    position += 1;

    const opening = depth === 0 ? forkOpeningAt(sequence, step.id) : undefined;
    if (opening) {
      rows.push(forkRow(opening, position, depth));
      ids.push(opening.id);
    }

    rows.push(stepRow(step, position, depth));
    ids.push(step.id);

    // A handler's children are drawn only when the reader opened that step (FR-010).
    const open = expanded === undefined || expanded.has(step.id);
    for (const owned of forksOwnedBy(sequence, step.id)) {
      if (open && (step.children?.length ?? 0) > 0) {
        emitFork(owned, depth + 1);
      }
    }

    if (!open) {
      return;
    }
    for (const child of step.children ?? []) {
      pushStep(child, depth + 1);
    }
  };

  for (const step of sequence.steps) {
    pushStep(step, 0);
  }

  // A decision none of whose arms drew a step still exists, so it is stated at the end rather than
  // dropped: dropping it would leave the row count disagreeing with the sequence (FR-021).
  for (const fork of sequence.forks) {
    if (!ids.includes(fork.id)) {
      emitFork(fork, 0);
    }
  }

  return { rows, ids };
}
