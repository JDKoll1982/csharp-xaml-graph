/**
 * Documented exceptions: what a repository has decided to live with, and why (FR-075 to FR-078).
 *
 * A suppressed finding is never removed. It keeps its place in the report and gains the reason, because
 * the reason is the audit trail a reviewer reads. An exception that matches nothing is reported as
 * unused, so a stale decision is visible rather than silently kept.
 */
import type { Finding } from './model';
import type { Exemption } from './profile';

export interface SuppressionResult {
  findings: Finding[];
  /** The exceptions that matched no finding. */
  unused: Exemption[];
}

function matches(exemption: Exemption, finding: Finding): boolean {
  const file = (finding.location?.file ?? '').replace(/\\/g, '/');
  if (file !== exemption.file) {
    return false;
  }
  if (exemption.rule !== finding.kind && exemption.rule !== finding.id) {
    return false;
  }
  // A line-specific exception answers one finding; a file-wide one answers every finding of that rule.
  return exemption.line === undefined || exemption.line === finding.location?.line;
}

/**
 * Marks the findings an exception covers, and returns the exceptions nothing matched.
 *
 * When a line-specific and a file-wide exception both cover a finding, the line-specific one decides:
 * it is the more particular statement of intent.
 */
export function applyExemptions(
  findings: readonly Finding[],
  exemptions: readonly Exemption[] | undefined,
): SuppressionResult {
  if (!exemptions || exemptions.length === 0) {
    return { findings: [...findings], unused: [] };
  }

  const used = new Set<Exemption>();
  const marked = findings.map((finding) => {
    const covering = exemptions.filter((exemption) => matches(exemption, finding));
    if (covering.length === 0) {
      return finding;
    }
    const chosen = covering.find((exemption) => exemption.line !== undefined) ?? covering[0];
    for (const exemption of covering) {
      used.add(exemption);
    }
    return { ...finding, suppressed: true, suppressionReason: chosen.reason };
  });

  return {
    findings: marked,
    unused: exemptions.filter((exemption) => !used.has(exemption)),
  };
}
