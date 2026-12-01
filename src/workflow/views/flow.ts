/**
 * The Flow view's projection: which stretches of a sequence may stand behind one card, what that
 * card counts, and what the canvas leaves out once a card is closed.
 *
 * Only three things may become a card, because only three are facts the walk recorded: an `on`
 * step's handler body, an `on` step the walk marked as a repeat, and a run of consecutive steps that
 * share both a file and a declaring type without crossing a branch arm. A reader's guess about
 * "phases" is never one of them (FR-003).
 */
import type { DrawnFork, DrawnSequence, DrawnStep, FlowGroup, FlowGroupReason } from '../model';
import { visibleCounts, type ViewCounts } from './shared';

/** How many consecutive steps with one owner make a card worth drawing. */
export const MIN_OWNERSHIP_RUN = 4;

/** One thing the Flow view draws, in walk position. */
export type FlowEntry =
  | { kind: 'step'; step: DrawnStep; index: number }
  | { kind: 'group'; group: FlowGroup; index: number };

export interface FlowProjection {
  entries: FlowEntry[];
  groups: FlowGroup[];
  counts: ViewCounts;
  /** Steps a closed card hides, so the canvas can leave exactly those out. */
  hiddenStepIds: Set<string>;
}

/** Every step below a handler step, in walk order. */
function handlerStepIds(step: DrawnStep): string[] {
  const ids: string[] = [];
  const collect = (owner: DrawnStep): void => {
    for (const child of owner.children ?? []) {
      ids.push(child.id);
      collect(child);
    }
  };
  collect(step);
  return ids;
}

/** Every step a decision's arms point at, so a card never swallows a branch boundary. */
function armTargets(forks: readonly DrawnFork[]): Set<string> {
  const targets = new Set<string>();
  for (const fork of forks) {
    for (const arm of fork.arms) {
      if (arm.targetStepId) {
        targets.add(arm.targetStepId);
      }
    }
  }
  return targets;
}

/** The counts one card shows, computed from its own members and nothing else (FR-004). */
function cardCounts(sequence: DrawnSequence, stepIds: string[], forkIds: string[]): Pick<FlowGroup,
  'stepCount' | 'fileCount' | 'decisionCount' | 'riskCount'> {
  const members = new Set(stepIds);
  const files = new Set<string>();
  for (const step of everyStep(sequence)) {
    if (members.has(step.id)) {
      files.add(step.file);
    }
  }
  return {
    stepCount: stepIds.length,
    fileCount: files.size,
    decisionCount: forkIds.length,
    riskCount: sequence.riskSpots.filter((spot) => spot.stepId && members.has(spot.stepId)).length,
  };
}

/** Every step the walk drew, handler children included. */
function everyStep(sequence: DrawnSequence): DrawnStep[] {
  const steps: DrawnStep[] = [];
  const collect = (step: DrawnStep): void => {
    steps.push(step);
    for (const child of step.children ?? []) {
      collect(child);
    }
  };
  for (const step of sequence.steps) {
    collect(step);
  }
  return steps;
}

function makeGroup(
  sequence: DrawnSequence,
  reason: FlowGroupReason,
  label: string,
  stepIds: string[],
  forkIds: string[],
  firstMemberId: string,
): FlowGroup {
  return {
    id: `group-${firstMemberId}`,
    reason,
    label,
    stepIds,
    forkIds,
    ...cardCounts(sequence, stepIds, forkIds),
  };
}

/** The cards a sequence allows, in walk order. */
export function flowGroups(sequence: DrawnSequence): FlowGroup[] {
  const targets = armTargets(sequence.forks);
  const groups: FlowGroup[] = [];

  for (const step of sequence.steps) {
    const children = handlerStepIds(step);
    if (children.length === 0) {
      continue;
    }
    const forkIds = sequence.forks
      .filter((fork) => fork.parentStepId === step.id)
      .map((fork) => fork.id);
    const reason: FlowGroupReason = step.repeats ? 'repeat' : 'handler';
    groups.push(makeGroup(sequence, reason, `${step.method} handler`, children, forkIds, step.id));
  }

  let run: DrawnStep[] = [];
  const flush = (): void => {
    if (run.length >= MIN_OWNERSHIP_RUN) {
      const stepIds = run.map((step) => step.id);
      // A run never contains an arm target, so no decision belongs to it and its card shows none.
      groups.push(makeGroup(
        sequence,
        'ownership',
        `${run[0].declaringType} calls`,
        stepIds,
        [],
        run[0].id,
      ));
    }
    run = [];
  };

  sequence.steps.forEach((step, index) => {
    // A step that owns handler children keeps its own card, so it never starts or joins a run.
    const ownsHandlers = (step.children?.length ?? 0) > 0;
    const sameOwner = run.length > 0
      && run[run.length - 1].file === step.file
      && run[run.length - 1].declaringType === step.declaringType;
    // The entry step stays on screen, and a branch boundary ends the run: neither is a card.
    if (step.declaringType && index > 0 && !ownsHandlers && !targets.has(step.id) && sameOwner) {
      run.push(step);
      return;
    }
    flush();
    if (step.declaringType && index > 0 && !ownsHandlers && !targets.has(step.id)) {
      run = [step];
    }
  });
  flush();

  return groups;
}

/**
 * The projection the Flow view draws from.
 *
 * A closed card contributes one entry and hides its members; an open one contributes its members in
 * their original order. Either way every original record keeps its id and its place (FR-004, FR-021).
 */
export function projectFlow(sequence: DrawnSequence, collapsed: ReadonlySet<string>): FlowProjection {
  const groups = flowGroups(sequence);
  const byOwner = new Map<string, FlowGroup>();
  const byMember = new Map<string, FlowGroup>();
  for (const group of groups) {
    const owner = group.id.slice('group-'.length);
    byOwner.set(owner, group);
    if (group.reason !== 'handler' && group.reason !== 'repeat') {
      for (const id of group.stepIds) {
        byMember.set(id, group);
      }
    }
  }

  const entries: FlowEntry[] = [];
  const hiddenStepIds = new Set<string>();

  sequence.steps.forEach((step, index) => {
    const owning = byMember.get(step.id);
    if (owning) {
      if (owning.stepIds[0] === step.id) {
        if (collapsed.has(owning.id)) {
          entries.push({ kind: 'group', group: owning, index });
        } else {
          entries.push(...owning.stepIds.map((id, offset) => ({
            kind: 'step' as const,
            step: sequence.steps.find((candidate) => candidate.id === id) as DrawnStep,
            index: index + offset,
          })));
        }
      }
      if (collapsed.has(owning.id)) {
        hiddenStepIds.add(step.id);
      }
      return;
    }

    entries.push({ kind: 'step', step, index });

    const handlerGroup = byOwner.get(step.id);
    if (handlerGroup) {
      entries.push({ kind: 'group', group: handlerGroup, index });
      if (collapsed.has(handlerGroup.id)) {
        for (const id of handlerGroup.stepIds) {
          hiddenStepIds.add(id);
        }
      }
    }
  });

  return { entries, groups, counts: visibleCounts(sequence), hiddenStepIds };
}

/**
 * The sequence the canvas should draw: a closed ownership card's members are left out, and an arm
 * that pointed into one keeps its label but loses a target it can no longer show (FR-004, FR-016).
 *
 * A handler card is not handled here: the canvas draws a handler's children only when that step is
 * open, which is exactly when the card reads as open.
 */
export function collapseFlow(sequence: DrawnSequence, projection: FlowProjection): DrawnSequence {
  if (projection.hiddenStepIds.size === 0) {
    return sequence;
  }
  const hidden = projection.hiddenStepIds;
  const steps = sequence.steps.filter((step) => !hidden.has(step.id));
  const forks = sequence.forks.map((fork) => ({
    ...fork,
    arms: fork.arms.map((arm) => (arm.targetStepId && hidden.has(arm.targetStepId)
      ? { ...arm, targetStepId: null }
      : arm)),
  }));
  return { ...sequence, steps, forks };
}
