import { describe, expect, it } from 'vitest';
import type { DrawnFork, DrawnSequence, DrawnStep, RiskSpot } from '../../src/workflow/model';
import { collapseFlow, flowGroups, MIN_OWNERSHIP_RUN, projectFlow } from '../../src/workflow/views/flow';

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

const spot = (stepId: string): RiskSpot => ({
  ruleId: 'workflow.catch-all',
  stepId,
  file: 'Services/Store.cs',
  line: 11,
  detail: 'Catches everything.',
});

const sequence = (
  steps: DrawnStep[],
  forks: DrawnFork[] = [],
  riskSpots: RiskSpot[] = [],
): DrawnSequence => ({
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
  riskSpots,
});

describe('the Flow projection: what may become a card', () => {
  it('groups a run of four consecutive steps that share a file and a declaring type', () => {
    const drawn = sequence([
      step('entry', { declaringType: 'Store' }),
      step('step-1'),
      step('step-2'),
      step('step-3'),
      step('step-4'),
    ]);

    const groups = flowGroups(drawn);

    expect(groups).toHaveLength(1);
    expect(groups[0].reason).toBe('ownership');
    expect(groups[0].stepIds).toEqual(['step-1', 'step-2', 'step-3', 'step-4']);
    expect(groups[0].id).toBe('group-step-1');
  });

  it(`leaves a run shorter than ${MIN_OWNERSHIP_RUN} alone`, () => {
    const drawn = sequence([step('entry'), step('step-1'), step('step-2'), step('step-3')]);

    expect(flowGroups(drawn)).toEqual([]);
  });

  it('never collapses the entry step', () => {
    const drawn = sequence([step('entry'), step('step-1'), step('step-2'), step('step-3'), step('step-4')]);

    const [group] = flowGroups(drawn);

    expect(group.stepIds).not.toContain('entry');
  });

  it('keeps a handler step out of an ownership run, so its own card survives', () => {
    const child = step('step-2-step-0');
    const drawn = sequence([
      step('entry'),
      step('step-1'),
      step('step-2', { type: 'on', children: [child] }),
      step('step-3'),
      step('step-4'),
      step('step-5'),
    ]);

    const groups = flowGroups(drawn);

    expect(groups.some((group) => group.reason === 'handler')).toBe(true);
    expect(groups.some((group) => group.stepIds.includes('step-2'))).toBe(false);
    expect(new Set(groups.map((group) => group.id)).size).toBe(groups.length);
  });

  it('ends a run where a branch arm begins', () => {
    const drawn = sequence(
      [step('entry'), step('step-1'), step('step-2'), step('step-3'), step('step-4')],
      [fork('fork-0', { arms: [{ id: 'arm-0', label: 'flag', targetStepId: 'step-3', rejoins: true, stepIds: [] }] })],
    );

    const groups = flowGroups(drawn);

    expect(groups).toEqual([]);
  });

  it('groups an on step’s handler body under reason handler', () => {
    const child = step('step-0-step-0', { declaringType: 'Store' });
    const drawn = sequence(
      [step('step-0', { type: 'on', method: 'OnLoaded', children: [child] })],
      [fork('fork-0', { parentStepId: 'step-0' })],
    );

    const [group] = flowGroups(drawn);

    expect(group.reason).toBe('handler');
    expect(group.stepIds).toEqual(['step-0-step-0']);
    expect(group.forkIds).toEqual(['fork-0']);
    expect(group.label).toBe('OnLoaded handler');
  });

  it('marks an on step the walk cut as a repeat as reason repeat', () => {
    const child = step('step-0-step-0');
    const drawn = sequence([step('step-0', { type: 'on', repeats: true, children: [child] })]);

    expect(flowGroups(drawn)[0].reason).toBe('repeat');
  });

  it('counts only its own members on a card', () => {
    const drawn = sequence(
      [step('entry'), step('step-1'), step('step-2', { riskIds: ['workflow.catch-all'] }), step('step-3'), step('step-4')],
      [],
      [spot('step-2'), spot('step-9')],
    );

    const [group] = flowGroups(drawn);

    expect(group.stepCount).toBe(4);
    expect(group.fileCount).toBe(1);
    expect(group.decisionCount).toBe(0);
    expect(group.riskCount).toBe(1);
  });
});

describe('the Flow projection: opening and closing a card', () => {
  const drawn = sequence(
    [step('entry'), step('step-1'), step('step-2', { riskIds: ['workflow.catch-all'] }), step('step-3'), step('step-4')],
    [],
    [spot('step-2')],
  );
  it('replaces the members with one entry while the card is closed', () => {
    const projection = projectFlow(drawn, new Set(['group-step-1']));

    expect(projection.entries.map((entry) => (entry.kind === 'group' ? entry.group.id : entry.step.id)))
      .toEqual(['entry', 'group-step-1']);
    expect([...projection.hiddenStepIds]).toEqual(['step-1', 'step-2', 'step-3', 'step-4']);
  });

  it('restores every original step in its original order when the card opens', () => {
    const projection = projectFlow(drawn, new Set());

    expect(projection.entries.map((entry) => (entry.kind === 'step' ? entry.step.id : 'group')))
      .toEqual(['entry', 'step-1', 'step-2', 'step-3', 'step-4']);
    expect(projection.hiddenStepIds.size).toBe(0);
  });

  it('leaves no member out and duplicates none across both readings', () => {
    const closed = projectFlow(drawn, new Set(['group-step-1']));
    const open = projectFlow(drawn, new Set());

    const shownClosed = closed.entries.flatMap((entry) => (entry.kind === 'step' ? [entry.step.id] : entry.group.stepIds));
    expect(shownClosed).toEqual(open.entries.map((entry) => (entry.kind === 'step' ? entry.step.id : 'group')));
    expect(new Set(shownClosed).size).toBe(shownClosed.length);
  });

  it('counts what the reader can see, not what the card hides', () => {
    const projection = projectFlow(drawn, new Set(['group-step-1']));

    expect(projection.counts.steps).toBe(drawn.steps.length);
    expect(projection.counts.risks).toBe(1);
  });
});

describe('the Flow projection: what the canvas is given', () => {
  it('hands the map back untouched when nothing is closed', () => {
    const drawn = sequence([step('entry'), step('step-1')]);

    expect(collapseFlow(drawn, projectFlow(drawn, new Set()))).toBe(drawn);
  });

  it('drops the members of a closed card and keeps every other record', () => {
    const drawn = sequence([step('entry'), step('step-1'), step('step-2'), step('step-3'), step('step-4')]);

    const collapsed = collapseFlow(drawn, projectFlow(drawn, new Set(['group-step-1'])));

    expect(collapsed.steps.map((entry) => entry.id)).toEqual(['entry']);
  });

  it('clears a target an arm can no longer show, keeping its label', () => {
    const drawn = sequence(
      [step('entry'), step('step-1'), step('step-2'), step('step-3'), step('step-4')],
      [fork('fork-0', { arms: [{ id: 'arm-0', label: 'flag', targetStepId: 'step-2', rejoins: true, stepIds: [] }] })],
    );

    const collapsed = collapseFlow(drawn, {
      ...projectFlow(drawn, new Set()),
      hiddenStepIds: new Set(['step-2']),
    });

    expect(collapsed.forks[0].arms[0]).toMatchObject({ label: 'flag', targetStepId: null, rejoins: true, stepIds: [] });
  });

  it('leaves a handler step’s children on the record, because the canvas gates them by the open set', () => {
    const child = step('step-0-step-0');
    const drawn = sequence([step('step-0', { type: 'on', children: [child] })]);

    const collapsed = collapseFlow(drawn, projectFlow(drawn, new Set(['group-step-0'])));

    expect(collapsed.steps[0].children?.map((entry) => entry.id)).toEqual(['step-0-step-0']);
  });
});
