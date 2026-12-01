import type { WorkflowTree } from '../../workflow/model';

/** Renders the folder -> start kind -> sequence tree, with a count on every folder and kind. */
export function renderTree(
  host: HTMLElement,
  tree: WorkflowTree,
  onSelect: (id: string) => void,
): void {
  host.replaceChildren();

  for (const folder of tree) {
    const folderRow = row('tree-row tree-folder', 8);
    folderRow.appendChild(label(folder.folder));
    folderRow.appendChild(count(folder.total));
    host.appendChild(folderRow);

    const folderChildren = document.createElement('div');
    folderChildren.className = 'tree-children';
    host.appendChild(folderChildren);

    for (const kind of folder.kinds) {
      const kindRow = row('tree-row tree-kind', 20);
      kindRow.appendChild(label(kind.kind));
      kindRow.appendChild(count(kind.count));
      folderChildren.appendChild(kindRow);

      const kindChildren = document.createElement('div');
      kindChildren.className = 'tree-children';
      folderChildren.appendChild(kindChildren);

      for (const sequence of kind.sequences) {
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
