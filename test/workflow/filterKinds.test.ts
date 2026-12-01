import { describe, expect, it } from 'vitest';
import {
  allKinds,
  filterByKinds,
  KIND_PRESETS,
  kindsOf,
  presetKinds,
  riskOnly,
  STEP_KINDS,
} from '../../src/workflow/decisions';
import type { DrawnSequence, DrawnStep } from '../../src/workflow/model';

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

const fork = {
  id: 'fork-0',
  kind: 'if' as const,
  guard: 'flag',
  file: 'src/A.cs',
  line: 20,
  arms: [
    { id: 'arm-0', label: 'flag', targetStepId: 'plain', rejoins: true, stepIds: [] },
    { id: 'arm-1', label: 'else', targetStepId: 'risky', rejoins: true, stepIds: [] },
  ],
};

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
    step('plain'),
    step('risky', { riskIds: ['workflow.placeholder'] }),
    step('edge', { boundary: true }),
    step('unknown', { unresolved: true }),
    step('loop', { repeats: true }),
  ],
  forks: [fork],
  truncated: false,
  riskSpots: [],
};

const idsOf = (sequence: DrawnSequence): string[] => sequence.steps.map((entry) => entry.id);

describe('kindsOf', () => {
  it('names the plain step plainly and every mark a step carries', () => {
    expect(kindsOf(step('a'))).toEqual(['plain']);
    expect(kindsOf(step('b', { boundary: true }))).toEqual(['boundary']);
    expect(kindsOf(step('c', { riskIds: ['r'] }))).toEqual(['risk']);
  });

  it('reports every mark a step carries, not just the first', () => {
    expect(kindsOf(step('d', { boundary: true, riskIds: ['r'] }))).toEqual(['boundary', 'risk']);
  });
});

describe('presetKinds', () => {
  it('covers every kind for Everything and the documented subset for the rest', () => {
    expect([...presetKinds('everything')].sort()).toEqual([...STEP_KINDS].sort());
    expect([...presetKinds('risky')]).toEqual(['risk']);
    expect([...presetKinds('failures')].sort()).toEqual(['boundary', 'unresolved']);
    expect([...presetKinds('clean')]).toEqual(['plain']);
  });

  it('offers four presets, each distinct', () => {
    expect(KIND_PRESETS).toHaveLength(4);
    const signatures = KIND_PRESETS.map((preset) => [...presetKinds(preset)].sort().join(','));
    expect(new Set(signatures).size).toBe(4);
  });
});

describe('filterByKinds', () => {
  it('changes nothing when every kind is enabled', () => {
    const shown = filterByKinds(drawn, allKinds());
    expect(idsOf(shown)).toEqual(idsOf(drawn));
    expect(shown.forks).toHaveLength(1);
  });

  it('keeps a step carrying any enabled kind', () => {
    expect(idsOf(filterByKinds(drawn, new Set(['risk'])))).toEqual(['risky']);
    expect(idsOf(filterByKinds(drawn, new Set(['boundary', 'unresolved'])))).toEqual(['edge', 'unknown']);
    expect(idsOf(filterByKinds(drawn, new Set(['plain'])))).toEqual(['plain']);
  });

  it('matches riskOnly exactly, which is what makes the Risky only preset honest', () => {
    const filtered = filterByKinds(drawn, presetKinds('risky'));
    const legacy = riskOnly(drawn);
    expect(idsOf(filtered)).toEqual(idsOf(legacy));
    expect(filtered.forks).toEqual(legacy.forks);
  });

  it('drops a fork whose arms no longer reach a drawn step', () => {
    // Only repeats survive, and the fork's arms point at steps that were filtered out.
    const shown = filterByKinds(drawn, new Set(['repeat']));
    expect(idsOf(shown)).toEqual(['loop']);
    expect(shown.forks).toEqual([]);
  });

  it('drops a fork that belongs to a handler step which is no longer drawn', () => {
    const withHandlerFork: DrawnSequence = {
      ...drawn,
      steps: [step('on', { type: 'on' })],
      forks: [{ ...fork, parentStepId: 'on' }],
    };
    expect(filterByKinds(withHandlerFork, new Set(['risk'])).forks).toEqual([]);
  });

  it('draws nothing when no kind is enabled', () => {
    const shown = filterByKinds(drawn, new Set());
    expect(shown.steps).toEqual([]);
    expect(shown.forks).toEqual([]);
  });

  it('leaves the original sequence untouched', () => {
    filterByKinds(drawn, new Set(['risk']));
    expect(drawn.steps).toHaveLength(5);
  });
});
