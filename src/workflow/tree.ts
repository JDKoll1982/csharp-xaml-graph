import type { EntryPoint, FolderGroup, KindGroup, Sequence, StartKind, WorkflowTree } from './model';

/** The start kinds in the order the tree lists them (FR-004). */
const KIND_ORDER: StartKind[] = ['Command', 'UI event', 'Lifecycle', 'Background'];

/**
 * The stable identity of a sequence: `<file>#<type>.<method>`, so a selection survives a refresh
 * for the same entry point.
 */
export function sequenceId(file: string, type: string, method: string): string {
  return `${file}#${type}.${method}`;
}

/** The file's directory with forward slashes, or `(root)` when the file sits at the top. */
function folderOf(file: string): string {
  const slash = file.lastIndexOf('/');
  return slash <= 0 ? '(root)' : file.slice(0, slash);
}

function byLabel(a: Sequence, b: Sequence): number {
  return a.entry.label < b.entry.label ? -1 : a.entry.label > b.entry.label ? 1 : 0;
}

function byName(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Groups sequences into folder then start kind with counts, omitting folders with no entry point.
 * `files` is accepted so the shape matches the index's file list; folders come from the entry
 * points themselves, which is what keeps an empty folder out of the tree.
 */
export function buildTree(entryPoints: EntryPoint[], _files: string[]): WorkflowTree {
  const byFolder = new Map<string, Map<StartKind, Sequence[]>>();
  // One method can be both a lifecycle override and a XAML handler; the tree lists it once.
  const seen = new Set<string>();

  for (const entry of entryPoints) {
    const id = sequenceId(entry.file, entry.type, entry.method);
    if (seen.has(id)) {
      continue;
    }
    seen.add(id);

    const folder = folderOf(entry.file);
    const kinds = byFolder.get(folder) ?? new Map<StartKind, Sequence[]>();
    const sequences = kinds.get(entry.kind) ?? [];
    sequences.push({
      id,
      entry,
      folder,
      startKind: entry.kind,
      stepCount: 0,
    });
    kinds.set(entry.kind, sequences);
    byFolder.set(folder, kinds);
  }

  const folders: FolderGroup[] = [];
  for (const [folder, kinds] of byFolder) {
    const kindGroups: KindGroup[] = [];
    for (const kind of KIND_ORDER) {
      const sequences = kinds.get(kind);
      if (!sequences || sequences.length === 0) {
        continue;
      }
      sequences.sort(byLabel);
      kindGroups.push({ kind, count: sequences.length, sequences });
    }
    folders.push({
      folder,
      total: kindGroups.reduce((sum, group) => sum + group.count, 0),
      kinds: kindGroups,
    });
  }

  folders.sort((a, b) => byName(a.folder, b.folder));
  return folders;
}
