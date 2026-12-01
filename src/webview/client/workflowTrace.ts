/**
 * The Trace view: numbered rows in walk order, each naming the record it reproduces, with the
 * inspector reporting the selected one.
 *
 * Rows are real buttons, so a keyboard user tabs to a record and opens it with Enter or Space, and a
 * click always means "select this record", never "navigate away" (FR-025).
 */
import type { DrawnFork, DrawnSequence, TraceRow } from '../../workflow/model';
import { projectTrace } from '../../workflow/views/trace';
import { forkById, stepById } from '../../workflow/views/shared';
import type { WorkflowModeContext } from './workflowState';
import { WORKFLOW_CLASS } from './workflowStyle';

/** The record a row's plain-language line describes, for the row title. */
function titleOf(sequence: DrawnSequence, row: TraceRow): string {
  if (row.kind !== 'fork') {
    const step = stepById(sequence, row.recordId);
    const type = step?.declaringType ? `${step.declaringType}.` : '';
    return `${type}${row.label} at ${row.file}:${row.line}`;
  }
  return `Decision at ${row.file}:${row.line}`;
}

function badge(text: string): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = `${WORKFLOW_CLASS.badge} badge-${text}`;
  span.textContent = text;
  return span;
}

/** The arms of a decision, stating only the target the model recorded and never a guessed one. */
function armsOf(sequence: DrawnSequence, forkId: string): HTMLElement {
  // The row exists only because the fork does, so the lookup always finds it.
  const decision = forkById(sequence, forkId) as DrawnFork;
  const list = document.createElement('div');
  list.className = WORKFLOW_CLASS.arm;
  for (const arm of decision.arms) {
    const line = document.createElement('span');
    const target = arm.targetStepId ? stepById(sequence, arm.targetStepId) : null;
    const where = target ? `leads to ${target.label}` : 'leads to an unknown step';
    const rejoin = arm.rejoins ? ', rejoins' : arm.targetStepId ? '' : ', ends here';
    line.textContent = `${arm.label}: ${where}${rejoin}`;
    list.append(line);
  }
  return list;
}

/** A compact mark for what a row is, so a kind survives a monochrome theme (FR-006, FR-009). */
const KIND_MARK: Record<TraceRow['kind'], { glyph: string; title: string }> = {
  step: { glyph: '•', title: 'method call' },
  on: { glyph: '↳', title: 'event subscription' },
  fork: { glyph: '⑂', title: 'decision' },
};

function kindMark(row: TraceRow): HTMLElement {
  const mark = document.createElement('span');
  mark.className = 'workflow-kind';
  mark.setAttribute('aria-hidden', 'true');
  mark.title = KIND_MARK[row.kind].title;
  mark.textContent = KIND_MARK[row.kind].glyph;
  return mark;
}

function rowElement(sequence: DrawnSequence, row: TraceRow, ctx: WorkflowModeContext, query: string): HTMLElement {
  const container = document.createElement('div');
  container.style.paddingLeft = `${row.depth * 16}px`;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = `${WORKFLOW_CLASS.row}${ctx.state.selectedId === row.recordId ? ` ${WORKFLOW_CLASS.selected}` : ''}`
    + `${row.kind === 'fork' ? ' is-fork' : ''}`;
  button.dataset.recordId = row.recordId;
  button.title = titleOf(sequence, row);
  if (query && `${row.label} ${row.file}`.toLowerCase().includes(query.toLowerCase())) {
    button.classList.add('match');
  }

  const index = document.createElement('span');
  index.className = WORKFLOW_CLASS.index;
  index.textContent = String(row.index);

  const label = document.createElement('span');
  label.className = row.kind === 'fork' ? WORKFLOW_CLASS.guard : 'workflow-label';
  label.textContent = row.label;

  const where = document.createElement('span');
  where.className = WORKFLOW_CLASS.muted;
  where.textContent = `${row.file}:${row.line}`;

  button.append(kindMark(row), index, label, where, ...row.badges.map((flag) => badge(flag)));
  button.addEventListener('click', () => ctx.select(row.recordId));
  button.addEventListener('dblclick', () => ctx.reveal(row.file, row.line));

  if (row.badges.includes('handler')) {
    const open = ctx.state.expanded.has(row.recordId);
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'workflow-toggle';
    toggle.dataset.toggleId = row.recordId;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.title = open ? 'Hide the handler steps' : 'Show the handler steps';
    toggle.textContent = open ? '▾ handler' : '▸ handler';
    toggle.addEventListener('click', () => ctx.toggleHandler(row.recordId));
    // A sibling, never a child: a button inside a button is invalid and fires both handlers.
    container.append(button, toggle);
  } else {
    container.append(button);
  }

  if (row.kind === 'fork') {
    container.append(armsOf(sequence, row.recordId));
  }

  return container;
}

/** Draws the outline: one row per record, in the order the walk produced them. */
export function renderTrace(host: HTMLElement, sequence: DrawnSequence, ctx: WorkflowModeContext): void {
  const projection = projectTrace(sequence, ctx.state.expanded);
  const view = document.createElement('div');
  view.className = `${WORKFLOW_CLASS.view} mode-trace-view`;

  if (projection.rows.length === 0) {
    const empty = document.createElement('p');
    empty.className = WORKFLOW_CLASS.empty;
    empty.textContent = 'This sequence has no steps to trace.';
    view.append(empty);
  } else {
    for (const row of projection.rows) {
      view.append(rowElement(sequence, row, ctx, ctx.state.search));
    }
  }

  host.replaceChildren(view);
}
