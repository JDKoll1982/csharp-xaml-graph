import { beforeAll, describe, expect, it } from 'vitest';
import * as path from 'node:path';
import { initCSharpGrammar } from '../../src/graph/csharp/parser';
import { RISK_RULES, evaluateRisks } from '../../src/workflow/risks';
import type { DrawnStep, RiskRuleId } from '../../src/workflow/model';

const grammarPath = path.join(process.cwd(), 'media', 'tree-sitter-c_sharp.wasm');

beforeAll(async () => {
  await initCSharpGrammar(grammarPath);
});

const stepsAt = (file: string, lines: number[]): DrawnStep[] =>
  lines.map((line, index) => ({
    id: `step-${index}`,
    label: `Call${index}`,
    type: 'step',
    method: `Call${index}`,
    file,
    line,
    boundary: false,
    unresolved: false,
    repeats: false,
    callerCount: 1,
    riskIds: [],
  }));

const scan = (file: string, source: string, lines: number[], projectText?: string) =>
  evaluateRisks(stepsAt(file, lines), new Map([[file, source]]), projectText);

const rules = (spots: { ruleId: RiskRuleId }[]): RiskRuleId[] => spots.map((spot) => spot.ruleId);

describe('risks: the catalogue', () => {
  it('holds exactly seven rules, each with a source, a statement and a unique id', () => {
    expect(RISK_RULES).toHaveLength(7);
    expect(new Set(RISK_RULES.map((rule) => rule.id)).size).toBe(7);
    for (const rule of RISK_RULES) {
      expect(rule.statement.length).toBeGreaterThan(10);
      expect(rule.sources.length).toBeGreaterThan(0);
      expect(rule.sources[0].url).toMatch(/^https:\/\//);
      expect(rule.location.length).toBeGreaterThan(3);
      expect(['high', 'medium', 'low']).toContain(rule.severity);
    }
  });

  it('holds only the unenforced-conventions rule with a published subject', () => {
    const withSubject = RISK_RULES.filter((rule) => rule.subject);
    expect(withSubject.map((rule) => rule.id)).toEqual(['workflow.unenforced-convention']);
    expect(withSubject[0].subject).toBe('project.nullable-enabled');
  });
});

describe('risks: catches', () => {
  it('flags a catch that swallows the failure and a catch with no type', () => {
    const source = `namespace N
{
    public class S
    {
        public void Run()
        {
            try
            {
                Work();
            }
            catch (System.IO.IOException)
            {
            }
            catch
            {
                Work();
            }
        }

        private void Work() { }
    }
}`;

    const spots = scan('src/S.cs', source, [4, 9, 13]);
    expect(rules(spots)).toContain('workflow.swallowed-catch');
    expect(rules(spots)).toContain('workflow.catch-all');
  });

  it('does not flag a catch that names a type and handles it', () => {
    const source = `namespace N
{
    public class S
    {
        public void Run()
        {
            try
            {
                Work();
            }
            catch (System.IO.IOException)
            {
                Recover();
            }
        }

        private void Work() { }
        private void Recover() { }
    }
}`;

    expect(rules(scan('src/S.cs', source, [4, 9, 13]))).toEqual([]);
  });
});

describe('risks: async', () => {
  it('flags an async call that is never awaited', () => {
    const source = `namespace N
{
    public class S
    {
        public void Run()
        {
            SaveAsync();
        }

        private System.Threading.Tasks.Task SaveAsync() => System.Threading.Tasks.Task.CompletedTask;
    }
}`;

    expect(rules(scan('src/S.cs', source, [4, 7]))).toContain('workflow.fire-and-forget');
  });

  it('flags async void outside an event handler and not the handler shape', () => {
    const source = `namespace N
{
    public class S
    {
        public async void Run()
        {
            await WorkAsync();
        }

        public async void OnClicked(object sender, System.EventArgs args)
        {
            await WorkAsync();
        }

        private System.Threading.Tasks.Task WorkAsync() => System.Threading.Tasks.Task.CompletedTask;
    }
}`;

    const spots = scan('src/S.cs', source, [4, 9, 14]);
    expect(rules(spots).filter((rule) => rule === 'workflow.async-void')).toHaveLength(1);
  });
});

describe('risks: placeholders and throws', () => {
  it('flags a NotImplementedException and a TODO', () => {
    const source = `namespace N
{
    public class S
    {
        public void Run()
        {
            // TODO: finish this
            throw new System.NotImplementedException();
        }
    }
}`;

    expect(rules(scan('src/S.cs', source, [4, 7, 8]))).toContain('workflow.placeholder');
  });

  it('flags a throw the enclosing try cannot catch and leaves a covered throw alone', () => {
    const uncovered = `namespace N
{
    public class S
    {
        public void Run()
        {
            try
            {
                throw new System.InvalidOperationException();
            }
            catch (System.IO.IOException)
            {
                Recover();
            }
        }

        private void Recover() { }
    }
}`;
    expect(rules(scan('src/S.cs', uncovered, [4, 8]))).toContain('workflow.uncovered-throw');

    const covered = uncovered.replace('System.IO.IOException', 'System.InvalidOperationException');
    expect(rules(scan('src/S.cs', covered, [4, 8]))).not.toContain('workflow.uncovered-throw');
  });
});

describe('risks: unenforced conventions', () => {
  it('flags a credential-shaped path', () => {
    const source = `namespace N { public class S { public void Run() { } } }`;
    const spots = scan('src/Data/credentials.store.cs', source, [1]);
    const convention = spots.find((spot) => spot.ruleId === 'workflow.unenforced-convention');
    expect(convention?.subject).toBe('data.no-credentials');
  });

  it('flags a project that does not enable nullable reference types', () => {
    const source = `namespace N { public class S { public void Run() { } } }`;
    const spots = scan('src/S.cs', source, [1], '<Project><PropertyGroup></PropertyGroup></Project>');
    expect(spots.some((spot) => spot.subject === 'project.nullable-enabled')).toBe(true);

    const enabled = scan('src/S.cs', source, [1],
      '<Project><PropertyGroup><Nullable>enable</Nullable></PropertyGroup></Project>');
    expect(enabled.some((spot) => spot.subject === 'project.nullable-enabled')).toBe(false);
  });
});

describe('risks: reporting', () => {
  it('marks the drawn step a reader would look at, once per rule and step', () => {
    const source = `namespace N
{
    public class S
    {
        public void Run()
        {
            try
            {
                Work();
            }
            catch
            {
                Work();
            }
        }

        private void Work() { }
    }
}`;

    const steps = stepsAt('src/S.cs', [4, 9]);
    const spots = evaluateRisks(steps, new Map([['src/S.cs', source]]));

    expect(spots).toHaveLength(1);
    expect(steps.flatMap((step) => step.riskIds)).toContain('workflow.catch-all');
    expect(spots[0].detail).toContain('catches everything');
  });
});

describe('risks: a thick code-behind', () => {
  it('flags a page that keeps its logic in the code-behind', () => {
    const calls = Array.from({ length: 40 }, () => '            Work();').join('\n');
    const source = `namespace N
{
    public class MainPage : Page
    {
        public void Run()
        {
${calls}
        }

        private void Work() { }
    }
}`;

    const spots = scan('src/MainPage.xaml.cs', source, [4]);
    expect(spots.some((spot) => spot.subject === 'mvvm.thin-codebehind')).toBe(true);
  });

  it('leaves the shell window alone, because the convention excludes the compositions root', () => {
    const calls = Array.from({ length: 40 }, () => '            Work();').join('\n');
    const source = `namespace N
{
    public class ServiceShellWindow : Window
    {
        public void Run()
        {
${calls}
        }

        private void Work() { }
    }
}`;

    const spots = scan('src/Views/ServiceShellWindow.xaml.cs', source, [4]);
    expect(spots.some((spot) => spot.subject === 'mvvm.thin-codebehind')).toBe(false);
  });

  it('leaves a plain .cs type alone even when its name ends in Page', () => {
    const calls = Array.from({ length: 40 }, () => '            Work();').join('\n');
    const source = `namespace N
{
    public class MainPage
    {
        public void Run()
        {
${calls}
        }

        private void Work() { }
    }
}`;

    const spots = scan('src/MainPage.cs', source, [4]);
    expect(spots.some((spot) => spot.subject === 'mvvm.thin-codebehind')).toBe(false);
  });

  it('leaves a thin page alone', () => {
    const source = `namespace N
{
    public class MainPage
    {
        public void Run()
        {
            Work();
        }

        private void Work() { }
    }
}`;

    expect(scan('src/MainPage.cs', source, [4]).some((spot) => spot.subject === 'mvvm.thin-codebehind')).toBe(false);
  });
});

describe('risks: the spot is tied to the method that owns its line', () => {
  const source = `namespace N
{
    public class Keeper
    {
        public void First()
        {
            try { Work(); } catch { }
        }

        public void Second()
        {
            try { Work(); } catch { }
        }

        private void Work() { }
    }
}`;

  it('names a step whose own method contains the flagged line', () => {
    const steps = stepsAt('src/Keeper.cs', [6, 11]);
    const spots = evaluateRisks(steps, new Map([['src/Keeper.cs', source]]));

    const first = spots.find((spot) => spot.line === 7);
    const second = spots.find((spot) => spot.line === 12);

    expect(first?.stepId).toBe('step-0');
    expect(second?.stepId).toBe('step-1');
  });

  it('reports without a step when no drawn method contains the line', () => {
    const steps = stepsAt('src/Keeper.cs', [6]);
    const spots = evaluateRisks(steps, new Map([['src/Keeper.cs', source]]));

    const orphan = spots.find((spot) => spot.line === 12);

    expect(orphan).toBeDefined();
    expect(orphan?.stepId).toBeUndefined();
  });
});
