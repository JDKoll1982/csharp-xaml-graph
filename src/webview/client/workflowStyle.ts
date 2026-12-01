/**
 * What the workflow drawing offers, and the stroke each of its marks is drawn with.
 *
 * One table per concept, read by the canvas, by the page's markup and by the legend, so the legend
 * cannot promise a shape or a line the picture does not draw.
 */

/** The layouts the sequence canvas offers, in dropdown order. */
export const SEQUENCE_LAYOUTS = ['layered-tb', 'layered-lr', 'force', 'radial', 'grid', 'circle'] as const;

export type SequenceLayout = (typeof SEQUENCE_LAYOUTS)[number];

export const SEQUENCE_LAYOUT_LABEL: Record<SequenceLayout, string> = {
  'layered-tb': 'Layered ↓',
  'layered-lr': 'Layered →',
  force: 'Force',
  radial: 'Radial',
  grid: 'Grid',
  circle: 'Circle',
};

export const SEQUENCE_LAYOUT_DESCRIPTION: Record<SequenceLayout, string> = {
  'layered-tb': 'Each step below the step that calls it. The default, because a call chain reads down.',
  'layered-lr': 'Each step to the right of the step that calls it. Wide and short, for a short chain.',
  force: 'Steps push apart until the springs settle. No direction, but no overlapping rows either.',
  radial: 'The entry step in the middle, each later step on a ring further out. Good for a wide sequence.',
  grid: 'An even grid in walk order, with no shape from the calls at all.',
  circle: 'One ring in walk order. Only legible for a short sequence.',
};

export interface SequenceLayoutGroup {
  label: string;
  layouts: readonly SequenceLayout[];
}

/** The dropdown's `<optgroup>`s: why a reader would pick one layout over another. */
export const SEQUENCE_LAYOUT_GROUPS: readonly SequenceLayoutGroup[] = [
  { label: 'Layered', layouts: ['layered-tb', 'layered-lr'] },
  { label: 'Free', layouts: ['force'] },
  { label: 'Rings', layouts: ['radial', 'circle'] },
  { label: 'Plain', layouts: ['grid'] },
];

/** What a frame is drawn around: nothing, one file, or one folder. */
export const SEQUENCE_GROUPINGS = ['none', 'file', 'folder'] as const;

export type SequenceGrouping = (typeof SEQUENCE_GROUPINGS)[number];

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
