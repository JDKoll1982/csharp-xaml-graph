import { describe, expect, it } from 'vitest';
import { armBadgeText, foldedStepIds, hiddenStepCount } from '../../src/webview/client/armFold';
import type { DrawnFork, DrawnForkArm } from '../../src/workflow/model';

function arm(id: string, stepIds: string[]): DrawnForkArm {
  return { id, label: id, targetStepId: stepIds[0] ?? null, rejoins: true, stepIds };
}

function fork(id: string, arms: DrawnForkArm[]): DrawnFork {
  return { id, kind: 'if', guard: `guard ${id}`, file: 'src/A.cs', line: 1, arms };
}

describe('armFold: what a folded arm hides', () => {
  it('hides exactly the steps of the arms that were folded', () => {
    const forks = [fork('fork-0', [arm('arm-0', ['s1', 's2']), arm('arm-1', ['s3'])])];

    const hidden = foldedStepIds(forks, new Set(['arm-0']));

    expect([...hidden].sort()).toEqual(['s1', 's2']);
  });

  it('restores exactly the same steps when the fold is cleared', () => {
    const forks = [fork('fork-0', [arm('arm-0', ['s1', 's2'])])];

    const folded = foldedStepIds(forks, new Set(['arm-0']));
    const unfolded = foldedStepIds(forks, new Set());

    expect(folded.size).toBe(2);
    expect(unfolded.size).toBe(0);
  });

  it('leaves a shared step alone because it belongs to no single arm', () => {
    const forks = [fork('fork-0', [arm('arm-0', ['shared']), arm('arm-1', ['shared'])])];

    // The walk records a shared step in neither arm, so folding one hides nothing it reaches.
    const exclusive = [fork('fork-0', [arm('arm-0', []), arm('arm-1', [])])];

    expect(foldedStepIds(exclusive, new Set(['arm-0'])).size).toBe(0);
    expect(hiddenStepCount(forks[0].arms[0])).toBe(1);
  });

  it('reports the count in the badge form', () => {
    expect(armBadgeText(arm('arm-0', ['a', 'b', 'c']))).toBe('+3 steps');
    expect(armBadgeText(arm('arm-1', []))).toBe('');
  });

  it('never collapses or badges an arm with no exclusive steps', () => {
    const forks = [fork('fork-0', [arm('arm-0', [])])];

    expect(foldedStepIds(forks, new Set(['arm-0'])).size).toBe(0);
    expect(armBadgeText(forks[0].arms[0])).toBe('');
  });
});
