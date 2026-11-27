import { describe, expect, it } from 'vitest';
import cytoscape, { type Core, type ElementDefinition } from 'cytoscape';
import { gridLayout } from '../../src/webview/client/grid';

/**
 * A synthetic workspace: 40 modules of 25 types, wired the way a view/viewmodel/service tree is.
 *
 * Node order is shuffled, because a real model arrives in file order — which has nothing to do with
 * the dependency structure — and that is exactly what a row-by-row grid trips over.
 */
function workspace(): { elements: ElementDefinition[] } {
  const elements: ElementDefinition[] = [];
  const modules = 40;
  const perModule = 25;
  for (let module = 0; module < modules; module += 1) {
    for (let index = 0; index < perModule; index += 1) {
      const id = `M${module}.T${index}`;
      elements.push({
        group: 'nodes',
        data: { id, module: `Mod${module}`, layer: index < 3 ? 'view' : index < 9 ? 'viewmodel' : 'service' },
      });
      if (index > 0) {
        elements.push({
          group: 'edges',
          data: { id: `${id}->M${module}.T${index - 1}`, source: id, target: `M${module}.T${index - 1}` },
        });
      }
    }
    elements.push({
      group: 'edges',
      data: { id: `x${module}`, source: `M${module}.T4`, target: `M${(module + 1) % modules}.T12` },
    });
  }

  let seed = 12345;
  const random = (): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let index = elements.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [elements[index], elements[swap]] = [elements[swap], elements[index]];
  }
  return { elements };
}

function edgeLengths(core: Core): number[] {
  return core.edges().map((edge) => {
    const a = edge.source().position();
    const b = edge.target().position();
    return Math.hypot(a.x - b.x, a.y - b.y);
  }).sort((left, right) => left - right);
}

const quantile = (values: number[], fraction: number): number =>
  values[Math.min(values.length - 1, Math.floor(values.length * fraction))];

describe('the grid a large workspace is drawn in', () => {
  it('keeps a dependency short, where a plain grid runs it across the whole picture', () => {
    const { elements } = workspace();
    const style = [{ selector: 'node', style: { width: 16, height: 16 } }];

    const plainCore = cytoscape({ headless: true, elements, style });
    plainCore.layout({ name: 'grid', avoidOverlap: true, condense: false, spacingFactor: 1.35 }).run();
    const plain = edgeLengths(plainCore);

    const groupedCore = cytoscape({ headless: true, elements, style });
    gridLayout(groupedCore, { nodeGap: 4, cellGap: 30, aspect: 1.7 });
    const grouped = edgeLengths(groupedCore);

    // Measured on this 1,000-type workspace: the plain grid has a median edge of 242 px inside a
    // 463 px wide picture, because row order follows file order. The grouped grid brings the median
    // to 24 px — a tile apart — and the 90th percentile from 410 px to 99 px.
    expect(plain).toHaveLength(grouped.length);
    expect(quantile(grouped, 0.5)).toBeLessThan(quantile(plain, 0.5) / 4);
    expect(quantile(grouped, 0.9)).toBeLessThan(quantile(plain, 0.9) / 2);

    plainCore.destroy();
    groupedCore.destroy();
  });
});
