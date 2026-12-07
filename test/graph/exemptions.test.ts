import { describe, expect, it } from 'vitest';
import { applyExemptions } from '../../src/graph/exemptions';
import { parseProfile } from '../../src/graph/profile';
import { finding } from '../support/model';

const cycle = (line: number) => finding({
  kind: 'cycle',
  title: `Cycle at ${line}`,
  location: { file: 'App.xaml.cs', line },
});

const profileWith = (exemptions: unknown): string => JSON.stringify({ version: 1, findings: { exemptions } });

describe('a profile that documents an exception', () => {
  it('accepts a rule, a file and a reason', () => {
    const { profile, problems } = parseProfile(profileWith([
      { rule: 'cycle', file: 'App.xaml.cs', reason: 'the compositions root builds the page' },
    ]));

    expect(problems).toEqual([]);
    expect(profile?.findings?.exemptions).toEqual([
      { rule: 'cycle', file: 'App.xaml.cs', reason: 'the compositions root builds the page' },
    ]);
  });

  it('accepts a line as well as a file', () => {
    const { profile } = parseProfile(profileWith([
      { rule: 'cycle', file: 'App.xaml.cs', line: 24, reason: 'the seam is intended' },
    ]));

    expect(profile?.findings?.exemptions?.[0].line).toBe(24);
  });

  it('skips an exception with no reason, and names what was missing', () => {
    const { profile, problems } = parseProfile(profileWith([
      { rule: 'cycle', file: 'App.xaml.cs' },
    ]));

    expect(profile?.findings?.exemptions).toEqual([]);
    expect(problems.some((problem) => problem.path === 'findings.exemptions[0]')).toBe(true);
    expect(problems.some((problem) => problem.message.includes('reason'))).toBe(true);
  });

  it('still reports an unknown key in the section', () => {
    const { problems } = parseProfile(JSON.stringify({ version: 1, findings: { silly: true } }));

    expect(problems.some((problem) => problem.path.startsWith('findings'))).toBe(true);
  });
});

describe('applyExemptions: what is marked, and what is left unused', () => {
  it('marks a finding covered by a file-wide exception and keeps it in the list', () => {
    const findings = [cycle(24), cycle(60)];
    const { findings: marked } = applyExemptions(findings, [
      { rule: 'cycle', file: 'App.xaml.cs', reason: 'intended seam' },
    ]);

    expect(marked).toHaveLength(2);
    expect(marked.every((entry) => entry.suppressed)).toBe(true);
    expect(marked[0].suppressionReason).toBe('intended seam');
  });

  it('marks only the finding at the line a line-specific exception names', () => {
    const { findings: marked } = applyExemptions([cycle(24), cycle(60)], [
      { rule: 'cycle', file: 'App.xaml.cs', line: 60, reason: 'this one is deliberate' },
    ]);

    expect(marked[0].suppressed).toBeUndefined();
    expect(marked[1].suppressed).toBe(true);
  });

  it('reports an exception that matches nothing as unused', () => {
    const { findings: marked, unused } = applyExemptions([cycle(24)], [
      { rule: 'dead-binding', file: 'Other.xaml', reason: 'stale' },
    ]);

    expect(marked[0].suppressed).toBeUndefined();
    expect(unused).toHaveLength(1);
    expect(unused[0].file).toBe('Other.xaml');
  });

  it('changes nothing when the profile records no exceptions', () => {
    const findings = [cycle(24)];

    const { findings: marked, unused } = applyExemptions(findings, undefined);

    expect(marked).toEqual(findings);
    expect(unused).toEqual([]);
  });

  it('covers a convention violation and a risk spot with the same rule-and-file match', () => {
    const violations = [{
      id: 'mvvm.thin-codebehind:Views/Shell.xaml.cs:85',
      rule: 'mvvm.thin-codebehind',
      category: 'mvvm' as const,
      severity: 'high' as const,
      title: 'Code-behind is UI lifecycle only',
      detail: '14 statements of logic in the code-behind, first at line 85.',
      file: 'Views/Shell.xaml.cs',
      line: 85,
    }];
    const spots = [{
      ruleId: 'workflow.fire-and-forget' as const,
      file: 'Core/Log.cs',
      line: 88,
      detail: 'Async runs unawaited.',
    }];

    const result = applyExemptions([], [
      { rule: 'mvvm.thin-codebehind', file: 'Views/Shell.xaml.cs', reason: 'composition surface' },
      { rule: 'workflow.fire-and-forget', file: 'Core/Log.cs', reason: 'configuration extension' },
    ], violations, spots);

    expect(result.violations[0].suppressed).toBe(true);
    expect(result.violations[0].suppressionReason).toBe('composition surface');
    expect(result.riskSpots[0].suppressed).toBe(true);
    expect(result.riskSpots[0].suppressionReason).toBe('configuration extension');
    expect(result.unused).toEqual([]);
  });
});
