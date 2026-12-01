import cytoscape, { type Core, type ElementDefinition, type NodeSingular, type StylesheetStyle } from 'cytoscape';
import dagre from 'cytoscape-dagre';
import type { DrawnFork, DrawnSequence, DrawnStep } from '../../workflow/model';
import { createOverlay, type Overlay, type OverlayFrame } from './overlay';
import { packBoxes } from './packing';
import type { CanvasTheme } from './theme';
import {
  ARM_COLOURS,
  armColour,
  armStroke,
  DECISION_STROKE,
  BOUNDARY_STROKE,
  SPINE_STROKE,
  dashPattern,
  type Ranker,
  type SequenceGrouping,
  type SequenceLayout,
} from './workflowStyle';
import { armBadgeText, foldedStepIds } from './armFold';
import { motionOptions } from './motion';
import { riskSpinePositions, type SpineInput } from './riskSpine';
import { layeredRankFields, orderedSequence } from './workflowLayout';
import { renderForkTooltip, renderLineTooltip, renderStepTooltip, type WorkflowLineSummary } from './workflowTooltip';

cytoscape.use(dagre);

export type { SequenceGrouping, SequenceLayout } from './workflowStyle';

export type SequenceDensity = 'compact' | 'normal' | 'roomy';
/** When step names are drawn. `zoom` hides them until the reader is close enough to read them. */
export type LabelMode = 'zoom' | 'always' | 'hover' | 'none';

export interface SequenceViewOptions {
  layout: SequenceLayout;
  density: SequenceDensity;
  labels: LabelMode;
  grouping: SequenceGrouping;
  /** How a layered layout ranks its steps (FR-004, FR-005). */
  ranker: Ranker;
  /** The decision arms the reader folded, so drawing hides their steps (FR-020). */
  foldedArms: ReadonlySet<string>;
}

/** Below this zoom a `zoom` label mode hides names, so a wide sequence stays legible. */
const LABEL_ZOOM_THRESHOLD = 0.75;

const DENSITY: Record<SequenceDensity, { nodeSep: number; rankSep: number; edgeSep: number; padding: number }> = {
  compact: { nodeSep: 12, rankSep: 55, edgeSep: 8, padding: 24 },
  normal: { nodeSep: 20, rankSep: 90, edgeSep: 12, padding: 40 },
  roomy: { nodeSep: 40, rankSep: 140, edgeSep: 20, padding: 64 },
};

/** The gap between two group frames, and the slack a frame keeps around its members. */
const GROUP_GAP = 64;
const GROUP_PADDING = 16;

/**
 * The cytoscape options for one layout.
 *
 * A grouped run passes these the same way the graph's packed run does, so a group can be arranged
 * alone and then tiled beside its neighbours.
 */
function layoutOptionsFor(
  layout: SequenceLayout,
  density: SequenceDensity,
  fit: boolean,
  ranker: Ranker,
  animated: boolean,
): Record<string, unknown> {
  const spacing = DENSITY[density];
  const common = { ...motionOptions(animated), fit, padding: spacing.padding };
  const ranks = {
    nodeSep: spacing.nodeSep,
    rankSep: spacing.rankSep,
    edgeSep: spacing.edgeSep,
    ...layeredRankFields(layout, ranker),
  };

  switch (layout) {
    case 'layered-lr':
      return { name: 'dagre', rankDir: 'LR', ...ranks, ...common };
    case 'force':
      return {
        name: 'cose',
        idealEdgeLength: spacing.rankSep,
        nodeRepulsion: 9000,
        nodeOverlap: 14,
        gravity: 60,
        numIter: 900,
        ...common,
      };
    case 'radial':
      return {
        name: 'concentric',
        // The walk order is the radius: the entry step sits in the middle, every later step further out.
        concentric: (node: NodeSingular): number => Math.max(1, 40 - Number(node.data('rank') ?? 0)),
        levelWidth: (): number => 1,
        minNodeSpacing: spacing.nodeSep + 12,
        ...common,
      };
    case 'grid':
      return { name: 'grid', avoidOverlap: true, condense: false, spacingFactor: 1.35, ...common };
    case 'circle':
      return { name: 'circle', avoidOverlap: true, spacingFactor: 1.8, ...common };
    case 'breadthfirst':
      return { name: 'breadthfirst', directed: true, spacingFactor: 1.15, ...common };
    case 'risk-spine':
      // Positions are set before the run; `preset` only keeps what was already worked out (FR-017).
      return { name: 'preset', ...common };
    case 'layered-tb':
    default:
      return { name: 'dagre', rankDir: 'TB', ...ranks, ...common };
  }
}

/** The folder a workspace-relative path lives in, or the path itself when it has no folder. */
function folderOf(file: string): string {
  const cut = file.lastIndexOf('/');
  return cut > 0 ? file.slice(0, cut) : file;
}

/** One dot in the overview. */
export interface OverviewNode {
  x: number;
  y: number;
  layer: string;
}

/** What the overview needs: node positions and model bounds. */
export interface Overview {
  nodes: OverviewNode[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

/** The canvas the workflow page draws a chosen sequence on. */
export interface WorkflowCanvas {
  /**
   * Draws the sequence top to bottom, with a node per decision and a labelled edge per arm. Steps
   * named in `expanded` have their handler's steps drawn beneath them (FR-012).
   */
  draw(sequence: DrawnSequence, expanded?: ReadonlySet<string>): void;
  /** Selects one step on the drawing, or clears the selection with `null`. */
  selectStep(id: string | null): void;
  /** Selects the decision point a panel row names. */
  selectFork(id: string): void;
  /** Re-lays the drawing with new options; the elements stay, only their arrangement changes. */
  setOptions(options: Partial<SequenceViewOptions>): void;
  /** Marks the steps whose name or file matches `query`; an empty query clears every mark. */
  setHighlight(query: string): void;
  /** Mutes every step not linked to the selected one. The page owns the checkbox that turns it on. */
  setDimEnabled(enabled: boolean): void;
  /** Repaints from a fresh palette, which is what a theme switch needs. */
  applyTheme(theme: CanvasTheme): void;
  zoomIn(): void;
  zoomOut(): void;
  fit(): void;
  /** Puts zoom and pan back to the fitted arrangement. */
  resetView(): void;
  /** The zoom the slider shows, 0–100. */
  zoomPercent(): number;
  /** Sets zoom from the slider, 0–100. */
  setZoomPercent(percent: number): void;
  /** Zooms into a box given in container pixels, as the region-zoom drag produces. */
  zoomToRegion(rect: { x: number; y: number; width: number; height: number }): void;
  /** What the overview needs: node positions and model bounds. */
  overview(): Overview | null;
  /** Centres the view on a model-space point, as a click on the overview does. */
  centerOnModel(x: number, y: number): void;
  /** The current viewport in model coordinates, for the overview's rectangle. */
  viewport(): { x1: number; y1: number; x2: number; y2: number } | null;
  destroy(): void;
}

/** The node fills for each kind, derived from the theme so a light theme stays readable. */
function palette(theme: CanvasTheme): Record<string, string> {
  return theme.light
    ? {
      step: '#f3f3f3',
      stepBorder: '#c8c8c8',
      fork: '#fdf4d6',
      forkBorder: '#b39a45',
      unresolved: '#f7dada',
      risk: '#c04141',
      on: '#e8f0fb',
      onBorder: '#9db4d0',
    }
    : {
      step: '#3a3d41',
      stepBorder: '#555555',
      fork: '#4b3f1f',
      forkBorder: '#8a7a3a',
      unresolved: '#6e2b2b',
      risk: '#f48771',
      on: '#2b3a4a',
      onBorder: '#4d657d',
    };
}

/** A rough text width for a node: the canvas draws with an 11px UI font, so 7px a character holds. */
function widthOf(label: string): number {
  return Math.min(240, Math.max(80, label.length * 7 + 24));
}

function stylesheet(theme: CanvasTheme): StylesheetStyle[] {
  const colours = palette(theme);
  return [
    {
      selector: 'node',
      style: {
        label: 'data(label)',
        shape: 'round-rectangle',
        'font-size': 11,
        color: theme.label,
        'text-outline-color': theme.labelOutline,
        'text-outline-width': 2,
        'text-valign': 'center',
        'text-halign': 'center',
        'text-wrap': 'ellipsis',
        'text-max-width': '210px',
        'background-color': colours.step,
        'border-width': 1,
        'border-color': colours.stepBorder,
        // Sized from the label rather than `label`: cytoscape's label measuring re-runs a global
        // size pass on every redraw, which is slow and can touch a node the redraw has replaced.
        width: 'data(w)',
        height: 'data(h)',
        padding: '10px',
        'overlay-opacity': 0,
      },
    },
    { selector: 'node.boundary', style: { 'border-style': 'dashed' } },
    { selector: 'node.unresolved', style: { 'background-color': colours.unresolved } },
    { selector: 'node.repeats', style: { shape: 'ellipse' } },
    { selector: 'node.risk', style: { 'border-width': 2, 'border-color': colours.risk } },
    { selector: 'node.on', style: { 'background-color': colours.on, 'border-color': colours.onBorder } },
    { selector: 'node:selected', style: { 'border-color': theme.highlight, 'border-width': 2 } },
    {
      selector: 'node.fork',
      style: {
        shape: 'diamond',
        'background-color': colours.fork,
        'border-color': colours.forkBorder,
        'font-size': 10,
      },
    },
    { selector: 'node.match', style: { 'border-width': 3, 'border-color': theme.highlight } },
    { selector: 'node.dim', style: { opacity: 0.25 } },
    { selector: '.labels-off', style: { label: '' } },
    {
      selector: 'edge',
      style: {
        'line-color': theme.edge,
        'target-arrow-shape': 'triangle',
        'target-arrow-color': theme.edge,
        'curve-style': 'bezier',
        'arrow-scale': 0.9,
        width: 1.6,
      },
    },
    {
      selector: 'edge.decision',
      style: {
        'line-color': DECISION_STROKE.colour,
        'target-arrow-color': DECISION_STROKE.colour,
        'line-style': 'dashed',
        'line-dash-pattern': dashPattern(DECISION_STROKE.dash),
        width: DECISION_STROKE.width,
      },
    },
    {
      selector: 'edge.boundary-line',
      style: {
        'line-color': BOUNDARY_STROKE.colour,
        'target-arrow-color': BOUNDARY_STROKE.colour,
        'line-style': 'dashed',
        'line-dash-pattern': dashPattern(BOUNDARY_STROKE.dash),
        width: BOUNDARY_STROKE.width,
      },
    },
    ...armStyles(),
    {
      selector: 'edge.arm',
      style: {
        label: 'data(label)',
        'font-size': 9,
        color: theme.edgeMuted,
        'text-rotation': 'autorotate',
        'text-background-color': theme.background,
        'text-background-opacity': 0.8,
      },
    },
    { selector: 'edge.dim', style: { opacity: 0.2 } },
  ];
}

/** One style per arm position, so colour and dash name the arm as well as its label does. */
function armStyles(): StylesheetStyle[] {
  return [0, 1, 2, 3].map((index) => {
    const stroke = armStroke(index);
    return {
      selector: `edge.arm-${index}`,
      style: {
        'line-color': armColour(index),
        'target-arrow-color': armColour(index),
        width: stroke.width,
        ...(stroke.dash
          ? { 'line-style': 'dashed', 'line-dash-pattern': dashPattern(stroke.dash) }
          : {}),
      },
    } as StylesheetStyle;
  });
}

function classesOf(step: DrawnStep): string[] {
  const classes: string[] = [];
  if (step.boundary) {
    classes.push('boundary');
  }
  if (step.unresolved) {
    classes.push('unresolved');
  }
  if (step.repeats) {
    classes.push('repeats');
  }
  if (step.riskIds.length > 0) {
    classes.push('risk');
  }
  return classes;
}

/** The one name the overview colours a node by: its most telling mark, or `step`. */
function overviewLayer(step: DrawnStep): string {
  const classes = classesOf(step);
  if (classes.includes('boundary')) {
    return 'boundary';
  }
  if (classes.includes('unresolved')) {
    return 'unresolved';
  }
  if (classes.includes('risk')) {
    return 'risk';
  }
  if (classes.includes('repeats')) {
    return 'repeat';
  }
  return step.type === 'on' ? 'on' : 'step';
}

/** Creates the cytoscape core once; `draw` swaps its elements for the chosen sequence's. */
export function mountCanvas(
  container: HTMLElement,
  onStep: (step: DrawnStep) => void,
  initialTheme: CanvasTheme,
  initialOptions: SequenceViewOptions,
  onStepDouble?: (step: DrawnStep) => void,
): WorkflowCanvas {
  let theme = initialTheme;
  let options = { ...initialOptions };

  /** The arms the reader folded. Kept here so a fold survives a re-layout (FR-020). */
  let folded = new Set<string>(initialOptions.foldedArms);

  const cy: Core = cytoscape({
    container,
    elements: [],
    style: stylesheet(theme),
    wheelSensitivity: 0.22,
    minZoom: 0.05,
    maxZoom: 3,
    boxSelectionEnabled: false,
    selectionType: 'single',
  });

  let steps = new Map<string, DrawnStep>();
  let forks = new Map<string, DrawnFork>();
  let lines = new Map<string, WorkflowLineSummary>();
  let selected: string | null = null;
  let dimOthers = false;

  /* ------------------------------------------------------------ group frames */

  // Frames are DOM over the canvas, the way the graph page draws its group captions: cytoscape has
  // no text-only element, and a compound parent would change the layout it is meant to annotate.
  const overlay: Overlay = createOverlay(container.parentElement ?? container);
  let frames: OverlayFrame[] = [];
  let frameMembers = new Map<string, readonly string[]>();

  const paintOverlay = (): void => {
    if (frames.length === 0) {
      overlay.clear();
      return;
    }
    // A frame whose every member the selection faded fades with them, so it never frames nothing.
    const current = frames.map((frame) => {
      const members = frameMembers.get(frame.id) ?? [];
      const faded = members.length > 0
        && members.every((id) => cy.getElementById(id).hasClass('dim'));
      return faded ? { ...frame, dimmed: true } : frame;
    });
    const pan = cy.pan();
    overlay.paint(current, { zoom: cy.zoom(), panX: pan.x, panY: pan.y }, {
      width: container.clientWidth || cy.width(),
      height: container.clientHeight || cy.height(),
    });
  };

  cy.on('pan zoom resize', paintOverlay);

  /* ------------------------------------------------------------ hover tooltips */

  let tooltipTimer: ReturnType<typeof setTimeout> | undefined;

  const tooltipElement = (): HTMLDivElement | null =>
    document.getElementById('tooltip') as HTMLDivElement | null;

  const hideTooltip = (): void => {
    if (tooltipTimer) {
      clearTimeout(tooltipTimer);
      tooltipTimer = undefined;
    }
    const tooltip = tooltipElement();
    if (tooltip) {
      tooltip.hidden = true;
      tooltip.innerHTML = '';
    }
  };

  const placeTooltip = (tooltip: HTMLDivElement, x: number, y: number): void => {
    const bounds = tooltip.getBoundingClientRect();
    const left = Math.max(8, Math.min(x + 16, window.innerWidth - bounds.width - 8));
    const top = Math.max(8, Math.min(y + 18, window.innerHeight - bounds.height - 8));
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
  };

  const scheduleTooltip = (build: () => string, x: number, y: number): void => {
    hideTooltip();
    tooltipTimer = setTimeout(() => {
      tooltipTimer = undefined;
      const tooltip = tooltipElement();
      if (!tooltip) {
        return;
      }
      const markup = build();
      if (!markup) {
        return;
      }
      tooltip.innerHTML = markup;
      tooltip.hidden = false;
      placeTooltip(tooltip, x, y);
    }, 160);
  };

  /** The pointer in client coordinates, from the DOM event or from the rendered position. */
  const pointerOf = (event: cytoscape.EventObject): { x: number; y: number } => {
    const original = event.originalEvent as MouseEvent | undefined;
    if (original && typeof original.clientX === 'number') {
      return { x: original.clientX, y: original.clientY };
    }
    const rect = container.getBoundingClientRect();
    const rendered = (event as unknown as { renderedPosition?: { x: number; y: number } }).renderedPosition;
    return rendered
      ? { x: rect.left + rendered.x, y: rect.top + rendered.y }
      : { x: rect.left, y: rect.top };
  };

  /** Applies the label mode, which depends on zoom and hover as well as the chosen setting. */
  const applyLabels = (): void => {
    // Nothing to undo in the default mode, and touching every node's classes re-runs the size pass
    // for nodes cytoscape has just replaced.
    if (options.labels === 'always') {
      const hidden = cy.nodes('.labels-off');
      if (hidden.nonempty()) {
        hidden.removeClass('labels-off');
      }
      return;
    }
    const zoom = cy.zoom();
    for (const node of cy.nodes()) {
      const hide = options.labels === 'none'
        || (options.labels === 'zoom' && zoom < LABEL_ZOOM_THRESHOLD)
        || (options.labels === 'hover' && !node.hasClass('label-hover'));
      node.toggleClass('labels-off', hide);
    }
  };

  cy.on('zoom', () => {
    if (options.labels === 'zoom') {
      applyLabels();
    }
  });

  // Cytoscape stylesheets have no `:hover`, so hover labels are a class toggled here.
  cy.on('mouseover', 'node', (event) => {
    if (options.labels === 'hover') {
      (event.target as cytoscape.NodeSingular).addClass('label-hover');
      applyLabels();
    }
  });
  cy.on('mouseout', 'node', (event) => {
    if (options.labels === 'hover') {
      (event.target as cytoscape.NodeSingular).removeClass('label-hover');
      applyLabels();
    }
  });

  // Hovering a step, a decision or a line says what it is before the reader commits a click.
  cy.on('mouseover', 'node', (event) => {
    const node = event.target as cytoscape.NodeSingular;
    const id = node.id();
    const pointer = pointerOf(event);
    const step = steps.get(id);
    if (step) {
      scheduleTooltip(() => renderStepTooltip(step, node.hasClass('expanded')), pointer.x, pointer.y);
      return;
    }
    const fork = forks.get(id);
    if (fork) {
      scheduleTooltip(
        () => renderForkTooltip(fork, (targetId) => (
          targetId ? steps.get(targetId)?.label ?? targetId : 'nothing drawn'
        )),
        pointer.x,
        pointer.y,
      );
    }
  });

  cy.on('mouseover', 'edge', (event) => {
    const summary = lines.get((event.target as cytoscape.EdgeSingular).id());
    if (summary) {
      const pointer = pointerOf(event);
      scheduleTooltip(() => renderLineTooltip(summary), pointer.x, pointer.y);
    }
  });

  cy.on('mouseout', 'node, edge', hideTooltip);

  cy.on('tap', 'node', (event) => {
    hideTooltip();
    const id = (event.target as cytoscape.NodeSingular).id();
    const step = steps.get(id);
    if (step) {
      onStep(step);
      return;
    }
    const fork = forks.get(id);
    if (fork) {
      toggleForkArms(fork);
    }
  });

  // A single click selects; opening the source is the second click, so reading costs no navigation.
  cy.on('dbltap', 'node', (event) => {
    hideTooltip();
    const step = steps.get((event.target as cytoscape.NodeSingular).id());
    if (step && onStepDouble) {
      onStepDouble(step);
    }
  });

  /** Runs the layout for the current options, grouping and tiling the frames when a grouping is chosen. */
  const layOut = (fit: boolean, animated = false): void => {
    if (options.grouping === 'none') {
      frames = [];
      frameMembers = new Map();
      if (options.layout === 'risk-spine') {
        applySpinePositions();
      }
      cy.layout(
        layoutOptionsFor(options.layout, options.density, fit, options.ranker, animated) as unknown as cytoscape.LayoutOptions,
      ).run();
      paintOverlay();
      return;
    }

    layOutGroups(fit);
    paintOverlay();
  };

  /**
   * Puts every element where the risk spine says, before the preset layout reads the positions
   * (FR-017). A step inside a decision arm belongs to that fork's branch; everything else is `main`.
   */
  const applySpinePositions = (): void => {
    const branchOf = new Map<string, string>();
    for (const fork of forks.values()) {
      for (const arm of fork.arms) {
        for (const id of arm.stepIds) {
          if (!branchOf.has(id)) {
            branchOf.set(id, fork.id);
          }
        }
      }
    }

    const inputs: SpineInput[] = [...cy.nodes()].map((node) => {
      const id = node.id();
      const step = steps.get(id);
      const fork = forks.get(id);
      return {
        id,
        branch: branchOf.get(id) ?? (fork ? fork.id : 'main'),
        risky: Boolean(step && (step.riskIds.length > 0 || step.boundary || step.unresolved)),
      };
    });

    const positions = riskSpinePositions(inputs);
    for (const node of cy.nodes()) {
      const point = positions.get(node.id());
      if (point) {
        node.position(point);
      }
    }
  };

  /** The key a node's frame is named by: the file or the folder it lives in. */
  const groupKeyOf = (id: string): string | undefined => {
    const file = steps.get(id)?.file ?? forks.get(id)?.file;
    if (!file) {
      return undefined;
    }
    return options.grouping === 'folder' ? folderOf(file) : file;
  };

  /**
   * Arranges each group on its own, then tiles the measured groups the way the graph's packed layout
   * tiles its components: a group reads as one shape, and the shapes fill both axes of the panel.
   */
  const layOutGroups = (fit: boolean): void => {
    const members = new Map<string, cytoscape.NodeSingular[]>();
    for (const node of cy.nodes()) {
      const key = groupKeyOf(node.id());
      if (!key) {
        continue;
      }
      const list = members.get(key);
      if (list) {
        list.push(node);
      } else {
        members.set(key, [node]);
      }
    }

    const keys = [...members.keys()].sort((left, right) => left.localeCompare(right));
    const entries = keys.map((key) => {
      const nodes = members.get(key) as cytoscape.NodeSingular[];
      const collection = cy.collection().add(nodes);
      if (nodes.length > 1) {
        const sub = collection.union(collection.edgesWith(collection));
        cy.layout({
          ...layoutOptionsFor(options.layout, options.density, false, options.ranker, false),
          eles: sub,
        } as never).run();
      }
      return { key, nodes, box: collection.boundingBox() };
    });

    const placements = packBoxes(
      entries.map((entry) => ({
        width: Math.max(1, entry.box.w),
        height: Math.max(1, entry.box.h),
      })),
      GROUP_GAP,
      1.7,
    );

    frames = entries.map((entry, index) => {
      const placement = placements[index] ?? { x: 0, y: 0 };
      const shiftX = placement.x - entry.box.x1;
      const shiftY = placement.y - entry.box.y1;
      for (const node of entry.nodes) {
        const position = node.position();
        node.position({ x: position.x + shiftX, y: position.y + shiftY });
      }
      const frame: OverlayFrame = {
        id: `group:${entry.key}`,
        label: `${entry.key} · ${entry.nodes.length}`,
        x: entry.box.x1 - GROUP_PADDING,
        y: entry.box.y1 - GROUP_PADDING,
        width: entry.box.w + GROUP_PADDING * 2,
        height: entry.box.h + GROUP_PADDING * 2,
        tone: 'module',
      };
      return frame;
    });

    frameMembers = new Map(entries.map((entry, index) => [
      frames[index]?.id ?? `group:${entry.key}`,
      entry.nodes.map((node) => node.id()) as readonly string[],
    ]));

    if (fit) {
      cy.fit(undefined, DENSITY[options.density].padding);
    }
  };

  /** The steps linked to `id`: its neighbours on the spine and either end of every edge it touches. */
  const connectedTo = (id: string): Set<string> => {
    const spine = [...steps.keys()];
    const at = spine.indexOf(id);
    const linked = new Set<string>([id]);
    if (at > 0) {
      linked.add(spine[at - 1]);
    }
    if (at >= 0 && at < spine.length - 1) {
      linked.add(spine[at + 1]);
    }
    for (const edge of cy.edges()) {
      const source = String(edge.data('source'));
      const target = String(edge.data('target'));
      if (source === id || target === id) {
        linked.add(source);
        linked.add(target);
      }
    }
    return linked;
  };

  const applyDim = (): void => {
    // Only touch the classes that are actually set: a blanket removeClass re-runs the size pass for
    // every node, which is expensive and unnecessary when nothing was dimmed.
    const dimmed = cy.elements('.dim');
    if (dimmed.nonempty()) {
      dimmed.removeClass('dim');
    }
    if (dimOthers && selected) {
      const linked = connectedTo(selected);
      cy.elements().forEach((element: cytoscape.NodeSingular | cytoscape.EdgeSingular) => {
        const id = element.id();
        const touched = element.isEdge()
          ? linked.has(String(element.data('source'))) && linked.has(String(element.data('target')))
          : linked.has(id);
        if (!touched) {
          element.addClass('dim');
        }
      });
    }
    paintOverlay();
  };

  /**
   * Hides or shows each folded arm's own steps, and writes the count on its leg (FR-020 to FR-024).
   *
   * Folding hides and shows rather than removing and re-adding, so unfolding restores exactly the
   * elements that were there before, in the positions they had.
   */
  const applyFold = (): void => {
      const hidden = foldedStepIds([...forks.values()], folded);
    cy.batch(() => {
      for (const node of cy.nodes()) {
        node.style('display', hidden.has(node.id()) ? 'none' : 'element');
      }
      for (const edge of cy.edges()) {
          // Only a spine edge between two hidden steps is hidden: an arm leg stays visible, because it
          // is the edge that carries the folded arm's count (FR-021).
          const bothHidden = hidden.has(String(edge.data('source'))) && hidden.has(String(edge.data('target')));
          edge.style('display', bothHidden ? 'none' : 'element');
      }
    });

    for (const fork of forks.values()) {
      for (const arm of fork.arms) {
        const edge = cy.getElementById(`edge-${fork.id}-${arm.id}`);
        if (edge.empty() || !edge.isEdge()) {
          continue;
        }
        const badge = folded.has(arm.id) ? armBadgeText(arm) : '';
        edge.data('label', badge ? `${arm.label} ${badge}` : arm.label);
      }
    }
    applyLabels();
  };

  /** Folds every arm of a decision that has steps of its own, or unfolds them when they are folded. */
  const toggleForkArms = (fork: DrawnFork): void => {
    const eligible = fork.arms.filter((arm) => arm.stepIds.length > 0);
    if (eligible.length === 0) {
      return;
    }
    const allFolded = eligible.every((arm) => folded.has(arm.id));
    for (const arm of eligible) {
      if (allFolded) {
        folded.delete(arm.id);
      } else {
        folded.add(arm.id);
      }
    }
    applyFold();
  };

  return {
    draw(sequence, expanded) {
      // Source order first, so the picture reads like the file and reads the same way twice (FR-001 to FR-003).
      const ordered = orderedSequence(sequence);
      const visible: DrawnStep[] = [];
      for (const step of ordered.steps) {
        visible.push(step);
        if (step.type === 'on' && expanded?.has(step.id) && step.children) {
          visible.push(...step.children);
        }
      }
      steps = new Map(visible.map((step) => [step.id, step]));
      const drawnForks = ordered.forks.filter(
        (fork) => !fork.parentStepId || expanded?.has(fork.parentStepId),
      );
      forks = new Map(drawnForks.map((fork) => [fork.id, fork]));
      lines = new Map();

      const nodes: ElementDefinition[] = visible.map((step, index) => {
        const label = step.type === 'on' && step.children?.length
          ? `${step.label} ${expanded?.has(step.id) ? '▾' : '▸'}`
          : step.label;
        const classes = classesOf(step);
        if (step.type === 'on') {
          classes.push('on');
          if (expanded?.has(step.id)) {
            classes.push('expanded');
          }
        }
        return {
          data: {
            id: step.id,
            label,
            w: widthOf(label),
            h: 34,
            file: step.file,
            line: String(step.line),
            rank: index,
          },
          classes: classes.join(' '),
        };
      });

      const edges: ElementDefinition[] = [];
      for (let index = 1; index < visible.length; index += 1) {
        const source = visible[index - 1];
        const target = visible[index];
        const leavesWorkspace = target.boundary;
        const id = `edge-${source.id}-${target.id}`;
        edges.push({
          data: { id, source: source.id, target: target.id },
          classes: leavesWorkspace ? 'spine boundary-line' : 'spine',
        });
        lines.set(id, {
          kind: leavesWorkspace ? 'boundary' : 'spine',
          colour: leavesWorkspace ? BOUNDARY_STROKE.colour : SPINE_STROKE.colour,
          from: source.label,
          to: target.label,
          fromFile: source.file,
          toFile: target.file,
        });
      }

      // A decision is drawn as its own node, reached from the spine and leaving one labelled edge
      // per arm, so both arms are visible rather than summarised.
      for (const fork of drawnForks) {
        const firstTarget = fork.arms
          .map((arm) => visible.findIndex((step) => step.id === arm.targetStepId))
          .find((index) => index >= 0);

        nodes.push({
          data: {
            id: fork.id,
            label: fork.guard,
            w: widthOf(fork.guard),
            h: 30,
            file: fork.file,
            line: String(fork.line),
            rank: Math.max(0, firstTarget ?? 0),
          },
          classes: 'fork',
        });

        const anchor = firstTarget !== undefined && firstTarget > 0
          ? visible[firstTarget - 1]
          : visible[0];
        if (anchor) {
          const id = `edge-${anchor.id}-${fork.id}`;
          edges.push({
            data: { id, source: anchor.id, target: fork.id },
            classes: 'decision',
          });
          lines.set(id, {
            kind: 'decision',
            colour: DECISION_STROKE.colour,
            from: anchor.label,
            to: fork.guard,
            fromFile: anchor.file,
            toFile: fork.file,
          });
        }

        fork.arms.forEach((arm, index) => {
          // A folded arm points at the first of its own steps the canvas still draws, so no leg ever
          // targets a hidden node and a shared step is never taken away (FR-020, FR-023).
          const targetId = [arm.targetStepId, ...arm.stepIds].find(
            (candidate): candidate is string => Boolean(candidate) && steps.has(candidate as string),
          );
          if (!targetId) {
            return;
          }
          const id = `edge-${fork.id}-${arm.id}`;
          const target = steps.get(targetId) as DrawnStep;
          edges.push({
            data: {
              id,
              source: fork.id,
              target: targetId,
              label: arm.label,
            },
            classes: `arm arm-${index % ARM_COLOURS.length}`,
          });
          lines.set(id, {
            kind: 'arm',
            colour: armColour(index),
            from: fork.guard,
            to: target.label,
            fromFile: fork.file,
            toFile: target.file,
            armLabel: arm.label,
          });
        });
      }

      // Batched so the style pass sees one consistent element set: removing and adding outside a
      // batch lets cytoscape recompute node sizes over elements it has already dropped. Selection is
      // cleared first: a selected node removed underneath cytoscape leaves its `:selected` style in
      // the cache, and the next style pass then measures a node that is no longer in the pool.
      cy.elements().unselect();
      cy.batch(() => {
        cy.elements().remove();
        cy.add([...nodes, ...edges]);
      });
      // A redraw can drop the step that was selected, so dimming starts again from nothing.
      selected = null;
      layOut(true);
      applyLabels();
      applyDim();
      applyFold();
    },

    selectStep(id) {
      cy.elements().unselect();
      selected = id;
      if (id) {
        const node = cy.getElementById(id);
        if (node.nonempty()) {
          node.select();
        }
      }
      applyDim();
    },

    selectFork(id) {
      const node = cy.getElementById(id);
      if (node.nonempty()) {
        cy.elements().unselect();
        node.select();
        selected = id;
        applyDim();
        // Centred in one step rather than animated: an animation still running when the next draw
        // removes its elements makes cytoscape style a node it has already dropped.
        cy.center(node);
      }
    },

    setOptions(next) {
      options = { ...options, ...next };
      if (next.foldedArms) {
        folded = new Set(next.foldedArms);
      }
      applyLabels();
      // A change the reader asked for may animate; a redraw never does (FR-036, FR-037).
      layOut(true, true);
      applyFold();
    },

    setHighlight(query) {
      // Touching every node's classes re-runs the size pass, so the clear only touches what is set.
      const marked = cy.nodes('.match');
      if (marked.nonempty()) {
        marked.removeClass('match');
      }
      const needle = query.trim().toLowerCase();
      if (needle.length === 0) {
        return;
      }
      for (const node of cy.nodes()) {
        const text = `${node.data('label') ?? ''} ${node.data('file') ?? ''}`.toLowerCase();
        if (text.includes(needle)) {
          node.addClass('match');
        }
      }
    },

    setDimEnabled(enabled) {
      dimOthers = enabled;
      applyDim();
    },

    applyTheme(next) {
      theme = next;
      cy.style(stylesheet(theme));
    },

    zoomIn() {
      cy.zoom({
        level: Math.min(cy.maxZoom(), cy.zoom() * 1.25),
        renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
      });
    },

    zoomOut() {
      cy.zoom({
        level: Math.max(cy.minZoom(), cy.zoom() / 1.25),
        renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
      });
    },

    fit() {
      cy.fit(undefined, DENSITY[options.density].padding);
    },

    resetView() {
      cy.zoom(1);
      layOut(true);
    },

    zoomPercent() {
      // The slider spans the canvas's usable range on a log scale, so the middle feels like a middle.
      const min = cy.minZoom();
      const max = cy.maxZoom();
      const fraction = Math.log(cy.zoom() / min) / Math.log(max / min);
      return Math.round(Math.min(1, Math.max(0, fraction)) * 100);
    },

    setZoomPercent(percent) {
      const min = cy.minZoom();
      const max = cy.maxZoom();
      const level = min * (max / min) ** (Math.min(100, Math.max(0, percent)) / 100);
      cy.zoom({ level, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
    },

    zoomToRegion(rect) {
      if (rect.width < 4 || rect.height < 4) {
        return;
      }
      const pan = cy.pan();
      const zoom = cy.zoom();
      const model = {
        x1: (rect.x - pan.x) / zoom,
        y1: (rect.y - pan.y) / zoom,
        x2: (rect.x + rect.width - pan.x) / zoom,
        y2: (rect.y + rect.height - pan.y) / zoom,
      };
      cy.zoom({
        level: Math.min(cy.maxZoom(), zoom * Math.min(cy.width() / rect.width, cy.height() / rect.height)),
        renderedPosition: { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 },
      });
      const inside = cy.nodes().filter((node) => {
        const position = node.position();
        return position.x >= model.x1 && position.x <= model.x2
          && position.y >= model.y1 && position.y <= model.y2;
      });
      if (inside.nonempty()) {
        cy.center(inside);
      }
    },

    overview() {
      if (cy.nodes().length === 0) {
        return null;
      }
      const box = cy.nodes().boundingBox();
      const dots: OverviewNode[] = [];
      for (const [id, step] of steps) {
        const node = cy.getElementById(id);
        if (node.nonempty()) {
          dots.push({ x: node.position().x, y: node.position().y, layer: overviewLayer(step) });
        }
      }
      for (const node of cy.nodes('.fork')) {
        dots.push({ x: node.position().x, y: node.position().y, layer: 'fork' });
      }
      return {
        nodes: dots,
        bounds: { minX: box.x1, minY: box.y1, maxX: box.x2, maxY: box.y2 },
      };
    },

    viewport() {
      if (cy.nodes().length === 0) {
        return null;
      }
      const extent = cy.extent();
      return { x1: extent.x1, y1: extent.y1, x2: extent.x2, y2: extent.y2 };
    },

    centerOnModel(x, y) {
      const pan = cy.pan();
      const zoom = cy.zoom();
      cy.pan({
        x: pan.x + (cy.width() / 2 - x * zoom - pan.x),
        y: pan.y + (cy.height() / 2 - y * zoom - pan.y),
      });
    },

    destroy() {
      overlay.clear();
      cy.destroy();
    },
  };
}
