/**
 * The Decisions view's projection: decisions as the structure, ordinary stretches between them as
 * segments that remember every step they stand for.
 *
 * Nothing here invents a branch. A decision exists because the walk recorded a fork, an arm shows the
 * label the walk recorded, and an arm with no target says so instead of pointing somewhere (FR-014,
 * FR-016).
 */
import type { DrawnFork, DrawnSequence, DrawnStep, PathArm, PathNode } from '../model';

function armOf(fork: DrawnFork, arm: DrawnFork['arms'][number]): PathArm {
  return {
    id: arm.id,
    label: arm.label,
    targetId: arm.targetStepId,
    rejoins: arm.rejoins,
    terminal: !arm.rejoins && arm.targetStepId === null,
  };
}

/**
 * Projects the sequence into a branch-first list.
 *
 * The decision that opens at a step is placed before that step's stretch, and every remaining stretch
 * becomes one segment that keeps its original step ids in order (FR-014, FR-015, FR-021).
 */
export function projectDecisions(sequence: DrawnSequence, steps: readonly DrawnStep[] = sequence.steps): PathNode[] {
  const nodes: PathNode[] = [];
  const opening = new Map<string, DrawnFork>();
  for (const fork of sequence.forks) {
    if (fork.parentStepId) {
      continue;
    }
    // A decision opens once, at the first arm that drew a step, never once per arm (FR-014).
    const anchor = fork.arms.map((arm) => arm.targetStepId).find((id): id is string => Boolean(id));
    if (anchor) {
      opening.set(anchor, fork);
    }
  }

  let segment: DrawnStep[] = [];
  const flush = (): void => {
    if (segment.length === 0) {
      return;
    }
    const first = segment[0];
    nodes.push({
      id: `path-segment-${first.id}`,
      kind: 'segment',
      file: first.file,
      line: first.line,
      stepIds: segment.map((step) => step.id),
      arms: [],
    });
    segment = [];
  };

  for (const step of steps) {
    const fork = opening.get(step.id);
    if (fork) {
      // The step that opens a decision belongs to the decision, so no record is owned twice.
      flush();
      nodes.push({
        id: `path-${fork.id}`,
        kind: 'decision',
        guard: fork.guard,
        file: fork.file,
        line: fork.line,
        stepIds: [step.id],
        arms: fork.arms.map((arm) => armOf(fork, arm)),
      });
      continue;
    }
    segment.push(step);
  }
  flush();

  // A decision whose arms drew nothing still belongs in the structure, so it is stated at the end.
  for (const fork of sequence.forks) {
    if (fork.parentStepId || nodes.some((node) => node.id === `path-${fork.id}`)) {
      continue;
    }
    nodes.push({
      id: `path-${fork.id}`,
      kind: 'decision',
      guard: fork.guard,
      file: fork.file,
      line: fork.line,
      stepIds: [],
      arms: fork.arms.map((arm) => armOf(fork, arm)),
    });
  }

  return nodes;
}

/** The steps one segment stands for, in their original order, for the row that opens it (FR-015). */
export function segmentSteps(sequence: DrawnSequence, node: PathNode): DrawnStep[] {
  const ids = new Set(node.stepIds);
  return sequence.steps.filter((step) => ids.has(step.id));
}

/** The decision a node names, so the view can show its kind without a second projection. */
export function decisionOf(sequence: DrawnSequence, node: PathNode): DrawnFork | undefined {
  return sequence.forks.find((fork) => `path-${fork.id}` === node.id);
}
