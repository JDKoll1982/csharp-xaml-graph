/**
 * The Sequence view: one lane per verified declaring type, the calls down each lane in walk order,
 * and a message arrow only where both ends are known.
 *
 * Plain HTML and CSS over the editor's own theme variables, so labels stay crisp and the view needs
 * no graph library. A step whose owner is unknown sits in a file-named lane rather than in a guessed
 * type (FR-018, FR-019).
 */
import type { DrawnSequence, LaneBasis } from '../../workflow/model';
import { projectSequence } from '../../workflow/views/lanes';
import { stepById } from '../../workflow/views/shared';
import type { WorkflowModeContext } from './workflowState';
import { WORKFLOW_CLASS } from './workflowStyle';

function laneLabelFor(ctx: WorkflowModeContext, projection: ReturnType<typeof projectSequence>, laneId: string): string {
  return projection.lanes.find((lane) => lane.id === laneId)?.label ?? laneId;
}

/** Draws the lanes, their messages and the fragments the model supports. */
export function renderLanes(
  host: HTMLElement,
  sequence: DrawnSequence,
  ctx: WorkflowModeContext,
  basis: LaneBasis = 'declaring-type',
  layerOf: ReadonlyMap<string, string> = new Map(),
): void {
  const projection = projectSequence(sequence, { basis, layerOf });
  const view = document.createElement('div');
  view.className = `${WORKFLOW_CLASS.view} mode-sequence-view`;

  if (projection.lanes.length === 0) {
    const empty = document.createElement('p');
    empty.className = WORKFLOW_CLASS.empty;
    empty.textContent = 'This sequence draws no calls, so there are no participants to show.';
    view.append(empty);
    host.replaceChildren(view);
    return;
  }

  for (const lane of projection.lanes) {
    const section = document.createElement('section');
    section.className = WORKFLOW_CLASS.lane;
    section.dataset.laneId = lane.id;
    const head = document.createElement('h3');
    head.textContent = lane.label;
    head.title = lane.verified ? lane.fullLabel : `${lane.fullLabel} (file named, no declaring type)`;
    section.append(head);

    for (const stepId of lane.stepIds) {
      const step = stepById(sequence, stepId);
      if (!step) {
        continue;
      }
      // A fragment is drawn immediately above the first step it covers, not as a detached chip.
      for (const fragment of projection.fragments.filter((candidate) => candidate.stepIds[0] === step.id)) {
        const chip = document.createElement('div');
        chip.className = `${WORKFLOW_CLASS.badge} badge-${fragment.kind === 'repeat' ? 'repeat' : 'boundary'}`;
        chip.dataset.fragmentId = fragment.id;
        chip.textContent = `${fragment.kind}: ${fragment.label}`;
        section.append(chip);
      }

      const message = projection.messages.find((candidate) => candidate.stepId === stepId);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `${WORKFLOW_CLASS.row}${ctx.state.selectedId === step.id ? ` ${WORKFLOW_CLASS.selected}` : ''}`;
      button.dataset.recordId = step.id;
      button.title = `${lane.fullLabel} · ${step.file}:${step.line}`;
      button.addEventListener('click', () => ctx.select(step.id));
      button.addEventListener('dblclick', () => ctx.reveal(step.file, step.line));
      if (ctx.state.search && `${step.label} ${step.file}`.toLowerCase().includes(ctx.state.search.toLowerCase())) {
        button.classList.add('match');
      }

      const label = document.createElement('span');
      label.textContent = step.label;
      button.append(label);

      const where = document.createElement('span');
      where.className = WORKFLOW_CLASS.muted;
      where.textContent = `${step.file}:${step.line}`;
      button.append(where);

      if (message?.to) {
        const arrow = document.createElement('span');
        arrow.className = WORKFLOW_CLASS.message;
        arrow.textContent = `→ ${laneLabelFor(ctx, projection, message.to)}`;
        button.append(arrow);
      } else if (step.unresolved) {
        const unknown = document.createElement('span');
        unknown.className = `${WORKFLOW_CLASS.badge} badge-unresolved`;
        unknown.textContent = 'unresolved';
        button.append(unknown);
      } else if (step.boundary) {
        const outside = document.createElement('span');
        outside.className = `${WORKFLOW_CLASS.badge} badge-boundary`;
        outside.textContent = 'boundary';
        button.append(outside);
      }

      section.append(button);

      if (step.type === 'on' && step.children && step.children.length > 0) {
        const open = ctx.state.expanded.has(step.id);
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = WORKFLOW_CLASS.row;
        toggle.setAttribute('aria-expanded', String(open));
        toggle.textContent = open
          ? `Hide the ${step.children.length} handler steps`
          : `Show the ${step.children.length} handler steps`;
        toggle.addEventListener('click', () => ctx.toggleHandler(step.id));
        section.append(toggle);

        if (open) {
          for (const child of step.children) {
            const childRow = document.createElement('button');
            childRow.type = 'button';
            childRow.className = `${WORKFLOW_CLASS.row}${ctx.state.selectedId === child.id ? ` ${WORKFLOW_CLASS.selected}` : ''}`;
            childRow.dataset.recordId = child.id;
            childRow.textContent = `${child.label} · ${child.file}:${child.line}`;
            childRow.addEventListener('click', () => ctx.select(child.id));
            section.append(childRow);
          }
        }
      }
    }

    view.append(section);

    // A rule between neighbouring lanes, so a call that leaps between two of them is easy to see (FR-011).
    if (lane !== projection.lanes[projection.lanes.length - 1]) {
      const divider = document.createElement('div');
      divider.className = 'workflow-lane-divider';
      divider.setAttribute('role', 'separator');
      divider.setAttribute('aria-orientation', 'vertical');
      view.append(divider);
    }
  }

  host.replaceChildren(view);
}
