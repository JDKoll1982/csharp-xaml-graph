import { beforeAll, describe, expect, it } from 'vitest';
import * as path from 'node:path';
import { initCSharpGrammar } from '../../src/graph/csharp/parser';
import { scanRepoRisks } from '../../src/workflow/repoRisks';

const grammarPath = path.join(process.cwd(), 'media', 'tree-sitter-c_sharp.wasm');

beforeAll(async () => {
  await initCSharpGrammar(grammarPath);
});

const swallowEverything = `namespace N
{
    public class S
    {
        public void A()
        {
            try
            {
            }
            catch
            {
            }
        }

        public void B()
        {
            try
            {
            }
            catch (System.Exception)
            {
            }
        }
    }
}`;

const clean = `namespace N
{
    public class Clean
    {
        public int Add(int left, int right) => left + right;
    }
}`;

describe('scanRepoRisks', () => {
  it('scans every file it is given, not just the files a sequence touched', () => {
    const scan = scanRepoRisks([
      { path: 'Services/A.cs', text: swallowEverything },
      { path: 'Services/B.cs', text: swallowEverything },
      { path: 'Services/Clean.cs', text: clean },
    ]);

    expect(scan.filesScanned).toBe(3);
    expect(scan.truncated).toBe(false);
    expect(scan.riskSpots.map((spot) => spot.file)).toEqual([
      'Services/A.cs',
      'Services/A.cs',
      'Services/B.cs',
      'Services/B.cs',
    ]);
    expect(scan.riskSpots.map((spot) => spot.ruleId)).toEqual([
      'workflow.catch-all',
      'workflow.swallowed-catch',
      'workflow.catch-all',
      'workflow.swallowed-catch',
    ]);
  });

  it('leaves every spot without a step, because a repository scan draws no sequence', () => {
    const scan = scanRepoRisks([{ path: 'Services/A.cs', text: swallowEverything }]);
    expect(scan.riskSpots.every((spot) => spot.stepId === undefined)).toBe(true);
  });

  it('reports a project-wide convention once rather than once per file', () => {
    const scan = scanRepoRisks(
      [
        { path: 'Services/A.cs', text: clean },
        { path: 'Services/B.cs', text: clean },
      ],
      '<Project Sdk="Microsoft.NET.Sdk"></Project>',
    );

    const nullable = scan.riskSpots.filter((spot) => spot.subject === 'project.nullable-enabled');
    expect(nullable).toHaveLength(1);
  });
});
