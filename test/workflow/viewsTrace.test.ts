import { describe, expect, it } from 'vitest';
import type { DrawnFork, DrawnSequence, DrawnStep } from '../../src/workflow/model';
import { projectTrace } from '../../src/workflow/views/trace';

const step = (id: string, over: Partial<DrawnStep> = {}): DrawnStep => ({
  id,
  label: id,
  type: 'step',
  method: id,
  file: 'Services/Store.cs',
  declaringType: 'Store',
  line: 10,
  boundary: false,
  unresolved: false,
  repeats: false,
  callerCount: 1,
  riskIds: [],
  ...over,
});

const fork = (id: string, over: Partial<DrawnFork> = {}): DrawnFork => ({
  id,
  kind: 'if',
  guard: 'flag',
  file: 'Services/Store.cs',
  line: 20,
  arms: [],
  ...over,
});

const sequence = (steps: DrawnStep[], forks: DrawnFork[] = []): DrawnSequence => ({
  id: 'seq',
  entry: {
    type: 'Store',
    method: 'Run',
    file: 'Services/Store.cs',
    line: 5,
    kind: 'UI event',
    evidence: 'xaml-handler',
    label: 'Run',
  },
  steps,
  forks,
  truncated: false,
  riskSpots: [],
});

describe('the Trace projection: order and numbering', () => {
  it('reproduces the walk order exactly', () => {
    const drawn = sequence([step('step-0'), step('step-1'), step('step-2')]);

    expect(projectTrace(drawn).rows.map((row) => row.recordId)).toEqual(['step-0', 'step-1', 'step-2']);
  });

  it('numbers rows from one in the order they are drawn', () => {
    const drawn = sequence([step('step-0'), step('step-1')]);

    expect(projectTrace(drawn).rows.map((row) => row.index)).toEqual([1, 2]);
  });

  it('puts a decision above the step that opens its first arm, sharing that step’s number', () => {
    const drawn = sequence(
      [step('step-0'), step('step-1')],
      [fork('fork-0', { arms: [{ id: 'arm-0', label: 'flag', targetStepId: 'step-1', rejoins: true, stepIds: [] }] })],
    );

    const rows = projectTrace(drawn).rows;

    expect(rows.map((row) => row.recordId)).toEqual(['step-0', 'fork-0', 'step-1']);
    expect(rows[1].index).toBe(rows[2].index);
  });

  it('does not renumber the steps after a decision is added', () => {
    const withFork = sequence(
      [step('step-0'), step('step-1'), step('step-2')],
      [fork('fork-0', { arms: [{ id: 'arm-0', label: 'flag', targetStepId: 'step-1', rejoins: true, stepIds: [] }] })],
    );

    const rows = projectTrace(withFork).rows.filter((row) => row.kind !== 'fork');

    expect(rows.map((row) => row.index)).toEqual([1, 2, 3]);
  });

  it('lists the ids a navigation action can land on, in row order', () => {
    const drawn = sequence(
      [step('step-0'), step('step-1')],
      [fork('fork-0', { arms: [{ id: 'arm-0', label: 'flag', targetStepId: 'step-1', rejoins: true, stepIds: [] }] })],
    );

    expect(projectTrace(drawn).ids).toEqual(['step-0', 'fork-0', 'step-1']);
  });
});

describe('the Trace projection: handler steps', () => {
  const child = step('step-0-step-0');
  const drawn = sequence(
    [step('step-0', { type: 'on', method: 'OnLoaded', children: [child] })],
    [fork('fork-0', { parentStepId: 'step-0', arms: [{ id: 'arm-0', label: 'if ready', targetStepId: null, rejoins: false, stepIds: [] }] })],
  );

  it('draws handler children beneath their step at depth one', () => {
    const rows = projectTrace(drawn).rows;

    expect(rows.map((row) => [row.recordId, row.depth])).toEqual([
      ['step-0', 0],
      ['fork-0', 1],
      ['step-0-step-0', 1],
    ]);
  });

  it('marks the handler step so a reader knows it can be opened', () => {
    const rows = projectTrace(drawn).rows;

    expect(rows.find((row) => row.recordId === 'step-0')?.badges).toContain('handler');
  });

  it('leaves a handler with no steps as a visible row with no children', () => {
    const alone = projectTrace(sequence([step('step-0', { type: 'on' })])).rows;

    expect(alone).toHaveLength(1);
    expect(alone[0].badges).not.toContain('handler');
  });
});

describe('the Trace projection: the state a row reports', () => {
  it('carries only the badges the record actually has', () => {
    const drawn = sequence([
      step('plain'),
      step('risky', { riskIds: ['workflow.catch-all'] }),
      step('leaves', { boundary: true }),
      step('unknown', { unresolved: true }),
      step('again', { repeats: true }),
    ]);

    const badges = Object.fromEntries(projectTrace(drawn).rows.map((row) => [row.recordId, row.badges]));

    expect(badges.plain).toEqual([]);
    expect(badges.risky).toEqual(['risk']);
    expect(badges.leaves).toEqual(['boundary']);
    expect(badges.unknown).toEqual(['unresolved']);
    expect(badges.again).toEqual(['repeat']);
  });

  it('states a decision no arm opened once, at the end, instead of dropping it', () => {
    const drawn = sequence(
      [step('step-0')],
      [fork('fork-0', { arms: [{ id: 'arm-0', label: 'flag', targetStepId: null, rejoins: false, stepIds: [] }] })],
    );

    expect(projectTrace(drawn).rows.map((row) => row.recordId)).toEqual(['step-0', 'fork-0']);
  });

  it('states a decision once, not once per arm', () => {
    const drawn = sequence(
      [step('step-0'), step('step-1'), step('step-2')],
      [fork('fork-0', {
        arms: [
          { id: 'arm-0', label: 'flag', targetStepId: 'step-1', rejoins: true, stepIds: [] },
          { id: 'arm-1', label: 'else', targetStepId: 'step-2', rejoins: true, stepIds: [] },
        ],
      })],
    );

    const ids = projectTrace(drawn).rows.map((row) => row.recordId);

    expect(ids.filter((id) => id === 'fork-0')).toHaveLength(1);
  });

  it('states every decision a handler owns, not only the first', () => {
    const child = step('step-0-step-0');
    const drawn = sequence(
      [step('step-0', { type: 'on', children: [child] })],
      [
        fork('fork-0', { parentStepId: 'step-0', guard: 'first' }),
        fork('fork-1', { parentStepId: 'step-0', guard: 'second' }),
      ],
    );

    const ids = projectTrace(drawn, new Set(['step-0'])).rows.map((row) => row.recordId);

    expect(ids).toEqual(['step-0', 'fork-0', 'fork-1', 'step-0-step-0']);
  });
});
