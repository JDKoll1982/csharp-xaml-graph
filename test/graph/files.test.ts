import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  BUILT_IN_SELECTION,
  globToRegExp,
  matchesPath,
  patternProblem,
  prunesDirectory,
  selectionProblems,
  selectsFile,
} from '../../src/graph/files';
import { collectSources } from '../../src/graph/inspect';

/**
 * The checkout these assertions read.
 *
 * It is not this repository: the extension lives in its own, which holds no C# or XAML. Those
 * assertions only run when the checkout is present beside this one.
 */
const repositoryRoot = resolve(process.cwd(), '..', 'MTM_Waitlist');
const hasBaseline = existsSync(repositoryRoot);

/** Directory names the built-in selection must skip, stated here rather than read from it. */
const PRUNED_SEGMENTS = ['bin', 'obj', 'node_modules', 'out', 'TestResults', '.vs', '.github', '.specify'];

/**
 * Walk a tree by the documented rules, written independently of the selector.
 *
 * The point of this walk is to disagree with `src/graph/files.ts` when the selector is wrong. It
 * therefore shares no code with it: the patterns are re-expressed by hand from the contract, so a
 * rule that quietly stops matching shows up as a set difference. A recorded file count would only
 * say that the checkout beside this one changed size, which it does whenever it gains a file.
 */
function walkByHand(root: string): { csharp: string[]; xaml: string[] } {
  const csharp: string[] = [];
  const xaml: string[] = [];
  const pending = [''];
  while (pending.length > 0) {
    const relative = pending.pop()!;
    for (const entry of readdirSync(relative ? join(root, relative) : root, { withFileTypes: true })) {
      const path = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        const pruned =
          PRUNED_SEGMENTS.includes(entry.name) || entry.name.endsWith('.Tests');
        if (!pruned) {
          pending.push(path);
        }
        continue;
      }
      if (path.endsWith('.cs')) {
        csharp.push(path);
      } else if (path.endsWith('.xaml')) {
        xaml.push(path);
      }
    }
  }
  return { csharp: csharp.sort(), xaml: xaml.sort() };
}

describe('the built-in selection', () => {
  it.skipIf(!hasBaseline)('selects exactly the files an independent walk finds in the baseline checkout', () => {
    const expected = walkByHand(repositoryRoot);
    const actual = collectSources(repositoryRoot, BUILT_IN_SELECTION);

    // Equality of the sets, not of a recorded size: the checkout is edited independently of this
    // repository, so a count would fail the moment it gains a file while the selector is unchanged.
    expect(actual.csharp.map((source) => source.path).sort()).toEqual(expected.csharp);
    expect(actual.xaml.map((source) => source.path).sort()).toEqual(expected.xaml);
  });

  it.skipIf(!hasBaseline)('reads something, so an empty walk cannot pass the comparison above', () => {
    const { csharp, xaml } = walkByHand(repositoryRoot);

    expect(csharp.length).toBeGreaterThan(0);
    expect(xaml.length).toBeGreaterThan(0);
  });

  it.skipIf(!hasBaseline)('selects no file inside a directory the contract prunes', () => {
    const actual = collectSources(repositoryRoot, BUILT_IN_SELECTION);
    const offenders = [...actual.csharp, ...actual.xaml]
      .map((source) => source.path)
      .filter((path) => {
        const directories = path.split('/').slice(0, -1);
        return directories.some(
          (segment) => PRUNED_SEGMENTS.includes(segment) || segment.endsWith('.Tests'),
        );
      });

    expect(offenders).toEqual([]);
  });

  it('prunes every generated, vendored, workflow and test directory', () => {
    for (const directory of [
      'bin', 'obj', 'node_modules', 'out', 'TestResults', '.vs', '.github', '.specify',
      'src/graph/bin', 'Module_Waitlist/obj', 'MTM_Waitlist.Tests',
    ]) {
      expect(prunesDirectory(BUILT_IN_SELECTION, directory), directory).toBe(true);
    }
  });

  it('keeps every source directory, and a file inside one is still offered to the walk', () => {
    for (const directory of ['Module_Waitlist', 'src', 'webview/client', 'MTM_Database_Deployment.Core']) {
      expect(prunesDirectory(BUILT_IN_SELECTION, directory), directory).toBe(false);
    }
    expect(selectsFile(BUILT_IN_SELECTION, 'Module_Waitlist/Views/HomePage.xaml')).toBe(true);
    expect(selectsFile(BUILT_IN_SELECTION, 'Module_Waitlist/obj/Debug/Generated.cs')).toBe(false);
  });
});

describe('the pattern grammar', () => {
  it('matches a file at the root through the optional leading directory', () => {
    expect(matchesPath('**/*.cs', 'Program.cs')).toBe(true);
    expect(matchesPath('**/*.cs', 'A/B/Program.cs')).toBe(true);
    expect(matchesPath('**/*.cs', 'Program.xaml')).toBe(false);
  });

  it('treats a single star as one path segment only', () => {
    expect(matchesPath('src/*.cs', 'src/Program.cs')).toBe(true);
    expect(matchesPath('src/*.cs', 'src/deep/Program.cs')).toBe(false);
    expect(matchesPath('*/*.cs', 'src/Program.cs')).toBe(true);
  });

  it('matches exactly one character for each question mark', () => {
    expect(matchesPath('View?.cs', 'ViewA.cs')).toBe(true);
    expect(matchesPath('View?.cs', 'View.cs')).toBe(false);
    expect(matchesPath('View?.cs', 'ViewAB.cs')).toBe(false);
    expect(matchesPath('View?.cs', 'View/.cs')).toBe(false);
  });

  it('escapes everything that is not one of its three tokens', () => {
    expect(matchesPath('a.b.cs', 'a.b.cs')).toBe(true);
    expect(matchesPath('a.b.cs', 'axb.cs')).toBe(false);
    expect(matchesPath('**/TestResults/**', 'x/TestResults/y.cs')).toBe(true);
    expect(matchesPath('**/TestResults/**', 'x/Results/y.cs')).toBe(false);
    expect(globToRegExp('*.cs').test('a.cs')).toBe(true);
  });

  it('reports a pattern outside the grammar rather than matching it wrongly', () => {
    for (const pattern of ['**/[abc]/**', 'src/{a,b}/**', '', 'a!(b).cs', 'c:\\src\\**']) {
      expect(patternProblem(pattern), pattern).toBeDefined();
    }
    for (const pattern of ['**/*.cs', 'src/**/*.xaml', 'View?.cs', 'a.b.cs']) {
      expect(patternProblem(pattern), pattern).toBeUndefined();
    }
    // A pattern outside the grammar matches nothing at all.
    expect(matchesPath('**/[abc]/**', 'a/b.cs')).toBe(false);
  });

  it('reports every offending pattern with its path and index', () => {
    const problems = selectionProblems({ include: ['**/*.cs', '['], exclude: ['**/obj/**', '**/{a}/**'] });
    expect(problems.map((problem) => problem.path)).toEqual(['files.include[1]', 'files.exclude[1]']);
    expect(problems[0].message).toContain('It was not used.');
  });
});

