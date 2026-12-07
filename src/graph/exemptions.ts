/**
 * Documented exceptions: what a repository has decided to live with, and why (FR-075 to FR-078).
 *
 * A suppressed result is never removed. It keeps its place in the report and gains the reason, because
 * the reason is the audit trail a reviewer reads. An exception that matches nothing is reported as
 * unused, so a stale decision is visible rather than silently kept.
 *
 * The same exception list covers all three features: a dependency finding, a convention violation and
 * a workflow risk spot are each identified by a rule id and a file, which is what an exception names.
 */
import type { ConventionViolation } from '../conventions/scan';
import type { RiskSpot } from '../workflow/model';
import type { Finding } from './model';
import type { Exemption } from './profile';

export interface SuppressionResult {
  findings: Finding[];
  violations: ConventionViolation[];
  riskSpots: RiskSpot[];
  /** The exceptions that matched nothing. */
  unused: Exemption[];
}

function normalized(path: string | undefined): string {
  return (path ?? '').replace(/\\/g, '/');
}

function covers(exemption: Exemption, rule: string, file: string, line: number | undefined): boolean {
  if (normalized(file) !== exemption.file) {
    return false;
  }
  if (exemption.rule !== rule) {
    return false;
  }
  // A line-specific exception answers one result; a file-wide one answers every result of that rule.
  return exemption.line === undefined || exemption.line === line;
}

/**
 * Marks the results an exception covers, and returns the exceptions nothing matched.
 *
 * When a line-specific and a file-wide exception both cover a result, the line-specific one decides:
 * it is the more particular statement of intent.
 */
export function applyExemptions(
  findings: readonly Finding[],
  exemptions: readonly Exemption[] | undefined,
  violations: readonly ConventionViolation[] = [],
  riskSpots: readonly RiskSpot[] = [],
): SuppressionResult {
  if (!exemptions || exemptions.length === 0) {
    return { findings: [...findings], violations: [...violations], riskSpots: [...riskSpots], unused: [] };
  }

  const used = new Set<Exemption>();

  const mark = <T extends object>(item: T, rule: string, file: string | undefined, line: number | undefined): T => {
    const covering = exemptions.filter((exemption) => covers(exemption, rule, file ?? '', line));
    if (covering.length === 0) {
      return item;
    }
    const chosen = covering.find((exemption) => exemption.line !== undefined) ?? covering[0];
    for (const exemption of covering) {
      used.add(exemption);
    }
    return { ...item, suppressed: true, suppressionReason: chosen.reason };
  };

  const markedFindings = findings.map((finding) =>
    mark(finding, finding.kind, finding.location?.file, finding.location?.line));
  const markedViolations = violations.map((violation) =>
    mark(violation, violation.rule, violation.file, violation.line));
  const markedSpots = riskSpots.map((spot) => mark(spot, spot.ruleId, spot.file, spot.line));

  return {
    findings: markedFindings,
    violations: markedViolations,
    riskSpots: markedSpots,
    unused: exemptions.filter((exemption) => !used.has(exemption)),
  };
}
