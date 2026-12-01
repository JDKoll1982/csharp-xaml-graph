import { decisionRows } from '../../workflow/decisions';
import type { DrawnSequence } from '../../workflow/model';

/**
 * Renders the decision-point list from a drawn sequence. Choosing a row selects the matching fork on
 * the drawing. A sequence with no decision points says so plainly instead of showing a blank panel.
 */
export function renderDecisions(
  host: HTMLElement,
  sequence: DrawnSequence,
  onSelectFork: (forkId: string) => void,
): void {
  host.replaceChildren();

  const heading = document.createElement('h2');
  heading.textContent = 'Decisions';
  host.appendChild(heading);

  const rows = decisionRows(sequence);
  if (rows.length === 0) {
    host.appendChild(empty('No decision points in this sequence.'));
    return;
  }

  const list = document.createElement('ul');
  list.className = 'decision-list';

  for (const row of rows) {
    const item = document.createElement('li');

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'decision';
    button.setAttribute('aria-label', `Decision ${row.guard} at ${row.file} line ${row.line}`);
    button.addEventListener('click', () => onSelectFork(row.forkId));

    const guard = document.createElement('div');
    guard.className = 'decision-guard';
    guard.textContent = row.guard;
    button.appendChild(guard);

    const meta = document.createElement('div');
    meta.className = 'muted';
    meta.textContent = `${row.file}:${row.line}`;
    button.appendChild(meta);

    for (const arm of row.arms) {
      const armRow = document.createElement('div');
      armRow.className = 'arm-label';
      const outcome = arm.leadsTo ? `→ ${arm.leadsTo}` : arm.rejoins ? '→ rejoins' : '→ ends here';
      armRow.textContent = `${arm.label} ${outcome}`;
      button.appendChild(armRow);
    }

    item.appendChild(button);
    list.appendChild(item);
  }

  host.appendChild(list);
}

function empty(message: string): HTMLParagraphElement {
  const paragraph = document.createElement('p');
  paragraph.className = 'muted';
  paragraph.textContent = message;
  return paragraph;
}
