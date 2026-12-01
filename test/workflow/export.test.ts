import { describe, expect, it } from 'vitest';
import {
  buildRepoRisksReport,
  buildWorkflowReport,
  reportFileName,
  WORKFLOW_REPORT_FORMATS,
  WORKFLOW_REPORT_KINDS,
} from '../../src/workflow/export';
import type { DrawnSequence } from '../../src/workflow/model';
import type { RepoRiskScan } from '../../src/workflow/repoRisks';

const sequence: DrawnSequence = {
  id: 'seq',
  entry: {
    type: 'App.MainPage',
    method: 'OnSave',
    file: 'Views/MainPage.xaml.cs',
    line: 5,
    kind: 'UI event',
    evidence: 'xaml-handler',
    label: 'OnSave',
  },
  steps: [
    {
      id: 'step-0',
      label: 'Save',
      type: 'step',
      method: 'Save',
      file: 'Services/Store.cs',
      line: 6,
      boundary: false,
      unresolved: false,
      repeats: false,
      callerCount: 2,
      riskIds: [],
    },
    {
      id: 'step-1',
      label: 'Notify',
      type: 'step',
      method: 'Notify',
      file: 'Services/Store.cs',
      line: 9,
      boundary: true,
      unresolved: false,
      repeats: false,
      callerCount: 1,
      riskIds: ['workflow.catch-all'],
    },
  ],
  forks: [{
    id: 'fork-0',
    kind: 'if',
    guard: 'flag',
    file: 'Services/Store.cs',
    line: 7,
    arms: [
      { id: 'arm-0', label: 'flag', targetStepId: 'step-0', rejoins: true, stepIds: [] },
      { id: 'arm-1', label: 'else', targetStepId: 'step-1', rejoins: false, stepIds: [] },
    ],
  }],
  truncated: true,
  truncatedAt: 'Notify',
  riskSpots: [{
    ruleId: 'workflow.catch-all',
    stepId: 'step-1',
    file: 'Services/Store.cs',
    line: 11,
    subject: 'project.nullable-enabled',
    detail: 'This catch names no exception type, so it catches everything, "quoted".',
  }],
};

describe('reportFileName', () => {
  it('names the file after the entry and the report, for every format', () => {
    expect(reportFileName(sequence, 'sequence', 'json')).toBe('OnSave-sequence.json');
    expect(reportFileName(sequence, 'decisions', 'csv')).toBe('OnSave-decisions.csv');
    expect(reportFileName(sequence, 'risks', 'markdown')).toBe('OnSave-risks.md');
  });

  it('replaces characters a file name cannot hold', () => {
    const awkward: DrawnSequence = { ...sequence, entry: { ...sequence.entry, label: 'A<B>: c/d' } };
    expect(reportFileName(awkward, 'sequence', 'json')).toBe('A-B-c-d-sequence.json');
  });
});

describe('buildWorkflowReport: every kind and format', () => {
  it('builds content for the whole matrix, always naming the entry', () => {
    for (const kind of WORKFLOW_REPORT_KINDS) {
      for (const format of WORKFLOW_REPORT_FORMATS) {
        const file = buildWorkflowReport(kind, format, sequence);
        expect(file.content.length, `${kind}/${format}`).toBeGreaterThan(0);
        expect(file.fileName).toBe(reportFileName(sequence, kind, format));
        expect(file.title).toContain('OnSave');
      }
    }
  });

  it('counts the projection it was given, so a filtered export says so', () => {
    const filtered: DrawnSequence = {
      ...sequence,
      steps: sequence.steps.filter((step) => step.riskIds.length > 0),
      forks: [],
      riskSpots: sequence.riskSpots,
    };
    expect(buildWorkflowReport('sequence', 'json', filtered).summary)
      .toBe('1 step, 0 decisions, 1 risk');
  });
});

describe('buildWorkflowReport: JSON', () => {
  it('writes the sequence with its steps, forks and risks', () => {
    const parsed = JSON.parse(buildWorkflowReport('sequence', 'json', sequence).content) as {
      entry: { label: string };
      steps: { id: string; callerCount: number }[];
      forks: { arms: { label: string }[] }[];
      truncatedAt: string | null;
    };

    expect(parsed.entry.label).toBe('OnSave');
    expect(parsed.steps.map((step) => step.id)).toEqual(['step-0', 'step-1']);
    expect(parsed.steps[0].callerCount).toBe(2);
    expect(parsed.forks[0].arms.map((arm) => arm.label)).toEqual(['flag', 'else']);
    expect(parsed.truncatedAt).toBe('Notify');
  });

  it('writes decisions on their own when that is the report chosen', () => {
    const parsed = JSON.parse(buildWorkflowReport('decisions', 'json', sequence).content) as {
      guard: string;
      arms: { label: string; leadsTo: string | null }[];
    }[];

    expect(parsed).toHaveLength(1);
    expect(parsed[0].guard).toBe('flag');
    expect(parsed[0].arms.map((arm) => arm.leadsTo)).toEqual(['Save', 'Notify']);
  });

  it('leaves the reading fields out, so an export keeps the shape it always had', () => {
    const withReadingFields = {
      ...sequence,
      steps: sequence.steps.map((step) => ({ ...step, declaringType: 'Sample.Store' })),
    };

    const report = buildWorkflowReport('sequence', 'json', withReadingFields).content;
    const decisions = buildWorkflowReport('decisions', 'json', withReadingFields).content;

    expect(report).not.toContain('declaringType');
    expect(decisions).not.toContain('"kind"');
  });

  it('writes risks on their own, naming the step each one sits on', () => {
    const parsed = JSON.parse(buildWorkflowReport('risks', 'json', sequence).content) as {
      rule: string;
      step: string;
      subject: string | null;
    }[];

    expect(parsed).toEqual([{
      rule: 'workflow.catch-all',
      file: 'Services/Store.cs',
      line: 11,
      step: 'Notify',
      subject: 'project.nullable-enabled',
      detail: 'This catch names no exception type, so it catches everything, "quoted".',
    }]);
  });
});

describe('buildWorkflowReport: CSV', () => {
  it('writes one header row and one row per step', () => {
    const lines = buildWorkflowReport('sequence', 'csv', sequence).content.trimEnd().split('\n');
    expect(lines[0]).toBe('id,label,type,file,line,boundary,unresolved,repeats,caller_count,risks');
    expect(lines).toHaveLength(3);
    expect(lines[2]).toContain('workflow.catch-all');
  });

  it('writes one row per arm, naming where it leads', () => {
    const lines = buildWorkflowReport('decisions', 'csv', sequence).content.trimEnd().split('\n');
    expect(lines[0]).toBe('file,line,guard,arm,leads_to,file_of_target,rejoins');
    expect(lines[1]).toBe('Services/Store.cs,7,flag,flag,Save,Services/Store.cs,true');
    expect(lines[2]).toBe('Services/Store.cs,7,flag,else,Notify,Services/Store.cs,false');
  });

  it('quotes a cell that holds a comma or a quote', () => {
    const content = buildWorkflowReport('risks', 'csv', sequence).content;
    expect(content).toContain('"This catch names no exception type, so it catches everything, ""quoted""."');
  });
});

describe('buildWorkflowReport: Markdown', () => {
  it('writes the entry, the steps with their marks, the decisions and the risks', () => {
    const content = buildWorkflowReport('sequence', 'markdown', sequence).content;
    expect(content).toContain('# OnSave');
    expect(content).toContain('Steps: 2; decisions: 1; risks: 1');
    expect(content).toContain('Cut short at: Notify');
    expect(content).toContain('**Save** — Services/Store.cs:6');
    expect(content).toContain('**Notify** — Services/Store.cs:9 (leaves the workspace, 1 risk)');
    expect(content).toContain('`flag` at Services/Store.cs:7');
    expect(content).toContain('`workflow.catch-all` at Services/Store.cs:11');
  });

  it('says plainly when there is nothing to list', () => {
    const empty: DrawnSequence = { ...sequence, forks: [], riskSpots: [] };
    expect(buildWorkflowReport('decisions', 'markdown', empty).content).toContain('runs straight through');
    expect(buildWorkflowReport('risks', 'markdown', empty).content).toContain('None found by the risk rules');
  });
});

const repoScan: RepoRiskScan = {
  filesScanned: 7,
  truncated: false,
  riskSpots: [{
    ruleId: 'workflow.catch-all',
    file: 'Views/MainPage.xaml.cs',
    line: 9,
    detail: 'This catch names no exception type, so it catches everything, "quoted".',
  }],
};

describe('buildRepoRisksReport', () => {
  it('names itself after the repository-wide subject, not an entry point', () => {
    for (const format of WORKFLOW_REPORT_FORMATS) {
      const file = buildRepoRisksReport(format, repoScan);
      expect(file.title).toBe('Repository risks');
      expect(file.fileName).toBe(`repo-risks.${format === 'markdown' ? 'md' : format}`);
      expect(file.summary).toBe('1 risk across 7 C# files');
    }
  });

  it('writes the rule, its severity and its place in JSON and CSV', () => {
    const parsed = JSON.parse(buildRepoRisksReport('json', repoScan).content) as {
      filesScanned: number;
      totalRisks: number;
      riskSpots: { rule: string; severity: string; file: string }[];
    };
    expect(parsed.filesScanned).toBe(7);
    expect(parsed.totalRisks).toBe(1);
    expect(parsed.riskSpots[0]).toMatchObject({
      rule: 'workflow.catch-all',
      severity: 'high',
      file: 'Views/MainPage.xaml.cs',
    });

    const lines = buildRepoRisksReport('csv', repoScan).content.trimEnd().split('\n');
    expect(lines[0]).toBe('rule,severity,file,line,subject,detail');
    expect(lines[1]).toContain('workflow.catch-all,high,Views/MainPage.xaml.cs,9');
  });

  it('says plainly when the rules found nothing, and when the scan stopped at its cap', () => {
    const empty: RepoRiskScan = { filesScanned: 0, truncated: false, riskSpots: [] };
    expect(buildRepoRisksReport('markdown', empty).content).toContain('None found by the risk rules');

    const cut: RepoRiskScan = { ...repoScan, truncated: true };
    expect(buildRepoRisksReport('markdown', cut).content).toContain('Cut short at');
  });
});
