import type { DrawnFork, DrawnSequence, DrawnStep } from './model';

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
  return filterByKinds(sequence, RISK_ONLY_KINDS);
}

/**
 * What a step is, as the Kinds flyout names it.
 *
 * A step can carry several: a boundary step that also carries a risk is both. `plain` is the step
 * that carries none of the others, so hiding it hides ordinary workspace calls and nothing more.
 */
export type StepKind = 'plain' | 'boundary' | 'unresolved' | 'repeat' | 'risk';

/** Every kind, in the order the flyout lists them. */
export const STEP_KINDS: readonly StepKind[] = ['plain', 'boundary', 'unresolved', 'repeat', 'risk'];

export const STEP_KIND_LABEL: Record<StepKind, string> = {
  plain: 'Plain steps',
  boundary: 'Boundary',
  unresolved: 'Unresolved',
  repeat: 'Repeats',
  risk: 'Risk-flagged',
};

export const STEP_KIND_DESCRIPTION: Record<StepKind, string> = {
  plain: 'A call resolved inside the workspace that carries no other mark.',
  boundary: 'A call that leaves the workspace, drawn where the sequence ends.',
  unresolved: 'A call the walk could not resolve, never guessed onto one target.',
  repeat: 'A loop body, or a method already on the path, drawn once.',
  risk: 'A step one of the risk rules flagged.',
};

/** The kinds a sequence always shows until the reader hides one. */
export function allKinds(): Set<StepKind> {
  return new Set(STEP_KINDS);
}

const RISK_ONLY_KINDS: ReadonlySet<StepKind> = new Set<StepKind>(['risk']);

/** The presets the flyout offers, in the order it lists them. */
export type KindPreset = 'everything' | 'risky' | 'failures' | 'clean';

export const KIND_PRESETS: readonly KindPreset[] = ['everything', 'risky', 'failures', 'clean'];

export const KIND_PRESET_LABEL: Record<KindPreset, string> = {
  everything: 'Everything',
  risky: 'Risky only',
  failures: 'Failures',
  clean: 'Clean path',
};

export const KIND_PRESET_DESCRIPTION: Record<KindPreset, string> = {
  everything: 'Every step and every decision the walk drew.',
  risky: 'Only the steps a risk rule flagged, and the decisions that still reach one.',
  failures: 'Where the walk left the workspace or could not resolve a call.',
  clean: 'Only ordinary resolved steps, with every mark hidden.',
};

export function presetKinds(preset: KindPreset): Set<StepKind> {
  switch (preset) {
    case 'risky':
      return new Set<StepKind>(['risk']);
    case 'failures':
      return new Set<StepKind>(['boundary', 'unresolved']);
    case 'clean':
      return new Set<StepKind>(['plain']);
    case 'everything':
    default:
      return allKinds();
  }
}

/** Every kind a step carries. A step with no mark is `plain` and nothing else. */
export function kindsOf(step: DrawnStep): StepKind[] {
  const kinds: StepKind[] = [];
  if (step.boundary) {
    kinds.push('boundary');
  }
  if (step.unresolved) {
    kinds.push('unresolved');
  }
  if (step.repeats) {
    kinds.push('repeat');
  }
  if (step.riskIds.length > 0) {
    kinds.push('risk');
  }
  return kinds.length > 0 ? kinds : ['plain'];
}

/**
 * The projection the canvas and the two side lists both show.
 *
 * A step survives when any kind it carries is enabled, so a boundary step that also carries a risk
 * survives under either. A fork survives only while an arm still reaches a surviving step, because a
 * decision drawn with no arm to choose between says nothing. With every kind enabled this returns
 * the sequence's own steps and forks, which is what makes it safe to use as the only path.
 */
export function filterByKinds(sequence: DrawnSequence, kinds: ReadonlySet<StepKind>): DrawnSequence {
  const steps = sequence.steps.filter((step) => kindsOf(step).some((kind) => kinds.has(kind)));
  const kept = new Set(steps.map((step) => step.id));
  const forks: DrawnFork[] = [];
  for (const fork of sequence.forks) {
    // A fork inside an event handler exists only while that handler's step is drawn.
    if (fork.parentStepId && !kept.has(fork.parentStepId)) {
      continue;
    }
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
