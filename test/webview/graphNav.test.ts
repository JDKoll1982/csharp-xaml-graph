import { describe, expect, it } from 'vitest';
import { createHistory, travelTarget, type GraphViewState } from '../../src/webview/client/graphNav';
import { findPath } from '../../src/webview/client/view';
import { graphEdge, graphModel, graphNode } from '../support/model';

const model = graphModel({
  nodes: ['A', 'B', 'C', 'D'].map((id) => graphNode({ id })),
  edges: [
    graphEdge({ source: 'A', target: 'B' }),
    graphEdge({ source: 'B', target: 'C' }),
    graphEdge({ source: 'A', target: 'D' }),
  ],
});

describe('findPath: the shortest directed route', () => {
  it('follows the direction the dependency points', () => {
    expect(findPath(model, 'A', 'C')).toEqual(['A', 'B', 'C']);
  });

  it('reports nothing when no directed route exists', () => {
    expect(findPath(model, 'C', 'A')).toBeUndefined();
  });

  it('terminates on a cycle instead of hanging', () => {
    const cyclic = graphModel({
      nodes: ['X', 'Y'].map((id) => graphNode({ id })),
      edges: [graphEdge({ source: 'X', target: 'Y' }), graphEdge({ source: 'Y', target: 'X' })],
    });

    expect(findPath(cyclic, 'X', 'Y')).toEqual(['X', 'Y']);
  });

  it('is empty when both ends are the same node', () => {
    expect(findPath(model, 'A', 'A')).toEqual([]);
  });
});

function view(over: Partial<GraphViewState> = {}): GraphViewState {
  return {
    scope: null,
    scopeExact: false,
    scopeLabel: null,
    focus: null,
    focusDepth: 1,
    module: 'all',
    unpacked: [],
    pan: { x: 0, y: 0 },
    zoom: 1,
    ...over,
  };
}

describe('the view history', () => {
  it('has nothing to go back or forward to until two views are recorded', () => {
    const history = createHistory();

    expect(history.canBack()).toBe(false);
    expect(history.canForward()).toBe(false);
    history.record(view({ module: 'One' }));
    expect(history.canBack()).toBe(false);
    history.record(view({ module: 'Two' }));
    expect(history.canBack()).toBe(true);
  });

  it('restores every recorded field, pan and zoom included', () => {
    const history = createHistory();
    const first = view({ focus: 'A', focusDepth: 3, pan: { x: 12, y: 34 }, zoom: 1.75 });
    history.record(first);
    history.record(view({ focus: 'B' }));

    expect(history.back()).toEqual(first);
  });

  it('walks forward again to the view it came back from', () => {
    const history = createHistory();
    history.record(view({ module: 'One' }));
    history.record(view({ module: 'Two' }));

    history.back();
    expect(history.forward()?.module).toBe('Two');
    expect(history.canForward()).toBe(false);
  });

  it('drops the forward views once a new one is recorded', () => {
    const history = createHistory();
    history.record(view({ module: 'One' }));
    history.record(view({ module: 'Two' }));
    history.back();
    history.record(view({ module: 'Three' }));

    expect(history.canForward()).toBe(false);
  });

  it('may be asked to go back or forward at either end without failing', () => {
    const history = createHistory();

    expect(history.back()).toBeUndefined();
    expect(history.forward()).toBeUndefined();
    expect(history.current()).toBeUndefined();
  });
});

describe('arrow-key traversal', () => {
  const edges = model.edges;

  it('moves down to a dependency and up to a caller', () => {
    expect(travelTarget('down', 'A', edges)).toBe('B');
    expect(travelTarget('up', 'B', edges)).toBe('A');
  });

  it('leaves the selection alone when that direction has nothing', () => {
    expect(travelTarget('down', 'C', edges)).toBeUndefined();
    expect(travelTarget('up', 'A', edges)).toBeUndefined();
  });

  it('steps between the siblings a node is connected to, either way', () => {
    const siblings = travelTarget('right', 'A', edges);
    expect(siblings === 'B' || siblings === 'D').toBe(true);
    expect(travelTarget('left', 'A', edges)).toBeDefined();
  });

  it('has no sibling to step to when the node stands alone', () => {
    expect(travelTarget('right', 'Z', edges)).toBeUndefined();
    expect(travelTarget('left', 'Z', edges)).toBeUndefined();
  });
});
