import { describe, expect, it } from 'vitest';
import { riskSpinePositions, SPINE_COLUMN, type SpineInput } from '../../src/webview/client/riskSpine';

describe('riskSpine: the risky path on one spine', () => {
  it('puts a branch holding a risk on the leftmost column', () => {
    const nodes: SpineInput[] = [
      { id: 'a', branch: 'main', risky: false },
      { id: 'b', branch: 'fork-0', risky: true },
      { id: 'c', branch: 'fork-1', risky: false },
    ];

    const positions = riskSpinePositions(nodes);

    expect(positions.get('b')?.x).toBe(0);
  });

  it('pushes clean branches to the right of the spine', () => {
    const nodes: SpineInput[] = [
      { id: 'risky', branch: 'fork-0', risky: true },
      { id: 'clean', branch: 'fork-1', risky: false },
    ];

    const positions = riskSpinePositions(nodes);

    expect(positions.get('clean')?.x).toBeGreaterThan(0);
  });

  it('treats a branch as risky when any step inside it is', () => {
    const nodes: SpineInput[] = [
      { id: 'plain', branch: 'fork-0', risky: false },
      { id: 'flag', branch: 'fork-0', risky: true },
      { id: 'other', branch: 'fork-1', risky: false },
    ];

    const positions = riskSpinePositions(nodes);

    expect(positions.get('plain')?.x).toBe(0);
    expect(positions.get('other')?.x).toBeGreaterThan(0);
  });

  it('lays a risk-free sequence out without error', () => {
    const nodes: SpineInput[] = [
      { id: 'a', branch: 'main', risky: false },
      { id: 'b', branch: 'main', risky: false },
    ];

    const positions = riskSpinePositions(nodes);

    expect(positions.size).toBe(2);
    expect(positions.get('a')).toEqual({ x: 0, y: 0 });
    expect(positions.get('b')?.y).toBeGreaterThan(positions.get('a')?.y ?? 0);
  });

  it('keeps every element in the order it is drawn', () => {
    const nodes: SpineInput[] = [
      { id: 'one', branch: 'main', risky: false },
      { id: 'two', branch: 'fork-0', risky: true },
      { id: 'three', branch: 'main', risky: false },
    ];

    const positions = riskSpinePositions(nodes);
    const ys = ['one', 'two', 'three'].map((id) => positions.get(id)?.y ?? -1);

    expect(ys[0]).toBeLessThan(ys[1]);
    expect(ys[1]).toBeLessThan(ys[2]);
  });
});
