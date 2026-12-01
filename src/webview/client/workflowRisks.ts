import type { DrawnSequence } from '../../workflow/model';

/** Renders the risk-spot list from a drawn sequence, each row naming the rule and where it fired. */
export function renderRisks(
  host: HTMLElement,
  sequence: DrawnSequence,
  onSelectStep: (stepId: string) => void,
): void {
  host.replaceChildren();

  const heading = document.createElement('h2');
  heading.textContent = 'Risks';
  host.appendChild(heading);

  if (sequence.riskSpots.length === 0) {
    const paragraph = document.createElement('p');
    paragraph.className = 'muted';
    paragraph.textContent = 'No risk spots in this sequence.';
    host.appendChild(paragraph);
    return;
  }

  const list = document.createElement('ul');
  list.className = 'risk-list';

  for (const spot of sequence.riskSpots) {
    const item = document.createElement('li');
    item.className = 'risk';
    item.addEventListener('click', () => onSelectStep(spot.stepId));

    const title = document.createElement('div');
    title.className = 'risk-rule';
    title.textContent = spot.ruleId;
    item.appendChild(title);

    const meta = document.createElement('div');
    meta.className = 'muted';
    meta.textContent = `${spot.file}:${spot.line}`;
    item.appendChild(meta);

    const detail = document.createElement('div');
    detail.className = 'risk-detail';
    detail.textContent = spot.detail;
    item.appendChild(detail);

    list.appendChild(item);
  }

  host.appendChild(list);
}
