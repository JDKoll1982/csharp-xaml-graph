import type { RiskSpot } from './model';
import type { Exemption } from '../graph/profile';
import { applyExemptions } from '../graph/exemptions';
import { evaluateRisks } from './risks';

/**
 * The repository-wide risk scan.
 *
 * A sequence's risk spots only cover the files its walk touched, so a repository-wide answer needs
 * its own pass over every C# file. The rules themselves are shared with `evaluateRisks`, so both
 * answers use the same seven checks and the same wording.
 */

/** One C# file as the analysis read it. */
export interface RepoRiskSource {
  path: string;
  text: string;
}

/** What one repository-wide risk scan found. */
export interface RepoRiskScan {
  /** Every spot the rules found, sorted by file, line and rule; none carries a step id. */
  riskSpots: RiskSpot[];
  /** How many C# files were read. */
  filesScanned: number;
  /** True when the cap cut the list short. */
  truncated: boolean;
}

/**
 * How many spots a repository-wide scan keeps.
 *
 * A large repository can hold thousands of TODO and catch-all findings; the report names the total it
 * stopped at rather than growing without bound.
 */
export const REPO_RISK_CAP = 2000;

/**
 * Runs the risk rules over every C# file in the repository.
 *
 * A convention the project as a whole breaks is reported once, not once per file: the nullable
 * setting is one fact about the project, so a repository-wide list names it a single time. A spot
 * that belongs to a file — a swallowed catch, a TODO, a credential-shaped path — is kept per file.
 */
export function scanRepoRisks(
  sources: readonly RepoRiskSource[],
  projectText?: string,
  exemptions?: readonly Exemption[],
): RepoRiskScan {
  const texts = new Map<string, string>();
  for (const source of sources) {
    texts.set(source.path, source.text);
  }

  const found: RiskSpot[] = [];
  const projectSubjects = new Set<string>();
  let truncated = false;

  for (const spot of evaluateRisks([], texts, projectText)) {
    if (spot.subject?.startsWith('project.')) {
      if (projectSubjects.has(spot.subject)) {
        continue;
      }
      projectSubjects.add(spot.subject);
    }
    if (found.length >= REPO_RISK_CAP) {
      truncated = true;
      break;
    }
    found.push(spot);
  }

  found.sort((left, right) =>
    left.file.localeCompare(right.file) || left.line - right.line || left.ruleId.localeCompare(right.ruleId));

  const spots = exemptions && exemptions.length > 0
    ? applyExemptions([], exemptions, [], found).riskSpots
    : found;

  return { riskSpots: spots, filesScanned: texts.size, truncated };
}
