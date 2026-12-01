import { describe, expect, it } from 'vitest';
import { decisionRows, riskOnly, visibleSequence } from '../../src/workflow/decisions';
import type { DrawnFork, DrawnSequence, DrawnStep } from '../../src/workflow/model';

const step = (id: string, label: string, riskIds: string[] = []): DrawnStep => ({
  id,
  label,
  type: 'step',
  method: label,
  file: 'src/A.cs',
  line: 10,
  boundary: false,
  unresolved: false,
  repeats: false,
  callerCount: 1,
  riskIds,
});

const fork = (id: string, guard: string, targets: (string | null)[]): DrawnFork => ({
  id,
  kind: 'if',
  guard,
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

const sequence = (steps: DrawnStep[], forks: DrawnFork[]): DrawnSequence => ({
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
  steps,
  forks,
  truncated: false,
  riskSpots: [],
});

describe('decisionRows', () => {
  it('lists every decision point with its file, line, guard and what each arm leads to', () => {
    const drawn = sequence(
      [step('step-0', 'Save'), step('step-1', 'Cancel')],
      [fork('fork-0', 'flag', ['step-0', 'step-1'])],
    );

    const rows = decisionRows(drawn);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ forkId: 'fork-0', file: 'src/A.cs', line: 20, guard: 'flag' });
    expect(rows[0].arms.map((arm) => arm.leadsTo)).toEqual(['Save', 'Cancel']);
    expect(rows[0].arms.map((arm) => arm.leadsToStep)).toEqual(['step-0', 'step-1']);
  });

  it('says an arm leads nowhere when it ends without a step', () => {
    const rows = decisionRows(sequence([step('step-0', 'Save')], [fork('fork-0', 'flag', [null])]));
    expect(rows[0].arms[0].leadsTo).toBeNull();
  });

  it('returns an empty list for a sequence with no decision points', () => {
    expect(decisionRows(sequence([step('step-0', 'Save')], []))).toEqual([]);
  });
});

describe('riskOnly', () => {
  it('keeps only steps carrying a risk spot and the forks that still reach one', () => {
    const drawn = sequence(
      [step('step-0', 'Safe'), step('step-1', 'Risky', ['workflow.catch-all']), step('step-2', 'Other')],
      [fork('fork-0', 'flag', ['step-0', 'step-1']), fork('fork-1', 'other', ['step-2', null])],
    );

    const filtered = riskOnly(drawn);

    expect(filtered.steps.map((entry) => entry.id)).toEqual(['step-1']);
    expect(filtered.forks.map((entry) => entry.id)).toEqual(['fork-0']);
    expect(filtered.forks[0].arms.map((arm) => arm.targetStepId)).toEqual([null, 'step-1']);
  });

  it('leaves the sequence alone when every step is healthy', () => {
    const drawn = sequence([step('step-0', 'Safe')], []);
    expect(riskOnly(drawn).steps).toHaveLength(0);
  });
});

describe('visibleSequence', () => {
  it('returns the same sequence when the filter is off and the projection when it is on', () => {
    const drawn = sequence([step('step-0', 'Risky', ['workflow.placeholder'])], []);
    expect(visibleSequence(drawn, false)).toBe(drawn);
    expect(visibleSequence(drawn, true).steps).toHaveLength(1);
  });
});
