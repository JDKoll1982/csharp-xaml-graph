import { describe, expect, it } from 'vitest';
import type { GraphModel } from '../../src/graph/model';
import {
  buildReport,
  reportFileName,
  reportHint,
  REPORT_FORMATS,
  REPORT_KINDS,
  type ReportSource,
  type VisibleReport,
} from '../../src/webview/client/reports';
import { finding, graphEdge, graphModel, graphNode } from '../support/model';

const model: GraphModel = graphModel({
  nodes: [
    graphNode({ id: 'N.A', label: 'A', layer: 'view', module: 'Views', location: { file: 'A.cs', line: 3 } }),
    graphNode({ id: 'N.B', label: 'B', layer: 'viewmodel', module: 'Core', diRegistered: true, inCycle: true }),
    graphNode({ id: 'N.C', label: 'C', layer: 'service', module: 'Core', problemCount: 1 }),
  ],
  edges: [
    graphEdge({ id: 'e1', source: 'N.A', target: 'N.B', kind: 'binds' }),
    graphEdge({ id: 'e2', source: 'N.A', target: 'N.B', kind: 'injects' }),
    graphEdge({ id: 'e3', source: 'N.B', target: 'N.C', kind: 'injects' }),
  ],
  findings: [
    finding({
      id: 'f1',
      kind: 'cycle',
      severity: 'high',
      title: 'Cycle of 2: A, B',
      detail: 'They point at each other, which is a problem, plainly.',
      nodeIds: ['N.A', 'N.B'],
      edgeIds: ['e2'],
      location: { file: 'B.cs', line: 1 },
    }),
    finding({
      id: 'f2',
      kind: 'unused-type',
      severity: 'medium',
      title: 'Unused class: C',
      detail: 'Nothing refers to it.',
      nodeIds: ['N.C'],
    }),
  ],
  cleanup: { cycles: 1, deadBindings: 0, unboundViews: 0, unusedTypes: 1, unusedMembers: 0 },
  stats: {
    filesAnalysed: 3,
    csharpFiles: 2,
    xamlFiles: 1,
    parseErrors: 0,
    parseWarnings: 0,
    elapsedMs: 11,
    truncated: false,
  },
});

const visible: VisibleReport = {
  exportedAt: '2026-01-01T00:00:00.000Z',
  scope: { description: 'whole workspace', layout: 'grid', layers: ['view', 'viewmodel', 'service'] },
  workspace: model.workspace,
  generatedAt: model.generatedAt,
  nodes: model.nodes,
  edges: model.edges,
  findings: model.findings,
  cleanup: model.cleanup,
  modelTotals: model.cleanup,
  stats: { ...model.stats, visibleNodes: 3, visibleEdges: 3, totalNodes: 3, totalEdges: 3 },
  warnings: [],
};

const source: ReportSource = { model, visible };

const report = (kind: Parameters<typeof buildReport>[0], format: Parameters<typeof buildReport>[1]) =>
  buildReport(kind, format, source);

describe('report names', () => {
  it('names every report, in every format, with the extension that format needs', () => {
    const names = REPORT_KINDS.flatMap((kind) => REPORT_FORMATS.map((format) => reportFileName(kind, format)));
    expect(names).toEqual([
      'dependency-graph-view.json', 'dependency-graph-view.csv', 'dependency-graph-view.md',
      'dependency-graph.json', 'dependency-graph.csv', 'dependency-graph.md',
      'cleanup-findings.json', 'cleanup-findings.csv', 'cleanup-findings.md',
      'module-summary.json', 'module-summary.csv', 'module-summary.md',
      'dependency-matrix.json', 'dependency-matrix.csv', 'dependency-matrix.md',
      'convention-violations.json', 'convention-violations.csv', 'convention-violations.md',
    ]);
  });

  it('describes the pick in the flyout hint', () => {
    expect(reportHint('findings', 'csv')).toBe('cleanup-findings.csv · problems in the current view');
  });
});

describe('the visible report', () => {
  it('stays byte-identical to the shape export has always written', () => {
    expect(report('visible', 'json').content).toBe(JSON.stringify(visible, null, 2));
    expect(report('visible', 'json').summary).toBe('3 types, 3 links');
  });

  it('writes one CSV row per type, with its degree and source', () => {
    const rows = report('visible', 'csv').content.trim().split('\n');
    expect(rows[0]).toBe('id,label,fullName,layer,module,kind,diRegistered,inCycle,problems,file,line,outgoing,incoming');
    expect(rows[1]).toBe('N.A,A,N.A,view,Views,class,,,0,A.cs,3,2,0');
    expect(rows[2]).toBe('N.B,B,N.B,viewmodel,Core,class,yes,yes,0,,,1,2');
  });

  it('writes a Markdown page with the counts, the modules and the findings', () => {
    const page = report('visible', 'markdown').content;
    expect(page).toContain('# C#/XAML dependency graph — whole workspace');
    expect(page).toContain('| Types | 3 |');
    expect(page).toContain('## Modules');
    expect(page).toContain('| Core | 2 | 0 | 1 | 1 | 0 | 0 | 1 | 3 | 2 |');
    expect(page).toContain('## Findings');
    expect(page).toContain('| Cycle | high | Cycle of 2: A, B |');
  });
});

describe('the whole-workspace report', () => {
  it('carries the model, minus the profile evidence the graph export never writes', () => {
    const withEvidence = graphModel({
      ...model,
      profileEvidence: { nameSuffixes: [], namePrefixes: [], namespaceSegments: [], calls: [], baseTypes: [], methodAttributes: [], fieldAttributes: [], xamlRootTags: [], csharpFiles: 2, xamlFiles: 1 },
    });
    const content = buildReport('workspace', 'json', { model: withEvidence, visible }).content;
    const parsed = JSON.parse(content) as Record<string, unknown>;
    expect(parsed.report).toBe('workspace');
    expect(parsed.nodes).toHaveLength(3);
    expect(parsed).not.toHaveProperty('profileEvidence');
  });
});

describe('the findings report', () => {
  it('quotes a field that carries the separator instead of breaking the row', () => {
    const rows = report('findings', 'csv').content.trim().split('\n');
    expect(rows).toHaveLength(3);
    expect(rows[1]).toBe('cycle,high,"Cycle of 2: A, B","They point at each other, which is a problem, plainly.",B.cs,1,N.A N.B');
  });

  it('ships the edges a finding cites, so the file can prove the cycle it claims', () => {
    const parsed = JSON.parse(report('findings', 'json').content) as {
      findings: unknown[];
      edges: { id: string }[];
      counts: Record<string, number>;
    };
    expect(parsed.findings).toHaveLength(2);
    expect(parsed.edges.map((edge) => edge.id)).toEqual(['e2']);
    expect(parsed.counts).toMatchObject({ cycles: 1, unusedTypes: 1 });
  });

  it('lists the five cleanup counts over the view', () => {
    const page = report('findings', 'markdown').content;
    expect(page).toContain('# Cleanup findings — whole workspace');
    expect(page).toContain('| Cycles | 1 |');
    expect(page).toContain('| Unused types | 1 |');
  });
});

describe('the module and matrix reports', () => {
  it('counts each module once, with its outgoing and incoming links', () => {
    const parsed = JSON.parse(report('modules', 'json').content) as {
      modules: { module: string; nodes: number; outgoing: number; incoming: number; findings: number }[];
    };
    expect(parsed.modules).toEqual([
      { module: 'Core', nodes: 2, views: 0, viewModels: 1, services: 1, models: 0, external: 0, outgoing: 1, incoming: 3, findings: 2 },
      { module: 'Views', nodes: 1, views: 1, viewModels: 0, services: 0, models: 0, external: 0, outgoing: 2, incoming: 0, findings: 1 },
    ]);
  });

  it('draws the matrix as a grid while it still fits on a page', () => {
    const page = report('matrix', 'markdown').content;
    expect(page).toContain('| From \\ To | Core | Views |');
    expect(page).toContain('| Core | 1 |  |');
    expect(page).toContain('| Views | 2 |  |');
  });

  it('writes one CSV row per module pair, which pivots into a matrix', () => {
    expect(report('matrix', 'csv').content).toBe('from,to,links\nCore,Core,1\nViews,Core,2\n');
  });

  it('falls back to one row per link once the grid would be unreadable', () => {
    const many = Array.from({ length: 14 }, (_, index) => `M${index}`);
    const wide = graphModel({
      nodes: many.map((name) => graphNode({ id: `N.${name}`, module: name })),
      edges: many.slice(1).map((name, index) => graphEdge({
        id: `w${index}`,
        source: `N.${many[index]}`,
        target: `N.${name}`,
        kind: 'reference',
      })),
    });
    const page = buildReport('matrix', 'markdown', {
      model: wide,
      visible: { ...visible, nodes: wide.nodes, edges: wide.edges, findings: [] },
    }).content;
    expect(page).toContain('| From | To | Links |');
    expect(page).toContain('| M0 | M1 | 1 |');
    expect(page).not.toContain('From \\ To');
  });
});

describe('a conventions report', () => {
  const violation = {
    id: 'demo:src/A.cs:3',
    rule: 'naming.private-field-underscore',
    category: 'naming' as const,
    severity: 'high' as const,
    title: 'Private field is not written _camelCase',
    detail: 'Private field `count` is not written `_camelCase`.',
    file: 'src/A.cs',
    line: 3,
    nodeId: 'N.A',
  };

  const withConventions = (conventions: unknown[]): ReportSource => ({
    model: { ...model, conventionViolations: conventions } as GraphModel,
    visible: { ...visible, conventions } as unknown as VisibleReport,
  });

  it('lists the violations as Markdown with the rule, the place and where the rule comes from', () => {
    const content = buildReport('conventions', 'markdown', withConventions([violation])).content;

    expect(content).toContain('## Violations');
    expect(content).toContain('src/A.cs');
    expect(content).toContain('## Where each rule comes from');
  });

  it('says there are none when the view holds no violation', () => {
    const content = buildReport('conventions', 'markdown', withConventions([])).content;

    expect(content).toContain('_No convention violations._');
  });
});

describe('a suppressed finding in a report', () => {
  it('stays listed, marked with the reason the repository recorded', () => {
    const suppressed = {
      ...finding({
        id: 'f3',
        kind: 'cycle' as const,
        severity: 'low' as const,
        title: 'Cycle of 2: A and B',
        detail: 'They point at each other.',
        nodeIds: ['N.A', 'N.B'],
        location: { file: 'B.cs', line: 1 },
      }),
      suppressed: true,
      suppressionReason: 'the compositions root builds the page',
    };

    const content = buildReport('workspace', 'markdown', {
      model: { ...model, findings: [...model.findings, suppressed] } as GraphModel,
      visible: { ...visible, findings: [...model.findings, suppressed] } as unknown as VisibleReport,
    }).content;

    expect(content).toContain('suppressed');
    expect(content).toContain('the compositions root builds the page');
  });
});
describe('every report kind, in every format', () => {
  it('builds a named document with content', () => {
    for (const kind of REPORT_KINDS) {
      for (const format of REPORT_FORMATS) {
        const built = report(kind, format);
        expect(built.fileName.length).toBeGreaterThan(0);
        expect(built.content.length).toBeGreaterThan(0);
      }
    }
  });

  it('describes every kind and format for the picker', () => {
    for (const kind of REPORT_KINDS) {
      for (const format of REPORT_FORMATS) {
        expect(reportHint(kind, format).length).toBeGreaterThan(0);
        expect(reportFileName(kind, format).length).toBeGreaterThan(0);
      }
    }
  });
});
