import { describe, expect, it } from 'vitest';
import { filterByKinds, presetKinds } from '../../src/workflow/decisions';
import type { DrawnFork, DrawnSequence, DrawnStep } from '../../src/workflow/model';
import {
  forkById,
  PATH_FOCUS,
  PATH_FOCUS_PRESET,
  pathFocusKinds,
  pathFocusSequence,
  recordById,
  sequenceSteps,
  stepById,
  visibleCounts,
} from '../../src/workflow/views/shared';

const step = (id: string, partial: Partial<DrawnStep> = {}): DrawnStep => ({
  id,
  label: id,
  type: 'step',
  method: id,
  file: 'src/A.cs',
  line: 10,
  boundary: false,
  unresolved: false,
  repeats: false,
  callerCount: 1,
  riskIds: [],
  ...partial,
});

const fork = (id: string, targets: (string | null)[]): DrawnFork => ({
  id,
  kind: 'if',
  guard: `${id} guard`,
  file: 'src/A.cs',
  line: 20,
  arms: targets.map((targetStepId, index) => ({
    id: `${id}-arm-${index}`,
    label: `arm ${index}`,
    targetStepId,
    rejoins: true,
    stepIds: [],
  })),
});

const drawn: DrawnSequence = {
  id: 'seq',
  entry: {
    type: 'A',
    method: 'Run',
    file: 'src/A.cs',
    line: 1,
    kind: 'Command',
    evidence: 'xaml-command',
    label: 'A.Run',
  },
  steps: [
    step('step-0', { label: 'Plain' }),
    step('step-1', { label: 'Risky', file: 'src/B.cs', riskIds: ['workflow.catch-all'] }),
    step('step-2', { label: 'Leaves', boundary: true }),
    step('step-3', {
      label: 'Clicked',
      type: 'on',
      children: [step('step-3-step-0', { label: 'Handler work', unresolved: true })],
    }),
    step('step-4', { label: 'Unknown', unresolved: true }),
    step('step-5', { label: 'Loop', repeats: true }),
  ],
  forks: [
    fork('fork-0', ['step-0', 'step-1']),
    { ...fork('step-3-fork-0', ['step-3-step-0', null]), parentStepId: 'step-3' },
  ],
  truncated: false,
  riskSpots: [
    { ruleId: 'workflow.catch-all', stepId: 'step-1', file: 'src/B.cs', line: 10, detail: 'Catch all.' },
    { ruleId: 'workflow.placeholder', stepId: 'step-2', file: 'src/A.cs', line: 10, detail: 'Placeholder.' },
  ],
};

const idsOf = (sequence: DrawnSequence): string[] => sequence.steps.map((entry) => entry.id);

describe('record lookup', () => {
  it('finds a step, a handler child and a decision by the id the view holds', () => {
    expect(stepById(drawn, 'step-1')?.label).toBe('Risky');
    expect(stepById(drawn, 'step-3-step-0')?.label).toBe('Handler work');
    expect(stepById(drawn, 'missing')).toBeNull();
    expect(forkById(drawn, 'fork-0')?.guard).toBe('fork-0 guard');
    expect(forkById(drawn, 'missing')).toBeNull();
    expect(recordById(drawn, 'step-1')).toMatchObject({ kind: 'step', step: { id: 'step-1' } });
    expect(recordById(drawn, 'fork-0')).toMatchObject({ kind: 'fork', fork: { id: 'fork-0' } });
  });

  it('finds a handler decision by its namespaced id', () => {
    expect(recordById(drawn, 'step-3-fork-0')).toMatchObject({ kind: 'fork', fork: { id: 'step-3-fork-0' } });
    expect(recordById(drawn, 'step-9-fork-0')).toBeNull();
  });

  it('lists the spine and the handler children in walk order', () => {
    expect(sequenceSteps(drawn).map((entry) => entry.id)).toEqual([
      'step-0',
      'step-1',
      'step-2',
      'step-3',
      'step-3-step-0',
      'step-4',
      'step-5',
    ]);
  });
});

describe('visibleCounts', () => {
  it('counts every figure over the whole sequence', () => {
    expect(visibleCounts(drawn)).toEqual({
      steps: 6,
      files: 2,
      decisions: 2,
      unresolved: 1,
      boundary: 1,
      repeats: 1,
      risks: 1,
      riskSpots: 2,
    });
  });

  it('describes only the projection it is handed', () => {
    const risky = filterByKinds(drawn, presetKinds('risky'));
    expect(visibleCounts(risky)).toMatchObject({ steps: 1, decisions: 1, risks: 1, riskSpots: 1 });
    expect(visibleCounts(risky).riskSpots).toBe(1);
  });

  it('reports no risk spot for a step the filter removed', () => {
    const failures = filterByKinds(drawn, presetKinds('failures'));
    expect(idsOf(failures)).toEqual(['step-2', 'step-4']);
    expect(visibleCounts(failures).riskSpots).toBe(1);
  });
});

describe('path focus', () => {
  it('maps each pinned focus label onto an existing preset', () => {
    expect([...PATH_FOCUS]).toEqual(['all', 'risk', 'unresolved', 'clean']);
    expect(PATH_FOCUS_PRESET).toEqual({
      all: 'everything',
      risk: 'risky',
      unresolved: 'failures',
      clean: 'clean',
    });
  });

  it('keeps exactly the kinds the named preset keeps', () => {
    for (const focus of PATH_FOCUS) {
      expect([...pathFocusKinds(focus)].sort()).toEqual([...presetKinds(PATH_FOCUS_PRESET[focus])].sort());
    }
  });

  it('filters along the same path as every other surface, so the counts agree', () => {
    for (const focus of PATH_FOCUS) {
      expect(idsOf(pathFocusSequence(drawn, focus))).toEqual(
        idsOf(filterByKinds(drawn, presetKinds(PATH_FOCUS_PRESET[focus]))),
      );
    }
    expect(idsOf(pathFocusSequence(drawn, 'risk'))).toEqual(['step-1']);
    expect(idsOf(pathFocusSequence(drawn, 'unresolved'))).toEqual(['step-2', 'step-4']);
    expect(idsOf(pathFocusSequence(drawn, 'clean'))).toEqual(['step-0', 'step-3']);
    expect(idsOf(pathFocusSequence(drawn, 'all'))).toEqual(idsOf(drawn));
  });
});
