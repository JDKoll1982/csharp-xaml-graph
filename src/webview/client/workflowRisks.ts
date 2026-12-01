import type { DrawnSequence } from '../../workflow/model';
import { WORKFLOW_CLASS } from './workflowStyle';

/**
 * The Risks tab: one row per risk spot, naming the rule and where it fired, and stating how many
 * spots belong to steps the current filter hides so a filtered view never reads as a clean one
 * (FR-013, FR-024).
 */
export function renderRisks(
  host: HTMLElement,
  sequence: DrawnSequence,
  onSelectStep: (stepId: string) => void,
  hiddenSpots = 0,
): void {
  host.replaceChildren();

  if (sequence.riskSpots.length === 0 && hiddenSpots === 0) {
    const paragraph = document.createElement('p');
    paragraph.className = WORKFLOW_CLASS.muted;
    paragraph.textContent = 'No risk spots in this sequence.';
    host.appendChild(paragraph);
    return;
  }

  const list = document.createElement('ul');
  list.className = 'risk-list';

  for (const spot of sequence.riskSpots) {
    const item = document.createElement('li');

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'risk';
    button.dataset.recordId = spot.stepId ?? `${spot.file}:${spot.line}`;
    button.setAttribute('aria-label', `${spot.ruleId} at ${spot.file} line ${spot.line}`);
    // A spot with no step has no drawn record to open, so it names its place and does nothing more.
    button.addEventListener('click', () => {
      if (spot.stepId) {
        onSelectStep(spot.stepId);
      }
    });

    const title = document.createElement('div');
    title.className = 'risk-rule';
    title.textContent = spot.ruleId;
    button.appendChild(title);

    const meta = document.createElement('div');
    meta.className = WORKFLOW_CLASS.muted;
    meta.textContent = `${spot.file}:${spot.line}`;
    button.appendChild(meta);

    const detail = document.createElement('div');
    detail.className = 'risk-detail';
    detail.textContent = spot.detail;
    button.appendChild(detail);

    item.appendChild(button);
    list.appendChild(item);
  }

  host.appendChild(list);

  if (hiddenSpots > 0) {
    const note = document.createElement('p');
    note.className = WORKFLOW_CLASS.muted;
    note.id = 'risk-hidden-note';
    note.textContent = `${hiddenSpots} ${hiddenSpots === 1 ? 'spot belongs' : 'spots belong'} to steps the current filter hides.`;
    host.appendChild(note);
  }
}
