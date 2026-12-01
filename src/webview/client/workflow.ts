import {
  allKinds,
  filterByKinds,
  KIND_PRESETS,
  presetKinds,
  STEP_KINDS,
  type KindPreset,
  type StepKind,
} from '../../workflow/decisions';
import {
  WORKFLOW_FORMAT_LABEL,
  WORKFLOW_REPORT_DESCRIPTION,
  WORKFLOW_REPORT_KINDS,
  WORKFLOW_REPORT_TITLE,
  type WorkflowReportFormat,
  type WorkflowReportKind,
} from '../../workflow/export';
import type { DrawnSequence, DrawnStep, WorkflowTree } from '../../workflow/model';
import { renderMinimap } from './minimap';
import { readTheme } from './theme';
import { mountCanvas, type LabelMode, type SequenceDensity, type SequenceGrouping, type SequenceLayout, type WorkflowCanvas } from './workflowCanvas';
import { renderDecisions } from './workflowDecisions';
import { renderRisks } from './workflowRisks';
import { renderTree } from './workflowTree';

declare function acquireVsCodeApi(): { postMessage(message: unknown): void };
const vscode = acquireVsCodeApi();

interface StateMessage {
  type: 'state';
  tree: WorkflowTree;
  folder: string;
  builtAt: number;
}

interface SequenceMessage {
  type: 'sequence';
  sequence: DrawnSequence;
}

interface ErrorMessage {
  type: 'error';
  message: string;
}

type HostMessage = StateMessage | SequenceMessage | ErrorMessage;

function element<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

function input(id: string): HTMLInputElement {
  return element<HTMLInputElement>(id);
}

function select(id: string): HTMLSelectElement {
  return element<HTMLSelectElement>(id);
}

// The side panel holds two lists: decisions above, risks below.
const side = element<HTMLDivElement>('side');
side.replaceChildren();
const decisionsHost = document.createElement('section');
decisionsHost.id = 'decisions';
const risksHost = document.createElement('section');
risksHost.id = 'risks';
side.append(decisionsHost, risksHost);

/** The minimap's dot colours, one per overview layer name the canvas reports. */
const MINIMAP_COLOURS: Record<string, string> = {
  step: '#8a8a8a',
  boundary: '#b0b0b0',
  unresolved: '#c04141',
  repeat: '#7a7a7a',
  risk: '#f48771',
  fork: '#b39a45',
  on: '#7fa6c9',
};

const MINIMAP_WIDTH = 168;

let theme = readTheme();
let currentTree: WorkflowTree = [];
let currentSequence: DrawnSequence | undefined;
let kinds: Set<StepKind> = allKinds();
let search = '';
let regionZoomArmed = false;

const expanded = new Set<string>();

const canvas: WorkflowCanvas = mountCanvas(
  element<HTMLDivElement>('cy'),
  (step: DrawnStep) => {
    // An `on` step whose handler is workspace code opens in place; any other step opens the source.
    if (step.type === 'on' && step.children && step.children.length > 0) {
      if (expanded.has(step.id)) {
        expanded.delete(step.id);
      } else {
        expanded.add(step.id);
      }
      renderCurrent();
      return;
    }
    vscode.postMessage({ type: 'reveal', file: step.file, line: step.line });
  },
  theme,
  { layout: 'layered-tb', density: 'normal', labels: 'always', grouping: 'none' },
);

/* ------------------------------------------------------------------ flyouts */

/** The flyout each button toggles, and the state that shows which one is open. */
const FLYOUTS: { button: string; panel: string; close: string }[] = [
  { button: 'kinds-open', panel: 'kinds-flyout', close: 'kinds-close' },
  { button: 'legend-open', panel: 'legend-flyout', close: 'legend-close' },
  { button: 'export', panel: 'export-flyout', close: 'export-close' },
];

function closeFlyouts(): void {
  for (const flyout of FLYOUTS) {
    element<HTMLDivElement>(flyout.panel).hidden = true;
    element<HTMLButtonElement>(flyout.button).setAttribute('aria-expanded', 'false');
  }
}

function toggleFlyout(flyout: (typeof FLYOUTS)[number]): void {
  const panel = element<HTMLDivElement>(flyout.panel);
  const open = panel.hidden;
  closeFlyouts();
  panel.hidden = !open;
  element<HTMLButtonElement>(flyout.button).setAttribute('aria-expanded', String(open));
}

for (const flyout of FLYOUTS) {
  element<HTMLButtonElement>(flyout.button).addEventListener('click', () => toggleFlyout(flyout));
  element<HTMLButtonElement>(flyout.close).addEventListener('click', () => closeFlyouts());
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    closeFlyouts();
    cancelRegionZoom();
  }
});

/* ------------------------------------------------------------------ kinds */

function readKindBoxes(): Set<StepKind> {
  const chosen = new Set<StepKind>();
  for (const kind of STEP_KINDS) {
    if (input(`kind-${kind}`).checked) {
      chosen.add(kind);
    }
  }
  return chosen;
}

function writeKindBoxes(next: ReadonlySet<StepKind>): void {
  for (const kind of STEP_KINDS) {
    input(`kind-${kind}`).checked = next.has(kind);
  }
}

for (const kind of STEP_KINDS) {
  input(`kind-${kind}`).addEventListener('change', () => {
    kinds = readKindBoxes();
    renderCurrent();
  });
}

for (const preset of KIND_PRESETS) {
  element<HTMLButtonElement>(`preset-${preset}`).addEventListener('click', () => {
    applyPreset(preset);
  });
}

function applyPreset(preset: KindPreset): void {
  kinds = presetKinds(preset);
  writeKindBoxes(kinds);
  renderCurrent();
}

/* ------------------------------------------------------------------ search */

function applySearch(next: string): void {
  search = next;
  renderTree(element<HTMLDivElement>('tree'), currentTree, (id) => {
    vscode.postMessage({ type: 'select', id });
  }, search);
  canvas.setHighlight(search);
}

element<HTMLInputElement>('search').addEventListener('input', (event) => {
  applySearch((event.target as HTMLInputElement).value);
});

element<HTMLInputElement>('search').addEventListener('keydown', (event) => {
  if ((event as KeyboardEvent).key === 'Escape') {
    input('search').value = '';
    applySearch('');
  }
});

/* ------------------------------------------------------------------ view options */

select('layout').addEventListener('change', () => {
  canvas.setOptions({ layout: select('layout').value as SequenceLayout });
  updateMinimap();
});

select('grouping').addEventListener('change', () => {
  canvas.setOptions({ grouping: select('grouping').value as SequenceGrouping });
  updateMinimap();
});

select('density').addEventListener('change', () => {
  canvas.setOptions({ density: select('density').value as SequenceDensity });
  updateMinimap();
});

select('labels').addEventListener('change', () => {
  canvas.setOptions({ labels: select('labels').value as LabelMode });
});

input('dim-others').addEventListener('change', (event) => {
  canvas.setDimEnabled((event.target as HTMLInputElement).checked);
});

element<HTMLButtonElement>('fit').addEventListener('click', () => {
  canvas.fit();
  syncSlider();
  updateMinimap();
});

element<HTMLButtonElement>('toggle-panel').addEventListener('click', () => {
  const shell = element<HTMLDivElement>('shell');
  const hidden = shell.classList.toggle('details-hidden');
  const button = element<HTMLButtonElement>('toggle-panel');
  button.setAttribute('aria-pressed', String(hidden));
  button.textContent = hidden ? 'Show details' : 'Hide details';
});

/* ------------------------------------------------------------------ zoom and overview */

function syncSlider(): void {
  const slider = input('zoom-slider');
  slider.value = String(canvas.zoomPercent());
}

input('zoom-slider').addEventListener('input', () => {
  canvas.setZoomPercent(Number(input('zoom-slider').value));
  updateMinimap();
});

element<HTMLButtonElement>('view-reset').addEventListener('click', () => {
  canvas.resetView();
  syncSlider();
  updateMinimap();
});

/** Paints the overview from the canvas's own positions, at the box's aspect. */
function updateMinimap(): void {
  const box = element<HTMLDivElement>('minimap');
  const overview = canvas.overview();
  if (!overview || overview.nodes.length === 0) {
    box.hidden = true;
    box.innerHTML = '';
    return;
  }

  const spanX = Math.max(1, overview.bounds.maxX - overview.bounds.minX);
  const spanY = Math.max(1, overview.bounds.maxY - overview.bounds.minY);
  // Matching the box to the drawing's aspect means no letterboxing, so a click maps linearly.
  const height = Math.max(64, Math.min(200, Math.round(MINIMAP_WIDTH / (spanX / spanY))));
  const viewport = canvas.viewport();

  box.hidden = false;
  box.innerHTML = renderMinimap({
    nodes: overview.nodes,
    bounds: overview.bounds,
    viewport,
    width: MINIMAP_WIDTH,
    height,
    colours: MINIMAP_COLOURS,
    background: theme.background,
  });
}

element<HTMLDivElement>('minimap').addEventListener('click', (event) => {
  const overview = canvas.overview();
  const box = element<HTMLDivElement>('minimap');
  if (!overview) {
    return;
  }
  const rect = box.getBoundingClientRect();
  const fractionX = (event.clientX - rect.left) / Math.max(1, rect.width);
  const fractionY = (event.clientY - rect.top) / Math.max(1, rect.height);
  const x = overview.bounds.minX + fractionX * (overview.bounds.maxX - overview.bounds.minX);
  const y = overview.bounds.minY + fractionY * (overview.bounds.maxY - overview.bounds.minY);
  canvas.centerOnModel(x, y);
  updateMinimap();
});

/** Region zoom: the button arms it, the canvas draws a box, a release zooms into that box. */
const cyHost = element<HTMLDivElement>('cy');
const zoomRect = element<HTMLDivElement>('zoom-rect');
let dragStart: { x: number; y: number } | undefined;

element<HTMLButtonElement>('zoom-region').addEventListener('click', () => {
  regionZoomArmed = !regionZoomArmed;
  element<HTMLButtonElement>('zoom-region').setAttribute('aria-pressed', String(regionZoomArmed));
  cyHost.classList.toggle('region-armed', regionZoomArmed);
});

function cancelRegionZoom(): void {
  dragStart = undefined;
  zoomRect.hidden = true;
  regionZoomArmed = false;
  element<HTMLButtonElement>('zoom-region').setAttribute('aria-pressed', 'false');
  cyHost.classList.remove('region-armed');
}

cyHost.addEventListener('mousedown', (event) => {
  if (!regionZoomArmed || event.button !== 0) {
    return;
  }
  const rect = cyHost.getBoundingClientRect();
  dragStart = { x: event.clientX - rect.left, y: event.clientY - rect.top };
  zoomRect.hidden = false;
  zoomRect.style.left = `${dragStart.x}px`;
  zoomRect.style.top = `${dragStart.y}px`;
  zoomRect.style.width = '0px';
  zoomRect.style.height = '0px';
  event.preventDefault();
});

cyHost.addEventListener('mousemove', (event) => {
  if (!dragStart) {
    return;
  }
  const rect = cyHost.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  zoomRect.style.left = `${Math.min(x, dragStart.x)}px`;
  zoomRect.style.top = `${Math.min(y, dragStart.y)}px`;
  zoomRect.style.width = `${Math.abs(x - dragStart.x)}px`;
  zoomRect.style.height = `${Math.abs(y - dragStart.y)}px`;
});

cyHost.addEventListener('mouseup', (event) => {
  if (!dragStart) {
    return;
  }
  const rect = cyHost.getBoundingClientRect();
  const end = { x: event.clientX - rect.left, y: event.clientY - rect.top };
  const box = {
    x: Math.min(end.x, dragStart.x),
    y: Math.min(end.y, dragStart.y),
    width: Math.abs(end.x - dragStart.x),
    height: Math.abs(end.y - dragStart.y),
  };
  cancelRegionZoom();
  canvas.zoomToRegion(box);
  syncSlider();
  updateMinimap();
});

// The canvas is repainted on every pan and zoom, so the overview follows from the same events.
cyHost.addEventListener('wheel', () => {
  syncSlider();
  updateMinimap();
});

/* ------------------------------------------------------------------ export */

function chosenReport(): WorkflowReportKind {
  const picked = document.querySelector<HTMLInputElement>('input[name="workflow-report"]:checked');
  const value = picked?.value as WorkflowReportKind | undefined;
  return value && WORKFLOW_REPORT_KINDS.includes(value) ? value : 'sequence';
}

function chosenFormat(): WorkflowReportFormat {
  const picked = document.querySelector<HTMLInputElement>('input[name="workflow-format"]:checked');
  return picked?.value === 'csv' ? 'csv' : picked?.value === 'markdown' ? 'markdown' : 'json';
}

function updateExportHint(): void {
  const report = chosenReport();
  element<HTMLParagraphElement>('export-hint').textContent =
    `${WORKFLOW_REPORT_TITLE[report]} as ${WORKFLOW_FORMAT_LABEL[chosenFormat()]}: `
    + `${WORKFLOW_REPORT_DESCRIPTION[report]} What is on screen is what gets written.`;
}

for (const kind of WORKFLOW_REPORT_KINDS) {
  input(`report-${kind}`).addEventListener('change', updateExportHint);
}
for (const format of ['json', 'csv', 'markdown'] as const) {
  input(`format-${format}`).addEventListener('change', updateExportHint);
}
updateExportHint();

element<HTMLButtonElement>('export-run').addEventListener('click', () => {
  if (!currentSequence) {
    element<HTMLParagraphElement>('export-hint').textContent = 'Choose a sequence first.';
    return;
  }
  vscode.postMessage({
    type: 'export',
    id: currentSequence.id,
    report: chosenReport(),
    format: chosenFormat(),
    kinds: [...kinds],
  });
  closeFlyouts();
});

/* ------------------------------------------------------------------ the drawing */

function showStatus(folder: string, builtAt: number): void {
  const when = builtAt ? ` at ${new Date(builtAt).toLocaleTimeString()}` : '';
  element<HTMLDivElement>('status').textContent = `Analysed ${folder}${when}`;
}

function showBanner(sequence: DrawnSequence): void {
  const banner = element<HTMLDivElement>('banner');
  if (sequence.truncated) {
    banner.hidden = false;
    banner.textContent = sequence.truncatedAt
      ? `This sequence was cut short at ${sequence.truncatedAt}.`
      : 'This sequence was cut short.';
  } else {
    banner.hidden = true;
    banner.textContent = '';
  }
}

function render(view: DrawnSequence): void {
  canvas.draw(view, expanded);
  renderDecisions(decisionsHost, view, (forkId) => {
    canvas.selectFork(forkId);
  });
  renderRisks(risksHost, view, (stepId) => {
    canvas.selectStep(stepId);
  });
  canvas.setHighlight(search);
  showBanner(view);
  syncSlider();
  updateMinimap();
}

/** Draws the current sequence through the current kinds, so one projection feeds both lists. */
function renderCurrent(): void {
  if (currentSequence) {
    render(filterByKinds(currentSequence, kinds));
  }
}

function drawSequence(sequence: DrawnSequence): void {
  currentSequence = sequence;
  expanded.clear();
  renderCurrent();
}

element<HTMLButtonElement>('refresh').addEventListener('click', () => {
  vscode.postMessage({ type: 'reanalyze' });
});

/* ------------------------------------------------------------------ theme */

// VS Code signals a theme switch by rewriting the body class, so the canvas follows it.
const observer = new MutationObserver(() => {
  theme = readTheme();
  canvas.applyTheme(theme);
  updateMinimap();
});
observer.observe(document.body, { attributes: true, attributeFilter: ['class', 'data-vscode-theme-kind'] });

window.addEventListener('message', (event: MessageEvent) => {
  const message = event.data as HostMessage;
  if (!message || typeof message.type !== 'string') {
    return;
  }

  switch (message.type) {
    case 'state':
      currentTree = message.tree;
      renderTree(element<HTMLDivElement>('tree'), currentTree, (id) => {
        vscode.postMessage({ type: 'select', id });
      }, search);
      showStatus(message.folder, message.builtAt);
      break;

    case 'sequence':
      drawSequence(message.sequence);
      break;

    case 'error':
      element<HTMLDivElement>('status').textContent = `Failed: ${message.message}`;
      break;

    default:
      break;
  }
});

vscode.postMessage({ type: 'ready' });
