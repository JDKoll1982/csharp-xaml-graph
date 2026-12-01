import { afterAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

/**
 * The self-test is a command, so these tests spawn it the way a person runs it and read its summary
 * line and exit code. Nothing here is specific to one machine: the temporary root is created for the
 * test, and the baseline checkout is resolved as this repository's sibling.
 *
 * The bundle is a precondition: `npm run compile` produces `out/selftest.js`.
 */

const harness = resolve(process.cwd(), 'out', 'selftest.js');
const built = existsSync(harness);
const baseline = resolve(process.cwd(), '..', 'MTM_Waitlist');

const scratch: string[] = [];

/** An empty folder under the system temporary directory, removed after the run. */
function makeFolder(prefix: string): string {
  const folder = mkdtempSync(join(tmpdir(), `${prefix}-`));
  scratch.push(folder);
  return folder;
}

/**
 * A root that is not the baseline checkout but still has C# and XAML, so the run has something to
 * measure and the generic invariants have a graph to hold against.
 */
function makeRoot(): string {
  const folder = makeFolder('selftest-root');
  writeFileSync(join(folder, 'MainPage.xaml.cs'), [
    'namespace Sample;',
    '',
    'public partial class MainPage : Page',
    '{',
    '    public MainViewModel ViewModel { get; } = new MainViewModel();',
    '}',
    '',
    'public partial class MainViewModel',
    '{',
    '    public string Title { get; set; } = string.Empty;',
    '}',
    '',
    'public class Helper { }',
    '',
  ].join('\n'), 'utf8');
  writeFileSync(join(folder, 'MainPage.xaml'), [
    '<Page x:Class="Sample.MainPage" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml">',
    '  <TextBlock Text="{x:Bind ViewModel.Title}" />',
    '  <TextBlock Text="{x:Bind ViewModel.Missing}" />',
    '</Page>',
    '',
  ].join('\n'), 'utf8');
  return folder;
}

interface Run {
  code: number;
  output: string;
}

function run(root: string): Run {
  const result = spawnSync(process.execPath, [harness, root], {
    encoding: 'utf8',
    timeout: 600000,
  });
  return { code: result.status ?? -1, output: `${result.stdout ?? ''}${result.stderr ?? ''}` };
}

afterAll(() => {
  for (const folder of scratch) {
    rmSync(folder, { recursive: true, force: true });
  }
});

describe.skipIf(!built)('the self-test harness, run as a caller runs it', () => {
  it('skips the repository-specific assertions and exits 0 when its root is not the baseline', () => {
    const root = makeRoot();

    const result = run(root);

    expect(result.code).toBe(0);
    expect(result.output).toContain(`workspace: ${root}`);
    expect(result.output).toContain('repository-specific assertions skipped');
    expect(result.output).toContain('ALL CHECKS PASSED');
    // The checks written about MTM_Waitlist are not merely quiet: they are not reported at all.
    expect(result.output).not.toContain('SetupWorkCenterPage');
  }, 300000);

  it('reports rather than crashing when its root holds no C# or XAML at all', () => {
    const empty = makeFolder('selftest-empty');

    const result = run(empty);

    // The fallback root on a machine without the checkout is exactly this case: nothing to measure.
    expect(result.output).not.toContain('TypeError');
    expect(result.code).toBe(0);
    expect(result.output).toContain('ALL CHECKS PASSED');
  }, 300000);
});

describe.skipIf(!built || !existsSync(baseline))('the self-test harness against the baseline checkout', () => {
  it('runs the repository-specific assertions when its root is that checkout', () => {
    const result = run(baseline);

    expect(result.output).toContain(`workspace: ${baseline}`);
    expect(result.output).not.toContain('repository-specific assertions skipped');
    expect(result.output).toContain('SetupWorkCenterPage');
  }, 600000);
});
