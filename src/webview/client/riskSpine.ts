/**
 * Where the risk-spine ordering puts each drawn element (FR-014 to FR-018).
 *
 * Every branch that holds a step flagged by one of the seven risk rules, a call that leaves the
 * workspace, or a call the walk could not resolve is placed on the leftmost vertical spine. The
 * branches with nothing to look at are pushed to the right, so a review starts at the left edge.
 *
 * Positions are worked out here and handed to Cytoscape's built-in `preset` layout, so nothing is
 * added to the project to draw them.
 */

/** The gap between a spine column and the next one. */
export const SPINE_COLUMN = 260;

/** The gap between two rows of the spine. */
export const SPINE_ROW = 92;

/** One element to place: the branch it belongs to and whether that branch is worth looking at. */
export interface SpineInput {
  id: string;
  /** A stable branch name: the fork's id, or `main` for the steps outside any decision. */
  branch: string;
  /** True when this element itself carries a risk, a boundary call, or an unresolved call. */
  risky: boolean;
}

/** A point in the canvas' own coordinates. */
export interface SpinePoint {
  x: number;
  y: number;
}

/**
 * The spine: risky branches in the leftmost column, clean branches to its right, every element in
 * the order it is drawn. A branch is risky when any element inside it is.
 */
export function riskSpinePositions(nodes: readonly SpineInput[]): Map<string, SpinePoint> {
  const riskyBranches = new Set<string>();
  for (const node of nodes) {
    if (node.risky) {
      riskyBranches.add(node.branch);
    }
  }

  // Nothing to look at: keep the sequence on the spine rather than pushing it aside for no reason.
  const cleanColumns = new Map<string, number>();
  if (riskyBranches.size > 0) {
    for (const node of nodes) {
      if (!riskyBranches.has(node.branch) && !cleanColumns.has(node.branch)) {
        cleanColumns.set(node.branch, cleanColumns.size + 1);
      }
    }
  }

  const positions = new Map<string, SpinePoint>();
  nodes.forEach((node, index) => {
    const column = riskyBranches.size === 0 || riskyBranches.has(node.branch)
      ? 0
      : (cleanColumns.get(node.branch) ?? 1);
    positions.set(node.id, { x: column * SPINE_COLUMN, y: index * SPINE_ROW });
  });
  return positions;
}
