import { beforeAll, describe, expect, it } from 'vitest';
import * as path from 'node:path';
import {
  initCSharpGrammar,
  parseCSharpFile,
  type MethodCallRecord,
} from '../../src/graph/csharp/parser';

const grammarPath = path.join(process.cwd(), 'media', 'tree-sitter-c_sharp.wasm');

const parse = (source: string, file = 'src/Sample.cs') => parseCSharpFile(file, source);

const parseWithCalls = (source: string, file = 'src/Sample.cs') =>
  parseCSharpFile(file, source, undefined, { collectMethodCalls: true });

const source = `using System;
namespace N
{
  public class S
  {
    private readonly Dep _dep;

    public S(Dep dep)
    {
      _dep = dep ?? new Dep();
    }

    public void Run()
    {
      _dep.Do<Thing>(1);
      _dep.Plain(2);
      var other = new Other();
      btn.Click += Handler;
      handler(args);
    }
  }
}`;

const expectedCalls: MethodCallRecord[] = [
  { ownerType: 'N.S', ownerMethod: 'ctor', ownerLine: 8, receiver: '', name: 'Dep', line: 10, site: 'create' },
  { ownerType: 'N.S', ownerMethod: 'Run', ownerLine: 13, receiver: '_dep', name: 'Do', line: 15, site: 'call' },
  { ownerType: 'N.S', ownerMethod: 'Run', ownerLine: 13, receiver: '_dep', name: 'Plain', line: 16, site: 'call' },
  { ownerType: 'N.S', ownerMethod: 'Run', ownerLine: 13, receiver: '', name: 'Other', line: 17, site: 'create' },
  { ownerType: 'N.S', ownerMethod: 'Run', ownerLine: 13, receiver: 'btn', name: 'Click', handler: 'Handler', line: 18, site: 'subscribe' },
  { ownerType: 'N.S', ownerMethod: 'Run', ownerLine: 13, receiver: '', name: 'handler', line: 19, site: 'invoke' },
];

describe('parseCSharpFile: opt-in method-call collection', () => {
  beforeAll(async () => {
    await initCSharpGrammar(grammarPath);
  });

  it('records every invocation, creation and += subscription in source order', () => {
    expect(parseWithCalls(source).methodCalls).toEqual(expectedCalls);
  });

  it('records a plain non-generic member call', () => {
    const calls = parseWithCalls(source).methodCalls ?? [];
    expect(calls).toContainEqual({
      ownerType: 'N.S',
      ownerMethod: 'Run',
      ownerLine: 13,
      receiver: '_dep',
      name: 'Plain',
      line: 16,
      site: 'call',
    });
  });

  it('records an object creation as a create site with no receiver', () => {
    const calls = parseWithCalls(source).methodCalls ?? [];
    expect(calls).toContainEqual({
      ownerType: 'N.S',
      ownerMethod: 'Run',
      ownerLine: 13,
      receiver: '',
      name: 'Other',
      line: 17,
      site: 'create',
    });
  });

  it('records a += on a member access as a subscribe site with its handler', () => {
    const calls = parseWithCalls(source).methodCalls ?? [];
    expect(calls).toContainEqual({
      ownerType: 'N.S',
      ownerMethod: 'Run',
      ownerLine: 13,
      receiver: 'btn',
      name: 'Click',
      handler: 'Handler',
      line: 18,
      site: 'subscribe',
    });
  });

  it('records a bare delegate invocation as an invoke site', () => {
    const calls = parseWithCalls(source).methodCalls ?? [];
    expect(calls).toContainEqual({
      ownerType: 'N.S',
      ownerMethod: 'Run',
      ownerLine: 13,
      receiver: '',
      name: 'handler',
      line: 19,
      site: 'invoke',
    });
  });

  it('attributes a constructor body call to `ctor` at the declaration line', () => {
    const calls = parseWithCalls(source).methodCalls ?? [];
    expect(calls).toContainEqual({
      ownerType: 'N.S',
      ownerMethod: 'ctor',
      ownerLine: 8,
      receiver: '',
      name: 'Dep',
      line: 10,
      site: 'create',
    });
  });

  it('adds no methodCalls key and leaves TypeDecl.calls byte-identical without the option', () => {
    const withOption = parseWithCalls(source);
    const withoutOption = parse(source);

    expect('methodCalls' in withoutOption).toBe(false);
    expect(withoutOption.types[0].calls).toEqual(withOption.types[0].calls);
    expect(withoutOption.types[0].calls).toEqual([
      { receiver: '_dep', method: 'Do', typeArgs: ['Thing'], typeOfArgs: [], line: 15 },
    ]);
  });
});
