import { describe, expect, it } from 'vitest';
import type { DrawnFork, DrawnSequence, DrawnStep } from '../../src/workflow/model';
import { projectSequence } from '../../src/workflow/views/lanes';

const step = (id: string, over: Partial<DrawnStep> = {}): DrawnStep => ({
  id,
  label: id,
  type: 'step',
  method: id,
  file: 'Services/Store.cs',
  declaringType: 'Sample.Store',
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
    type: 'Sample.Store',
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

describe('the Sequence projection: participants', () => {
  it('opens one lane per declaring type the calls named', () => {
    const drawn = sequence([
      step('step-0', { declaringType: 'Sample.Store' }),
      step('step-1', { declaringType: 'Sample.Window' }),
    ]);

    expect(projectSequence(drawn).lanes.map((lane) => lane.id)).toEqual([
      'lane-Sample.Store',
      'lane-Sample.Window',
    ]);
  });

  it('shows the short name in the lane and the full name for the inspector', () => {
    const [lane] = projectSequence(sequence([step('step-0')])).lanes;

    expect(lane.label).toBe('Store');
    expect(lane.fullLabel).toBe('Sample.Store');
    expect(lane.verified).toBe(true);
  });

  it('falls back to a file-named participant when the call named no type', () => {
    const [lane] = projectSequence(sequence([step('step-0', { declaringType: undefined })])).lanes;

    expect(lane.verified).toBe(false);
    expect(lane.id).toBe('lane-file-Services/Store.cs');
    expect(lane.label).toBe('Store.cs');
  });

  it('orders lanes by first appearance in the walk', () => {
    const drawn = sequence([
      step('step-0', { declaringType: 'B.Type' }),
      step('step-1', { declaringType: 'A.Type' }),
    ]);

    expect(projectSequence(drawn).lanes.map((lane) => lane.fullLabel)).toEqual(['B.Type', 'A.Type']);
  });

  it('shows a type that carries no namespace exactly as it is', () => {
    const [lane] = projectSequence(sequence([step('step-0', { declaringType: 'Store' })])).lanes;

    expect(lane.label).toBe('Store');
  });

  it('names a file that has no folder by its whole name', () => {
    const [lane] = projectSequence(sequence([step('step-0', { declaringType: undefined, file: 'Store.cs' })])).lanes;

    expect(lane.label).toBe('Store.cs');
  });
});

describe('the Sequence projection: messages', () => {
  it('points a message at the lane its callee actually sits in', () => {
    const drawn = sequence([
      step('step-0', { declaringType: 'Sample.Store', calleeStepId: 'step-1' }),
      step('step-1', { declaringType: 'Sample.Window' }),
    ]);

    expect(projectSequence(drawn).messages[0]).toMatchObject({
      stepId: 'step-0',
      from: 'lane-Sample.Store',
      to: 'lane-Sample.Window',
    });
  });

  it('draws no arrow where the walk recorded no callee', () => {
    const drawn = sequence([
      step('step-0', { declaringType: 'Sample.Store' }),
      step('step-1', { declaringType: 'Sample.Window' }),
    ]);

    expect(projectSequence(drawn).messages[0].to).toBeUndefined();
  });

  it('gives an unresolved call no destination lane', () => {
    const drawn = sequence([
      step('step-0', { unresolved: true }),
      step('step-1', { declaringType: 'Sample.Window' }),
    ]);

    const [message] = projectSequence(drawn).messages;

    expect(message.to).toBeUndefined();
    expect(message.unresolved).toBe(true);
  });

  it('gives a boundary call no destination lane', () => {
    const drawn = sequence([step('step-0', { boundary: true }), step('step-1')]);

    expect(projectSequence(drawn).messages[0].to).toBeUndefined();
  });

  it('gives a call whose owner is unknown no arrow, because one end is not a participant', () => {
    const drawn = sequence([
      step('step-0', { declaringType: undefined }),
      step('step-1', { declaringType: 'Sample.Window' }),
    ]);

    expect(projectSequence(drawn).messages[0].to).toBeUndefined();
  });

  it('keeps two same-named calls as separate records in the same lane', () => {
    const drawn = sequence([
      step('step-0', { label: 'Save', method: 'Save', line: 10 }),
      step('step-1', { label: 'Save', method: 'Save', line: 40 }),
    ]);

    const projection = projectSequence(drawn);

    expect(projection.lanes[0].stepIds).toEqual(['step-0', 'step-1']);
    expect(projection.messages).toHaveLength(2);
  });
});

describe('the Sequence projection: fragments', () => {
  it('draws a branch as a labelled fragment of its recorded kind', () => {
    const drawn = sequence(
      [step('step-0'), step('step-1')],
      [fork('fork-0', { kind: 'switch', arms: [{ id: 'arm-0', label: 'case 1', targetStepId: 'step-1', rejoins: true, stepIds: [] }] })],
    );

    expect(projectSequence(drawn).fragments).toEqual([
      { id: 'fragment-fork-0', kind: 'switch', label: 'flag', stepIds: ['step-1'] },
    ]);
  });

  it('draws a repeated step as a repeat fragment, not a branch', () => {
    const drawn = sequence([step('step-0', { repeats: true })]);

    const [fragment] = projectSequence(drawn).fragments;

    expect(fragment.kind).toBe('repeat');
  });
});

describe('projectSequence: the lane basis', () => {
  const sequence: DrawnSequence = {
    id: 'seq',
    entry: { file: 'Services/Store.cs', type: 'Sample.Store', method: 'Run', kind: 'public' } as never,
    steps: [
      step('s1', { declaringType: 'Sample.Store' }),
      step('s2', { declaringType: 'Sample.Billing', file: 'Services/Billing.cs' }),
      step('s3', { declaringType: undefined as never, file: 'Services/Loose.cs' }),
    ],
    forks: [],
    truncated: false,
    riskSpots: [],
  };

  it('groups by declaring type by default, exactly as before', () => {
    const lanes = projectSequence(sequence).lanes;

    expect(lanes.map((lane) => lane.id)).toEqual([
      'lane-Sample.Store',
      'lane-Sample.Billing',
      'lane-file-Services/Loose.cs',
    ]);
  });

  it('groups one lane per file under the file basis', () => {
    const lanes = projectSequence(sequence, { basis: 'file' }).lanes;

    expect(lanes.map((lane) => lane.id)).toEqual([
      'lane-file-Services/Store.cs',
      'lane-file-Services/Billing.cs',
      'lane-file-Services/Loose.cs',
    ]);
    expect(lanes[0].label).toBe('Store.cs');
  });

  it('groups one lane per layer under the layer basis, reading the supplied map', () => {
    const layerOf = new Map([
      ['Sample.Store', 'data'],
      ['Sample.Billing', 'service'],
    ]);

    const lanes = projectSequence(sequence, { basis: 'layer', layerOf }).lanes;

    expect(lanes.map((lane) => lane.id)).toEqual(['lane-layer-data', 'lane-layer-service', 'lane-layer-unstated']);
  });

  it('keeps cross-lane connections under the file and layer bases', () => {
    const linked: DrawnSequence = {
      ...sequence,
      steps: [step('a'), step('b', { declaringType: 'Sample.Billing', file: 'Services/Billing.cs' })],
    };
    linked.steps[0].calleeStepId = 'b';

    const byFile = projectSequence(linked, { basis: 'file' }).messages;
    const byType = projectSequence(linked).messages;

    expect(byFile[0].to).toBe('lane-file-Services/Billing.cs');
    expect(byType[0].to).toBe('lane-Sample.Billing');
  });

  it('leaves an unresolved or boundary call without a destination on every basis', () => {
    const closing: DrawnSequence = {
      ...sequence,
      steps: [step('a', { boundary: true }), step('b', { declaringType: 'Sample.Billing', file: 'Services/Billing.cs' })],
    };
    closing.steps[0].calleeStepId = 'b';

    for (const basis of ['declaring-type', 'file', 'layer'] as const) {
      const message = projectSequence(closing, { basis }).messages[0];
      expect(message.to).toBeUndefined();
    }
  });
});
