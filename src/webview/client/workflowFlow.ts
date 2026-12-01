/**
 * The Flow view's one piece of its own chrome: the rail of cards that stand for a stretch of the
 * sequence, and the report of what the canvas should draw once a card is closed.
 *
 * The rail never invents a card. It draws exactly what `projectFlow` allows, and the canvas receives
 * a sequence with only those members left out, so the drawing and the rail always agree (FR-004).
 */
import type { DrawnSequence, FlowGroup } from '../../workflow/model';
import { collapseFlow, flowGroups, projectFlow } from '../../workflow/views/flow';
import type { WorkflowModeContext } from './workflowState';
import { WORKFLOW_CLASS } from './workflowStyle';

function countsLine(group: FlowGroup): string {
  const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;
  return [
    plural(group.stepCount, 'step', 'steps'),
    plural(group.fileCount, 'file', 'files'),
    plural(group.decisionCount, 'decision', 'decisions'),
    plural(group.riskCount, 'risk', 'risks'),
  ].join(' · ');
}

/**
 * Whether a card stands closed.
 *
 * An ownership card is closed by its own id. A handler card is closed exactly when its `on` step's
 * children are not open, so opening the card and opening the handler are the same act and the card
 * can never claim to be open while the drawing still hides its steps (FR-004).
 */
function isClosed(group: FlowGroup, ctx: WorkflowModeContext): boolean {
  if (group.reason === 'ownership') {
    return ctx.state.collapsed.has(group.id);
  }
  const owner = group.id.slice('group-'.length);
  return !ctx.state.expanded.has(owner);
}

function card(group: FlowGroup, ctx: WorkflowModeContext): HTMLButtonElement {
  const closed = isClosed(group, ctx);
  const holdsSelection = ctx.state.selectedId !== null && group.stepIds.includes(ctx.state.selectedId);

  const button = document.createElement('button');
  button.type = 'button';
  button.className = `${WORKFLOW_CLASS.group}${holdsSelection ? ` ${WORKFLOW_CLASS.selected}` : ''}`;
  button.dataset.groupId = group.id;
  button.setAttribute('aria-pressed', String(closed));
  button.title = closed
    ? `Open ${group.label} and show its ${group.stepCount} steps`
    : `Close ${group.label} into one card`;

  const head = document.createElement('span');
  head.textContent = `${closed ? '▸' : '▾'} ${group.label}`;

  const counts = document.createElement('span');
  counts.className = 'workflow-group-counts';
  counts.textContent = countsLine(group);

  button.append(head, counts);
  button.addEventListener('click', () => {
    if (group.reason === 'ownership') {
      ctx.toggleGroup(group.id);
    } else {
      ctx.toggleHandler(group.id.slice('group-'.length));
    }
  });
  return button;
}

/**
 * Draws the rail and reports the sequence the canvas should show.
 *
 * A closed card's members are reported as hidden rather than deleted, so opening the card restores
 * them in their original order with their original ids (FR-004, FR-021).
 */
export function renderFlow(
  host: HTMLElement,
  sequence: DrawnSequence,
  ctx: WorkflowModeContext,
): DrawnSequence {
  // A handler card is closed exactly when its `on` step's children are not open, so the card and
  // the drawing can never disagree about what is on screen (FR-004).
  const collapsed = new Set(ctx.state.collapsed);
  for (const group of flowGroups(sequence)) {
    if (group.reason !== 'ownership' && !ctx.state.expanded.has(group.id.slice('group-'.length))) {
      collapsed.add(group.id);
    }
  }

  const projection = projectFlow(sequence, collapsed);

  let rail = host.querySelector<HTMLDivElement>('.workflow-rail');
  if (!rail) {
    rail = document.createElement('div');
    rail.className = 'workflow-rail';
    rail.setAttribute('role', 'group');
    rail.setAttribute('aria-label', 'Groups');
    host.append(rail);
  }
  rail.replaceChildren(...projection.groups.map((group) => card(group, ctx)));
  rail.hidden = projection.groups.length === 0;

  return collapseFlow(sequence, projection);
}
