/**
 * Pure query and validation-snapshot helpers for AI agents.
 *
 * Everything here is headless (no `vscode` dependency) so both the VS Code Language Model Tools and
 * the `out/query.js` CLI return the exact same structured answers across all three features:
 * dependency graph/findings, conventions, and workflow logic.
 */

import type { ConventionCategory, ConventionSeverity } from '../conventions/catalog';
import type { ConventionScanResult, ConventionViolation } from '../conventions/scan';
import type {
  EdgeKind,
  Finding,
  FindingKind,
  FindingSeverity,
  GraphEdge,
  GraphModel,
  GraphNode,
  NodeLayer,
} from '../graph/model';
import { openSequence } from '../workflow/index';
import type {
  DrawnFork,
  DrawnSequence,
  DrawnStep,
  EntryPoint,
  RiskRuleId,
  RiskSpot,
  StartKind,
  WorkflowIndex,
} from '../workflow/model';
import type { RepoRiskScan } from '../workflow/repoRisks';
import { RISK_RULES } from '../workflow/riskCatalog';
import { sequenceId } from '../workflow/tree';

type RiskSeverity = 'high' | 'medium' | 'low';

const RISK_RULE_BY_ID = new Map<RiskRuleId, (typeof RISK_RULES)[number]>(
  RISK_RULES.map((rule) => [rule.id, rule]),
);

export interface SummaryResult {
  dependency: {
    filesAnalysed: number;
    csharpFiles: number;
    xamlFiles: number;
    nodesByLayer: Record<string, number>;
    edgesByKind: Record<string, number>;
    findingsByKind: Record<string, number>;
    totalFindings: number;
    /** How many findings a documented exception covers; they are still listed (FR-076). */
    suppressedFindings: number;
  };
  conventions: {
    totalViolations: number;
    rulesTriggered: number;
    truncated: boolean;
    byCategory: Record<string, number>;
    bySeverity: Record<string, number>;
    /** How many violations a documented exception covers. */
    suppressedViolations: number;
  };
  workflows: {
    totalEntryPoints: number;
    byStartKind: Record<string, number>;
  };
}

export function conventionsFromModel(model: GraphModel): ConventionScanResult {
  const violations = model.conventionViolations ?? [];
  const rulesTriggered = new Set(violations.map((v) => v.rule)).size;
  return {
    violations,
    rulesTriggered,
    truncated: model.stats.truncated,
  };
}

export function querySummary(
  model: GraphModel,
  conventions: ConventionScanResult,
  workflowIndex: WorkflowIndex,
): SummaryResult {
  const nodesByLayer: Record<string, number> = {};
  for (const node of model.nodes) {
    nodesByLayer[node.layer] = (nodesByLayer[node.layer] ?? 0) + 1;
  }

  const edgesByKind: Record<string, number> = {};
  for (const edge of model.edges) {
    edgesByKind[edge.kind] = (edgesByKind[edge.kind] ?? 0) + 1;
  }

  const findingsByKind: Record<string, number> = {};
  for (const finding of model.findings) {
    findingsByKind[finding.kind] = (findingsByKind[finding.kind] ?? 0) + 1;
  }

  const byCategory: Record<string, number> = {};
  const bySeverity: Record<string, number> = {};
  for (const violation of conventions.violations) {
    byCategory[violation.category] = (byCategory[violation.category] ?? 0) + 1;
    bySeverity[violation.severity] = (bySeverity[violation.severity] ?? 0) + 1;
  }

  const byStartKind: Record<string, number> = {};
  for (const entry of workflowIndex.entryPoints) {
    byStartKind[entry.kind] = (byStartKind[entry.kind] ?? 0) + 1;
  }

  return {
    dependency: {
      filesAnalysed: model.stats.filesAnalysed,
      csharpFiles: model.stats.csharpFiles,
      xamlFiles: model.stats.xamlFiles,
      nodesByLayer,
      edgesByKind,
      findingsByKind,
      totalFindings: model.findings.length,
      suppressedFindings: model.findings.filter((finding) => finding.suppressed).length,
    },
    conventions: {
      totalViolations: conventions.violations.length,
      rulesTriggered: conventions.rulesTriggered,
      truncated: conventions.truncated,
      byCategory,
      bySeverity,
      suppressedViolations: conventions.violations.filter((violation) => violation.suppressed).length,
    },
    workflows: {
      totalEntryPoints: workflowIndex.entryPoints.length,
      byStartKind,
    },
  };
}

export interface TypeMatch {
  id: string;
  label: string;
  fullName: string;
  layer: NodeLayer;
  kind: string;
  module: string;
  location?: { file: string; line: number };
  xamlFile?: string;
  diRegistered: boolean;
  inCycle: boolean;
  problemCount: number;
  outgoing: { target: string; kind: EdgeKind; label?: string }[];
  incoming: { source: string; kind: EdgeKind; label?: string }[];
}

export interface SearchTypesOptions {
  query?: string;
  layer?: NodeLayer;
  module?: string;
  limit?: number;
}

export function queryDependencySearch(
  model: GraphModel,
  options: SearchTypesOptions = {},
): { totalMatches: number; results: TypeMatch[] } {
  const needle = options.query?.trim().toLowerCase() ?? '';
  const limit = Math.max(1, Math.min(200, options.limit ?? 25));

  const matched = model.nodes.filter((node) => {
    if (options.layer && node.layer !== options.layer) {
      return false;
    }
    if (options.module && !node.module.toLowerCase().includes(options.module.toLowerCase())) {
      return false;
    }
    if (!needle) {
      return true;
    }
    const haystack = [
      node.label,
      node.fullName,
      node.module,
      node.location?.file ?? '',
      node.xamlFile ?? '',
    ].join(' ').toLowerCase();
    return haystack.includes(needle);
  });

  const outBySource = new Map<string, GraphEdge[]>();
  const inByTarget = new Map<string, GraphEdge[]>();
  for (const edge of model.edges) {
    const out = outBySource.get(edge.source);
    if (out) {
      out.push(edge);
    } else {
      outBySource.set(edge.source, [edge]);
    }
    const inc = inByTarget.get(edge.target);
    if (inc) {
      inc.push(edge);
    } else {
      inByTarget.set(edge.target, [edge]);
    }
  }

  const results: TypeMatch[] = matched.slice(0, limit).map((node) => ({
    id: node.id,
    label: node.label,
    fullName: node.fullName,
    layer: node.layer,
    kind: node.kind,
    module: node.module,
    location: node.location,
    xamlFile: node.xamlFile,
    diRegistered: Boolean(node.diRegistered),
    inCycle: Boolean(node.inCycle),
    problemCount: node.problemCount ?? 0,
    outgoing: (outBySource.get(node.id) ?? []).map((e) => ({
      target: e.target,
      kind: e.kind,
      ...(e.label ? { label: e.label } : {}),
    })),
    incoming: (inByTarget.get(node.id) ?? []).map((e) => ({
      source: e.source,
      kind: e.kind,
      ...(e.label ? { label: e.label } : {}),
    })),
  }));

  return { totalMatches: matched.length, results };
}

export interface NeighborhoodResult {
  root?: GraphNode;
  hops: number;
  nodes: GraphNode[];
  edges: GraphEdge[];
  findings: Finding[];
}

export function queryTypeNeighborhood(
  model: GraphModel,
  typeName: string,
  hops = 1,
): NeighborhoodResult {
  const depth = Math.max(1, Math.min(4, hops));
  const needle = typeName.trim().toLowerCase();
  const root = model.nodes.find((n) => n.id.toLowerCase() === needle)
    ?? model.nodes.find((n) => n.fullName.toLowerCase() === needle)
    ?? model.nodes.find((n) => n.label.toLowerCase() === needle)
    ?? model.nodes.find((n) => n.fullName.toLowerCase().includes(needle));

  if (!root) {
    return { hops: depth, nodes: [], edges: [], findings: [] };
  }

  const visited = new Set<string>([root.id]);
  let frontier = new Set<string>([root.id]);

  for (let step = 0; step < depth; step += 1) {
    const next = new Set<string>();
    for (const edge of model.edges) {
      if (frontier.has(edge.source) && !visited.has(edge.target)) {
        visited.add(edge.target);
        next.add(edge.target);
      }
      if (frontier.has(edge.target) && !visited.has(edge.source)) {
        visited.add(edge.source);
        next.add(edge.source);
      }
    }
    frontier = next;
    if (frontier.size === 0) {
      break;
    }
  }

  const nodes = model.nodes.filter((n) => visited.has(n.id));
  const edges = model.edges.filter((e) => visited.has(e.source) && visited.has(e.target));
  const findings = model.findings.filter((f) => f.nodeIds.some((id) => visited.has(id)));

  return { root, hops: depth, nodes, edges, findings };
}

export interface FindingsQueryOptions {
  kind?: FindingKind;
  severity?: FindingSeverity;
  file?: string;
  query?: string;
  limit?: number;
}

export function queryDependencyFindings(
  model: GraphModel,
  options: FindingsQueryOptions = {},
): { totalMatches: number; findings: Finding[] } {
  const limit = Math.max(1, Math.min(500, options.limit ?? 100));
  const fileNeedle = options.file?.trim().toLowerCase() ?? '';
  const textNeedle = options.query?.trim().toLowerCase() ?? '';

  const matched = model.findings.filter((f) => {
    if (options.kind && f.kind !== options.kind) {
      return false;
    }
    if (options.severity && f.severity !== options.severity) {
      return false;
    }
    if (fileNeedle && !(f.location?.file ?? '').toLowerCase().includes(fileNeedle)) {
      return false;
    }
    if (textNeedle) {
      const hay = `${f.title} ${f.detail} ${f.nodeIds.join(' ')} ${f.location?.file ?? ''}`.toLowerCase();
      if (!hay.includes(textNeedle)) {
        return false;
      }
    }
    return true;
  });

  return { totalMatches: matched.length, findings: matched.slice(0, limit) };
}

export interface ConventionsQueryOptions {
  category?: ConventionCategory;
  severity?: ConventionSeverity;
  rule?: string;
  file?: string;
  query?: string;
  limit?: number;
}

export function queryConventionViolations(
  scan: ConventionScanResult,
  options: ConventionsQueryOptions = {},
): { totalMatches: number; truncated: boolean; violations: ConventionViolation[] } {
  const limit = Math.max(1, Math.min(500, options.limit ?? 100));
  const ruleNeedle = options.rule?.trim().toLowerCase() ?? '';
  const fileNeedle = options.file?.trim().toLowerCase() ?? '';
  const textNeedle = options.query?.trim().toLowerCase() ?? '';

  const matched = scan.violations.filter((v) => {
    if (options.category && v.category !== options.category) {
      return false;
    }
    if (options.severity && v.severity !== options.severity) {
      return false;
    }
    if (ruleNeedle && !v.rule.toLowerCase().includes(ruleNeedle)) {
      return false;
    }
    if (fileNeedle && !v.file.toLowerCase().includes(fileNeedle)) {
      return false;
    }
    if (textNeedle) {
      const hay = `${v.rule} ${v.title} ${v.detail} ${v.file}`.toLowerCase();
      if (!hay.includes(textNeedle)) {
        return false;
      }
    }
    return true;
  });

  return {
    totalMatches: matched.length,
    truncated: scan.truncated,
    violations: matched.slice(0, limit),
  };
}

export interface WorkflowListItem {
  id: string;
  label: string;
  type: string;
  method: string;
  file: string;
  line: number;
  startKind: StartKind;
  evidence: EntryPoint['evidence'];
}

export interface WorkflowsQueryOptions {
  query?: string;
  startKind?: StartKind;
  file?: string;
  limit?: number;
}

export function queryWorkflowList(
  index: WorkflowIndex,
  options: WorkflowsQueryOptions = {},
): { totalMatches: number; truncated: boolean; sequences: WorkflowListItem[] } {
  const limit = Math.max(1, Math.min(2000, options.limit ?? 100));
  const needle = options.query?.trim().toLowerCase() ?? '';
  const fileNeedle = options.file?.trim().toLowerCase() ?? '';

  const all: WorkflowListItem[] = index.entryPoints.map((entry) => ({
    id: sequenceId(entry.file, entry.type, entry.method),
    label: entry.label,
    type: entry.type,
    method: entry.method,
    file: entry.file,
    line: entry.line,
    startKind: entry.kind,
    evidence: entry.evidence,
  }));

  const matched = all.filter((item) => {
    if (options.startKind && item.startKind !== options.startKind) {
      return false;
    }
    if (fileNeedle && !item.file.toLowerCase().includes(fileNeedle)) {
      return false;
    }
    if (needle) {
      const hay = `${item.id} ${item.label} ${item.type} ${item.method} ${item.file}`.toLowerCase();
      if (!hay.includes(needle)) {
        return false;
      }
    }
    return true;
  });

  return {
    totalMatches: matched.length,
    truncated: matched.length > limit,
    sequences: matched.slice(0, limit),
  };
}

export interface WorkflowTraceResult {
  id: string;
  entry: EntryPoint;
  stepCount: number;
  forkCount: number;
  truncated: boolean;
  truncatedAt?: string;
  steps: DrawnStep[];
  forks: DrawnFork[];
  riskSpots: RiskSpot[];
}

export async function queryWorkflowTrace(
  index: WorkflowIndex,
  idOrQuery: string,
  read: (path: string) => Promise<string>,
  projectText?: string,
): Promise<WorkflowTraceResult> {
  // The list is capped for a reader; a trace lookup must reach every entry point, so it searches the
  // index itself rather than the paginated query.
  const all: WorkflowListItem[] = index.entryPoints.map((entry) => ({
    id: sequenceId(entry.file, entry.type, entry.method),
    label: entry.label,
    type: entry.type,
    method: entry.method,
    file: entry.file,
    line: entry.line,
    startKind: entry.kind,
    evidence: entry.evidence,
  }));
  const needle = idOrQuery.trim().toLowerCase();
  const exact = all.find((item) => item.id.toLowerCase() === needle);
  const partial = exact ?? all.find((item) =>
    item.label.toLowerCase() === needle
    || item.id.toLowerCase().includes(needle)
    || item.label.toLowerCase().includes(needle));

  if (!partial) {
    throw new Error(`No workflow sequence matched "${idOrQuery}".`);
  }

  const drawn: DrawnSequence = await openSequence(index, partial.id, read, projectText);
  return {
    id: drawn.id,
    entry: drawn.entry,
    stepCount: drawn.steps.length,
    forkCount: drawn.forks.length,
    truncated: drawn.truncated,
    ...(drawn.truncatedAt ? { truncatedAt: drawn.truncatedAt } : {}),
    steps: drawn.steps,
    forks: drawn.forks,
    riskSpots: drawn.riskSpots,
  };
}

export interface RepoRiskQueryOptions {
  rule?: string;
  severity?: RiskSeverity;
  file?: string;
  query?: string;
  limit?: number;
}

export interface RepoRiskRow {
  rule: RiskRuleId;
  title: string;
  severity: RiskSeverity;
  subject?: string;
  file: string;
  line: number;
  detail: string;
  /** True when a documented exception covers the spot; it is still listed with its reason. */
  suppressed?: boolean;
  suppressionReason?: string;
}

export interface RepoRisksResult {
  /** How many C# files the scan read. */
  filesScanned: number;
  /** True when the scan stopped at its cap. */
  truncated: boolean;
  /** The number of spots the scan found, before any filter. */
  totalSpots: number;
  /** How many spots the filters matched. */
  totalMatches: number;
  /** How many of the spots a documented exception covers. */
  suppressedSpots: number;
  /** One row per rule that fired, worst count first, so a reader sees the shape at a glance. */
  byRule: { rule: RiskRuleId; title: string; severity: RiskSeverity; count: number }[];
  riskSpots: RepoRiskRow[];
}

/**
 * Filters and shapes a repository-wide risk scan for an agent.
 *
 * The filters name what a spot is instead of where a reader is: a rule, a severity, a file. The
 * `byRule` counts describe the whole scan, so a filtered answer still says how much was left out.
 */
export function queryRepoRisks(
  scan: RepoRiskScan,
  options: RepoRiskQueryOptions = {},
): RepoRisksResult {
  const limit = Math.max(1, options.limit ?? 200);
  const ruleNeedle = options.rule?.trim().toLowerCase() ?? '';
  const fileNeedle = options.file?.trim().toLowerCase() ?? '';
  const needle = options.query?.trim().toLowerCase() ?? '';

  const rows: RepoRiskRow[] = scan.riskSpots.map((spot) => {
    const rule = RISK_RULE_BY_ID.get(spot.ruleId);
    return {
      rule: spot.ruleId,
      title: rule?.title ?? '',
      severity: rule?.severity ?? 'low',
      ...(spot.subject ? { subject: spot.subject } : {}),
      file: spot.file,
      line: spot.line,
      detail: spot.detail,
      ...(spot.suppressed ? { suppressed: true } : {}),
      ...(spot.suppressionReason ? { suppressionReason: spot.suppressionReason } : {}),
    };
  });

  const matched = rows.filter((row) => {
    if (ruleNeedle && !row.rule.toLowerCase().includes(ruleNeedle)) {
      return false;
    }
    if (options.severity && row.severity !== options.severity) {
      return false;
    }
    if (fileNeedle && !row.file.toLowerCase().includes(fileNeedle)) {
      return false;
    }
    if (needle) {
      const hay = `${row.rule} ${row.title} ${row.file} ${row.subject ?? ''} ${row.detail}`.toLowerCase();
      if (!hay.includes(needle)) {
        return false;
      }
    }
    return true;
  });

  const counts = new Map<RiskRuleId, number>();
  for (const row of rows) {
    counts.set(row.rule, (counts.get(row.rule) ?? 0) + 1);
  }
  const byRule = [...counts.entries()]
    .map(([rule, count]) => ({
      rule,
      title: RISK_RULE_BY_ID.get(rule)?.title ?? '',
      severity: RISK_RULE_BY_ID.get(rule)?.severity ?? ('low' as RiskSeverity),
      count,
    }))
    .sort((left, right) => right.count - left.count || left.rule.localeCompare(right.rule));

  return {
    filesScanned: scan.filesScanned,
    truncated: scan.truncated,
    totalSpots: rows.length,
    totalMatches: matched.length,
    suppressedSpots: rows.filter((row) => row.suppressed).length,
    byRule,
    riskSpots: matched.slice(0, limit),
  };
}

export interface ValidationSnapshot {
  generatedAt: string;
  summary: SummaryResult;
  dependencyFindings: Finding[];
  conventionViolations: ConventionViolation[];
  /**
   * The repository-wide risk scan — the same answer `--risks` gives — so the two commands cannot
   * disagree about whether a spot exists. A sequence's own spots are a subset of these.
   */
  repoRiskSpots: RepoRiskRow[];
  repoRiskSummary: {
    filesScanned: number;
    totalSpots: number;
    suppressedSpots: number;
    truncated: boolean;
  };
  workflowRisks: {
    sequenceId: string;
    entryLabel: string;
    entryFile: string;
    entryLine: number;
    truncated: boolean;
    riskSpots: RiskSpot[];
  }[];
}

export interface ValidationSnapshotOptions {
  maxDependencyFindings?: number;
  maxConventionViolations?: number;
  maxWorkflowSequences?: number;
  /** The repository-wide scan, when the caller already ran it. */
  repoRisks?: RepoRiskScan;
  maxRepoRiskSpots?: number;
}

/**
 * Collects findings across all three features in one structured payload so the running AI can
 * verify each finding against the actual codebase and report any false findings.
 */
export async function buildValidationSnapshot(
  model: GraphModel,
  conventions: ConventionScanResult,
  workflowIndex: WorkflowIndex,
  read: (path: string) => Promise<string>,
  projectText?: string,
  options: ValidationSnapshotOptions = {},
): Promise<ValidationSnapshot> {
  const maxDep = options.maxDependencyFindings ?? 200;
  const maxConv = options.maxConventionViolations ?? 200;
  const maxSeq = options.maxWorkflowSequences ?? 50;

  const summary = querySummary(model, conventions, workflowIndex);
  const dependencyFindings = model.findings.slice(0, maxDep);
  const conventionViolations = conventions.violations.slice(0, maxConv);

  const workflowRisks: ValidationSnapshot['workflowRisks'] = [];
  const entries = workflowIndex.entryPoints.slice(0, maxSeq);
  for (const entry of entries) {
    const id = sequenceId(entry.file, entry.type, entry.method);
    try {
      const drawn = await openSequence(workflowIndex, id, read, projectText);
      if (drawn.riskSpots.length > 0 || drawn.truncated) {
        workflowRisks.push({
          sequenceId: drawn.id,
          entryLabel: entry.label,
          entryFile: entry.file,
          entryLine: entry.line,
          truncated: drawn.truncated,
          riskSpots: drawn.riskSpots,
        });
      }
    } catch {
      // Skip unreadable sequences without aborting the snapshot.
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    summary,
    dependencyFindings,
    conventionViolations,
    repoRiskSpots: options.repoRisks
      ? queryRepoRisks(options.repoRisks, { limit: options.maxRepoRiskSpots ?? 500 }).riskSpots
      : [],
    repoRiskSummary: {
      filesScanned: options.repoRisks?.filesScanned ?? 0,
      totalSpots: options.repoRisks?.riskSpots.length ?? 0,
      suppressedSpots: (options.repoRisks?.riskSpots ?? []).filter((spot) => spot.suppressed).length,
      truncated: options.repoRisks?.truncated ?? false,
    },
    workflowRisks,
  };
}
