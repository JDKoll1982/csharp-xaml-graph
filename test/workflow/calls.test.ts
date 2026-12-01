import { describe, expect, it } from 'vitest';
import { callKey, indexCalls, methodTable, namesLibraryType, resolveCall } from '../../src/workflow/calls';
import type { MethodCall, MethodKey } from '../../src/workflow/model';

const call = (overrides: Partial<MethodCall>): MethodCall => ({
  ownerType: 'App.Widget',
  ownerMethod: 'Run',
  ownerLine: 10,
  receiver: '',
  name: 'DoThing',
  line: 12,
  file: 'src/App/Widget.cs',
  site: 'call',
  ...overrides,
});

describe('calls: index and resolution', () => {
  it('keys a call as type::method', () => {
    expect(callKey('App.Widget', 'Run')).toBe('App.Widget::Run');
  });

  it('groups calls by owning method and preserves source order inside each group', () => {
    const calls = [
      call({ ownerType: 'A', ownerMethod: 'M1', name: 'first' }),
      call({ ownerType: 'A', ownerMethod: 'M1', name: 'second' }),
      call({ ownerType: 'A', ownerMethod: 'M2', name: 'third' }),
      call({ ownerType: 'B', ownerMethod: 'M1', name: 'fourth' }),
    ];

    const index = indexCalls(calls);

    expect([...index.keys()]).toEqual(['A::M1', 'A::M2', 'B::M1']);
    expect(index.get('A::M1')?.map((record) => record.name)).toEqual(['first', 'second']);
  });

  it('derives the distinct method table from the records', () => {
    const calls = [
      call({ ownerType: 'A', ownerMethod: 'M1' }),
      call({ ownerType: 'A', ownerMethod: 'M1' }),
      call({ ownerType: 'B', ownerMethod: 'M2' }),
    ];

    expect(methodTable(calls)).toEqual([
      { type: 'A', method: 'M1' },
      { type: 'B', method: 'M2' },
    ]);
  });

  it('resolves inside its own type even when another type declares the same name', () => {
    const table: MethodKey[] = [
      { type: 'A', method: 'Run' },
      { type: 'B', method: 'Run' },
    ];

    expect(resolveCall(call({ ownerType: 'A', name: 'Run' }), table)).toEqual({ type: 'A', method: 'Run' });
  });

  it('resolves across the workspace when its own type does not declare the name', () => {
    const table: MethodKey[] = [
      { type: 'A', method: 'Run' },
      { type: 'B', method: 'Walk' },
    ];

    expect(resolveCall(call({ ownerType: 'A', name: 'Walk' }), table)).toEqual({ type: 'B', method: 'Walk' });
  });

  it('leaves two matching types unresolved', () => {
    const table: MethodKey[] = [
      { type: 'B', method: 'Run' },
      { type: 'C', method: 'Run' },
    ];

    expect(resolveCall(call({ ownerType: 'A', name: 'Run' }), table)).toBeNull();
  });

  it('leaves an unknown name unresolved', () => {
    const table: MethodKey[] = [{ type: 'A', method: 'Run' }];

    expect(resolveCall(call({ ownerType: 'A', name: 'Missing' }), table)).toBeNull();
  });

  it('leaves an empty name unresolved', () => {
    const table: MethodKey[] = [{ type: 'A', method: 'Run' }];

    expect(resolveCall(call({ ownerType: 'A', name: '' }), table)).toBeNull();
  });
});

describe('calls: a receiver that names a library type', () => {
  it('does not resolve a File.Exists call to a workspace method of the same name', () => {
    const table: MethodKey[] = [
      { type: 'App.Widget', method: 'Run' },
      { type: 'App.Storage', method: 'Exists' },
    ];

    expect(resolveCall(call({ receiver: 'File', name: 'Exists' }), table)).toBeNull();
  });

  it('still resolves a bare call by its unique name', () => {
    const table: MethodKey[] = [
      { type: 'App.Widget', method: 'Run' },
      { type: 'App.Storage', method: 'Exists' },
    ];

    expect(resolveCall(call({ receiver: '', name: 'Exists' }), table)).toEqual({ type: 'App.Storage', method: 'Exists' });
  });

  it('still resolves a call whose receiver names a type the workspace declares', () => {
    const table: MethodKey[] = [
      { type: 'App.Widget', method: 'Run' },
      { type: 'App.Storage', method: 'Exists' },
    ];

    expect(resolveCall(call({ receiver: 'Storage', name: 'Exists' }), table))
      .toEqual({ type: 'App.Storage', method: 'Exists' });
  });
});

describe('calls: a receiver that names a property is not a foreign type', () => {
  it('keeps resolving ViewModel.Save() to the workspace method', () => {
    const table: MethodKey[] = [{ type: 'App.Store', method: 'Save' }];

    expect(resolveCall(call({ receiver: 'ViewModel', name: 'Save' }), table))
      .toEqual({ type: 'App.Store', method: 'Save' });
  });

  it('keeps resolving a field receiver', () => {
    const table: MethodKey[] = [{ type: 'App.Store', method: 'Save' }];

    expect(resolveCall(call({ receiver: '_store', name: 'Save' }), table))
      .toEqual({ type: 'App.Store', method: 'Save' });
  });

  it('names only the library types it knows', () => {
    expect(namesLibraryType('File.Exists')).toBe(true);
    expect(namesLibraryType('System.IO.File.Exists')).toBe(true);
    expect(namesLibraryType('App.Current')).toBe(false);
    expect(namesLibraryType('')).toBe(false);
  });
});
