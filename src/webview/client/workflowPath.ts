/**
 * The Decisions view: decisions as the structure, with each linear stretch between them standing as
 * one row that opens to its original steps.
 *
 * The row never says more than the model recorded. An arm with no target reads "unknown step", a
 * rejoin appears only where the arm rejoins, and a loop is drawn as a repeat mark rather than as a
 * branch (FR-014, FR-016).
 */
import type { DrawnSequence, PathNode } from '../../workflow/model';
import { decisionOf, projectDecisions, segmentSteps } from '../../workflow/views/paths';
import { stepById } from '../../workflow/views/shared';
import { notifyWorkflowState, type WorkflowModeContext } from './workflowState';
import { WORKFLOW_CLASS } from './workflowStyle';

/** Which segments the reader has opened, for the sequence on screen. */
let openSegments = new Set<string>();
let openSegmentsFor: string | undefined;

/** A new sequence restarts the segment ids, so the open set is dropped with them (FR-002). */
function syncSegments(sequenceId: string): void {
  if (openSegmentsFor !== sequenceId) {
    openSegmentsFor = sequenceId;
    openSegments = new Set<string>();
  }
}

function row(classes: string, text?: string): HTMLElement {
  const element = document.createElement('div');
  element.className = classes;
  if (text !== undefined) {
    element.textContent = text;
  }
  return element;
}

function decisionCard(node: PathNode, sequence: DrawnSequence, ctx: WorkflowModeContext): HTMLElement {
  // The node id names the fork it was built from, so the card selects that fork without a lookup.
  const forkId = node.id.startsWith('path-') ? node.id.slice('path-'.length) : node.id;
  const card = row(`${WORKFLOW_CLASS.card}${ctx.state.selectedId === forkId ? ` ${WORKFLOW_CLASS.selected}` : ''}`);
  card.dataset.nodeId = node.id;

  const head = document.createElement('button');
  head.type = 'button';
  head.className = `${WORKFLOW_CLASS.row}${ctx.state.selectedId === forkId ? ` ${WORKFLOW_CLASS.selected}` : ''}`;
  head.dataset.recordId = forkId;
  head.title = `Decision at ${node.file}:${node.line}`;
  head.addEventListener('click', () => ctx.select(forkId));
  head.addEventListener('dblclick', () => ctx.reveal(node.file, node.line));
  if (ctx.state.search && `${node.guard ?? ''} ${node.file}`.toLowerCase().includes(ctx.state.search.toLowerCase())) {
    head.classList.add('match');
  }
  head.append(row(WORKFLOW_CLASS.guard, node.guard ?? 'decision'));
  card.append(head);

  for (const arm of node.arms) {
    const outcome = arm.targetId
      ? `leads to ${stepById(sequence, arm.targetId)?.label ?? arm.targetId}`
      : 'leads to an unknown step';
    const rejoin = arm.rejoins ? ', rejoins' : '';
    card.append(row(WORKFLOW_CLASS.arm, `${arm.label}: ${outcome}${rejoin}`));
  }

  return card;
}

/** The state marks a stretch carries, so no failed or repeated step hides inside a segment (FR-006). */
function segmentBadges(steps: readonly { boundary: boolean; unresolved: boolean; repeats: boolean; riskIds: string[] }[]): string[] {
  const marks: string[] = [];
  if (steps.some((step) => step.unresolved)) {
    marks.push('unresolved');
  }
  if (steps.some((step) => step.boundary)) {
    marks.push('boundary');
  }
  if (steps.some((step) => step.repeats)) {
    marks.push('repeat');
  }
  if (steps.some((step) => step.riskIds.length > 0)) {
    marks.push('risk');
  }
  return marks;
}

function segmentRow(node: PathNode, sequence: DrawnSequence, ctx: WorkflowModeContext): HTMLElement {
  const open = openSegments.has(node.id);
  const members = segmentSteps(sequence, node);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = WORKFLOW_CLASS.row;
  button.dataset.nodeId = node.id;
  button.setAttribute('aria-expanded', String(open));
  button.title = open ? 'Hide these steps' : 'Show the steps in this stretch';
  if (ctx.state.search && node.stepIds.some((id) => {
    const member = members.find((step) => step.id === id);
    return member ? `${member.label} ${member.file}`.toLowerCase().includes(ctx.state.search.toLowerCase()) : false;
  })) {
    button.classList.add('match');
  }
  button.addEventListener('click', () => {
    if (open) {
      openSegments.delete(node.id);
    } else {
      openSegments.add(node.id);
    }
    // Opening a segment changes what is on screen without changing the selection.
    notifyWorkflowState();
  });
  button.addEventListener('dblclick', () => ctx.reveal(node.file, node.line));

  const count = node.stepIds.length;
  button.append(row(WORKFLOW_CLASS.segment, `${count} ${count === 1 ? 'step' : 'steps'} from ${node.file}`));
  for (const mark of segmentBadges(members)) {
    const badge = row(`workflow-badge badge-${mark}`, mark);
    button.append(badge);
  }
  return button;
}

/** Draws the branch-first list, expanding a segment to the exact steps it stands for. */
export function renderPath(host: HTMLElement, sequence: DrawnSequence, ctx: WorkflowModeContext): void {
  syncSegments(sequence.id);
  const nodes = projectDecisions(sequence);
  const view = document.createElement('div');
  view.className = `${WORKFLOW_CLASS.view} mode-decisions-view`;

  if (nodes.length === 0) {
    view.append(row(WORKFLOW_CLASS.empty, 'This sequence has no steps to walk.'));
    host.replaceChildren(view);
    return;
  }

  for (const node of nodes) {
    if (node.kind === 'decision') {
      view.append(decisionCard(node, sequence, ctx));
      continue;
    }

    view.append(segmentRow(node, sequence, ctx));
    if (openSegments.has(node.id)) {
      const list = row(WORKFLOW_CLASS.arm);
      for (const step of segmentSteps(sequence, node)) {
        const line = document.createElement('button');
        line.type = 'button';
        line.className = `${WORKFLOW_CLASS.row}${ctx.state.selectedId === step.id ? ` ${WORKFLOW_CLASS.selected}` : ''}`;
        line.dataset.recordId = step.id;
        line.textContent = `${step.label} · ${step.file}:${step.line}`;
        line.addEventListener('click', () => ctx.select(step.id));
        list.append(line);
      }
      view.append(list);
    }
  }

  host.replaceChildren(view);
}
