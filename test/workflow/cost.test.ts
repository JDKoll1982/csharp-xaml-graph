import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as path from 'node:path';

const parses = vi.hoisted(() => ({ count: 0 }));

vi.mock('../../src/graph/csharp/parser', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/graph/csharp/parser')>();
  return {
    ...actual,
    parseCSharpFile: (...args: Parameters<typeof actual.parseCSharpFile>) => {
      parses.count += 1;
      return actual.parseCSharpFile(...args);
    },
  };
});

const { analyzeWorkspace } = await import('../../src/graph/analyze');

const grammarWasmPath = path.join(process.cwd(), 'media', 'tree-sitter-c_sharp.wasm');

/** A workspace big enough that a second parse would show up in both the count and the clock. */
function workspace(files: number, methods: number): Record<string, string> {
  const out: Record<string, string> = {};
  for (let file = 0; file < files; file += 1) {
    const bodies = Array.from({ length: methods }, (_value, index) =>
      `        public void M${index}() { Helper(${index}); }`).join('\n');
    out[`M${file}/Thing${file}.cs`] = `namespace M${file}
{
    public class Thing${file}
    {
${bodies}
        private void Helper(int value) { var doubled = value * 2; _ = doubled; }
    }
}`;
  }
  return out;
}

const FILES = workspace(24, 40);

const inputs = () => Object.entries(FILES).map(([file, text]) => ({ path: file, text }));

beforeAll(() => {
  parses.count = 0;
});

describe('the cost of collecting method calls', () => {
  it('parses each file once with the listener and once without, never twice', async () => {
    parses.count = 0;
    await analyzeWorkspace({ workspaceRoot: '/w', csharp: inputs(), xaml: [], grammarWasmPath });
    const without = parses.count;

    parses.count = 0;
    await analyzeWorkspace({
      workspaceRoot: '/w',
      csharp: inputs(),
      xaml: [],
      grammarWasmPath,
      onCSharpParsed: () => undefined,
    });
    const withListener = parses.count;

    expect(without).toBe(Object.keys(FILES).length);
    expect(withListener).toBe(without);
  });

  it('stays within a small multiple of the analysis that reads the same files', async () => {
    const timed = async (listener?: () => void): Promise<number> => {
      const started = performance.now();
      await analyzeWorkspace({
        workspaceRoot: '/w',
        csharp: inputs(),
        xaml: [],
        grammarWasmPath,
        onCSharpParsed: listener,
      });
      return performance.now() - started;
    };

    // One warm run each, so first-load grammar cost is not measured as a difference.
    await timed();
    await timed(() => undefined);

    const plain = await timed();
    const collected = await timed(() => undefined);

    // A second parse would double the work; one extra traversal stays far below that.
    expect(collected).toBeLessThan(Math.max(plain * 1.8, plain + 150));
  });
});
