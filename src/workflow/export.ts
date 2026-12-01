import type { DrawnSequence, DrawnStep, RiskRuleId } from './model';
import type { RepoRiskScan } from './repoRisks';
import { RISK_RULES } from './riskCatalog';

/**
 * The files a drawn sequence exports to.
 *
 * Built here rather than in the page so the extension, the tests and any future headless caller
 * write exactly the same bytes: the page only says which report and format the reader picked, and
 * the host asks this module for the content. Imports nothing from `vscode`, like the rest of
 * `src/workflow/`.
 */

export type WorkflowReportKind = 'sequence' | 'decisions' | 'risks';
export type WorkflowReportFormat = 'json' | 'csv' | 'markdown';

export const WORKFLOW_REPORT_KINDS: readonly WorkflowReportKind[] = ['sequence', 'decisions', 'risks'];
export const WORKFLOW_REPORT_FORMATS: readonly WorkflowReportFormat[] = ['json', 'csv', 'markdown'];

export const WORKFLOW_REPORT_TITLE: Record<WorkflowReportKind, string> = {
  sequence: 'Sequence',
  decisions: 'Decisions',
  risks: 'Risks',
};

/** The scope a report covers: the sequence on screen, or every C# file in the repository. */
export type WorkflowReportScope = 'sequence' | 'repo';

/** The file name a repository-wide risk report is saved under, before its extension. */
export const REPO_RISKS_FILE_STEM = 'repo-risks';

const RULE_BY_ID = new Map<RiskRuleId, (typeof RISK_RULES)[number]>(
  RISK_RULES.map((rule) => [rule.id, rule]),
);

/** One line describing what a repository-wide risk report covers, for the export hint. */
export const WORKFLOW_REPO_RISKS_DESCRIPTION =
  'Every risk spot the rules found in every C# file, not just the open sequence.';

export const WORKFLOW_REPORT_DESCRIPTION: Record<WorkflowReportKind, string> = {
  sequence: 'Every step and decision as drawn, with the marks the canvas shows.',
  decisions: 'One row per decision arm: the guard, the arm and the step it leads to.',
  risks: 'Every risk spot the rules found, with its rule, place and explanation.',
};

export const WORKFLOW_FORMAT_LABEL: Record<WorkflowReportFormat, string> = {
  json: 'JSON',
  csv: 'CSV',
  markdown: 'Markdown',
};

export const WORKFLOW_FORMAT_EXTENSION: Record<WorkflowReportFormat, string> = {
  json: 'json',
  csv: 'csv',
  markdown: 'md',
};

export interface WorkflowExport {
  title: string;
  fileName: string;
  format: WorkflowReportFormat;
  content: string;
  /** One line for the confirmation message, e.g. `12 steps, 3 decisions`. */
  summary: string;
}

/** What the page hands over: the projection it is showing, so the file matches the screen. */
export interface WorkflowExportRequest {
  report: WorkflowReportKind;
  format: WorkflowReportFormat;
  sequence: DrawnSequence;
}

const STEP_MARK: Record<string, string> = {
  boundary: 'leaves the workspace',
  unresolved: 'unresolved',
  repeat: 'repeat',
};

/** A step's marks as one short phrase, or empty when it carries none. */
function marksOf(step: DrawnStep): string {
  const marks: string[] = [];
  if (step.boundary) {
    marks.push(STEP_MARK.boundary);
  }
  if (step.unresolved) {
    marks.push(STEP_MARK.unresolved);
  }
  if (step.repeats) {
    marks.push(STEP_MARK.repeat);
  }
  if (step.riskIds.length > 0) {
    marks.push(`${step.riskIds.length} ${step.riskIds.length === 1 ? 'risk' : 'risks'}`);
  }
  return marks.join(', ');
}

/** A name safe for a file on every platform, from the sequence's entry label. */
function slugOf(sequence: DrawnSequence): string {
  const base = sequence.entry.label || `${sequence.entry.type}.${sequence.entry.method}`;
  const slug = base.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  return slug || 'sequence';
}

export function reportFileName(
  sequence: DrawnSequence,
  kind: WorkflowReportKind,
  format: WorkflowReportFormat,
): string {
  return `${slugOf(sequence)}-${kind}.${WORKFLOW_FORMAT_EXTENSION[format]}`;
}

/** One CSV cell: quoted when it holds a comma, a quote or a line break. */
function cell(value: string | number | boolean): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function csv(rows: (string | number | boolean)[][]): string {
  return `${rows.map((row) => row.map(cell).join(',')).join('\n')}\n`;
}

function sequenceJson(sequence: DrawnSequence): string {
  return `${JSON.stringify({
    entry: sequence.entry,
    steps: sequence.steps.map((step) => ({
      id: step.id,
      label: step.label,
      type: step.type,
      method: step.method,
      file: step.file,
      line: step.line,
      boundary: step.boundary,
      unresolved: step.unresolved,
      repeats: step.repeats,
      callerCount: step.callerCount,
      riskIds: step.riskIds,
    })),
    forks: sequence.forks.map((fork) => ({
      id: fork.id,
      guard: fork.guard,
      file: fork.file,
      line: fork.line,
      arms: fork.arms.map((arm) => ({
        label: arm.label,
        targetStepId: arm.targetStepId,
        rejoins: arm.rejoins,
      })),
    })),
    truncated: sequence.truncated,
    truncatedAt: sequence.truncatedAt ?? null,
    riskSpots: sequence.riskSpots,
  }, null, 2)}\n`;
}

function stepsCsv(sequence: DrawnSequence): string {
  const rows: (string | number | boolean)[][] = [
    ['id', 'label', 'type', 'file', 'line', 'boundary', 'unresolved', 'repeats', 'caller_count', 'risks'],
  ];
  for (const step of sequence.steps) {
    rows.push([
      step.id,
      step.label,
      step.type,
      step.file,
      step.line,
      step.boundary,
      step.unresolved,
      step.repeats,
      step.callerCount,
      step.riskIds.join(' '),
    ]);
  }
  return csv(rows);
}

function decisionsCsv(sequence: DrawnSequence): string {
  const byId = new Map(sequence.steps.map((step) => [step.id, step]));
  const rows: (string | number | boolean)[][] = [['file', 'line', 'guard', 'arm', 'leads_to', 'file_of_target', 'rejoins']];
  for (const fork of sequence.forks) {
    for (const arm of fork.arms) {
      const target = arm.targetStepId ? byId.get(arm.targetStepId) : undefined;
      rows.push([
        fork.file,
        fork.line,
        fork.guard,
        arm.label,
        target?.label ?? '',
        target?.file ?? '',
        arm.rejoins,
      ]);
    }
  }
  return csv(rows);
}

function risksCsv(sequence: DrawnSequence): string {
  const byId = new Map(sequence.steps.map((step) => [step.id, step]));
  const rows: (string | number | boolean)[][] = [['rule', 'file', 'line', 'step', 'subject', 'detail']];
  for (const spot of sequence.riskSpots) {
    rows.push([
      spot.ruleId,
      spot.file,
      spot.line,
      spot.stepId ? byId.get(spot.stepId)?.label ?? spot.stepId : '',
      spot.subject ?? '',
      spot.detail,
    ]);
  }
  return csv(rows);
}

function markdown(sequence: DrawnSequence): string {
  const lines = [
    `# ${sequence.entry.label}`,
    '',
    `- Starts as: ${sequence.entry.kind} (${sequence.entry.evidence})`,
    `- Declared at: ${sequence.entry.file}:${sequence.entry.line}`,
    `- Steps: ${sequence.steps.length}; decisions: ${sequence.forks.length}; risks: ${sequence.riskSpots.length}`,
  ];

  if (sequence.truncated) {
    lines.push(`- Cut short at: ${sequence.truncatedAt ?? 'the last step drawn'}`);
  }

  lines.push('', '## Steps', '');
  for (const step of sequence.steps) {
    const marks = marksOf(step);
    lines.push(`- **${step.label}** — ${step.file}:${step.line}${marks ? ` (${marks})` : ''}`);
  }

  lines.push('', '## Decisions', '');
  if (sequence.forks.length === 0) {
    lines.push('None: the sequence runs straight through.');
  }
  for (const fork of sequence.forks) {
    lines.push(`- \`${fork.guard}\` at ${fork.file}:${fork.line}`);
    for (const arm of fork.arms) {
      lines.push(`  - ${arm.label}${arm.rejoins ? ' (rejoins)' : ''}`);
    }
  }

  lines.push('', '## Risks', '');
  if (sequence.riskSpots.length === 0) {
    lines.push('None found by the risk rules.');
  }
  for (const spot of sequence.riskSpots) {
    lines.push(`- \`${spot.ruleId}\` at ${spot.file}:${spot.line} — ${spot.detail}`);
  }

  return `${lines.join('\n')}\n`;
}

/** The decisions as their own JSON array, so a consumer does not have to walk the sequence. */
function decisionsJson(sequence: DrawnSequence): string {
  const byId = new Map(sequence.steps.map((step) => [step.id, step]));
  return `${JSON.stringify(sequence.forks.map((fork) => ({
    guard: fork.guard,
    file: fork.file,
    line: fork.line,
    arms: fork.arms.map((arm) => ({
      label: arm.label,
      leadsTo: arm.targetStepId ? byId.get(arm.targetStepId)?.label ?? null : null,
      rejoins: arm.rejoins,
    })),
  })), null, 2)}\n`;
}

function risksJson(sequence: DrawnSequence): string {
  const byId = new Map(sequence.steps.map((step) => [step.id, step]));
  return `${JSON.stringify(sequence.riskSpots.map((spot) => ({
    rule: spot.ruleId,
    file: spot.file,
    line: spot.line,
    step: spot.stepId ? byId.get(spot.stepId)?.label ?? spot.stepId : null,
    subject: spot.subject ?? null,
    detail: spot.detail,
  })), null, 2)}\n`;
}

function jsonFor(kind: WorkflowReportKind, sequence: DrawnSequence): string {
  if (kind === 'decisions') {
    return decisionsJson(sequence);
  }
  if (kind === 'risks') {
    return risksJson(sequence);
  }
  return sequenceJson(sequence);
}

function csvFor(kind: WorkflowReportKind, sequence: DrawnSequence): string {
  if (kind === 'decisions') {
    return decisionsCsv(sequence);
  }
  if (kind === 'risks') {
    return risksCsv(sequence);
  }
  return stepsCsv(sequence);
}

function decisionsMarkdown(sequence: DrawnSequence): string {
  const byId = new Map(sequence.steps.map((step) => [step.id, step]));
  const lines = [`# Decisions in ${sequence.entry.label}`, ''];
  if (sequence.forks.length === 0) {
    lines.push('None: the sequence runs straight through.');
    return `${lines.join('\n')}\n`;
  }
  for (const fork of sequence.forks) {
    lines.push(`- \`${fork.guard}\` at ${fork.file}:${fork.line}`);
    for (const arm of fork.arms) {
      const target = arm.targetStepId ? byId.get(arm.targetStepId) : undefined;
      lines.push(`  - ${arm.label} → ${target?.label ?? 'no step'}${arm.rejoins ? ' (rejoins)' : ''}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

function risksMarkdown(sequence: DrawnSequence): string {
  const lines = [`# Risks in ${sequence.entry.label}`, ''];
  if (sequence.riskSpots.length === 0) {
    lines.push('None found by the risk rules.');
    return `${lines.join('\n')}\n`;
  }
  for (const spot of sequence.riskSpots) {
    lines.push(`- \`${spot.ruleId}\` at ${spot.file}:${spot.line} — ${spot.detail}`);
  }
  return `${lines.join('\n')}\n`;
}

function markdownFor(kind: WorkflowReportKind, sequence: DrawnSequence): string {
  if (kind === 'decisions') {
    return decisionsMarkdown(sequence);
  }
  if (kind === 'risks') {
    return risksMarkdown(sequence);
  }
  return markdown(sequence);
}

/**
 * Builds the file for one report and format.
 *
 * Every format names the same three subjects, so a reader who picked JSON can switch to CSV without
 * learning a second vocabulary. The summary is counted from the projection it was given, so a
 * filtered view exports what the reader sees rather than the whole sequence.
 */
export function buildWorkflowReport(
  kind: WorkflowReportKind,
  format: WorkflowReportFormat,
  sequence: DrawnSequence,
): WorkflowExport {
  const summary = `${sequence.steps.length} ${sequence.steps.length === 1 ? 'step' : 'steps'}, `
    + `${sequence.forks.length} ${sequence.forks.length === 1 ? 'decision' : 'decisions'}, `
    + `${sequence.riskSpots.length} ${sequence.riskSpots.length === 1 ? 'risk' : 'risks'}`;

  const content = format === 'json'
    ? jsonFor(kind, sequence)
    : format === 'csv' ? csvFor(kind, sequence) : markdownFor(kind, sequence);

  return {
    title: `${WORKFLOW_REPORT_TITLE[kind]} for ${sequence.entry.label}`,
    fileName: reportFileName(sequence, kind, format),
    format,
    content,
    summary,
  };
}

/* ---------------------------------------------------------------- repository-wide risks */

interface RepoRiskRow {
  rule: RiskRuleId;
  title: string;
  severity: string;
  file: string;
  line: number;
  subject: string | null;
  detail: string;
}

/** The spots as flat rows, each naming its rule's title and severity so a reader needs no lookup. */
function repoRiskRows(scan: RepoRiskScan): RepoRiskRow[] {
  return scan.riskSpots.map((spot) => ({
    rule: spot.ruleId,
    title: RULE_BY_ID.get(spot.ruleId)?.title ?? '',
    severity: RULE_BY_ID.get(spot.ruleId)?.severity ?? '',
    file: spot.file,
    line: spot.line,
    subject: spot.subject ?? null,
    detail: spot.detail,
  }));
}

function repoRisksJson(scan: RepoRiskScan): string {
  return `${JSON.stringify({
    filesScanned: scan.filesScanned,
    truncated: scan.truncated,
    totalRisks: scan.riskSpots.length,
    riskSpots: repoRiskRows(scan),
  }, null, 2)}\n`;
}

function repoRisksCsv(scan: RepoRiskScan): string {
  const rows: (string | number | boolean)[][] = [['rule', 'severity', 'file', 'line', 'subject', 'detail']];
  for (const row of repoRiskRows(scan)) {
    rows.push([row.rule, row.severity, row.file, row.line, row.subject ?? '', row.detail]);
  }
  return csv(rows);
}

function repoRisksMarkdown(scan: RepoRiskScan): string {
  const lines = [
    '# Repository risks',
    '',
    `- C# files scanned: ${scan.filesScanned}`,
    `- Risks: ${scan.riskSpots.length}`,
  ];
  if (scan.truncated) {
    lines.push(`- Cut short at: the first ${scan.riskSpots.length} spots`);
  }

  lines.push('');
  if (scan.riskSpots.length === 0) {
    lines.push('None found by the risk rules.');
    return `${lines.join('\n')}\n`;
  }
  for (const row of repoRiskRows(scan)) {
    lines.push(`- **${row.severity}** \`${row.rule}\` at ${row.file}:${row.line} — ${row.detail}`);
  }
  return `${lines.join('\n')}\n`;
}

/**
 * Builds the repository-wide risk report.
 *
 * It answers a different question from a sequence's risks — what the rules find anywhere in the
 * checkout — so it has its own file name and never claims to describe an entry point.
 */
export function buildRepoRisksReport(
  format: WorkflowReportFormat,
  scan: RepoRiskScan,
): WorkflowExport {
  const content = format === 'json'
    ? repoRisksJson(scan)
    : format === 'csv' ? repoRisksCsv(scan) : repoRisksMarkdown(scan);

  return {
    title: 'Repository risks',
    fileName: `${REPO_RISKS_FILE_STEM}.${WORKFLOW_FORMAT_EXTENSION[format]}`,
    format,
    content,
    summary: `${scan.riskSpots.length} ${scan.riskSpots.length === 1 ? 'risk' : 'risks'} `
      + `across ${scan.filesScanned} ${scan.filesScanned === 1 ? 'C# file' : 'C# files'}`,
  };
}
