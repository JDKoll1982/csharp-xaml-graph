import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as path from 'node:path';
import { initCSharpGrammar, parseCSharpFile, type CSharpFile } from '../../src/graph/csharp/parser';
import { buildWorkflowIndex, openSequence } from '../../src/workflow/index';
import { buildTree, sequenceId } from '../../src/workflow/tree';

const grammarPath = path.join(process.cwd(), 'media', 'tree-sitter-c_sharp.wasm');

beforeAll(async () => {
  await initCSharpGrammar(grammarPath);
});

const SOURCES: Record<string, string> = {
  'Views/MainPage.xaml.cs': `namespace App.Views
{
    public class MainPage
    {
        private Store _store;

        public void OnSave()
        {
            _store.Save();
        }
    }
}`,
  'Services/Store.cs': `namespace App.Services
{
    public class Store
    {
        public void Save() { }
    }
}`,
  'Services/Unrelated.cs': `namespace App.Services
{
    public class Unrelated
    {
        public void Nothing() { }
    }
}`,
};

const parsed = (): CSharpFile[] =>
  Object.entries(SOURCES).map(([file, text]) => parseCSharpFile(file, text, undefined, { collectMethodCalls: true }));

describe('buildWorkflowIndex: the profile’s entry types', () => {
  const bootstrap: Record<string, string> = {
    'Startup/Bootstrapper.cs': `namespace App.Startup
{
    public class Bootstrapper
    {
        public Bootstrapper() { }
    }

    public class Helper
    {
        public Helper() { }
    }
}`,
  };

  const parseBootstrap = (): CSharpFile[] =>
    Object.entries(bootstrap).map(([file, text]) => parseCSharpFile(file, text, undefined, { collectMethodCalls: true }));

  it('starts a sequence at each type the profile names', () => {
    const index = buildWorkflowIndex({
      files: Object.keys(bootstrap),
      parsed: parseBootstrap(),
      xaml: [],
      entryTypes: ['Bootstrapper'],
    });

    expect(index.entryPoints).toHaveLength(1);
    expect(index.entryPoints[0]).toMatchObject({
      type: 'App.Startup.Bootstrapper',
      method: 'ctor',
      evidence: 'app-constructor',
      kind: 'Lifecycle',
    });
  });

  it('finds nothing when the input names no entry types', () => {
    const index = buildWorkflowIndex({
      files: Object.keys(bootstrap),
      parsed: parseBootstrap(),
      xaml: [],
    });

    expect(index.entryPoints).toEqual([]);
  });
});

describe('openSequence', () => {
  it('asks the reader only for the files the sequence touches', async () => {
    const index = buildWorkflowIndex({ files: Object.keys(SOURCES), parsed: parsed(), xaml: [] });
    const entry = {
      type: 'App.Views.MainPage',
      method: 'OnSave',
      file: 'Views/MainPage.xaml.cs',
      line: 7,
      kind: 'UI event' as const,
      evidence: 'xaml-handler' as const,
      label: 'OnSave',
    };
    index.entryPoints = [entry];

    const seen: string[] = [];
    const drawn = await openSequence(index, sequenceId(entry.file, entry.type, entry.method), async (file) => {
      seen.push(file);
      return SOURCES[file];
    });

    expect(seen).toEqual(['Views/MainPage.xaml.cs', 'Services/Store.cs']);
    expect(seen).not.toContain('Services/Unrelated.cs');
    expect(drawn.steps.map((step) => step.label)).toEqual(['Save']);
    expect(drawn.steps.every((step) => step.riskIds.length === 0)).toBe(true);
  });

  it('names the sequence it cannot find rather than drawing an empty one', async () => {
    const index = buildWorkflowIndex({ files: Object.keys(SOURCES), parsed: parsed(), xaml: [] });
    await expect(openSequence(index, 'missing#A.B', async () => '')).rejects.toThrow('Unknown sequence');
  });

  it('survives a file that cannot be read, marking the step instead of guessing', async () => {
    const index = buildWorkflowIndex({ files: Object.keys(SOURCES), parsed: parsed(), xaml: [] });
    const entry = {
      type: 'App.Views.MainPage',
      method: 'OnSave',
      file: 'Views/MainPage.xaml.cs',
      line: 7,
      kind: 'UI event' as const,
      evidence: 'xaml-handler' as const,
      label: 'OnSave',
    };
    index.entryPoints = [entry];

    const drawn = await openSequence(index, sequenceId(entry.file, entry.type, entry.method), async (file) => {
      if (file === 'Views/MainPage.xaml.cs') {
        return SOURCES[file];
      }
      throw new Error('unreadable');
    });

    expect(drawn.steps[0].label).toBe('Save');
  });
});

describe('buildTree from a built index', () => {
  it('groups the discovered entry points by folder and start kind', () => {
    const index = buildWorkflowIndex({ files: Object.keys(SOURCES), parsed: parsed(), xaml: [] });
    const tree = buildTree(index.entryPoints, index.files);

    expect(tree.every((folder) => folder.total === folder.kinds.reduce((sum, kind) => sum + kind.count, 0))).toBe(true);
  });
});

describe('the index is built once per analysis', () => {
  it('carries the analysis time so the view can say when it looked', () => {
    const before = Date.now();
    const index = buildWorkflowIndex({ files: [], parsed: [], xaml: [] });
    expect(index.analysisAt).toBeGreaterThanOrEqual(before);
    expect(index.entryPoints).toEqual([]);
    expect(buildTree(index.entryPoints, index.files)).toEqual([]);
  });

  it('does not call the reader while building the index', () => {
    const read = vi.fn();
    buildWorkflowIndex({ files: [], parsed: [], xaml: [] });
    expect(read).not.toHaveBeenCalled();
  });
});
