import cytoscape, { type Core, type ElementDefinition, type StylesheetStyle } from 'cytoscape';
import dagre from 'cytoscape-dagre';
import type { DrawnSequence, DrawnStep } from '../../workflow/model';
import type { CanvasTheme } from './theme';

cytoscape.use(dagre);

/** How the sequence is arranged, and how tightly it is packed. */
export type SequenceDirection = 'layered-tb' | 'layered-lr';
export type SequenceDensity = 'compact' | 'normal' | 'roomy';
/** When step names are drawn. `zoom` hides them until the reader is close enough to read them. */
export type LabelMode = 'zoom' | 'always' | 'hover' | 'none';

export interface SequenceViewOptions {
  direction: SequenceDirection;
  density: SequenceDensity;
  labels: LabelMode;
}

/** Below this zoom a `zoom` label mode hides names, so a wide sequence stays legible. */
const LABEL_ZOOM_THRESHOLD = 0.75;

const DENSITY: Record<SequenceDensity, { nodeSep: number; rankSep: number; edgeSep: number; padding: number }> = {
  compact: { nodeSep: 12, rankSep: 55, edgeSep: 8, padding: 24 },
  normal: { nodeSep: 20, rankSep: 90, edgeSep: 12, padding: 40 },
  roomy: { nodeSep: 40, rankSep: 140, edgeSep: 20, padding: 64 },
};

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
        width: 1,
      },
    },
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
): WorkflowCanvas {
  let theme = initialTheme;
  let options = { ...initialOptions };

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
  let selected: string | null = null;
  let dimOthers = false;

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

  cy.on('tap', 'node', (event) => {
    const step = steps.get((event.target as cytoscape.NodeSingular).id());
    if (step) {
      onStep(step);
    }
  });

  /** Runs the layout for the current options. */
  const layOut = (fit: boolean): void => {
    const density = DENSITY[options.density];
    cy.layout({
      name: 'dagre',
      rankDir: options.direction === 'layered-lr' ? 'LR' : 'TB',
      nodeSep: density.nodeSep,
      rankSep: density.rankSep,
      edgeSep: density.edgeSep,
      animate: false,
      fit,
      padding: density.padding,
    } as unknown as cytoscape.LayoutOptions).run();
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
    if (!dimOthers || !selected) {
      return;
    }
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
  };

  return {
    draw(sequence, expanded) {
      const visible: DrawnStep[] = [];
      for (const step of sequence.steps) {
        visible.push(step);
        if (step.type === 'on' && expanded?.has(step.id) && step.children) {
          visible.push(...step.children);
        }
      }
      steps = new Map(visible.map((step) => [step.id, step]));

      const nodes: ElementDefinition[] = visible.map((step) => {
        const label = step.type === 'on' && step.children?.length
          ? `${step.label} ${expanded?.has(step.id) ? '▾' : '▸'}`
          : step.label;
        return {
          data: {
            id: step.id,
            label,
            w: widthOf(label),
            h: 34,
            file: step.file,
            line: String(step.line),
          },
          classes: step.type === 'on' ? [...classesOf(step), 'on'].join(' ') : classesOf(step).join(' '),
        };
      });

      const edges: ElementDefinition[] = [];
      for (let index = 1; index < visible.length; index += 1) {
        const source = visible[index - 1];
        const target = visible[index];
        edges.push({
          data: {
            id: `edge-${source.id}-${target.id}`,
            source: source.id,
            target: target.id,
          },
        });
      }

      // A decision is drawn as its own node, reached from the spine and leaving one labelled edge
      // per arm, so both arms are visible rather than summarised.
      for (const fork of sequence.forks) {
        if (fork.parentStepId && !expanded?.has(fork.parentStepId)) {
          continue;
        }
        nodes.push({
          data: {
            id: fork.id,
            label: fork.guard,
            w: widthOf(fork.guard),
            h: 30,
            file: fork.file,
            line: String(fork.line),
          },
          classes: 'fork',
        });

        const firstTarget = fork.arms
          .map((arm) => visible.findIndex((step) => step.id === arm.targetStepId))
          .find((index) => index >= 0);
        const anchor = firstTarget !== undefined && firstTarget > 0
          ? visible[firstTarget - 1]
          : visible[0];
        if (anchor) {
          edges.push({
            data: { id: `edge-${anchor.id}-${fork.id}`, source: anchor.id, target: fork.id },
          });
        }

        for (const arm of fork.arms) {
          if (!arm.targetStepId || !steps.has(arm.targetStepId)) {
            continue;
          }
          edges.push({
            data: {
              id: `edge-${fork.id}-${arm.id}`,
              source: fork.id,
              target: arm.targetStepId,
              label: arm.label,
            },
            classes: 'arm',
          });
        }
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
      applyLabels();
      layOut(true);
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
      cy.destroy();
    },
  };
}
