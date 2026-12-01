import { describe, expect, it } from 'vitest';
import type { DrawnFork, DrawnSequence, DrawnStep } from '../../src/workflow/model';
import { decisionOf, projectDecisions, segmentSteps } from '../../src/workflow/views/paths';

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

describe('the Decisions projection: decisions as the structure', () => {
  it('maps every visible decision to exactly one recorded fork', () => {
    const drawn = sequence(
      [step('step-0'), step('step-1'), step('step-2')],
      [fork('fork-0', { arms: [{ id: 'arm-0', label: 'flag', targetStepId: 'step-1', rejoins: true, stepIds: [] }] })],
    );

    const decisions = projectDecisions(drawn).filter((node) => node.kind === 'decision');

    expect(decisions).toHaveLength(1);
    expect(decisionOf(drawn, decisions[0])?.id).toBe('fork-0');
  });

  it('places the decision before the stretch it opens', () => {
    const drawn = sequence(
      [step('step-0'), step('step-1'), step('step-2')],
      [fork('fork-0', { arms: [{ id: 'arm-0', label: 'flag', targetStepId: 'step-1', rejoins: true, stepIds: [] }] })],
    );

    expect(projectDecisions(drawn).map((node) => node.kind)).toEqual(['segment', 'decision', 'segment']);
  });

  it('keeps every original step id inside the segments, in order', () => {
    const drawn = sequence(
      [step('step-0'), step('step-1'), step('step-2')],
      [fork('fork-0', { arms: [{ id: 'arm-0', label: 'flag', targetStepId: 'step-1', rejoins: true, stepIds: [] }] })],
    );

    const ids = projectDecisions(drawn).flatMap((node) => node.stepIds);

    expect(ids).toEqual(['step-0', 'step-1', 'step-2']);
  });
});

describe('the Decisions projection: only what the model recorded', () => {
  const drawn = sequence(
    [step('step-0'), step('step-1')],
    [fork('fork-0', {
      kind: 'try',
      arms: [
        { id: 'arm-0', label: 'catch (IOException)', targetStepId: 'step-1', rejoins: true, stepIds: [] },
        { id: 'arm-1', label: 'catch (Exception)', targetStepId: null, rejoins: false, stepIds: [] },
      ],
    })],
  );

  it('states each arm with the label and target it was given', () => {
    const decision = projectDecisions(drawn).find((node) => node.kind === 'decision');

    expect(decision?.arms).toEqual([
      { id: 'arm-0', label: 'catch (IOException)', targetId: 'step-1', rejoins: true, terminal: false },
      { id: 'arm-1', label: 'catch (Exception)', targetId: null, rejoins: false, terminal: true },
    ]);
  });

  it('reports a rejoin only where the arm rejoins', () => {
    const decision = projectDecisions(drawn).find((node) => node.kind === 'decision');

    expect(decision?.arms.filter((arm) => arm.rejoins).map((arm) => arm.id)).toEqual(['arm-0']);
  });

  it('carries the recorded fork kind so an exception path reads as one', () => {
    const decision = projectDecisions(drawn).find((node) => node.kind === 'decision');

    expect(decisionOf(drawn, decision!)?.kind).toBe('try');
  });

  it('draws a loop as a repeat and never as a decision', () => {
    const looped = sequence([step('step-0'), step('step-1', { repeats: true })]);

    const nodes = projectDecisions(looped);

    expect(nodes.every((node) => node.kind === 'segment')).toBe(true);
  });

  it('leaves a handler’s own decision out of the body structure', () => {
    const drawn = sequence(
      [step('step-0', { type: 'on' })],
      [fork('fork-0', { parentStepId: 'step-0', arms: [{ id: 'arm-0', label: 'flag', targetStepId: null, rejoins: false, stepIds: [] }] })],
    );

    const nodes = projectDecisions(drawn);

    expect(nodes.some((node) => node.id === 'path-fork-0')).toBe(false);
  });

  it('still states a decision whose arms drew nothing', () => {
    const drawn = sequence(
      [step('step-0')],
      [fork('fork-0', { arms: [{ id: 'arm-0', label: 'flag', targetStepId: null, rejoins: false, stepIds: [] }] })],
    );

    const decisions = projectDecisions(drawn).filter((node) => node.kind === 'decision');

    expect(decisions.map((node) => node.id)).toEqual(['path-fork-0']);
  });
});

describe('the Decisions projection: segments expand to their exact steps', () => {
  it('returns the segment’s steps in their original order', () => {
    const drawn = sequence([step('step-0'), step('step-1'), step('step-2')]);

    const [segment] = projectDecisions(drawn);

    expect(segmentSteps(drawn, segment).map((entry) => entry.id)).toEqual(['step-0', 'step-1', 'step-2']);
  });
});
