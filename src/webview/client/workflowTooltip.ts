import type { DrawnFork, DrawnStep } from '../../workflow/model';

/**
 * What hovering a step, a decision or a line says.
 *
 * The page's canvas answers the pointer with these builders: the markup is built here, without
 * touching the DOM, so the wording is testable and the canvas only positions the result.
 */

const escapeHtml = (value: unknown): string => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

/** The chips naming what is unusual about one step. */
function stepFlags(step: DrawnStep): { text: string; cls: string }[] {
  const flags: { text: string; cls: string }[] = [];
  if (step.boundary) {
    flags.push({ text: 'leaves the workspace', cls: 'flag-boundary' });
  }
  if (step.unresolved) {
    flags.push({ text: 'unresolved', cls: 'flag-unresolved' });
  }
  if (step.repeats) {
    flags.push({ text: 'repeat', cls: 'flag-repeat' });
  }
  if (step.riskIds.length > 0) {
    flags.push({ text: `${step.riskIds.length} risk${step.riskIds.length === 1 ? '' : 's'}`, cls: 'flag-risk' });
  }
  return flags;
}

/** The hover text for one step: what it is, where it lives, and what clicking it will do. */
export function renderStepTooltip(step: DrawnStep, expanded: boolean): string {
  const kind = step.type === 'on' ? 'event subscription' : 'step';
  const flags = stepFlags(step);
  const meta = flags.length === 0
    ? ''
    : `<div class="tip-meta">${flags
      .map((flag) => `<span class="${flag.cls}">${escapeHtml(flag.text)}</span>`)
      .join('')}</div>`;

  const callers = step.callerCount > 1
    ? `<div class="tip-counts">Reached from ${step.callerCount} call sites; drawn once.</div>`
    : '';

  const hint = step.type === 'on' && step.children && step.children.length > 0
    ? (expanded ? 'Click to fold this handler away' : 'Click to expand this handler in place')
    : 'Click to open the source at this line';

  return `<div class="tip-head"><strong>${escapeHtml(step.label)}</strong>`
    + `<span class="muted">${kind}</span></div>`
    + `<div class="tip-full">${escapeHtml(step.file)}:${step.line}</div>`
    + meta
    + callers
    + `<div class="tip-hint muted">${hint}</div>`;
}

/** The hover text for a decision: its guard, where it is, and where each arm leads. */
export function renderForkTooltip(fork: DrawnFork, targetLabel: (id: string | null) => string): string {
  const arms = fork.arms
    .map((arm) => `<li><span class="muted">${escapeHtml(arm.label)}</span>`
      + ` → ${escapeHtml(arm.targetStepId ? targetLabel(arm.targetStepId) : 'nothing drawn')}</li>`)
    .join('');

  return `<div class="tip-head"><strong>${escapeHtml(fork.guard)}</strong>`
    + '<span class="muted">decision</span></div>'
    + `<div class="tip-full">${escapeHtml(fork.file)}:${fork.line}</div>`
    + `<ul class="tip-arms">${arms}</ul>`
    + '<div class="tip-hint muted">Click a decision row in the side panel to centre this fork</div>';
}

export type WorkflowLineKind = 'spine' | 'decision' | 'arm' | 'boundary';

export interface WorkflowLineSummary {
  kind: WorkflowLineKind;
  /** The stroke's colour, for the swatch that ties the tooltip to the line. */
  colour: string;
  from: string;
  to: string;
  fromFile?: string;
  toFile?: string;
  /** The guard an arm edge carries. */
  armLabel?: string;
}

const LINE_KIND_LABEL: Record<WorkflowLineKind, string> = {
  spine: 'Sequence link',
  decision: 'Into a decision',
  arm: 'Decision arm',
  boundary: 'Leaves the workspace',
};

const LINE_KIND_MEANING: Record<WorkflowLineKind, string> = {
  spine: 'the next call on the path.',
  decision: 'the path reaches a fork here; each arm leaves the fork.',
  arm: 'this arm is taken when its guard holds.',
  boundary: 'the call leaves the workspace, so the walk stops here.',
};

/** The hover text for one drawn line. */
export function renderLineTooltip(summary: WorkflowLineSummary): string {
  const label = LINE_KIND_LABEL[summary.kind];
  const arm = summary.armLabel
    ? `<div class="tip-meta"><span class="muted">guard: ${escapeHtml(summary.armLabel)}</span></div>`
    : '';
  const evidence = [summary.fromFile, summary.toFile].filter((file) => file)
    .map((file) => `<div class="tip-counts">${escapeHtml(file)}</div>`)
    .join('');

  return `<div class="tip-edge-head">`
    + `<span class="tip-swatch" style="background:${escapeHtml(summary.colour)}"></span>`
    + `<span class="tip-edge-kind">${escapeHtml(label)}</span></div>`
    + `<div class="tip-edge-pair"><strong>${escapeHtml(summary.from)}</strong>`
    + ` <span class="muted">→</span> <strong>${escapeHtml(summary.to)}</strong></div>`
    + arm
    + `<div class="tip-meta"><span class="muted">${escapeHtml(LINE_KIND_MEANING[summary.kind])}</span></div>`
    + evidence;
}
