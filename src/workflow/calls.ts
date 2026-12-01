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
 * Type names the base class library owns, whose members are never this workspace's methods.
 *
 * A closed list on purpose. The alternative — "a receiver the workspace does not declare" — reads a
 * property receiver such as `ViewModel.Save()` as a foreign type and stops the walk dead, which is
 * far worse than the defect it fixes (FR-072).
 */
export const BCL_TYPE_NAMES = new Set([
  'File', 'Directory', 'Path', 'FileInfo', 'DirectoryInfo', 'Environment', 'Console',
  'Math', 'Convert', 'String', 'Guid', 'DateTime', 'DateTimeOffset', 'TimeSpan', 'Uri',
  'Task', 'Enumerable', 'JsonSerializer', 'Regex', 'Activator', 'Type', 'Array',
  'BitConverter', 'Buffer', 'Encoding', 'Debug', 'Trace', 'Process', 'Thread', 'Random',
  'Interlocked', 'GC', 'Marshal', 'Comparer', 'EqualityComparer', 'CultureInfo', 'StringComparer',
]);

/** Every segment a receiver is written with: `System`, `IO`, `File`, `Exists`. */
export function receiverSegments(receiver: string): string[] {
  return receiver.trim().split('.').filter((part) => part.length > 0);
}

/**
 * True when the receiver names a base class library type rather than a workspace one (FR-072).
 *
 * The receiver is written either as the type (`File`, `System.IO.File`) or as type plus member
 * (`File.Exists`), so every segment is tested. A property or field receiver such as `ViewModel` or
 * `_store` matches nothing here, so the walk keeps following it.
 */
export function namesLibraryType(receiver: string): boolean {
  return receiverSegments(receiver).some((segment) => BCL_TYPE_NAMES.has(segment));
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

  // A receiver naming a base class library type is not our method: `File.Exists` is the library's,
  // even when a workspace method happens to share the name (FR-072).
  if (namesLibraryType(call.receiver)) {
    return null;
  }

  const byName = table.filter((key) => key.method === call.name);
  return byName.length === 1 ? byName[0] : null;
}
