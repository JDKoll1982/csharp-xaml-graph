import type { WorkflowTree } from '../../workflow/model';

/**
 * Renders the folder -> start kind -> sequence tree, with a count on every folder and kind.
 *
 * `query` narrows what is listed: a sequence survives when its own label, its type or its method
 * matches, and a branch keeps only what survives beneath it. An empty query lists everything, and a
 * branch that matches nothing is not drawn — an empty folder row would claim a folder has no
 * sequences rather than saying the filter excluded them.
 */
export function renderTree(
  host: HTMLElement,
  tree: WorkflowTree,
  onSelect: (id: string) => void,
  query = '',
): void {
  host.replaceChildren();

  const needle = query.trim().toLowerCase();
  const matches = (value: string): boolean => needle.length === 0 || value.toLowerCase().includes(needle);

  for (const folder of tree) {
    const folderKinds = folder.kinds
      .map((kind) => ({
        kind,
        sequences: kind.sequences.filter((sequence) => matches(sequence.entry.label)
          || matches(sequence.entry.type ?? '')
          || matches(sequence.entry.method ?? '')),
      }))
      .filter((kind) => kind.sequences.length > 0);

    if (folderKinds.length === 0) {
      continue;
    }

    const total = folderKinds.reduce((sum, kind) => sum + kind.sequences.length, 0);
    const folderRow = row('tree-row tree-folder', 8);
    folderRow.appendChild(label(folder.folder));
    folderRow.appendChild(count(total));
    host.appendChild(folderRow);

    const folderChildren = document.createElement('div');
    folderChildren.className = 'tree-children';
    host.appendChild(folderChildren);

    for (const { kind, sequences } of folderKinds) {
      const kindRow = row('tree-row tree-kind', 20);
      kindRow.appendChild(label(kind.kind));
      kindRow.appendChild(count(sequences.length));
      folderChildren.appendChild(kindRow);

      const kindChildren = document.createElement('div');
      kindChildren.className = 'tree-children';
      folderChildren.appendChild(kindChildren);

      for (const sequence of sequences) {
        const sequenceRow = row('tree-row tree-sequence', 34);
        sequenceRow.appendChild(label(sequence.entry.label));
        sequenceRow.addEventListener('click', () => onSelect(sequence.id));
        kindChildren.appendChild(sequenceRow);
      }

      kindRow.addEventListener('click', () => {
        kindChildren.hidden = !kindChildren.hidden;
      });
    }

    folderRow.addEventListener('click', () => {
      folderChildren.hidden = !folderChildren.hidden;
    });
  }

  if (needle.length > 0 && host.childElementCount === 0) {
    const empty = document.createElement('div');
    empty.className = 'tree-empty';
    empty.textContent = `No sequence matches "${query.trim()}".`;
    host.appendChild(empty);
  }
}

function row(className: string, indent: number): HTMLDivElement {
  const element = document.createElement('div');
  element.className = className;
  element.style.paddingLeft = `${indent}px`;
  return element;
}

function label(text: string): HTMLSpanElement {
  const element = document.createElement('span');
  element.className = 'tree-label';
  element.textContent = text;
  return element;
}

function count(value: number): HTMLSpanElement {
  const element = document.createElement('span');
  element.className = 'tree-count';
  element.textContent = String(value);
  return element;
}
