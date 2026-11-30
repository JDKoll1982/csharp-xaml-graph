import type { GraphModel } from '../../graph/model';
import type { ConventionViolation } from '../../conventions/scan';
import {
  CONVENTION_CATEGORIES,
  CONVENTION_CATEGORY_LABEL,
  CONVENTION_RULES,
  CONVENTION_SEVERITIES,
  conventionRule,
  type ConventionCategory,
  type ConventionRule,
  type ConventionSeverity,
} from '../../conventions/catalog';

/**
 * The graphical reading of the convention scan.
 *
 * It is one picture and one list. The tiles answer "how bad is it", the bars answer "where is it", and
 * the list answers "what exactly is wrong" — in that order, because that is the order the questions are
 * actually asked. Everything is plain markup and CSS: a chart library would be a dependency, a build
 * step and a licence for six bars.
 *
 * The functions that decide the numbers are separate from the ones that draw them, so the arithmetic
 * is tested without a DOM.
 */

export interface ConventionSummary {
  total: number;
  /** Files at least one violation points at. */
  files: number;
  /** Rules that found something, out of the whole catalogue. */
  rules: number;
  rulesInCatalogue: number;
  severity: Record<ConventionSeverity, number>;
  categories: ConventionCategoryBar[];
  /** Violations whose rule is not in the catalogue — only possible from a stale saved model. */
  unknown: number;
}

export interface ConventionCategoryBar {
  category: ConventionCategory;
  label: string;
  count: number;
  /** 0–1 of the tallest bar, so the bars compare against each other rather than against the total. */
  share: number;
  /** The worst severity in the category, which is what the bar is coloured by. */
  severity: ConventionSeverity | null;
}

export interface ConventionRuleRow {
  rule: ConventionRule;
  count: number;
  violations: ConventionViolation[];
}

const SEVERITY_RANK: Record<ConventionSeverity, number> = { high: 0, medium: 1, low: 2 };

const escapeHtml = (value: unknown): string => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

function worstSeverity(severities: ConventionSeverity[]): ConventionSeverity | null {
  let worst: ConventionSeverity | null = null;
  for (const severity of severities) {
    if (!worst || SEVERITY_RANK[severity] < SEVERITY_RANK[worst]) {
      worst = severity;
    }
  }
  return worst;
}

/** The tiles and the bars, in one pass, from the violations alone. */
export function summariseConventions(violations: ConventionViolation[]): ConventionSummary {
  const severity: Record<ConventionSeverity, number> = { high: 0, medium: 0, low: 0 };
  const files = new Set<string>();
  const rules = new Set<string>();
  const byCategory = new Map<ConventionCategory, ConventionSeverity[]>();
  let unknown = 0;

  for (const violation of violations) {
    const rule = conventionRule(violation.rule);
    if (!rule) {
      unknown += 1;
      continue;
    }
    severity[rule.severity] += 1;
    files.add(violation.file);
    rules.add(rule.id);
    byCategory.set(rule.category, [...(byCategory.get(rule.category) ?? []), rule.severity]);
  }

  const counts = CONVENTION_CATEGORIES.map((category) => ({
    category,
    label: CONVENTION_CATEGORY_LABEL[category],
    count: byCategory.get(category)?.length ?? 0,
    severity: worstSeverity(byCategory.get(category) ?? []),
  }));
  const tallest = Math.max(1, ...counts.map((entry) => entry.count));

  return {
    total: violations.length - unknown,
    files: files.size,
    rules: rules.size,
    rulesInCatalogue: CONVENTION_RULES.length,
    severity,
    categories: counts.map((entry) => ({
      ...entry,
      share: entry.count / tallest,
    })),
    unknown,
  };
}

/** The rules that found something, worst count first, each carrying its own violations. */
export function conventionRuleRows(violations: ConventionViolation[]): ConventionRuleRow[] {
  const byRule = new Map<string, ConventionViolation[]>();
  for (const violation of violations) {
    byRule.set(violation.rule, [...(byRule.get(violation.rule) ?? []), violation]);
  }

  const rows: ConventionRuleRow[] = [];
  for (const [id, found] of byRule) {
    const rule = conventionRule(id);
    if (!rule) {
      continue;
    }
    rows.push({
      rule,
      count: found.length,
      violations: [...found].sort((left, right) =>
        left.file.localeCompare(right.file) || left.line - right.line),
    });
  }

  return rows.sort((left, right) =>
    SEVERITY_RANK[left.rule.severity] - SEVERITY_RANK[right.rule.severity]
    || right.count - left.count
    || left.rule.title.localeCompare(right.rule.title));
}

/** Whose words a rule carries: the Microsoft publications that state it. */
function sourceChip(rule: ConventionRule): string {
  return [...new Set(rule.sources.map((source) => source.publisher))].join(' · ');
}

/**
 * The rule's citations, under the statement.
 *
 * A rule that cannot say where Microsoft states it is a preference, so the source list is part of the
 * rule rather than a footnote: the title links to the page, and the quote is what the detector was
 * written against.
 */
function renderSources(rule: ConventionRule): string {
  const items = rule.sources.map((source) =>
    '<li class="conv-source">'
    + `<a href="${escapeHtml(source.url)}" rel="noreferrer">${escapeHtml(source.title)}</a>`
    + `<span class="conv-source-publisher">${escapeHtml(source.publisher)}</span>`
    + `<q class="conv-source-quote">${escapeHtml(source.quote)}</q>`
    + '</li>').join('');
  return `<ul class="conv-sources">${items}</ul>`;
}

function tile(className: string, value: number | string, label: string): string {
  return `<div class="conv-tile ${className}">`
    + `<span class="conv-tile-value">${escapeHtml(value)}</span>`
    + `<span class="conv-tile-label">${escapeHtml(label)}</span>`
    + `</div>`;
}

function renderSummary(summary: ConventionSummary): string {
  if (summary.total === 0 && summary.unknown === 0) {
    return '<div class="conv-empty"><p class="muted">No convention violations. Every rule in the'
      + ` catalogue of ${summary.rulesInCatalogue} is satisfied.</p></div>`;
  }

  return '<div class="conv-tiles">'
    + tile('conv-tile-total', summary.total, summary.total === 1 ? 'violation' : 'violations')
    + tile('severity-high', summary.severity.high, 'high')
    + tile('severity-medium', summary.severity.medium, 'medium')
    + tile('severity-low', summary.severity.low, 'low')
    + tile('conv-tile-files', summary.files, summary.files === 1 ? 'file' : 'files')
    + tile('conv-tile-rules', `${summary.rules}/${summary.rulesInCatalogue}`, 'rules broken')
    + '</div>';
}

function renderChart(summary: ConventionSummary): string {
  const bars = summary.categories.map((entry) => {
    const severity = entry.severity ?? 'none';
    return `<button type="button" class="conv-bar-row" data-category="${entry.category}"`
      + ` aria-pressed="false" title="${escapeHtml(entry.label)}: ${entry.count}"`
      + `${entry.count === 0 ? ' disabled' : ''}>`
      + `<span class="conv-bar-label">${escapeHtml(entry.label)}</span>`
      + `<span class="conv-bar-track"><span class="conv-bar-fill severity-${severity}"`
      + ` style="width:${Math.round(entry.share * 100)}%"></span></span>`
      + `<span class="conv-bar-count">${entry.count}</span>`
      + '</button>';
  }).join('');

  return '<div class="conv-chart" role="group" aria-label="Violations by category">'
    + bars
    + '</div>';
}

function renderRule(row: ConventionRuleRow): string {
  const hits = row.violations.map((violation) => {
    return '<li class="conv-hit">'
      + `<button class="link" data-file="${escapeHtml(violation.file)}"`
      + ` data-line="${violation.line}">${escapeHtml(violation.file)}:${violation.line}</button>`
      + `<span class="conv-hit-detail">${escapeHtml(violation.detail)}</span>`
      + '</li>';
  }).join('');

  return `<li class="conv-rule severity-${row.rule.severity}" data-rule="${row.rule.id}"`
    + ` data-category="${row.rule.category}" data-count="${row.count}">`
    + '<button type="button" class="conv-rule-head" aria-expanded="false">'
    + `<span class="chip danger-${row.rule.severity}">${escapeHtml(row.rule.severity)}</span>`
    + `<span class="conv-rule-title">${escapeHtml(row.rule.title)}</span>`
    + `<span class="conv-agreement">${escapeHtml(sourceChip(row.rule))}</span>`
    + `<span class="conv-rule-count">${row.count}</span>`
    + '</button>'
    + `<p class="conv-rule-statement">${escapeHtml(row.rule.statement)}</p>`
    + renderSources(row.rule)
    + `<ul class="conv-hits" hidden>${hits}</ul>`
    + '</li>';
}

/**
 * The whole pane, as markup.
 *
 * `category` narrows the list to one bar; it is the only state the pane has, so it travels as an
 * argument rather than living in the module.
 */
export function renderConventions(
  model: GraphModel | null | undefined,
  category: ConventionCategory | null = null,
): string {
  if (!model) {
    return '<p class="muted">Run the analysis to see how the code measures against the documented'
      + ' conventions.</p>';
  }

  const violations = model.conventionViolations ?? [];
  const summary = summariseConventions(violations);
  const rows = conventionRuleRows(violations)
    .filter((row) => !category || row.rule.category === category);

  const list = rows.length === 0
    ? `<p class="muted">${category ? 'No violations in this category.' : 'Nothing to list.'}</p>`
    : `<ul class="conv-rules">${rows.map(renderRule).join('')}</ul>`;

  const filter = category
    ? `<button type="button" class="conv-clear" data-category="">Showing ${escapeHtml(CONVENTION_CATEGORY_LABEL[category])}`
      + ' &middot; show all</button>'
    : '';

  const unknown = summary.unknown > 0
    ? `<p class="muted">${summary.unknown} violation${summary.unknown === 1 ? '' : 's'} came from a rule`
      + ' this version of the extension does not know; re-run the analysis.</p>'
    : '';

  return '<div class="conv-pane">'
    + renderSummary(summary)
    + (summary.total > 0 ? renderChart(summary) : '')
    + filter
    + unknown
    + list
    + '</div>';
}

/** The one-line count the tab shows, so the badge needs no model of its own. */
export function conventionBadgeCount(model: GraphModel | null | undefined): number {
  return model?.conventionViolations?.length ?? 0;
}

/** The types the canvas marks, in the order the most-affected come first. */
export function conventionNodeCounts(model: GraphModel | null | undefined): Map<string, number> {
  const counts = new Map<string, number>();
  for (const violation of model?.conventionViolations ?? []) {
    if (!violation.nodeId) {
      continue;
    }
    counts.set(violation.nodeId, (counts.get(violation.nodeId) ?? 0) + 1);
  }
  return counts;
}

export { CONVENTION_SEVERITIES };

