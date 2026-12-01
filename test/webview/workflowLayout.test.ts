import { describe, expect, it } from 'vitest';
import type { DrawnForkArm, DrawnSequence, DrawnStep } from '../../src/workflow/model';
import {
  breadthFirstFields,
  gridOrder,
  isLayeredLayout,
  LAYERED_LAYOUTS,
  layeredRankFields,
  orderedArms,
  orderedSequence,
  orderedSteps,
} from '../../src/webview/client/workflowLayout';
import { RANKERS, SEQUENCE_LAYOUTS, type SequenceLayout } from '../../src/webview/client/workflowStyle';

function step(id: string, line: number, file = 'Views/MainPage.xaml.cs'): DrawnStep {
  return {
    id,
    label: id,
    type: 'step',
    method: id,
    file,
    line,
    boundary: false,
    unresolved: false,
    repeats: false,
    callerCount: 1,
    riskIds: [],
  };
}

function arm(id: string, targetStepId: string | null, stepIds: readonly string[] = []): DrawnForkArm {
  return { id, label: id, targetStepId, rejoins: true, stepIds };
}

describe('source line ordering', () => {
  it('sorts the steps of a sequence into ascending source line order', () => {
    const steps = [step('third', 30), step('first', 10), step('second', 20)];

    expect(orderedSteps(steps).map((drawn) => drawn.id)).toEqual(['first', 'second', 'third']);
  });

  it('keeps the source order of an if / else-if / else fork', () => {
    const steps = [step('save', 10), step('notify', 20), step('log', 30)];
    const lines = new Map(steps.map((drawn): [string, number] => [drawn.id, drawn.line]));
    const arms = [
      arm('else', 'log'),
      arm('if', 'save'),
      arm('else-if', 'notify'),
    ];

    const ordered = orderedArms(arms, (id) => lines.get(id));

    expect(ordered.map((candidate) => candidate.id)).toEqual(['if', 'else-if', 'else']);
  });

  it('sorts an arm that lands on no step by the first step it alone reaches', () => {
    const lines = new Map([['late', 40], ['early', 15]]);
    const arms = [
      arm('falls-through', null, ['late']),
      arm('reaches', 'early'),
    ];

    expect(orderedArms(arms, (id) => lines.get(id)).map((candidate) => candidate.id))
      .toEqual(['reaches', 'falls-through']);
  });

  it('leaves the sequence it was handed untouched', () => {
    const steps = [step('second', 20), step('first', 10)];
    const forks = [{ id: 'fork', kind: 'if' as const, guard: 'flag', file: 'A.cs', line: 5, arms: [arm('b', 'second'), arm('a', 'first')] }];
    const sequence: DrawnSequence = {
      id: 'A.cs#A.Run',
      entry: { type: 'A', method: 'Run', file: 'A.cs', line: 1, kind: 'UI event', evidence: 'xaml-handler', label: 'Run' },
      steps,
      forks,
      truncated: false,
      riskSpots: [],
    };

    const ordered = orderedSequence(sequence);

    expect(sequence.steps.map((drawn) => drawn.id)).toEqual(['second', 'first']);
    expect(sequence.forks[0]?.arms.map((drawn) => drawn.id)).toEqual(['b', 'a']);
    expect(ordered.steps.map((drawn) => drawn.id)).toEqual(['first', 'second']);
    expect(ordered.forks[0]?.arms.map((drawn) => drawn.id)).toEqual(['a', 'b']);
  });

  it('draws the same order twice for an unchanged sequence', () => {
    const sequence: DrawnSequence = {
      id: 'A.cs#A.Run',
      entry: { type: 'A', method: 'Run', file: 'A.cs', line: 1, kind: 'UI event', evidence: 'xaml-handler', label: 'Run' },
      steps: [step('c', 30, 'B.cs'), step('a', 10, 'A.cs'), step('b', 20, 'A.cs'), step('a2', 10, 'A.cs')],
      forks: [{
        id: 'fork',
        kind: 'switch',
        guard: 'kind',
        file: 'A.cs',
        line: 5,
        arms: [arm('two', 'c'), arm('one', 'a'), arm('zero', null, ['a2'])],
      }],
      truncated: false,
      riskSpots: [],
    };

    const first = orderedSequence(sequence);
    const second = orderedSequence(sequence);

    expect(second.steps.map((drawn) => drawn.id)).toEqual(first.steps.map((drawn) => drawn.id));
    expect(second.forks.map((fork) => fork.arms.map((candidate) => candidate.id)))
      .toEqual(first.forks.map((fork) => fork.arms.map((candidate) => candidate.id)));
    // Same line and file: the walk's own order still decides, so nothing shuffles between runs.
    expect(first.steps.map((drawn) => drawn.id)).toEqual(['a', 'a2', 'b', 'c']);
  });
});

describe('the ranking strategies', () => {
  it('offers exactly network simplex, tight tree and longest path', () => {
    expect([...RANKERS]).toEqual(['network-simplex', 'tight-tree', 'longest-path']);
  });

  it('carries each strategy into every layered layout', () => {
    for (const layout of LAYERED_LAYOUTS) {
      expect(isLayeredLayout(layout)).toBe(true);
      for (const ranker of RANKERS) {
        expect(layeredRankFields(layout, ranker)).toEqual({ ranker });
      }
    }
  });

  it('leaves a layout that does not rank alone', () => {
    const unlayered = SEQUENCE_LAYOUTS.filter((layout: SequenceLayout) => !isLayeredLayout(layout));
    expect(unlayered).toContain('breadthfirst');

    for (const layout of unlayered) {
      expect(layeredRankFields(layout, 'tight-tree')).toEqual({});
    }
  });
});

describe('the breadth-first layout', () => {
  it('follows edge direction and asks for nothing else', () => {
    const fields = breadthFirstFields();

    expect(fields.name).toBe('breadthfirst');
    expect(fields.directed).toBe(true);
    expect(Object.keys(fields).sort()).toEqual(['directed', 'name']);
  });
});

describe('the grid ordering', () => {
  const links = new Map<string, string[]>([
    ['a', ['b']],
    ['b', ['a', 'c']],
    ['c', ['b']],
  ]);

  it('places steps that call one another in adjacent cells', () => {
    const order = gridOrder(['c', 'a', 'b'], (id) => links.get(id) ?? []);
    const at = (id: string): number => order.indexOf(id);

    expect(at('b')).toBe(at('a') + 1);
    expect(at('c')).toBe(at('b') + 1);
  });

  it('keeps every id, once each, and keeps two separate chains together', () => {
    const pairs = new Map<string, string[]>([
      ['x1', ['x2']],
      ['x2', ['x1']],
      ['y1', ['y2']],
      ['y2', ['y1']],
    ]);
    const ids = ['y2', 'x1', 'y1', 'x2'];

    const order = gridOrder(ids, (id) => pairs.get(id) ?? []);

    expect([...order].sort()).toEqual([...ids].sort());
    expect(Math.abs(order.indexOf('x1') - order.indexOf('x2'))).toBe(1);
    expect(Math.abs(order.indexOf('y1') - order.indexOf('y2'))).toBe(1);
  });

  it('returns an empty order for an empty canvas', () => {
    expect(gridOrder([], () => [])).toEqual([]);
  });
});
