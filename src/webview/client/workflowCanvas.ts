import cytoscape, { type Core, type ElementDefinition, type StylesheetStyle } from 'cytoscape';
import dagre from 'cytoscape-dagre';
import type { DrawnSequence, DrawnStep } from '../../workflow/model';

cytoscape.use(dagre);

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
  destroy(): void;
}

const STYLE: StylesheetStyle[] = [
  {
    selector: 'node',
    style: {
      label: 'data(label)',
      shape: 'round-rectangle',
      'font-size': 11,
      color: '#cccccc',
      'text-valign': 'center',
      'text-halign': 'center',
      'text-wrap': 'ellipsis',
      'text-max-width': '140px',
      'background-color': '#3a3d41',
      'border-width': 1,
      'border-color': '#555555',
      width: 'label',
      height: 'label',
      padding: '10px',
      'overlay-opacity': 0,
    },
  },
  {
    selector: 'node.boundary',
    style: { 'border-style': 'dashed' },
  },
  {
    selector: 'node.unresolved',
    style: { 'background-color': '#6e2b2b' },
  },
  {
    selector: 'node.repeats',
    style: { shape: 'ellipse' },
  },
  {
    selector: 'node.risk',
    style: { 'border-width': 2, 'border-color': '#f48771' },
  },
  {
    selector: 'node:selected',
    style: { 'border-color': '#0e639c', 'border-width': 2 },
  },
  {
    selector: 'node.fork',
    style: {
      shape: 'diamond',
      'background-color': '#4b3f1f',
      'border-color': '#8a7a3a',
      'font-size': 10,
    },
  },
  {
    selector: 'edge.arm',
    style: {
      label: 'data(label)',
      'font-size': 9,
      color: '#9d9d9d',
      'text-rotation': 'autorotate',
      'text-background-color': '#1e1e1e',
      'text-background-opacity': 0.8,
    },
  },
  {
    selector: 'edge',
    style: {
      'line-color': '#555555',
      'target-arrow-shape': 'triangle',
      'target-arrow-color': '#555555',
      'curve-style': 'bezier',
      width: 1,
    },
  },
];

function classesOf(step: DrawnStep): string {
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
  return classes.join(' ');
}

/** Creates the cytoscape core once; `draw` swaps its elements for the chosen sequence's. */
export function mountCanvas(
  container: HTMLElement,
  onStep: (step: DrawnStep) => void,
): WorkflowCanvas {
  const cy: Core = cytoscape({
    container,
    elements: [],
    style: STYLE,
    wheelSensitivity: 0.22,
    minZoom: 0.05,
    maxZoom: 3,
    boxSelectionEnabled: false,
    selectionType: 'single',
  });

  let steps = new Map<string, DrawnStep>();

  cy.on('tap', 'node', (event) => {
    const node = event.target as cytoscape.NodeSingular;
    const step = steps.get(node.id());
    if (step) {
      onStep(step);
    }
  });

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

      const nodes: ElementDefinition[] = visible.map((step) => ({
        data: {
          id: step.id,
          label: step.type === 'on' && step.children?.length
            ? `${step.label} ${expanded?.has(step.id) ? '▾' : '▸'}`
            : step.label,
          file: step.file,
          line: String(step.line),
        },
        classes: step.type === 'on' ? `${classesOf(step)} on`.trim() : classesOf(step),
      }));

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
          data: { id: fork.id, label: fork.guard, file: fork.file, line: String(fork.line) },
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

      cy.elements().remove();
      cy.add([...nodes, ...edges]);
      cy.layout({
        name: 'dagre',
        rankDir: 'TB',
        nodeSep: 20,
        rankSep: 90,
        edgeSep: 12,
        animate: false,
        fit: true,
        padding: 40,
      } as unknown as cytoscape.LayoutOptions).run();
    },

    selectStep(id) {
      cy.elements().unselect();
      if (id) {
        const node = cy.getElementById(id);
        if (node.nonempty()) {
          node.select();
        }
      }
    },

    selectFork(id) {
      const node = cy.getElementById(id);
      if (node.nonempty()) {
        cy.elements().unselect();
        node.select();
        cy.animate({ center: { eles: node }, duration: 200 });
      }
    },

    destroy() {
      cy.destroy();
    },
  };
}
