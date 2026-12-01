import type { DrawnSequence } from '../../workflow/model';
import { WORKFLOW_CLASS } from './workflowStyle';

/** Which risks the tab lists: the open sequence's, or every risk in the repository (FR-013, FR-024). */
export type RiskScope = 'sequence' | 'repo';

export interface RiskScopeOptions {
  scope: RiskScope;
  onScope: (scope: RiskScope) => void;
  /** One line saying what the repository-wide list covers, or that it is still being read. */
  repoNote?: string;
  /** Opens the source of a spot no open sequence draws, so a repository row still leads somewhere. */
  onReveal?: (file: string, line: number) => void;
}

/**
 * The Risks tab: one row per risk spot, naming the rule and where it fired, and stating how many
 * spots belong to steps the current filter hides so a filtered view never reads as a clean one
 * (FR-013, FR-024).
 *
 * A scope bar switches the list between the open sequence and the whole repository, so a reader can
 * see every spot without losing the per-sequence reading.
 */
export function renderRisks(
  host: HTMLElement,
  sequence: Pick<DrawnSequence, 'riskSpots'>,
  onSelectStep: (stepId: string) => void,
  hiddenSpots = 0,
  options?: RiskScopeOptions,
): void {
  host.replaceChildren();

  const scope = options?.scope ?? 'sequence';
  if (options) {
    host.appendChild(riskScopeBar(options));
  }

  if (sequence.riskSpots.length === 0 && hiddenSpots === 0) {
    const paragraph = document.createElement('p');
    paragraph.className = WORKFLOW_CLASS.muted;
    paragraph.textContent = scope === 'repo'
      ? 'No risk spots in the repository.'
      : 'No risk spots in this sequence.';
    host.appendChild(paragraph);
    if (scope === 'repo' && options?.repoNote) {
      host.appendChild(repoNote(options.repoNote));
    }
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
    // A spot with no step has no drawn record to open, so it opens its own source instead.
    button.addEventListener('click', () => {
      if (spot.stepId) {
        onSelectStep(spot.stepId);
      } else if (options?.onReveal) {
        options.onReveal(spot.file, spot.line);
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

  if (scope === 'repo' && options?.repoNote) {
    host.appendChild(repoNote(options.repoNote));
  }

  if (hiddenSpots > 0) {
    const note = document.createElement('p');
    note.className = WORKFLOW_CLASS.muted;
    note.id = 'risk-hidden-note';
    note.textContent = `${hiddenSpots} ${hiddenSpots === 1 ? 'spot belongs' : 'spots belong'} to steps the current filter hides.`;
    host.appendChild(note);
  }
}

const SCOPE_LABEL: Record<RiskScope, string> = {
  sequence: 'This sequence',
  repo: 'Whole repository',
};

function riskScopeBar(options: RiskScopeOptions): HTMLElement {
  const bar = document.createElement('div');
  bar.className = 'risk-scope';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Which risks to list');

  for (const candidate of ['sequence', 'repo'] as const) {
    const button = document.createElement('button');
    button.type = 'button';
    button.id = `risk-scope-${candidate}`;
    button.textContent = SCOPE_LABEL[candidate];
    button.setAttribute('aria-pressed', String(options.scope === candidate));
    button.addEventListener('click', () => {
      if (options.scope !== candidate) {
        options.onScope(candidate);
      }
    });
    bar.appendChild(button);
  }

  return bar;
}

function repoNote(text: string): HTMLElement {
  const note = document.createElement('p');
  note.className = WORKFLOW_CLASS.muted;
  note.id = 'risk-repo-note';
  note.textContent = text;
  return note;
}
