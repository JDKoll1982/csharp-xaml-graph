/**
 * What the workflow drawing offers, and the stroke each of its marks is drawn with.
 *
 * One table per concept, read by the canvas, by the page's markup and by the legend, so the legend
 * cannot promise a shape or a line the picture does not draw.
 */
import type { PathFocus } from '../../workflow/views/shared';

/** The four ways one drawn sequence can be read, in selector order (FR-001). */
export const VIEW_MODES = ['flow', 'trace', 'decisions', 'sequence'] as const;

export type ViewMode = (typeof VIEW_MODES)[number];

export const VIEW_MODE_LABEL: Record<ViewMode, string> = {
  flow: 'Flow',
  trace: 'Trace',
  decisions: 'Decisions',
  sequence: 'Sequence',
};

export const VIEW_MODE_DESCRIPTION: Record<ViewMode, string> = {
  flow: 'The map: the entry point, collapsible groups and an overview strip. The default.',
  trace: 'A numbered outline in walk order, with a decision and risk list and an inspector.',
  decisions: 'Decision points first, each with its arms, so a branch can be followed end to end.',
  sequence: 'Lanes by declaring type, with a message for each call and the fragments it sits in.',
};

/** The class one mode's host carries, so a stylesheet can scope a rule to that mode. */
export function viewModeClass(mode: ViewMode): string {
  return `workflow-view-${mode}`;
}

/** The overview figures the Flow view counts and lets a reader click (FR-007). */
export const OVERVIEW_METRICS = ['entry', 'steps', 'decisions', 'unresolved', 'boundary', 'risks'] as const;

export type OverviewMetric = (typeof OVERVIEW_METRICS)[number];

export const OVERVIEW_METRIC_LABEL: Record<OverviewMetric, string> = {
  entry: 'Entry point',
  steps: 'Steps',
  decisions: 'Decisions',
  unresolved: 'Unresolved',
  boundary: 'Boundary',
  risks: 'Risks',
};

/** The two side tabs, in the order the strip lists them. */
export const WORKFLOW_TABS = ['decisions', 'risks'] as const;

export type WorkflowTab = (typeof WORKFLOW_TABS)[number];

export const WORKFLOW_TAB_LABEL: Record<WorkflowTab, string> = {
  decisions: 'Decisions',
  risks: 'Risks',
};

/** The pinned path focus labels the Decisions view offers, spelled exactly as the spec pins them. */
export const PATH_FOCUS_LABEL: Record<PathFocus, string> = {
  all: 'All paths',
  risk: 'Risk paths',
  unresolved: 'Unresolved or boundary',
  clean: 'Clean path',
};

/**
 * The class names all four renderers share, so one record, one state and one empty view look the
 * same whichever mode draws them.
 */
export const WORKFLOW_CLASS = {
  view: 'workflow-view',
  row: 'workflow-row',
  card: 'workflow-card',
  group: 'workflow-group',
  index: 'workflow-index',
  badge: 'workflow-badge',
  guard: 'workflow-guard',
  arm: 'workflow-arm',
  segment: 'workflow-segment',
  lane: 'workflow-lane',
  message: 'workflow-message',
  selected: 'is-selected',
  hidden: 'is-hidden',
  muted: 'muted',
  empty: 'workflow-empty',
} as const;


/** The layouts the sequence canvas offers, in dropdown order. */
export const SEQUENCE_LAYOUTS = [
  'layered-tb',
  'layered-lr',
  'force',
  'radial',
  'grid',
  'circle',
  'breadthfirst',
  'risk-spine',
] as const;

export type SequenceLayout = (typeof SEQUENCE_LAYOUTS)[number];

export const SEQUENCE_LAYOUT_LABEL: Record<SequenceLayout, string> = {
  'layered-tb': 'Layered ↓',
  'layered-lr': 'Layered →',
  force: 'Force',
  radial: 'Radial',
  grid: 'Grid',
  circle: 'Circle',
  breadthfirst: 'Breadth-first',
  'risk-spine': 'Risk Spine',
};

export const SEQUENCE_LAYOUT_DESCRIPTION: Record<SequenceLayout, string> = {
  'layered-tb': 'Each step below the step that calls it. The default, because a call chain reads down.',
  'layered-lr': 'Each step to the right of the step that calls it. Wide and short, for a short chain.',
  force: 'Steps push apart until the springs settle. No direction, but no overlapping rows either.',
  radial: 'The entry step in the middle, each later step on a ring further out. Good for a wide sequence.',
  grid: 'An even grid in walk order, with the calls that reach each other kept side by side.',
  circle: 'One ring in walk order. Only legible for a short sequence.',
  breadthfirst: 'Each step on the row its distance along the calls puts it on, following edge direction only.',
  'risk-spine': 'Branches holding a risky, boundary or unresolved call on the leftmost spine, clean ones to their right.',
};

export interface SequenceLayoutGroup {
  label: string;
  layouts: readonly SequenceLayout[];
}

/** The dropdown's `<optgroup>`s: why a reader would pick one layout over another. */
export const SEQUENCE_LAYOUT_GROUPS: readonly SequenceLayoutGroup[] = [
  { label: 'Layered', layouts: ['layered-tb', 'layered-lr', 'risk-spine'] },
  { label: 'Free', layouts: ['force'] },
  { label: 'Rings', layouts: ['radial', 'circle'] },
  { label: 'Plain', layouts: ['grid', 'breadthfirst'] },
];

/**
 * The ranking strategies a layered layout may rank its steps with, in dropdown order (FR-004).
 *
 * The value is the name dagre itself takes, so the choice travels into the layout options unchanged.
 */
export const RANKERS = ['network-simplex', 'tight-tree', 'longest-path'] as const;

export type Ranker = (typeof RANKERS)[number];

/** The same `DrawnSequence` field's older name, kept so a caller may use either spelling. */
export type SequenceRanker = Ranker;

/** The default ranking: what the layered layout has always done. */
export const DEFAULT_RANKER: Ranker = 'network-simplex';

export const RANKER_LABEL: Record<Ranker, string> = {
  'network-simplex': 'Network simplex',
  'tight-tree': 'Tight tree',
  'longest-path': 'Longest path',
};

export const RANKER_DESCRIPTION: Record<Ranker, string> = {
  'network-simplex': 'Balances the ranks for the fewest long edges. The default, and the tidiest for a wide branch.',
  'tight-tree': 'Keeps every edge as short as it can, which reads well for one long call chain.',
  'longest-path': 'Puts each step as far down as its own longest chain pushes it. Simple and very stable.',
};

/** What the sequence reading mode groups its lanes by (FR-009). */
export const LANE_BASES = ['declaring-type', 'file', 'layer'] as const;

export type LaneBasisValue = (typeof LANE_BASES)[number];

/** The grouping the sequence reading mode has always used. */
export const DEFAULT_LANE_BASIS: LaneBasisValue = 'declaring-type';

export const LANE_BASIS_LABEL: Record<LaneBasisValue, string> = {
  'declaring-type': 'By declaring type',
  file: 'By file',
  layer: 'By layer',
};

export const LANE_BASIS_DESCRIPTION: Record<LaneBasisValue, string> = {
  'declaring-type': 'One lane per type the calls named, and a file-named lane when they named none.',
  file: 'One lane per file the sequence touches, whichever type declared the member.',
  layer: 'One lane per architectural layer, as the repository profile classifies the declaring type.',
};

/** What a frame is drawn around: nothing, one file, or one folder. */
export const SEQUENCE_GROUPINGS = ['none', 'file', 'folder'] as const;export type SequenceGrouping = (typeof SEQUENCE_GROUPINGS)[number];

export const SEQUENCE_GROUPING_LABEL: Record<SequenceGrouping, string> = {
  none: 'Off',
  file: 'By file',
  folder: 'By folder',
};

export const SEQUENCE_GROUPING_DESCRIPTION: Record<SequenceGrouping, string> = {
  none: 'One drawing, as the walk produced it.',
  file: 'A captioned frame around the steps one file declares, laid out and tiled group by group.',
  folder: 'A captioned frame around the steps that live in one folder, laid out and tiled group by folder.',
};

/** The arm colours, in the order the arms are drawn. Colour and dash together name the arm. */
export const ARM_COLOURS = ['#2fbf71', '#f0a030', '#38bdf8', '#c084fc'] as const;

export function armColour(index: number): string {
  return ARM_COLOURS[index % ARM_COLOURS.length] as string;
}

/** The dash of an arm: the first is solid, and later arms take one of two broken patterns. */
export function armDash(index: number): string | undefined {
  if (index === 0) {
    return undefined;
  }
  return index % 2 === 1 ? '6 3' : '2 3';
}

export interface WorkflowStroke {
  colour: string;
  /** `stroke-dasharray`/`line-dash-pattern` for a broken line, undefined for a solid one. */
  dash?: string;
  width: number;
}

/** The solid line between one step and the next on the spine. */
export const SPINE_STROKE: WorkflowStroke = { colour: '#8a8a8a', width: 1.6 };

/** The dashed line that reaches a decision node. */
export const DECISION_STROKE: WorkflowStroke = { colour: '#b39a45', width: 1.2, dash: '4 3' };

/** The dotted line out of the workspace, into the step that ends the sequence. */
export const BOUNDARY_STROKE: WorkflowStroke = { colour: '#c04141', width: 1.4, dash: '5 3' };

/** The stroke of one arm, by the arm's position in its fork. */
export function armStroke(index: number): WorkflowStroke {
  return { colour: armColour(index), width: 1.8, dash: armDash(index) };
}

/** A dash string as the number pairs cytoscape's `line-dash-pattern` takes. */
export function dashPattern(dash: string | undefined): number[] {
  if (!dash) {
    return [] as number[];
  }
  return dash
    .split(/[\s,]+/)
    .map((part) => Number(part))
    .filter((part) => Number.isFinite(part) && part > 0);
}
