/**
 * Which steps a folded decision arm hides, and what its badge reads (FR-020 to FR-024).
 *
 * The arm carries the steps only it reaches, recorded by the walk, so folding never has to guess a
 * range and never hides a step a sibling arm also reaches.
 */
import type { DrawnFork, DrawnForkArm } from '../../workflow/model';

/** How many steps the arm hides when folded. */
export function hiddenStepCount(arm: DrawnForkArm): number {
  return arm.stepIds.length;
}

/** The badge a folded arm shows, or an empty string when there is nothing to hide (FR-021, FR-024). */
export function armBadgeText(arm: DrawnForkArm): string {
  const hidden = hiddenStepCount(arm);
  return hidden > 0 ? `+${hidden} steps` : '';
}

/**
 * Every step hidden by the arms the reader folded.
 *
 * An arm with no exclusive steps contributes nothing, so activating it changes no node.
 */
export function foldedStepIds(
  forks: readonly DrawnFork[],
  foldedArms: ReadonlySet<string>,
): Set<string> {
  const hidden = new Set<string>();
  if (foldedArms.size === 0) {
    return hidden;
  }
  for (const fork of forks) {
    for (const arm of fork.arms) {
      if (foldedArms.has(arm.id)) {
        for (const id of arm.stepIds) {
          hidden.add(id);
        }
      }
    }
  }
  return hidden;
}
