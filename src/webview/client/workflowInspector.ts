/**
 * The inspector every view shares: what the selected record is, where it lives, what state it carries
 * and which risks point at it.
 *
 * One record is selected page-wide, so this panel is the single place that answers "what am I looking
 * at?" no matter which mode drew it (FR-011, FR-022). When a filter hides the selection it says so
 * rather than clearing the reader's place.
 */
import type { DrawnSequence } from '../../workflow/model';
import { recordById } from '../../workflow/views/shared';
import type { WorkflowViewState } from './workflowState';

function line(text: string, className: string): HTMLParagraphElement {
  const paragraph = document.createElement('p');
  paragraph.className = className;
  paragraph.textContent = text;
  return paragraph;
}

/** The flags a step carries, in the wording the rest of the panel uses. */
function flagsOf(step: { boundary: boolean; unresolved: boolean; repeats: boolean; callerCount: number }): string[] {
  const flags: string[] = [];
  if (step.unresolved) {
    flags.push('unresolved call');
  }
  if (step.boundary) {
    flags.push('leaves the workspace');
  }
  if (step.repeats) {
    flags.push('repeat or recursion cut');
  }
  if (step.callerCount > 1) {
    flags.push(`${step.callerCount} callers`);
  }
  return flags;
}

const KIND_WORD: Record<'step' | 'on' | 'fork', string> = {
  step: 'method call',
  on: 'event subscription',
  fork: 'decision',
};

export function renderInspector(
  host: HTMLElement,
  sequence: DrawnSequence,
  state: WorkflowViewState,
): void {
  const parts: HTMLElement[] = [];

  if (!state.selectedId) {
    parts.push(line('Select a step or a decision to see its details.', 'inspector-note'));
    host.replaceChildren(...parts);
    return;
  }

  const record = recordById(sequence, state.selectedId);
  if (!record) {
    parts.push(line(
      `${state.selectedId} is not shown under the current filter or card.`,
      'inspector-note',
    ));
    host.replaceChildren(...parts);
    return;
  }

  if (record.kind === 'step') {
    const step = record.step;
    const head = document.createElement('p');
    head.className = 'inspector-head';
    head.textContent = step.declaringType ? `${step.declaringType}.${step.method}` : step.method;
    parts.push(head);
    parts.push(line(`${KIND_WORD[step.type === 'on' ? 'on' : 'step']} at ${step.file}:${step.line}`, 'inspector-meta'));

    const flags = flagsOf(step);
    if (flags.length > 0) {
      parts.push(line(flags.join(' · '), 'inspector-meta'));
    }

    const spots = sequence.riskSpots.filter((spot) => spot.stepId === step.id);
    for (const spot of spots) {
      parts.push(line(`${spot.ruleId}: ${spot.detail}`, 'inspector-note'));
    }
  } else {
    const decision = record.fork;
    const head = document.createElement('p');
    head.className = 'inspector-head';
    head.textContent = `Decision (${decision.kind}): ${decision.guard}`;
    parts.push(head);
    parts.push(line(`${KIND_WORD.fork} at ${decision.file}:${decision.line}`, 'inspector-meta'));

    for (const arm of decision.arms) {
      const target = arm.targetStepId ? `→ ${arm.targetStepId}` : '→ unknown step';
      parts.push(line(`${arm.label} ${target}${arm.rejoins ? ' (rejoins)' : ''}`, 'inspector-note'));
    }
  }

  host.replaceChildren(...parts);
}
