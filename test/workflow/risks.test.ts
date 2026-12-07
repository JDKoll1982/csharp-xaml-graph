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
  it('flags a catch that swallows the failure and a catch with no type and no reason', () => {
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
            }

            try
            {
                Work();
            }
            catch (System.IO.IOException)
            {
            }
        }

        private void Work() { }
    }
}`;

    const spots = scan('src/S.cs', source, [4, 9, 17]);
    expect(rules(spots)).toContain('workflow.catch-all');
    expect(rules(spots)).toContain('workflow.swallowed-catch');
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
            }
        }

        private void Work() { }
    }
}`;

    const steps = stepsAt('src/S.cs', [4, 9]);
    const spots = evaluateRisks(steps, new Map([['src/S.cs', source]]));

    expect(spots).toHaveLength(1);
    expect(steps.flatMap((step) => step.riskIds)).toContain('workflow.catch-all');
    expect(spots[0].detail).toContain('passes as success');
  });
});

describe('risks: a code-behind is the Conventions feature\'s subject', () => {
  it('reports nothing for a page that keeps every line of its logic in the code-behind', () => {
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
    // A statement count cannot tell control-tree work from logic a view model could own, so the
    // risk feature leaves this subject to the convention rule that documents it.
    expect(spots.some((spot) => spot.subject === 'mvvm.thin-codebehind')).toBe(false);
    expect(rules(spots)).not.toContain('workflow.unenforced-convention');
  });
});

describe('risks: a failure that is handled or resolved elsewhere is not a finding', () => {
  it('leaves a fluent chain alone, because its inner call did the work', () => {
    const source = `namespace N
{
    public class S
    {
        public void Run()
        {
            core.Setup(x => x.GetSettingAsync("a", null, null)).ReturnsAsync(1);
            SaveAsync();
        }

        private System.Threading.Tasks.Task<int> SaveAsync() => System.Threading.Tasks.Task.FromResult(1);
    }
}`;

    const spots = scan('src/S.cs', source, [4, 8, 9]);
    const fireAndForget = spots.filter((spot) => spot.ruleId === 'workflow.fire-and-forget');
    expect(fireAndForget).toHaveLength(1);
    expect(fireAndForget[0].line).toBe(8);
  });

  it('treats a catch that names Exception as covering any throw', () => {
    const source = `namespace N
{
    public class S
    {
        public void Run()
        {
            try
            {
                throw new System.InvalidOperationException("boom");
            }
            catch (System.Exception ex)
            {
                System.Console.WriteLine(ex.Message);
            }
        }
    }
}`;

    expect(rules(scan('src/S.cs', source, [4, 9]))).not.toContain('workflow.uncovered-throw');
  });

  it('leaves a throw inside a catch alone, because that is the handler wrapping its own failure', () => {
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
            catch (System.Exception ex)
            {
                throw new System.InvalidOperationException("Failed", ex);
            }
        }

        private void Work() { }
    }
}`;

    expect(rules(scan('src/S.cs', source, [4, 9]))).not.toContain('workflow.uncovered-throw');
  });

  it('leaves a try that only rethrows alone, because escaping is what it is for', () => {
    const source = `namespace N
{
    public class S
    {
        public void Validate(string value)
        {
            try
            {
                throw new System.InvalidOperationException("guard");
            }
            catch (System.ArgumentException ex)
            {
                throw new System.InvalidOperationException("wrapped", ex);
            }
        }
    }
}`;

    expect(rules(scan('src/S.cs', source, [4, 9]))).not.toContain('workflow.uncovered-throw');
  });

  it('leaves an empty catch in a candidate loop alone, because the loop falls back', () => {
    const source = `namespace N
{
    public class S
    {
        public bool Run(string[] paths)
        {
            foreach (var path in paths)
            {
                try
                {
                    Work(path);
                }
                catch (System.IO.IOException) { }
            }

            return false;
        }

        private void Work(string path) { }
    }
}`;

    expect(rules(scan('src/S.cs', source, [4, 9]))).not.toContain('workflow.swallowed-catch');
  });

  it('leaves a cancellation alone and an empty catch with a defined outcome after it', () => {
    const cancelled = `namespace N
{
    public class S
    {
        public async System.Threading.Tasks.Task RunAsync()
        {
            try
            {
                await WorkAsync();
            }
            catch (System.OperationCanceledException) { }
        }

        private System.Threading.Tasks.Task WorkAsync() => System.Threading.Tasks.Task.CompletedTask;
    }
}`;
    expect(rules(scan('src/S.cs', cancelled, [4, 9]))).not.toContain('workflow.swallowed-catch');

    const fallback = `namespace N
{
    public class S
    {
        public int Run()
        {
            try
            {
                Work();
            }
            catch (System.IO.IOException) { }

            return 0;
        }

        private void Work() { }
    }
}`;
    expect(rules(scan('src/S.cs', fallback, [4, 9]))).not.toContain('workflow.swallowed-catch');
  });

  it('leaves a catch-all alone when the block states why it is safe', () => {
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
                // Logging must never mask or replace the original failure.
            }
        }

        private void Work() { }
    }
}`;

    expect(rules(scan('src/S.cs', source, [4, 9]))).not.toContain('workflow.catch-all');
  });

  it('leaves the one-way arm of a converter alone and a TODO beside working code alone', () => {
    const converter = `namespace N
{
    public class Converter_BooleanToVisibility : IValueConverter
    {
        public object Convert(object value, System.Type type, object parameter, string language) => value;

        public object ConvertBack(object value, System.Type type, object parameter, string language)
        {
            throw new System.NotImplementedException();
        }
    }
}`;
    expect(rules(scan('src/Converter_BooleanToVisibility.cs', converter, [4, 7]))).not.toContain('workflow.placeholder');

    const tracking = `namespace N
{
    public class Audit
    {
        public void Run()
        {
            var userId = System.Environment.UserName; // TODO: replace with the authenticated user
            Work(userId);
        }

        private void Work(string userId) { }
    }
}`;
    expect(rules(scan('src/Audit.cs', tracking, [4, 8]))).not.toContain('workflow.placeholder');
  });

  it('leaves a framework override and an On* callback alone, without losing a real async void', () => {
    const source = `namespace N
{
    public class S
    {
        protected override async void OnLaunched(LaunchActivatedEventArgs args)
        {
            await WorkAsync();
        }

        private async void OnCompleted(object sender, Result result)
        {
            await WorkAsync();
        }

        private async void Run()
        {
            await WorkAsync();
        }

        private System.Threading.Tasks.Task WorkAsync() => System.Threading.Tasks.Task.CompletedTask;
    }
}`;

    const spots = scan('src/S.cs', source, [4, 9, 14]);
    const asyncVoid = spots.filter((spot) => spot.ruleId === 'workflow.async-void');
    expect(asyncVoid).toHaveLength(1);
    expect(asyncVoid[0].line).toBe(15);
  });
});

describe('risks: a framework call is not an async gap', () => {
  it('leaves a configuration extension named Async alone', () => {
    const source = `namespace N
{
    public class S
    {
        public void Run()
        {
            configuration.WriteTo.Async(sink => sink.Sink(new GuardedSink()));
        }
    }
}`;

    // Serilog's WriteTo.Async returns the builder it is chained on; there is no task to await.
    expect(rules(scan('src/S.cs', source, [4, 7]))).not.toContain('workflow.fire-and-forget');
  });

  it('honours a comment that introduces a best-effort step', () => {
    const source = `namespace N
{
    public class S
    {
        public void Run()
        {
            // Persisting is best-effort: the cache above already lets this session read the secret.
            try
            {
                Write();
            }
            catch (System.IO.IOException) { }
        }
    }
}`;

    expect(rules(scan('src/S.cs', source, [4, 7]))).not.toContain('workflow.swallowed-catch');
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
