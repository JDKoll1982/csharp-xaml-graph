/**
 * What every view reads before it draws anything: the record an id names, the counts a sequence
 * still carries after filtering, and the one table that turns a pinned Decisions focus choice into
 * the kind preset the Kinds flyout already offers.
 *
 * Headless by rule: nothing here imports `vscode` or the DOM, and everything is a named export.
 */
import { filterByKinds, presetKinds, type KindPreset, type StepKind } from '../decisions';
import type { DrawnFork, DrawnSequence, DrawnStep } from '../model';

/** A record a view can point at: a drawn step (spine or handler) or a drawn decision. */
export type ViewRecord = { kind: 'step'; step: DrawnStep } | { kind: 'fork'; fork: DrawnFork };

/** Every step the sequence drew, handler children included, in walk order. */
export function sequenceSteps(sequence: DrawnSequence): DrawnStep[] {
  const steps: DrawnStep[] = [];
  const add = (step: DrawnStep): void => {
    steps.push(step);
    for (const child of step.children ?? []) {
      add(child);
    }
  };
  for (const step of sequence.steps) {
    add(step);
  }
  return steps;
}

/** The step an id names, handler children included, or `null` when the sequence has no such step. */
export function stepById(sequence: DrawnSequence, id: string): DrawnStep | null {
  const found = sequenceSteps(sequence).find((step) => step.id === id);
  return found ?? null;
}

/** The decision an id names, or `null` when the sequence has no such decision. */
export function forkById(sequence: DrawnSequence, id: string): DrawnFork | null {
  const found = sequence.forks.find((fork) => fork.id === id);
  return found ?? null;
}

/**
 * The record an id names, whichever kind it is.
 *
 * A handler record is namespaced by the `on` step that owns it (`step-3-fork-0`), so the id is
 * matched against the drawn records rather than parsed for a prefix.
 */
export function recordById(sequence: DrawnSequence, id: string): ViewRecord | null {
  const fork = forkById(sequence, id);
  if (fork) {
    return { kind: 'fork', fork };
  }
  const step = stepById(sequence, id);
  return step ? { kind: 'step', step } : null;
}

/** What a reader sees once a filter has run: counts over that projection and nothing else. */
export interface ViewCounts {
  steps: number;
  files: number;
  decisions: number;
  /** Steps the walk could not resolve, never guessed onto a target. */
  unresolved: number;
  /** Steps that leave the workspace. */
  boundary: number;
  /** Steps drawn once because the path repeated or one sub-path has several callers. */
  repeats: number;
  /** Steps carrying a risk mark, so the figure matches the `Risky only` preset. */
  risks: number;
  /** Risk-spot records belonging to a step in the projection. */
  riskSpots: number;
}

/**
 * Counts over a sequence as it currently reads.
 *
 * Filter first, then count: pass a filtered sequence (or a group's own steps and forks) and every
 * figure describes only what the reader can see (FR-024). Handler children are counted with their
 * `on` step, because they are drawn only when that step is expanded.
 */
export function visibleCounts(sequence: DrawnSequence): ViewCounts {
  const files = new Set<string>();
  const ids = new Set<string>();
  let unresolved = 0;
  let boundary = 0;
  let repeats = 0;
  let risks = 0;

  for (const step of sequence.steps) {
    ids.add(step.id);
    files.add(step.file);
    if (step.unresolved) {
      unresolved += 1;
    }
    if (step.boundary) {
      boundary += 1;
    }
    if (step.repeats) {
      repeats += 1;
    }
    if (step.riskIds.length > 0) {
      risks += 1;
    }
  }

  return {
    steps: sequence.steps.length,
    files: files.size,
    decisions: sequence.forks.length,
    unresolved,
    boundary,
    repeats,
    risks,
    riskSpots: sequence.riskSpots.filter((spot) => spot.stepId && ids.has(spot.stepId)).length,
  };
}

/** The four path focus choices `Decisions` pins, in the order its selector lists them (FR-017). */
export const PATH_FOCUS = ['all', 'risk', 'unresolved', 'clean'] as const;

export type PathFocus = (typeof PATH_FOCUS)[number];

/**
 * Each focus choice is one of the existing presets, so the Decisions view cannot filter differently
 * from the canvas and the two side lists: `All paths` is `everything`, `Risk paths` is `risky`,
 * `Unresolved or boundary` is `failures`, and `Clean path` is `clean`.
 */
export const PATH_FOCUS_PRESET: Record<PathFocus, KindPreset> = {
  all: 'everything',
  risk: 'risky',
  unresolved: 'failures',
  clean: 'clean',
};

/** The kinds one focus choice keeps, straight from the preset it names. */
export function pathFocusKinds(focus: PathFocus): Set<StepKind> {
  return presetKinds(PATH_FOCUS_PRESET[focus]);
}

/** The sequence one focus choice leaves visible, filtered by the same path every other surface uses. */
export function pathFocusSequence(sequence: DrawnSequence, focus: PathFocus): DrawnSequence {
  return filterByKinds(sequence, pathFocusKinds(focus));
}
