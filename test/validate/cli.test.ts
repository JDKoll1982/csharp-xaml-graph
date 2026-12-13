import { afterAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';

/**
 * The validator is a command, so these tests drive it the way a caller does: `node out/validate.js`
 * against a folder built for the test, reading only what the run prints and writes.
 *
 * The bundle is a precondition: `npm run compile` produces `out/validate.js`. Without it there is
 * nothing to spawn, so the block skips rather than passing on a check it never made.
 */

const validator = resolve(process.cwd(), 'out', 'validate.js');
const built = existsSync(validator);

const scratch: string[] = [];

function makeFolder(prefix: string): string {
  const folder = mkdtempSync(join(tmpdir(), `${prefix}-`));
  scratch.push(folder);
  return folder;
}

/**
 * A checkout with a view, its view model and a type nothing uses, and no profile.
 *
 * It is small enough to analyse in a test and varied enough that a record written empty cannot match
 * it, which is what the no-profile result is judged on.
 */
function makeCheckout(): string {
  const folder = makeFolder('validate-checkout');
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

/** Every path below a folder, so a run that writes into it is visible. */
function listing(folder: string): string[] {
  const entries: string[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory)) {
      const full = join(directory, entry);
      entries.push(relative(folder, full).split('\\').join('/'));
      if (statSync(full).isDirectory()) {
        walk(full);
      }
    }
  };
  walk(folder);
  return entries.sort();
}

interface Run {
  code: number;
  output: string;
}

function run(...args: string[]): Run {
  const result = spawnSync(process.execPath, [validator, ...args], {
    encoding: 'utf8',
    timeout: 120000,
  });
  return { code: result.status ?? -1, output: `${result.stdout ?? ''}${result.stderr ?? ''}` };
}

afterAll(() => {
  for (const folder of scratch) {
    rmSync(folder, { recursive: true, force: true });
  }
});

describe.skipIf(!built)('the validator, run as a caller runs it', () => {  it('prints the setup prompt from --prompt and writes nothing into the folder it read', () => {
    const checkout = makeCheckout();
    const before = listing(checkout);

    const prompted = run(checkout, '--prompt');

    expect(prompted.code).toBe(0);
    expect(prompted.output).toContain('You are writing the conventions profile for the workspace folder');
    expect(prompted.output).toContain('csharp-xaml-graph.profile.json');
    expect(prompted.output).toContain('.github/instructions/csharp-xaml-graph-profile.instructions.md');
    expect(existsSync(join(checkout, '.github'))).toBe(false);
    expect(listing(checkout)).toEqual(before);
  });

  it('creates the reference files with --install-resources, inside the folder it was given', () => {
    const checkout = makeCheckout();
    expect(existsSync(join(checkout, '.github'))).toBe(false);

    const installed = run(checkout, '--install-resources');

    expect(installed.code).toBe(0);
    expect(installed.output).toContain(`install: ${checkout}`);
    expect(existsSync(join(checkout, '.github', 'instructions', 'csharp-xaml-graph-profile.instructions.md')))
      .toBe(true);
    expect(existsSync(join(checkout, '.github', 'skills', 'csharp-xaml-graph-profile', 'scripts', 'Get-ProfileEvidence.ps1'))).toBe(true);
    expect(existsSync(join(checkout, '.github', 'skills', 'csharp-xaml-graph-profile', 'SKILL.md'))).toBe(true);
    expect(installed.output).toContain('wrote: .github/skills/csharp-xaml-graph-profile/SKILL.md');
    expect(installed.output).toContain('wrote: .github/skills/csharp-xaml-graph-profile/scripts/Get-ProfileEvidence.ps1');

    // A second run leaves the files it wrote exactly as they are.
    const again = run(checkout, '--install-resources');
    expect(again.code).toBe(0);
    expect(again.output)
      .toContain('unchanged: .github/instructions/csharp-xaml-graph-profile.instructions.md');
    expect(again.output).not.toContain('wrote:');
  });

  it('measures a folder with no profile by the built-in conventions instead of refusing it', () => {
    const checkout = makeCheckout();
    const target = makeFolder('validate-record');
    const recordPath = join(target, 'record.json');
    // An empty record, so the run compares against a record that exists and finds it short.
    writeFileSync(recordPath, `${JSON.stringify({
      schemaVersion: 1,
      repository: 'fixture',
      source: 'written by the test, so the run compares instead of bootstrapping a baseline',
      types: [],
      links: [],
      findings: [],
    }, null, 2)}\n`, 'utf8');
    const resultPath = join(target, 'result.json');
    const before = listing(checkout);

    const recorded = run(checkout, '--record', recordPath, '--result', resultPath);

    expect(recorded.code).not.toBe(2);
    expect(recorded.output).toContain('profile: built-in conventions');
    expect(recorded.output).toMatch(/VERDICT: (pass|fail)/);
    expect(existsSync(resultPath), 'no result was written').toBe(true);

    const result = JSON.parse(readFileSync(resultPath, 'utf8')) as {
      profile: { sha256: string; problems: unknown[] };
      verdict: string;
      conditions: { layers: { pass: boolean } };
    };
    // The schema requires a 64-character hash, so the field records the digest of the empty
    // document; the wording a person reads is on stdout, as asserted above.
    expect(result.profile.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(result.profile.sha256).toBe(createHash('sha256').update('', 'utf8').digest('hex'));
    expect(result.profile.problems).toEqual([]);
    expect(result.conditions.layers.pass).toBe(false);
    expect(result.verdict).toBe('fail');
    expect(listing(checkout)).toEqual(before);
  });

  it('produces two identical results from two runs of an unchanged checkout', () => {
    const checkout = makeCheckout();
    const target = makeFolder('validate-repeat');
    const recordPath = join(target, 'record.json');
    expect(run(checkout, '--expected', recordPath).code).toBe(0);

    const first = join(target, 'first.json');
    const second = join(target, 'second.json');
    // The verdict may be pass or fail; what this measures is that two runs of the same folder agree.
    run(checkout, '--record', recordPath, '--result', first);
    run(checkout, '--record', recordPath, '--result', second);

    const compared = run('--compare', first, second);
    expect(compared.code).toBe(0);
    expect(compared.output).toContain('IDENTICAL');
  });
});
