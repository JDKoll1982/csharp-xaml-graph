import type { MethodCall, MethodKey } from './model';

/** The `type::method` identity shared by an index key and a resolution candidate. */
export function callKey(type: string, method: string): string {
  return `${type}::${method}`;
}

/**
 * Groups records by `callKey(ownerType, ownerMethod)`, preserving source order inside each group.
 * The map is keyed in first-seen order.
 */
export function indexCalls(calls: MethodCall[]): Map<string, MethodCall[]> {
  const index = new Map<string, MethodCall[]>();
  for (const call of calls) {
    const key = callKey(call.ownerType, call.ownerMethod);
    const group = index.get(key);
    if (group) {
      group.push(call);
    } else {
      index.set(key, [call]);
    }
  }
  return index;
}

/** The distinct `{type, method}` pairs the records prove exist, in first-seen order. */
export function methodTable(calls: MethodCall[]): MethodKey[] {
  const seen = new Set<string>();
  const table: MethodKey[] = [];
  for (const call of calls) {
    const key = callKey(call.ownerType, call.ownerMethod);
    if (!seen.has(key)) {
      seen.add(key);
      table.push({ type: call.ownerType, method: call.ownerMethod });
    }
  }
  return table;
}

/**
 * Resolves a call to a `MethodKey` by name: its own type first, then across the workspace.
 * Returns `null` when no candidate remains, when more than one remains (never guess between two
 * types), or when the call's name is empty.
 */
export function resolveCall(call: MethodCall, table: MethodKey[]): MethodKey | null {
  if (call.name === '') {
    return null;
  }

  const own = table.filter((key) => key.type === call.ownerType && key.method === call.name);
  if (own.length === 1) {
    return own[0];
  }

  const byName = table.filter((key) => key.method === call.name);
  return byName.length === 1 ? byName[0] : null;
}
