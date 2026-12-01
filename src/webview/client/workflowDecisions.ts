import { decisionRows } from '../../workflow/decisions';
import type { DrawnSequence } from '../../workflow/model';
import { WORKFLOW_CLASS } from './workflowStyle';

/**
 * The Decisions tab: one compact row per recorded decision, stating its guard, where it is and what
 * each arm does. Choosing a row selects the matching decision everywhere (FR-013).
 */
export function renderDecisions(
  host: HTMLElement,
  sequence: DrawnSequence,
  onSelectFork: (forkId: string) => void,
  selectedId: string | null = null,
): void {
  host.replaceChildren();

  const rows = decisionRows(sequence);
  if (rows.length === 0) {
    const paragraph = document.createElement('p');
    paragraph.className = WORKFLOW_CLASS.muted;
    paragraph.textContent = 'No decision points in this sequence.';
    host.appendChild(paragraph);
    return;
  }

  const list = document.createElement('ul');
  list.className = 'decision-list';

  for (const row of rows) {
    const item = document.createElement('li');

    const button = document.createElement('button');
    button.type = 'button';
    button.className = `decision${selectedId === row.forkId ? ` ${WORKFLOW_CLASS.selected}` : ''}`;
    button.dataset.recordId = row.forkId;
    button.setAttribute('aria-label', `Decision ${row.guard} at ${row.file} line ${row.line}`);
    button.addEventListener('click', () => onSelectFork(row.forkId));

    const guard = document.createElement('div');
    guard.className = 'decision-guard';
    guard.textContent = row.guard;
    button.appendChild(guard);

    const meta = document.createElement('div');
    meta.className = WORKFLOW_CLASS.muted;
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
