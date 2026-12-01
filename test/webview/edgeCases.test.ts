import { describe, expect, it } from 'vitest';
import { armBadgeText, foldedStepIds } from '../../src/webview/client/armFold';
import { createHistory, travelTarget } from '../../src/webview/client/graphNav';
import { riskSpinePositions } from '../../src/webview/client/riskSpine';
import { gridOrder, layeredRankFields, orderedArms, orderedSequence } from '../../src/webview/client/workflowLayout';
import { applyExemptions } from '../../src/graph/exemptions';
import { quickFixFor } from '../../src/graph/quickFix';
import { computeVisible, findPath } from '../../src/webview/client/view';
import { graphEdge, graphModel, graphNode, finding } from '../support/model';
import type { DrawnForkArm, DrawnSequence, DrawnStep } from '../../src/workflow/model';

const arm = (id: string, stepIds: string[]): DrawnForkArm => ({
  id,
  label: id,
  targetStepId: stepIds[0] ?? null,
  rejoins: true,
  stepIds,
});

const step = (id: string, line: number, over: Partial<DrawnStep> = {}): DrawnStep => ({
  id,
  label: id,
  type: 'step',
  method: id,
  file: 'A.cs',
  line,
  boundary: false,
  unresolved: false,
  repeats: false,
  callerCount: 1,
  riskIds: [],
  ...over,
});

describe('the edge of each navigation helper', () => {
  it('steps past the last sibling and back before the first', () => {
    const edges = [graphEdge({ source: 'A', target: 'B' }), graphEdge({ source: 'A', target: 'C' })];
    expect(travelTarget('right', 'C', edges)).toBeDefined();
    expect(travelTarget('left', 'B', edges)).toBeDefined();
  });

  it('folds two arms at once and unhides both', () => {
    const forks = [{
      id: 'fork-0',
      kind: 'if' as const,
      guard: 'g',
      file: 'A.cs',
      line: 1,
      arms: [arm('arm-0', ['s1']), arm('arm-1', ['s2'])],
    }];

    expect(foldedStepIds(forks, new Set(['arm-0', 'arm-1'])).size).toBe(2);
    expect(foldedStepIds(forks, new Set()).size).toBe(0);
  });

  it('gives a second clean branch its own column', () => {
    const positions = riskSpinePositions([
      { id: 'r', branch: 'a', risky: true },
      { id: 'c1', branch: 'b', risky: false },
      { id: 'c2', branch: 'c', risky: false },
    ]);

    expect(positions.get('c1')?.x).not.toBe(positions.get('c2')?.x);
  });

  it('drops the oldest view once the limit is reached', () => {
    const history = createHistory(2);
    const at = (focus: string) => ({ scope: null, scopeExact: false, scopeLabel: null, focus, focusDepth: 1, module: 'all', unpacked: [], pan: { x: 0, y: 0 }, zoom: 1 });
    history.record(at('A'));
    history.record(at('B'));
    history.record(at('C'));

    expect(history.canBack()).toBe(true);
    expect(history.current()?.focus).toBe('C');
    expect(history.back()?.focus).toBe('B');
    expect(history.back()).toBeUndefined();
  });
});

describe('the edge of the layout helpers', () => {
  it('ranks only the layouts that rank', () => {
    expect(layeredRankFields('layered-tb', 'tight-tree')).toEqual({ ranker: 'tight-tree' });
    expect(layeredRankFields('grid', 'tight-tree')).toEqual({});
  });

  it('orders arms that share a line by the order they were drawn', () => {
    const arms = [arm('arm-0', ['s1']), arm('arm-1', ['s2'])];
    const ordered = orderedArms(arms, () => 10);

    expect(ordered.map((entry) => entry.id)).toEqual(['arm-0', 'arm-1']);
  });

  it('orders an arm that lands on nothing by the first step it owns', () => {
    const arms: DrawnForkArm[] = [
      { id: 'arm-0', label: 'later', targetStepId: null, rejoins: true, stepIds: ['s2'] },
      { id: 'arm-1', label: 'earlier', targetStepId: null, rejoins: true, stepIds: ['s1'] },
    ];
    const ordered = orderedArms(arms, (id) => (id === 's1' ? 4 : 40));

    expect(ordered.map((entry) => entry.id)).toEqual(['arm-1', 'arm-0']);
  });

  it('returns a new sequence with sorted steps and untouched extras', () => {
    const sequence: DrawnSequence = {
      id: 's',
      entry: { type: 'T', method: 'M', file: 'A.cs', line: 1, kind: 'k', evidence: 'e', label: 'M' } as never,
      steps: [step('b', 20), step('a', 10)],
      forks: [],
      truncated: false,
      riskSpots: [],
    };

    const ordered = orderedSequence(sequence);

    expect(ordered.steps.map((entry) => entry.id)).toEqual(['a', 'b']);
    expect(sequence.steps.map((entry) => entry.id)).toEqual(['b', 'a']);
    expect(ordered.id).toBe('s');
  });

  it('walks a grid order from the given neighbours', () => {
    expect(gridOrder(['a', 'b'], (id) => (id === 'a' ? ['b'] : ['a']))).toHaveLength(2);
  });
});

describe('the edge of the exemptions store', () => {
  it('prefers the line-specific exception when both cover a finding', () => {
    const target = finding({ kind: 'cycle', title: 'c', location: { file: 'A.cs', line: 4 } });
    const { findings } = applyExemptions([target], [
      { rule: 'cycle', file: 'A.cs', reason: 'file-wide' },
      { rule: 'cycle', file: 'A.cs', line: 4, reason: 'this line' },
    ]);

    expect(findings[0].suppressionReason).toBe('this line');
  });

  it('marks nothing when the exception names another rule', () => {
    const target = finding({ kind: 'cycle', title: 'c', location: { file: 'A.cs', line: 4 } });
    const { findings, unused } = applyExemptions([target], [
      { rule: 'dead-binding', file: 'A.cs', reason: 'nope' },
    ]);

    expect(findings[0].suppressed).toBeUndefined();
    expect(unused).toHaveLength(1);
  });
});

describe('the edge of the quick fix and the path search', () => {
  it('declines a colour the line no longer carries', () => {
    const fix = quickFixFor({
      id: 'x', rule: 'xaml.themeresource-colours', category: 'xaml', severity: 'low',
      title: 't', detail: '`#0F6CBD` is a literal colour.', file: 'A.xaml', line: 1,
    }, '<X Foreground="#fff" />');

    expect(fix).toBeUndefined();
  });

  it('finds the shorter of two routes', () => {
    const model = graphModel({
      nodes: ['A', 'B', 'C'].map((id) => graphNode({ id })),
      edges: [
        graphEdge({ source: 'A', target: 'B' }),
        graphEdge({ source: 'B', target: 'C' }),
        graphEdge({ source: 'A', target: 'C' }),
      ],
    });

    expect(findPath(model, 'A', 'C')).toEqual(['A', 'C']);
  });

  it('reports nothing from a node with no onward edge', () => {
    const model = graphModel({
      nodes: ['A', 'B'].map((id) => graphNode({ id })),
      edges: [graphEdge({ source: 'A', target: 'B' })],
    });

    expect(findPath(model, 'B', 'A')).toBeUndefined();
  });

  it('counts an arm with no exclusive steps as hiding nothing', () => {
    expect(armBadgeText(arm('arm-0', []))).toBe('');
    expect(armBadgeText(arm('arm-1', ['s1', 's2']))).toBe('+2 steps');
  });
});

describe('empty inputs stay quiet', () => {
  it('marks nothing and reports nothing when the exception list is empty', () => {
    const { findings, unused } = applyExemptions([finding({ kind: 'cycle', title: 'c' })], []);
    expect(findings).toHaveLength(1);
    expect(unused).toEqual([]);
  });

  it('orders an empty arm list without failing', () => {
    expect(orderedArms([], () => undefined)).toEqual([]);
  });

  it('places nothing when the sequence has no element', () => {
    expect(riskSpinePositions([]).size).toBe(0);
  });

  it('folds nothing when no fork has arms', () => {
    expect(foldedStepIds([], new Set(['arm-0'])).size).toBe(0);
  });

  it('walks nowhere when there are no edges at all', () => {
    expect(travelTarget('right', 'A', [])).toBeUndefined();
  });
});

describe('computeVisible: the changed and convention filters', () => {
  const model = graphModel({
    nodes: [
      graphNode({ id: 'N.A', location: { file: 'A.cs', line: 1 } }),
      graphNode({ id: 'N.B', location: { file: 'B.cs', line: 2 } }),
    ],
    conventionViolations: [
      { id: 'v1', rule: 'naming.async-suffix', category: 'naming', severity: 'low', title: 't', detail: 'd', file: 'A.cs', line: 1 },
      { id: 'v2', rule: 'layout.file-scoped-namespace', category: 'layout', severity: 'low', title: 't', detail: 'd', file: 'B.cs', line: 2, nodeId: 'N.B' },
    ] as never,
  });

  const base = {
    layers: ['model'] as never,
    edgeKinds: [] as never,
    module: 'all',
    search: '',
    focus: null,
    focusDepth: 1,
    hideOrphans: false,
    onlyProblems: false,
  };

  it('keeps the node a convention violation points at when only problems are shown', () => {
    const visible = computeVisible(model, { ...base, onlyProblems: true });

    expect([...visible.nodeIds]).toEqual(['N.B']);
  });

  it('narrows to the changed files when that filter is on', () => {
    const visible = computeVisible(model, {
      ...base,
      changedOnly: true,
      changedFiles: new Set(['a.cs']),
    });

    expect([...visible.nodeIds]).toEqual(['N.A']);
  });

  it('does not narrow when the filter is off', () => {
    const visible = computeVisible(model, { ...base, changedOnly: false, changedFiles: new Set(['a.cs']) });

    expect(visible.nodeIds.size).toBe(2);
  });
});
