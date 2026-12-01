import type { DrawnFork, DrawnSequence } from './model';

/** One arm as the panel reads it: what leads there, and where it goes. */
export interface DecisionArm {
  label: string;
  /** The step the arm reaches, or `null` when it ends without one. */
  leadsTo: string | null;
  /** That step's id, for selecting it on the drawing. */
  leadsToStep: string | null;
  rejoins: boolean;
}

/** One decision point as the panel lists it, with its file, line, guard and arms. */
export interface DecisionRow {
  forkId: string;
  file: string;
  line: number;
  guard: string;
  arms: DecisionArm[];
}

/** The decision points of a drawing, in the order the walk found them. */
export function decisionRows(sequence: DrawnSequence): DecisionRow[] {
  const byId = new Map(sequence.steps.map((step) => [step.id, step]));
  return sequence.forks.map((fork) => ({
    forkId: fork.id,
    file: fork.file,
    line: fork.line,
    guard: fork.guard,
    arms: fork.arms.map((arm) => ({
      label: arm.label,
      leadsTo: arm.targetStepId ? byId.get(arm.targetStepId)?.label ?? null : null,
      leadsToStep: arm.targetStepId,
      rejoins: arm.rejoins,
    })),
  }));
}

function survivingFork(fork: DrawnFork, steps: Set<string>): DrawnFork | null {
  const arms = fork.arms.map((arm) => ({
    ...arm,
    targetStepId: arm.targetStepId && steps.has(arm.targetStepId) ? arm.targetStepId : null,
  }));
  return arms.some((arm) => arm.targetStepId) ? { ...fork, arms } : null;
}

/** The risky-only projection: only steps carrying a risk spot, and the forks that still reach one. */
export function riskOnly(sequence: DrawnSequence): DrawnSequence {
  const steps = sequence.steps.filter((step) => step.riskIds.length > 0);
  const kept = new Set(steps.map((step) => step.id));
  const forks: DrawnFork[] = [];
  for (const fork of sequence.forks) {
    const surviving = survivingFork(fork, kept);
    if (surviving) {
      forks.push(surviving);
    }
  }
  return { ...sequence, steps, forks };
}

/**
 * What both the drawing and the two lists show. One projection, so the filter can never disagree
 * between the canvas and the panel.
 */
export function visibleSequence(sequence: DrawnSequence, filter: boolean): DrawnSequence {
  return filter ? riskOnly(sequence) : sequence;
}
