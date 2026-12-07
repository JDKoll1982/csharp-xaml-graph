import { beforeAll, describe, expect, it } from 'vitest';
import * as path from 'node:path';
import { initCSharpGrammar, parseCSharpFile, type CSharpFile } from '../../src/graph/csharp/parser';
import { buildWorkflowIndex } from '../../src/workflow/index';
import { sequenceId } from '../../src/workflow/tree';
import { walkSequence } from '../../src/workflow/walk';
import { maxSteps, type DrawnSequence, type EntryPoint } from '../../src/workflow/model';

const grammarPath = path.join(process.cwd(), 'media', 'tree-sitter-c_sharp.wasm');

beforeAll(async () => {
  await initCSharpGrammar(grammarPath);
});

const FILES: Record<string, string> = {
  'src/App/Main.cs': `namespace App
{
    public class Main
    {
        private Service _service;

        public void Run()
        {
            _service.Save();
        }

        public void Loop()
        {
            foreach (var item in _items)
            {
                _service.Save();
            }
        }
    }
}`,
  'src/App/Service.cs': `namespace App
{
    public class Service
    {
        public void Save()
        {
            _client.Submit();
        }
    }
}`,
};

function parsed(sources: Record<string, string>): CSharpFile[] {
  return Object.entries(sources).map(([file, text]) =>
    parseCSharpFile(file, text, undefined, { collectMethodCalls: true }));
}

function indexOf(sources: Record<string, string> = FILES) {
  return buildWorkflowIndex({
    files: Object.keys(sources),
    parsed: parsed(sources),
    xaml: [],
  });
}

function entryOf(type: string, method: string, file: string): EntryPoint {
  return {
    type,
    method,
    file,
    line: 1,
    kind: 'Command',
    evidence: 'xaml-command',
    label: `${type}.${method}`,
  };
}

async function draw(sources: Record<string, string>, entry: EntryPoint): Promise<DrawnSequence> {
  const index = indexOf(sources);
  const id = sequenceId(entry.file, entry.type, entry.method);
  return walkSequence(index, entry, id, async (file) => {
    const text = sources[file];
    if (text === undefined) {
      throw new Error(`no such file ${file}`);
    }
    return text;
  });
}

const mainEntry = entryOf('App.Main', 'Run', 'src/App/Main.cs');

describe('walk: order and depth', () => {
  it('follows a call into another workspace file and ends at the boundary', async () => {
    const drawn = await draw(FILES, mainEntry);

    expect(drawn.steps.map((step) => step.label)).toEqual(['Save', 'Submit']);
    expect(drawn.steps[0].boundary).toBe(false);
    expect(drawn.steps.at(-1)?.boundary).toBe(true);
  });

  it('reads only the files the sequence touches', async () => {
    const seen: string[] = [];
    const index = indexOf();
    await walkSequence(index, mainEntry, sequenceId(mainEntry.file, mainEntry.type, mainEntry.method), async (file) => {
      seen.push(file);
      return FILES[file];
    });

    expect(seen).toEqual(['src/App/Main.cs', 'src/App/Service.cs']);
  });
});

describe('walk: partial types and framework calls', () => {
  const partial: Record<string, string> = {
    'src/App/Main.cs': `namespace App
{
    public partial class Main
    {
        public void Run()
        {
            Navigate();
        }
    }
}`,
    'src/App/Main.Search.cs': `namespace App
{
    public partial class Main
    {
        private void Navigate()
        {
            Save();
            System.Console.WriteLine("done");
        }

        private void Save() { }
    }
}`,
  };

  it('finds a method declared in another file of a partial type', async () => {
    const drawn = await draw(partial, entryOf('App.Main', 'Run', 'src/App/Main.cs'));
    expect(drawn.steps.map((step) => step.label)).toEqual(['Navigate', 'Save']);
    expect(drawn.steps[1].file).toBe('src/App/Main.Search.cs');
  });

  it('draws no step for a framework call that resolves to nothing', async () => {
    const drawn = await draw(partial, entryOf('App.Main', 'Run', 'src/App/Main.cs'));
    expect(drawn.steps.some((step) => step.label === 'WriteLine')).toBe(false);
  });
});

describe('walk: forks', () => {
  const forked: Record<string, string> = {    'src/F.cs': `namespace N
{
    public class F
    {
        public void Run(bool flag, int which)
        {
            if (flag)
            {
                First();
            }
            else
            {
                Second();
            }

            switch (which)
            {
                case 1:
                    Third();
                    break;
                case 2:
                default:
                    Fourth();
                    break;
            }
        }

        private void First() { }
        private void Second() { }
        private void Third() { }
        private void Fourth() { }
    }
}`,
  };

  it('draws both arms of an if with their guards, and each switch case', async () => {
    const drawn = await draw(forked, entryOf('N.F', 'Run', 'src/F.cs'));
    const guards = drawn.forks.map((fork) => fork.guard);

    expect(guards[0]).toContain('flag');
    expect(drawn.forks[0].arms.map((arm) => arm.label)).toEqual(['flag', 'else']);
    expect(drawn.forks[1].arms.map((arm) => arm.label)).toEqual(['1', '2', 'default']);
    expect(drawn.forks.every((fork) => fork.arms.every((arm) => arm.label.length > 0))).toBe(true);
  });

  it('draws a nested else-if chain as its own fork', async () => {
    const chain: Record<string, string> = {
      'src/C.cs': `namespace N
{
    public class C
    {
        public void Run(int a)
        {
            if (a == 1) { One(); }
            else if (a == 2) { Two(); }
            else { Three(); }
        }

        private void One() { }
        private void Two() { }
        private void Three() { }
    }
}`,
    };

    const drawn = await draw(chain, entryOf('N.C', 'Run', 'src/C.cs'));
    const labels = drawn.forks.flatMap((fork) => fork.arms.map((arm) => arm.label));
    expect(labels.some((label) => label.includes('a == 2'))).toBe(true);
    expect(labels.some((label) => label === 'else')).toBe(true);
  });
});

describe('walk: try, catch, finally', () => {
  it('labels each catch with its type and draws finally as a rejoining arm', async () => {
    const sources: Record<string, string> = {
      'src/T.cs': `using System;
namespace N
{
    public class T
    {
        public void Run()
        {
            try
            {
                Work();
            }
            catch (InvalidOperationException ex) when (ex.Message != "")
            {
                Recover();
            }
            finally
            {
                Cleanup();
            }
        }

        private void Work() { }
        private void Recover() { }
        private void Cleanup() { }
    }
}`,
    };

    const drawn = await draw(sources, entryOf('N.T', 'Run', 'src/T.cs'));
    const fork = drawn.forks.find((candidate) => candidate.guard === 'try');
    expect(fork?.arms.map((arm) => arm.label)).toEqual([
      'InvalidOperationException when ex.Message != ""',
      'finally',
    ]);
    expect(fork?.arms.at(-1)?.rejoins).toBe(true);
  });
});

describe('walk: subscriptions and loops', () => {
  it('draws a subscription as an on step naming the event and handler', async () => {
    const sources: Record<string, string> = {
      'src/S.cs': `namespace N
{
    public class S
    {
        public void Run()
        {
            _button.Click += OnClick;
        }

        private void OnClick() { }
    }
}`,
    };

    const drawn = await draw(sources, entryOf('N.S', 'Run', 'src/S.cs'));
    const on = drawn.steps.find((step) => step.type === 'on');
    expect(on?.label).toBe('_button.Click → OnClick');
  });

  it('keeps a workspace handler to one side so it can be expanded', async () => {
    const sources: Record<string, string> = {
      'src/S.cs': `namespace N
{
    public class S
    {
        public void Run()
        {
            _button.Click += OnClick;
        }

        private void OnClick()
        {
            Save();
        }

        private void Save() { }
    }
}`,
    };

    const drawn = await draw(sources, entryOf('N.S', 'Run', 'src/S.cs'));
    const on = drawn.steps.find((step) => step.type === 'on');

    expect(on?.boundary).toBe(false);
    expect(on?.children?.map((step) => step.label)).toEqual(['Save']);
  });

  it('marks a handler outside the workspace as the boundary', async () => {
    const sources: Record<string, string> = {
      'src/S.cs': `namespace N
{
    public class S
    {
        public void Run()
        {
            _button.Click += Other.Handle;
        }
    }
}`,
    };

    const drawn = await draw(sources, entryOf('N.S', 'Run', 'src/S.cs'));
    expect(drawn.steps.find((step) => step.type === 'on')?.boundary).toBe(true);
  });

  it('marks a loop as repeating instead of drawing a fork for it', async () => {
    const drawn = await draw(FILES, entryOf('App.Main', 'Loop', 'src/App/Main.cs'));

    expect(drawn.forks).toHaveLength(0);
    expect(drawn.steps[0].repeats).toBe(true);
  });
});

describe('walk: sharing, recursion and caps', () => {
  it('draws a sub-path once and counts its callers', async () => {
    const sources: Record<string, string> = {
      'src/S.cs': `namespace N
{
    public class S
    {
        public void Run()
        {
            First();
            Second();
        }

        private void First() { Shared(); }
        private void Second() { Shared(); }
        private void Shared() { }
    }
}`,
    };

    const drawn = await draw(sources, entryOf('N.S', 'Run', 'src/S.cs'));
    const shared = drawn.steps.filter((step) => step.label === 'Shared');
    expect(shared).toHaveLength(1);
    expect(shared[0].callerCount).toBe(2);
  });

  it('cuts recursion at a repeat marker', async () => {
    const sources: Record<string, string> = {
      'src/R.cs': `namespace N
{
    public class R
    {
        public void Run()
        {
            Again();
        }

        private void Again()
        {
            Again();
        }
    }
}`,
    };

    const drawn = await draw(sources, entryOf('N.R', 'Run', 'src/R.cs'));
    expect(drawn.steps.some((step) => step.label === 'Again' && step.repeats)).toBe(true);
    expect(drawn.steps.length).toBeLessThan(10);
  });

  it('states truncation and the step that stopped it', async () => {
    const calls = Array.from({ length: maxSteps + 5 }, (_value, index) => `            Tick${index}();`).join('\n');
    const methods = Array.from({ length: maxSteps + 5 }, (_value, index) => `        private void Tick${index}() { }`).join('\n');
    const sources: Record<string, string> = {
      'src/L.cs': `namespace N
{
    public class L
    {
        public void Run()
        {
${calls}
        }

${methods}
    }
}`,
    };

    const drawn = await draw(sources, entryOf('N.L', 'Run', 'src/L.cs'));
    expect(drawn.truncated).toBe(true);
    expect(drawn.truncatedAt).toBeTruthy();
    expect(drawn.steps.length).toBe(maxSteps);
  });
});

describe('walk: honesty', () => {
  it('leaves an ambiguous call unresolved rather than picking a type', async () => {
    const sources: Record<string, string> = {
      'src/A/Run.cs': `namespace N
{
    public class Runner
    {
        public void Go()
        {
            Save();
        }
    }
}`,
      'src/A/One.cs': `namespace N
{
    public class One
    {
        public void Save() { }
    }
}`,
      'src/A/Two.cs': `namespace N
{
    public class Two
    {
        public void Save() { }
    }
}`,
    };

    const drawn = await draw(sources, entryOf('N.Runner', 'Go', 'src/A/Run.cs'));
    expect(drawn.steps[0].unresolved).toBe(true);
    expect(drawn.steps[0].boundary).toBe(false);
  });
});

describe('walk: a handler that subscribes itself', () => {
  it('stops expanding instead of recursing forever, and marks the repeat', async () => {
    const sources: Record<string, string> = {
      'src/E.cs': `namespace N
{
    public class E
    {
        public void Run()
        {
            _e.Changed += OnChanged;
        }

        private void OnChanged()
        {
            _e.Changed += OnChanged;
        }
    }
}`,
    };

    const drawn = await draw(sources, entryOf('N.E', 'Run', 'src/E.cs'));
    const every = drawn.steps.flatMap((step) => [step, ...(step.children ?? [])]);
    expect(every.some((step) => step.type === 'on' && step.repeats)).toBe(true);
    expect(every.length).toBeLessThan(10);
  });

  it('namespaces a handler\'s steps so they cannot collide with the spine', async () => {
    const sources: Record<string, string> = {
      'src/S.cs': `namespace N
{
    public class S
    {
        public void Run()
        {
            _button.Click += OnClick;
            Save();
        }

        private void OnClick() { Notify(); }
        private void Notify() { }
        private void Save() { }
    }
}`,
    };

    const drawn = await draw(sources, entryOf('N.S', 'Run', 'src/S.cs'));
    const on = drawn.steps.find((step) => step.type === 'on');
    const ids = drawn.steps.flatMap((step) => [step.id, ...(step.children ?? []).map((child) => child.id)]);

    expect(new Set(ids).size).toBe(ids.length);
    // The handler drawing must not make the spine's own call look already drawn.
    expect(drawn.steps.some((step) => step.label === 'Save' && step.callerCount === 1)).toBe(true);
    expect(on?.children?.every((child) => child.id.startsWith(`${on.id}-`))).toBe(true);
  });
});

describe('walk: a sequence that calls nothing in the workspace', () => {
  it('draws the entry method as its single step, ending at the boundary', async () => {
    const sources: Record<string, string> = {
      'src/Q.cs': `namespace N
{
    public class Q
    {
        public void Run()
        {
        }
    }
}`,
    };

    const drawn = await draw(sources, entryOf('N.Q', 'Run', 'src/Q.cs'));

    expect(drawn.steps).toHaveLength(1);
    expect(drawn.steps[0]).toMatchObject({ method: 'Run', boundary: true, line: 1 });
  });
});

describe('walk: each decision arm records the steps only it reaches', () => {
  const SOURCES: Record<string, string> = {
    'src/Branch.cs': `namespace N
{
    public class Branch
    {
        public void Choose(bool flag)
        {
            if (flag)
            {
                First();
            }
            else
            {
                Second();
            }
        }

        private void First() { }
        private void Second() { }
    }
}`,
  };

  it('names the steps of an arm and none that its sibling reaches', async () => {
    const drawn = await draw(SOURCES, entryOf('N.Branch', 'Choose', 'src/Branch.cs'));
    const fork = drawn.forks[0];
    expect(fork.arms).toHaveLength(2);

    const first = fork.arms[0];
    const second = fork.arms[1];
    expect(first.stepIds.length).toBeGreaterThan(0);
    expect(second.stepIds.length).toBeGreaterThan(0);
    for (const id of first.stepIds) {
      expect(second.stepIds).not.toContain(id);
    }
  });

  it('records the arm extent even for a one-step arm', async () => {
    const drawn = await draw(SOURCES, entryOf('N.Branch', 'Choose', 'src/Branch.cs'));
    for (const arm of drawn.forks[0].arms) {
      expect(arm.stepIds).toHaveLength(1);
    }
  });
});
describe('walk: a library call does not drag the walk into the workspace', () => {
  const SOURCES: Record<string, string> = {
    'src/App/Probe.cs': `namespace App
{
    public class Probe
    {
        public void Run(string configured)
        {
            if (File.Exists(configured))
            {
                Work();
            }
        }

        private void Work() { }
    }
}`,
    'src/App/Storage.cs': `namespace App
{
    public class Storage
    {
        public bool Exists(string path) => path.Length > 0;
    }
}`,
  };

  it('stops at the library call and never reaches the workspace method of the same name', async () => {
    const drawn = await draw(SOURCES, entryOf('App.Probe', 'Run', 'src/App/Probe.cs'));
    const labels = drawn.steps.map((step) => `${step.label}@${step.file.split('/').pop()}`);

    expect(labels).toContain('Work@Probe.cs');
    expect(labels).not.toContain('Exists@Storage.cs');
    expect(drawn.steps.every((step) => step.file !== 'src/App/Storage.cs')).toBe(true);
  });
});

