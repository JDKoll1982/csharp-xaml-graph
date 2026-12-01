import {
  FINDING_LABEL,
  type CleanupSummary,
  type ConventionViolation,
  type Finding,
  type GraphEdge,
  type GraphModel,
  type GraphNode,
  type GraphStats,
  type NodeLayer,
} from '../../graph/model';
import { CONVENTION_CATEGORY_LABEL, conventionRule } from '../../conventions/catalog';

/**
 * The reports the export flyout can write, and the three formats it can write them in.
 *
 * The file is built here rather than in the extension: the page is the only side that knows which
 * graph is on screen, so it can say exactly what it wrote. The host only chooses where the bytes go.
 */
export type ReportKind = 'visible' | 'workspace' | 'findings' | 'modules' | 'matrix' | 'conventions';

export type ReportFormat = 'json' | 'csv' | 'markdown';

export const REPORT_KINDS: readonly ReportKind[] =
  ['visible', 'workspace', 'findings', 'modules', 'matrix', 'conventions'];

export const REPORT_FORMATS: readonly ReportFormat[] = ['json', 'csv', 'markdown'];

export const REPORT_TITLE: Record<ReportKind, string> = {
  visible: 'Visible graph',
  workspace: 'Whole workspace graph',
  findings: 'Cleanup findings',
  modules: 'Module summary',
  matrix: 'Dependency matrix',
  conventions: 'Convention violations',
};

/** What each report covers, in the words the flyout uses. */
export const REPORT_DESCRIPTION: Record<ReportKind, string> = {
  visible: 'what is on screen now',
  workspace: 'every analysed type',
  findings: 'problems in the current view',
  modules: 'counts for each module',
  matrix: 'module to module links',
  conventions: 'every documented convention the code breaks',
};

const REPORT_FILE: Record<ReportKind, string> = {
  visible: 'dependency-graph-view',
  workspace: 'dependency-graph',
  findings: 'cleanup-findings',
  modules: 'module-summary',
  matrix: 'dependency-matrix',
  conventions: 'convention-violations',
};

const FORMAT_EXTENSION: Record<ReportFormat, string> = {
  json: 'json',
  csv: 'csv',
  markdown: 'md',
};

/** The name a report is saved under, with the extension its format requires. */
export function reportFileName(kind: ReportKind, format: ReportFormat): string {
  return `${REPORT_FILE[kind]}.${FORMAT_EXTENSION[format]}`;
}

/** The line the flyout shows under the choices, naming the file the current pick would write. */
export function reportHint(kind: ReportKind, format: ReportFormat): string {
  return `${reportFileName(kind, format)} · ${REPORT_DESCRIPTION[kind]}`;
}

/** The filters that produced a picture. `visible` carries them all; a wider report carries only what applies. */
export interface ReportScope {
  description: string;
  layout?: string;
  density?: string;
  labels?: string;
  layers?: string[];
  edgeKinds?: string[];
  module?: string;
  search?: string;
  focus?: string | null;
  focusDepth?: number;
  hideUnconnected?: boolean;
  onlyProblems?: boolean;
  scope?: readonly string[] | null;
  scopeExact?: boolean;
  unpackedGroups?: string[];
  cardOrder?: string;
  cardPorts?: boolean;
  foldedCards?: string[];
}

export interface ReportStats extends GraphStats {
  visibleNodes: number;
  visibleEdges: number;
  hiddenUnconnected?: number;
  totalNodes?: number;
  totalEdges?: number;
}

/** The visible subgraph the page drew, plus the filters that produced it. */
export interface VisibleReport {
  exportedAt: string;
  scope: ReportScope;
  workspace: string;
  generatedAt: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
  findings: Finding[];
  cleanup: CleanupSummary;
  modelTotals: CleanupSummary;
  stats: ReportStats;
  warnings: string[];
}

export interface ReportSource {
  model: GraphModel;
  visible: VisibleReport;
}

/** A report ready to be written: everything the host needs and nothing it has to compute. */
export interface ExportReport {
  kind: ReportKind;
  format: ReportFormat;
  fileName: string;
  /** Human name for the confirmation message. */
  title: string;
  /** One clause about the contents, e.g. "12 types, 18 links". */
  summary: string;
  content: string;
}

/** The rows every report is cut from; a report picks the scope and then reads these. */
interface ReportData {
  workspace: string;
  generatedAt: string;
  scope: ReportScope;
  nodes: GraphNode[];
  edges: GraphEdge[];
  findings: Finding[];
  cleanup: CleanupSummary;
  modelTotals: CleanupSummary;
  stats: ReportStats;
  warnings: string[];
  /**
   * The convention scan, which is about the whole repository rather than about what is drawn, so it is
   * the same list in every report that carries it.
   */
  conventions: ConventionViolation[];
}

interface ModuleRow {
  module: string;
  nodes: number;
  views: number;
  viewModels: number;
  services: number;
  models: number;
  external: number;
  outgoing: number;
  incoming: number;
  findings: number;
}

interface MatrixLink {
  from: string;
  to: string;
  links: number;
}

const LAYER_COLUMN: Record<NodeLayer, 'views' | 'viewModels' | 'services' | 'models' | 'external'> = {
  view: 'views',
  viewmodel: 'viewModels',
  service: 'services',
  model: 'models',
  external: 'external',
};

/** Past this many modules a grid stops fitting on a page, so the matrix falls back to one row per link. */
const MATRIX_GRID_LIMIT = 12;

export function buildReport(kind: ReportKind, format: ReportFormat, source: ReportSource): ExportReport {
  const data = dataset(kind, source);
  return {
    kind,
    format,
    fileName: reportFileName(kind, format),
    title: REPORT_TITLE[kind],
    summary: summarise(kind, data),
    content: format === 'json'
      ? jsonDocument(kind, data, source)
      : format === 'csv' ? csvDocument(kind, data) : markdownDocument(kind, data),
  };
}

/** Only `workspace` widens beyond what is drawn; every other report describes the current view. */
function dataset(kind: ReportKind, source: ReportSource): ReportData {
  const conventions = source.model.conventionViolations ?? [];
  if (kind !== 'workspace') {
    return { ...source.visible, conventions };
  }
  const { model } = source;
  return {
    workspace: model.workspace,
    generatedAt: model.generatedAt,
    scope: { description: 'whole workspace' },
    nodes: model.nodes,
    edges: model.edges,
    findings: model.findings,
    cleanup: model.cleanup,
    modelTotals: model.cleanup,
    conventions,
    stats: {
      ...model.stats,
      visibleNodes: model.nodes.length,
      visibleEdges: model.edges.length,
      totalNodes: model.nodes.length,
      totalEdges: model.edges.length,
    },
    // `profileEvidence` is deliberately left out: the model keeps it for the profile prompts only.
    warnings: model.warnings,
  };
}

function summarise(kind: ReportKind, data: ReportData): string {
  if (kind === 'findings') {
    return `${data.findings.length} findings`;
  }
  if (kind === 'conventions') {
    const rules = new Set(data.conventions.map((violation) => violation.rule));
    return `${data.conventions.length} violations across ${rules.size} rules`;
  }
  if (kind === 'modules') {
    return `${moduleRows(data).length} modules`;
  }
  if (kind === 'matrix') {
    return `${matrixLinks(data).length} module links`;
  }
  return `${data.nodes.length} types, ${data.edges.length} links`;
}

/* ------------------------------------------------------------------ conventions */

/** One row per rule, worst first, carrying the rule's provenance so the file is self-explanatory. */
function conventionRows(data: ReportData): {
  rule: string;
  title: string;
  category: string;
  severity: string;
  sources: string;
  count: number;
  statement: string;
}[] {
  const counts = new Map<string, number>();
  for (const violation of data.conventions) {
    counts.set(violation.rule, (counts.get(violation.rule) ?? 0) + 1);
  }

  return [...counts.entries()]
    .map(([id, count]) => {
      const rule = conventionRule(id);
      return {
        rule: id,
        title: rule?.title ?? id,
        category: rule ? CONVENTION_CATEGORY_LABEL[rule.category] : '',
        severity: rule?.severity ?? '',
        sources: rule
          ? [...new Set(rule.sources.map((source) => `${source.publisher} (${source.url})`))].join(' · ')
          : '',
        count,
        statement: rule?.statement ?? '',
      };
    })
    .sort((left, right) => right.count - left.count || left.rule.localeCompare(right.rule));
}

/* ------------------------------------------------------------------ json */

function jsonDocument(kind: ReportKind, data: ReportData, source: ReportSource): string {
  if (kind === 'visible') {
    // The shape the export has always written, so a script reading it keeps working.
    return JSON.stringify(source.visible, null, 2);
  }

  const exportedAt = new Date().toISOString();
  if (kind === 'workspace') {
    return JSON.stringify({
      exportedAt,
      report: 'workspace',
      workspace: data.workspace,
      generatedAt: data.generatedAt,
      nodes: data.nodes,
      edges: data.edges,
      findings: data.findings,
      cleanup: data.cleanup,
      modelTotals: data.modelTotals,
      stats: data.stats,
      warnings: data.warnings,
    }, null, 2);
  }

  if (kind === 'findings') {
    // A finding cites the edges that prove it, so they travel with it. Without them the file would
    // claim cycles it does not contain.
    const cited = new Set(data.findings.flatMap((finding) => finding.edgeIds ?? []));
    return JSON.stringify({
      exportedAt,
      report: 'findings',
      workspace: data.workspace,
      generatedAt: data.generatedAt,
      scope: data.scope,
      counts: data.cleanup,
      modelTotals: data.modelTotals,
      findings: data.findings,
      edges: data.edges.filter((edge) => cited.has(edge.id)),
    }, null, 2);
  }

  if (kind === 'conventions') {
    return JSON.stringify({
      exportedAt,
      report: 'conventions',
      workspace: data.workspace,
      generatedAt: data.generatedAt,
      rules: conventionRows(data),
      violations: data.conventions,
    }, null, 2);
  }

  if (kind === 'modules') {
    return JSON.stringify({
      exportedAt,
      report: 'modules',
      workspace: data.workspace,
      generatedAt: data.generatedAt,
      scope: data.scope,
      modules: moduleRows(data),
      modelTotals: data.modelTotals,
    }, null, 2);
  }

  const links = matrixLinks(data);
  return JSON.stringify({
    exportedAt,
    report: 'matrix',
    workspace: data.workspace,
    generatedAt: data.generatedAt,
    scope: data.scope,
    modules: matrixModules(links),
    links,
  }, null, 2);
}

/* ------------------------------------------------------------------ csv */

function csvCell(value: unknown): string {
  const text = value === undefined || value === null ? '' : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function csv(header: readonly string[], rows: readonly unknown[][]): string {
  return `${[header, ...rows].map((row) => row.map(csvCell).join(',')).join('\n')}\n`;
}

function csvDocument(kind: ReportKind, data: ReportData): string {
  if (kind === 'conventions') {
    return csv(
      ['rule', 'category', 'severity', 'sources', 'title', 'file', 'line', 'detail'],
      data.conventions.map((violation) => {
        const rule = conventionRule(violation.rule);
        return [
          violation.rule,
          rule ? CONVENTION_CATEGORY_LABEL[rule.category] : '',
          violation.severity,
          rule ? [...new Set(rule.sources.map((source) => source.url))].join(' ') : '',
          violation.title,
          violation.file,
          violation.line,
          violation.detail,
        ];
      }),
    );
  }

  if (kind === 'findings') {
    return csv(
      ['kind', 'severity', 'title', 'detail', 'file', 'line', 'types'],
      data.findings.map((finding) => [
        finding.kind,
        finding.severity,
        finding.title,
        // A suppressed finding stays in the report, marked with the reason a reviewer can read (FR-076).
        finding.suppressed ? `suppressed — ${finding.suppressionReason ?? ''}` : finding.detail,
        finding.location?.file ?? '',
        finding.location?.line ?? '',
        finding.nodeIds.join(' '),
      ]),
    );
  }

  if (kind === 'modules') {
    return csv(
      ['module', 'types', 'views', 'viewModels', 'services', 'models', 'external', 'outgoing', 'incoming', 'findings'],
      moduleRows(data).map((row) => [
        row.module, row.nodes, row.views, row.viewModels, row.services, row.models, row.external,
        row.outgoing, row.incoming, row.findings,
      ]),
    );
  }

  if (kind === 'matrix') {
    return csv(['from', 'to', 'links'], matrixLinks(data).map((link) => [link.from, link.to, link.links]));
  }

  const outgoing = new Map<string, number>();
  const incoming = new Map<string, number>();
  for (const edge of data.edges) {
    outgoing.set(edge.source, (outgoing.get(edge.source) ?? 0) + 1);
    incoming.set(edge.target, (incoming.get(edge.target) ?? 0) + 1);
  }
  return csv(
    ['id', 'label', 'fullName', 'layer', 'module', 'kind', 'diRegistered', 'inCycle', 'problems', 'file', 'line', 'outgoing', 'incoming'],
    data.nodes.map((node) => [
      node.id,
      node.label,
      node.fullName,
      node.layer,
      node.module,
      node.kind,
      node.diRegistered ? 'yes' : '',
      node.inCycle ? 'yes' : '',
      node.problemCount ?? 0,
      node.location?.file ?? '',
      node.location?.line ?? '',
      outgoing.get(node.id) ?? 0,
      incoming.get(node.id) ?? 0,
    ]),
  );
}

/* ------------------------------------------------------------------ markdown */

function mdCell(value: unknown): string {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function mdTable(header: readonly string[], rows: readonly unknown[][]): string {
  const line = (cells: readonly unknown[]): string => `| ${cells.map(mdCell).join(' | ')} |`;
  return [line(header), `| ${header.map(() => '---').join(' | ')} |`, ...rows.map(line)].join('\n');
}

function markdownDocument(kind: ReportKind, data: ReportData): string {
  const heading = kind === 'visible' || kind === 'workspace'
    ? 'C#/XAML dependency graph'
    : REPORT_TITLE[kind];
  const parts: string[] = [
    `# ${heading} — ${data.scope.description}`,
    '',
    `Exported ${new Date().toISOString()}${data.workspace ? ` from \`${data.workspace}\`` : ''}.`,
    '',
  ];

  if (kind === 'visible' || kind === 'workspace') {
    const rows = moduleRows(data);
    parts.push(
      mdTable(['Measure', 'Count'], [
        ['Types', data.nodes.length],
        ['Links', data.edges.length],
        ['Findings', data.findings.length],
        ['Modules', rows.length],
        ['Files analysed', data.stats.filesAnalysed],
      ]),
      '',
    );
    if (rows.length > 0) {
      parts.push('## Modules', '', moduleTable(rows), '');
    }
    if (data.findings.length > 0) {
      parts.push('## Findings', '', findingsTable(data.findings), '');
    }
    return parts.join('\n');
  }

  if (kind === 'conventions') {
    const rows = conventionRows(data);
    parts.push(
      mdTable(['Severity', 'Count'], [
        ['High', data.conventions.filter((violation) => violation.severity === 'high').length],
        ['Medium', data.conventions.filter((violation) => violation.severity === 'medium').length],
        ['Low', data.conventions.filter((violation) => violation.severity === 'low').length],
        ['Rules broken', rows.length],
      ]),
      '',
    );
    if (rows.length === 0) {
      parts.push('_No convention violations._', '');
      return parts.join('\n');
    }
    parts.push(
      '## Rules',
      '',
      mdTable(
        ['Rule', 'Severity', 'Source', 'Count'],
        rows.map((row) => [row.title, row.severity, row.sources, row.count]),
      ),
      '',
      '## Violations',
      '',
      mdTable(
        ['Rule', 'File', 'Line', 'What was found'],
        data.conventions.map((violation) => [
          violation.title, violation.file, violation.line, violation.detail,
        ]),
      ),
      '',
      '## Where each rule comes from',
      '',
      mdTable(
        ['Rule', 'Source', 'Requires'],
        rows.map((row) => [row.title, row.sources, row.statement]),
      ),
      '',
    );
    return parts.join('\n');
  }

  if (kind === 'findings') {
    parts.push(
      mdTable(['Kind', 'Count'], [
        ['Cycles', data.cleanup.cycles],
        ['Dead bindings', data.cleanup.deadBindings],
        ['Unbound views', data.cleanup.unboundViews],
        ['Unused types', data.cleanup.unusedTypes],
        ['Unused members', data.cleanup.unusedMembers],
      ]),
      '',
      '## Findings',
      '',
      data.findings.length > 0 ? findingsTable(data.findings) : '_No findings in this view._',
      '',
    );
    return parts.join('\n');
  }

  if (kind === 'modules') {
    const rows = moduleRows(data);
    parts.push(rows.length > 0 ? moduleTable(rows) : '_No modules in this view._', '');
    return parts.join('\n');
  }

  const links = matrixLinks(data);
  parts.push(links.length > 0 ? matrixTable(links) : '_No links in this view._', '');
  return parts.join('\n');
}

function moduleTable(rows: readonly ModuleRow[]): string {
  return mdTable(
    ['Module', 'Types', 'Views', 'View models', 'Services', 'Models', 'External', 'Out', 'In', 'Findings'],
    rows.map((row) => [
      row.module, row.nodes, row.views, row.viewModels, row.services, row.models, row.external,
      row.outgoing, row.incoming, row.findings,
    ]),
  );
}

function findingsTable(findings: readonly Finding[]): string {
  return mdTable(
    ['Kind', 'Severity', 'Finding', 'Detail', 'Where'],
    findings.map((finding) => [
      FINDING_LABEL[finding.kind],
      // A suppressed finding stays listed, marked with the reason a reviewer can read (FR-076).
      finding.suppressed ? `${finding.severity} (suppressed)` : finding.severity,
      finding.title,
      finding.suppressed
        ? `${finding.detail} — suppressed: ${finding.suppressionReason ?? ''}`
        : finding.detail,
      finding.location ? `${finding.location.file}:${finding.location.line}` : '',
    ]),
  );
}

function matrixTable(links: readonly MatrixLink[]): string {
  const modules = matrixModules(links);
  if (modules.length > MATRIX_GRID_LIMIT) {
    return mdTable(['From', 'To', 'Links'], links.map((link) => [link.from, link.to, link.links]));
  }
  const counts = new Map(links.map((link) => [`${link.from}\u0000${link.to}`, link.links]));
  return mdTable(
    ['From \\ To', ...modules],
    modules.map((from) => [from, ...modules.map((to) => counts.get(`${from}\u0000${to}`) ?? '')]),
  );
}

/* ------------------------------------------------------------------ derivation */

function moduleRows(data: ReportData): ModuleRow[] {
  const rows = new Map<string, ModuleRow>();
  const row = (name: string): ModuleRow => {
    const existing = rows.get(name);
    if (existing) {
      return existing;
    }
    const created: ModuleRow = {
      module: name,
      nodes: 0,
      views: 0,
      viewModels: 0,
      services: 0,
      models: 0,
      external: 0,
      outgoing: 0,
      incoming: 0,
      findings: 0,
    };
    rows.set(name, created);
    return created;
  };

  const byId = new Map(data.nodes.map((node) => [node.id, node]));
  for (const node of data.nodes) {
    const target = row(node.module);
    target.nodes += 1;
    target[LAYER_COLUMN[node.layer]] += 1;
  }
  for (const edge of data.edges) {
    const from = byId.get(edge.source);
    const to = byId.get(edge.target);
    if (from) {
      row(from.module).outgoing += 1;
    }
    if (to) {
      row(to.module).incoming += 1;
    }
  }
  for (const finding of data.findings) {
    // One finding counts once per module it points at, however many of its nodes live there.
    const modules = new Set(finding.nodeIds
      .map((id) => byId.get(id)?.module)
      .filter((name): name is string => Boolean(name)));
    for (const name of modules) {
      row(name).findings += 1;
    }
  }

  return [...rows.values()].sort((a, b) => a.module.localeCompare(b.module));
}

function matrixLinks(data: ReportData): MatrixLink[] {
  const byId = new Map(data.nodes.map((node) => [node.id, node]));
  const counts = new Map<string, MatrixLink>();
  for (const edge of data.edges) {
    const from = byId.get(edge.source);
    const to = byId.get(edge.target);
    if (!from || !to) {
      continue;
    }
    const key = `${from.module}\u0000${to.module}`;
    const existing = counts.get(key);
    if (existing) {
      existing.links += 1;
    } else {
      counts.set(key, { from: from.module, to: to.module, links: 1 });
    }
  }
  return [...counts.values()].sort(
    (a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to),
  );
}

function matrixModules(links: readonly MatrixLink[]): string[] {
  const names = new Set<string>();
  for (const link of links) {
    names.add(link.from);
    names.add(link.to);
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

/* -------------------------------------------------------------- fix prompts */

/** The row kinds a fix prompt can be built from (FR-048). */
export type FixPromptKind = 'cycle' | 'risk' | 'convention';

/** What a copied prompt needs: where the finding is, and what surrounds it (FR-049). */
export interface FixPromptSource {
  kind: FixPromptKind;
  /** The finding's own headline. */
  title: string;
  /** One sentence naming what was found. */
  detail: string;
  file: string;
  line: number;
  /** The edges the finding cites, when it cites any. */
  edges?: readonly string[];
  /** The guard or condition that leads to the finding, when there is one. */
  guard?: string;
  /** The rule ids in force: the risk or convention rule, and any active profile rule. */
  rules?: readonly string[];
}

/**
 * A Markdown prompt naming the finding, its exact place, and the rules behind it.
 *
 * It is written for a reader who has not seen this extension: the file and line come first, then what
 * involves them, then the rules, so pasting it into an assistant needs no explanation.
 */
export function buildFixPrompt(source: FixPromptSource): string {
  const lines: string[] = [
    `## Fix: ${source.title}`,
    '',
    source.detail,
    '',
    `**Where**: \`${source.file}:${source.line}\``,
  ];

  if (source.edges?.length) {
    lines.push('', '**Involved edges**:');
    for (const edge of source.edges) {
      lines.push(`- ${edge}`);
    }
  }

  if (source.guard) {
    lines.push('', `**Guard**: ${source.guard}`);
  }

  if (source.rules?.length) {
    lines.push('', '**Rules in force**:');
    for (const rule of source.rules) {
      lines.push(`- ${rule}`);
    }
  }

  lines.push('', '**Ask**: change the code at that place so the finding no longer applies, and keep every other behaviour the same.');
  return lines.join('\n');
}
