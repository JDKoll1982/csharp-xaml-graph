import { beforeAll, describe, expect, it } from 'vitest';
import * as path from 'node:path';
import { initCSharpGrammar } from '../../src/graph/csharp/parser';
import { parseFileDetail } from '../../src/workflow/detail';
import type { BodyNode, Fork, Loop, MethodDetail, SequenceDetail, Step, Subscribe, Try } from '../../src/workflow/model';

const grammarPath = path.join(process.cwd(), 'media', 'tree-sitter-c_sharp.wasm');

const parse = (source: string, file = 'src/S.cs'): SequenceDetail => parseFileDetail(file, source);

const method = (detail: SequenceDetail, name: string): MethodDetail => {
  const found = detail.find((entry) => entry.key.method === name);
  if (!found) {
    throw new Error(`no MethodDetail for ${name} in ${detail.map((entry) => entry.key.method).join(', ')}`);
  }
  return found;
};

const step = (name: string, line: number, site: 'call' | 'create' | 'invoke' = 'invoke', receiver = ''): Step => ({
  call: {
    ownerType: 'N.S',
    ownerMethod: 'Run',
    ownerLine: 5,
    receiver,
    name,
    line,
    file: 'src/S.cs',
    site,
  },
});

describe('parseFileDetail: structure', () => {
  beforeAll(async () => {
    await initCSharpGrammar(grammarPath);
  });

  it('turns an if/else into a fork with both arms labelled', () => {
    const detail = parse(`namespace N
{
  public class S
  {
    public void Run(bool flag)
    {
      if (flag)
      {
        OnTrue();
      }
      else
      {
        OnFalse();
      }
    }
  }
}`);

    const run = method(detail, 'Run');
    expect(run.key).toEqual({ type: 'N.S', method: 'Run' });
    expect(run.file).toBe('src/S.cs');
    expect(run.line).toBe(5);

    expect(run.body).toHaveLength(1);
    const fork = run.body[0] as Fork;
    expect(fork.kind).toBe('if');
    expect(fork.line).toBe(7);
    expect(fork.guard).toBe('flag');
    expect(fork.arms.map((arm) => arm.label)).toEqual(['flag', 'else']);
    expect(fork.arms[0].nodes).toEqual([
      { call: { ownerType: 'N.S', ownerMethod: 'Run', ownerLine: 5, receiver: '', name: 'OnTrue', line: 9, file: 'src/S.cs', site: 'invoke' } },
    ]);
    expect(fork.arms[0].rejoins).toBe(true);
    expect(fork.arms[1].nodes).toEqual([
      { call: { ownerType: 'N.S', ownerMethod: 'Run', ownerLine: 5, receiver: '', name: 'OnFalse', line: 13, file: 'src/S.cs', site: 'invoke' } },
    ]);
    expect(fork.arms[1].rejoins).toBe(true);
  });

  it('draws an else-if chain as a nested fork inside the false arm', () => {
    const detail = parse(`namespace N
{
  public class S
  {
    public void Run(int value)
    {
      if (value > 0)
      {
        Positive();
      }
      else if (value < 0)
      {
        Negative();
      }
      else
      {
        Zero();
      }
    }
  }
}`);

    const run = method(detail, 'Run');
    const outer = run.body[0] as Fork;
    expect(outer.kind).toBe('if');
    expect(outer.guard).toBe('value > 0');
    expect(outer.arms.map((arm) => arm.label)).toEqual(['value > 0', 'else']);

    expect(outer.arms[0].nodes).toEqual([
      step('Positive', 9),
    ]);

    expect(outer.arms[1].nodes).toHaveLength(1);
    const inner = outer.arms[1].nodes[0] as Fork;
    expect(inner.kind).toBe('if');
    expect(inner.guard).toBe('value < 0');
    expect(inner.arms.map((arm) => arm.label)).toEqual(['value < 0', 'else']);
    expect(inner.arms[0].nodes).toEqual([step('Negative', 13)]);
    expect(inner.arms[1].nodes).toEqual([step('Zero', 17)]);
    expect(outer.arms[1].rejoins).toBe(true);
  });

  it('turns a switch into one arm per case, including default', () => {
    const detail = parse(`namespace N
{
  public class S
  {
    public void Run(int kind)
    {
      switch (kind)
      {
        case 0:
          Start();
          break;
        case 1:
        case 2:
          Middle();
          break;
        default:
          End();
          break;
      }
    }
  }
}`);

    const fork = method(detail, 'Run').body[0] as Fork;
    expect(fork.kind).toBe('switch');
    expect(fork.line).toBe(7);
    expect(fork.guard).toBe('kind');
    expect(fork.arms.map((arm) => arm.label)).toEqual(['0', '1', '2', 'default']);

    expect(fork.arms[0].nodes).toEqual([step('Start', 10)]);
    expect(fork.arms[0].rejoins).toBe(true);
    expect(fork.arms[1].nodes).toEqual([]);
    expect(fork.arms[2].nodes).toEqual([step('Middle', 14)]);
    expect(fork.arms[3].nodes).toEqual([step('End', 17)]);
    expect(fork.arms[3].rejoins).toBe(true);
  });

  it('labels a catch by its exception type and when filter, and a finally as a body', () => {
    const detail = parse(`namespace N
{
  public class S
  {
    public void Run()
    {
      try
      {
        MaybeThrow();
      }
      catch (IOException ex) when (ex.Message.Length > 0)
      {
        Log(ex);
      }
      catch
      {
        Rethrow();
      }
      finally
      {
        Cleanup();
      }
    }
  }
}`);

    const node = method(detail, 'Run').body[0] as Try;
    expect(node.line).toBe(7);
    expect(node.body).toEqual([step('MaybeThrow', 9)]);

    expect(node.catches.map((arm) => arm.label)).toEqual([
      'IOException when ex.Message.Length > 0',
      'catch',
    ]);
    expect(node.catches[0].nodes).toEqual([
      { call: { ownerType: 'N.S', ownerMethod: 'Run', ownerLine: 5, receiver: '', name: 'Log', line: 13, file: 'src/S.cs', site: 'invoke' } },
    ]);
    expect(node.catches[0].rejoins).toBe(true);
    expect(node.catches[1].nodes).toEqual([step('Rethrow', 17)]);

    expect(node.finallyBody).toEqual([step('Cleanup', 21)]);
  });

  it('marks an arm that ends in return as not rejoining', () => {
    const detail = parse(`namespace N
{
  public class S
  {
    public void Run(bool flag)
    {
      if (flag)
      {
        return;
      }
      else
      {
        Go();
      }
    }
  }
}`);

    const fork = method(detail, 'Run').body[0] as Fork;
    expect(fork.arms[0].rejoins).toBe(false);
    expect(fork.arms[0].nodes).toEqual([]);
    expect(fork.arms[1].rejoins).toBe(true);
  });

  it('turns a foreach into a loop marker, never a fork', () => {
    const detail = parse(`namespace N
{
  public class S
  {
    public void Run()
    {
      foreach (var item in Items)
      {
        Visit(item);
      }
    }
  }
}`);

    const body: BodyNode[] = method(detail, 'Run').body;
    expect(body).toHaveLength(1);

    const loop = body[0] as Loop;
    expect(loop.kind).toBe('foreach');
    expect(loop.line).toBe(7);
    expect(loop.body).toEqual([step('Visit', 9)]);
    expect(body.some((node) => (node as Fork).kind === 'if' || (node as Fork).kind === 'switch')).toBe(false);
  });

  it('turns an += subscription into a Subscribe node naming event and handler', () => {
    const detail = parse(`namespace N
{
  public class S
  {
    public void Run()
    {
      btn.Click += OnClick;
      Load();
    }
  }
}`);

    const body: BodyNode[] = method(detail, 'Run').body;
    expect(body).toHaveLength(2);

    const subscription = body[0] as Subscribe;
    expect(subscription).toEqual({ line: 7, event: 'btn.Click', handler: 'OnClick' });

    expect(body[1]).toEqual(step('Load', 8));
  });

  it('attributes constructors, accessors and local functions beside methods', () => {
    const detail = parse(`namespace N
{
  public class S
  {
    private string _name;

    public S()
    {
      Init();
    }

    public string Name
    {
      get { return _name; }
      set { _name = value; Notify(); }
    }

    public void Run()
    {
      void Local()
      {
        Inner();
      }
      Outer();
    }
  }
}`);

    expect(detail.map((entry) => entry.key.method)).toEqual([
      'ctor',
      'get_Name',
      'set_Name',
      'Run',
      'Local',
    ]);

    const ctor = method(detail, 'ctor');
    expect(ctor.key).toEqual({ type: 'N.S', method: 'ctor' });
    expect(ctor.line).toBe(7);
    expect(ctor.body).toEqual([
      { call: { ownerType: 'N.S', ownerMethod: 'ctor', ownerLine: 7, receiver: '', name: 'Init', line: 9, file: 'src/S.cs', site: 'invoke' } },
    ]);

    const getter = method(detail, 'get_Name');
    expect(getter.line).toBe(14);
    expect(getter.body).toEqual([]);

    const setter = method(detail, 'set_Name');
    expect(setter.line).toBe(15);
    expect(setter.body).toEqual([
      { call: { ownerType: 'N.S', ownerMethod: 'set_Name', ownerLine: 15, receiver: '', name: 'Notify', line: 15, file: 'src/S.cs', site: 'invoke' } },
    ]);

    const run = method(detail, 'Run');
    expect(run.body).toEqual([
      { call: { ownerType: 'N.S', ownerMethod: 'Run', ownerLine: 18, receiver: '', name: 'Outer', line: 24, file: 'src/S.cs', site: 'invoke' } },
    ]);

    const local = method(detail, 'Local');
    expect(local.key).toEqual({ type: 'N.S', method: 'Local' });
    expect(local.line).toBe(20);
    expect(local.body).toEqual([
      { call: { ownerType: 'N.S', ownerMethod: 'Local', ownerLine: 20, receiver: '', name: 'Inner', line: 22, file: 'src/S.cs', site: 'invoke' } },
    ]);
  });
});

describe('detail: members other than plain methods', () => {
  it('names a conditional-access invocation by its member, not by the whole expression', () => {
    const detail = parse(`namespace N
{
    public class S
    {
        public void Run()
        {
            var activePageType = _current ?? Frame.Content?.GetType();
            var flag = active != null && active.Namespace?.StartsWith("x") == true;
        }
    }
}`);

    const run = method(detail, 'Run');
    const names = run.body.flatMap((node) => ('call' in node ? [node.call.name] : []));
    expect(names).toEqual(['GetType', 'StartsWith']);
  });

  it('does not treat the nameof keyword as a call', () => {
    const detail = parse(`namespace N
{
    public class S
    {
        public void Run() { var name = nameof(Run); }
    }
}`);

    const run = method(detail, 'Run');
    expect(run.body.filter((node) => 'call' in node)).toEqual([]);
  });

  it('reads both accessors of a property and the steps inside them', () => {
    const detail = parse(`namespace N
{
    public class S
    {
        private string _name;

        public string Name
        {
            get { Load(); return _name; }
            set { Store(value); }
        }

        private void Load() { }
        private void Store(string value) { }
    }
}`);

    expect(method(detail, 'get_Name').body.some((node) => 'call' in node)).toBe(true);
    expect(detail.some((entry) => entry.key.method === 'set_Name')).toBe(true);
  });

  it('reads an expression-bodied property as a getter', () => {
    const detail = parse(`namespace N
{
    public class S
    {
        public string Name => Load();
        private string Load() => "";
    }
}`);
    expect(detail.some((entry) => entry.key.method === 'get_Name')).toBe(true);
  });

  it('reads a constructor and a local function', () => {
    const detail = parse(`namespace N
{
    public class S
    {
        public S()
        {
            Init();
        }

        private void Init() { }

        public void Run()
        {
            void Local() { Inside(); }
            Local();
        }

        private void Inside() { }
    }
}`);
    expect(detail.some((entry) => entry.key.method === 'ctor')).toBe(true);
    expect(detail.some((entry) => entry.key.method === 'Local')).toBe(true);
  });

  it('draws a switch with no default, and a try with no finally', () => {
    const detail = parse(`namespace N
{
    public class S
    {
        public void Run(int which)
        {
            switch (which)
            {
                case 1: One(); break;
            }

            try { Work(); }
            catch (System.Exception) { Recover(); }
        }

        private void One() { }
        private void Work() { }
        private void Recover() { }
    }
}`);
    const body = method(detail, 'Run').body;
    const fork = body.find((node) => 'guard' in node);
    expect(fork && 'arms' in fork ? fork.arms.length : 0).toBe(1);

    const attempt = body.find((node) => 'catches' in node);
    expect(attempt && 'finallyBody' in attempt ? attempt.finallyBody : undefined).toBeUndefined();
  });
});
