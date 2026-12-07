/**
 * Which analysed files belong to a test project.
 *
 * A runner discovers test classes and test methods by reflection, so nothing in a test project is
 * ever referenced by name. Reporting one as unused, or measuring its names against the application's
 * conventions, is measuring code the conventions were not written for. The same files are bad
 * evidence for a credential rule too: a fixture's dummy `Password=p` is not a secret.
 *
 * The decision is taken from the projects the repository declares, not from a guessed folder name,
 * with a folder-name fallback for a project whose file the run did not read.
 */

export interface ProjectText {
  path: string;
  text: string;
}

export interface TestScope {
  /** True when a workspace-relative path belongs to a test project. */
  isTestFile(path: string): boolean;
  /** The test project directories, for a caller that wants to say which ones. */
  directories: string[];
}

/** Markers a project file carries when it is a test project. */
const TEST_PROJECT_MARKER = /Microsoft\.NET\.Test\.Sdk|<IsTestProject>\s*>\s*true|xunit|NUnit|MSTest\.TestFramework|Microsoft\.VisualStudio\.TestTools/i;

/** Folder names that only ever hold tests. */
const TEST_DIRECTORY = /^(?:tests?|__tests__|testresults|\.tests?|.*\.tests?)$/i;

function directoryOf(path: string): string {
  const normalized = path.replace(/\\/g, '/');
  const cut = normalized.lastIndexOf('/');
  return cut < 0 ? '' : normalized.slice(0, cut);
}

function isUnder(path: string, directory: string): boolean {
  if (directory === '') {
    return false;
  }
  return path === directory || path.startsWith(`${directory}/`);
}

export function testScopeOf(projects: readonly ProjectText[]): TestScope {
  const directories = new Set<string>();

  for (const project of projects) {
    if (!/\.csproj$/i.test(project.path)) {
      continue;
    }
    const directory = directoryOf(project.path);
    const namedTestProject = TEST_DIRECTORY.test(directory.split('/').pop() ?? '')
      || TEST_DIRECTORY.test((project.path.split('/').pop() ?? '').replace(/\.csproj$/i, ''));
    if (namedTestProject || TEST_PROJECT_MARKER.test(project.text)) {
      directories.add(directory);
    }
  }

  const ordered = [...directories].filter(Boolean).sort((left, right) => left.localeCompare(right));

  const isTestFile = (path: string): boolean => {
    const normalized = path.replace(/\\/g, '/');
    if (ordered.some((directory) => isUnder(normalized, directory))) {
      return true;
    }
    // A repository whose project file was not read still names its test folders conventionally.
    return normalized.split('/').slice(0, -1).some((segment) => TEST_DIRECTORY.test(segment));
  };

  return { isTestFile, directories: ordered };
}
