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
  WORKFLOW_REPO_RISKS_DESCRIPTION,
  WORKFLOW_REPORT_DESCRIPTION,
  WORKFLOW_REPORT_KINDS,
  WORKFLOW_REPORT_TITLE,
  type WorkflowReportFormat,
  type WorkflowReportKind,
} from '../../workflow/export';
import type { DrawnSequence, DrawnStep, RiskSpot, ViewMode, WorkflowTree } from '../../workflow/model';
import { PATH_FOCUS_PRESET, recordById, visibleCounts, type ViewRecord } from '../../workflow/views/shared';
import { renderMinimap } from './minimap';
import { isLayeredLayout } from './workflowLayout';
import { readTheme } from './theme';
import { mountCanvas, type LabelMode, type SequenceDensity, type SequenceGrouping, type SequenceLayout, type WorkflowCanvas } from './workflowCanvas';
import { renderDecisions } from './workflowDecisions';
import { renderFlow } from './workflowFlow';
import { renderInspector } from './workflowInspector';
import { renderLanes } from './workflowSequence';
import { renderPath } from './workflowPath';
import { renderRisks, type RiskScope, type RiskScopeOptions } from './workflowRisks';
import { renderTrace } from './workflowTrace';
import { renderTree } from './workflowTree';
import {
  expandAllWorkflowGroups,
  getWorkflowState,
  resetWorkflowForSequence,
  selectWorkflowRecord,
  setWorkflowKinds,
  setWorkflowMode,
  setWorkflowSearch,
  subscribeWorkflowState,
  toggleWorkflowCollapsed,
  toggleWorkflowExpanded,
  setWorkflowExpanded,
  type WorkflowModeContext,
} from './workflowState';
import { DEFAULT_LANE_BASIS, DEFAULT_RANKER, OVERVIEW_METRICS, VIEW_MODES, WORKFLOW_TABS, type LaneBasisValue, type OverviewMetric, type Ranker } from './workflowStyle';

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
  /** Declaring type to architectural layer, so the layer basis has something to group by (FR-009). */
  layers?: Record<string, string>;
}

interface ErrorMessage {
  type: 'error';
  message: string;
}

/** The step declaration the editor cursor moved into (FR-040). */
interface FocusStepMessage {
  type: 'focusStep';
  focusStep: { file: string; line: number };
}

/** Every risk spot the rules found in the repository, not just the files the open sequence touched. */
interface RepoRisksMessage {
  type: 'repoRisks';
  riskSpots: RiskSpot[];
  filesScanned: number;
  truncated: boolean;
}

type HostMessage = StateMessage | SequenceMessage | ErrorMessage | FocusStepMessage | RepoRisksMessage;

function element<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

function input(id: string): HTMLInputElement {
  return element<HTMLInputElement>(id);
}

function select(id: string): HTMLSelectElement {
  return element<HTMLSelectElement>(id);
}

// The side panel holds the inspector above two lists the tabs switch between.
const side = element<HTMLDivElement>('side');
side.replaceChildren();
const inspectorHost = document.createElement('section');
inspectorHost.id = 'inspector';
const decisionsHost = document.createElement('section');
decisionsHost.id = 'decisions';
const risksHost = document.createElement('section');
risksHost.id = 'risks';
risksHost.hidden = true;
side.append(inspectorHost, decisionsHost, risksHost);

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
let kinds: Set<StepKind> = new Set(getWorkflowState().kinds);
let search = getWorkflowState().search;
let regionZoomArmed = false;

/** Selects one record everywhere. Opening a handler is a deliberate act, on its card or toggle. */
function pickStep(step: DrawnStep): void {
  selectWorkflowRecord(step.id);
}

/**
 * How this page reads every sequence it draws, kept for the session.
 *
 * A refresh re-reads the folder and re-sends the sequence, but it must not undo a reading choice, so
 * the layout and the ranker live here rather than in the DOM alone (FR-008). Nothing is stored: a
 * new page starts from the same defaults.
 */
const viewOptions: { layout: SequenceLayout; ranker: Ranker; laneBasis: LaneBasisValue; foldedArms: Set<string> } = {
  layout: 'layered-tb',
  ranker: DEFAULT_RANKER,
  laneBasis: DEFAULT_LANE_BASIS,
  foldedArms: new Set<string>(),
};

/** The declaring type to layer map the host sent with the sequence, for the layer lane basis. */
let lastLayers: Record<string, string> = {};

const canvas: WorkflowCanvas = mountCanvas(
  element<HTMLDivElement>('cy'),
  pickStep,
  theme,
  {
    layout: viewOptions.layout,
    density: 'normal',
    labels: 'always',
    grouping: 'none',
    ranker: viewOptions.ranker,
    foldedArms: viewOptions.foldedArms,
  },
  (step: DrawnStep) => {
    vscode.postMessage({ type: 'reveal', file: step.file, line: step.line });
  },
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
    selectWorkflowRecord(null);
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
    setWorkflowKinds(kinds);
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
  setWorkflowKinds(kinds);
  renderCurrent();
}

/* ------------------------------------------------------------------ search */

function applySearch(next: string): void {
  search = next;
  setWorkflowSearch(next);
  renderTree(element<HTMLDivElement>('tree'), currentTree, (id) => {
    vscode.postMessage({ type: 'select', id });
  }, search);
  canvas.setHighlight(search);
  selectFirstMatch(next);
}

/** Search navigates: the first record whose name or file matches becomes the selection (FR-024). */
function selectFirstMatch(query: string): void {
  if (!query || !currentSequence) {
    return;
  }
  const needle = query.toLowerCase();
  const visible = filterByKinds(currentSequence, kinds);
  const step = visible.steps.find((candidate) => `${candidate.label} ${candidate.file}`.toLowerCase().includes(needle));
  if (step) {
    selectRecord(step.id);
    return;
  }
  const fork = visible.forks.find((candidate) => `${candidate.guard} ${candidate.file}`.toLowerCase().includes(needle));
  if (fork) {
    selectRecord(fork.id);
  }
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

const layoutSelect = select('layout');
const rankerSelect = select('ranker');

/** The ranker ranks a layered layout only, so the control says so when another layout is chosen. */
function syncRankerControl(): void {
  const layered = isLayeredLayout(viewOptions.layout);
  rankerSelect.disabled = !layered;
  rankerSelect.title = layered
    ? 'How a layered layout ranks its steps'
    : 'Applies to the layered layouts only';
}

/** Writes the session's readings back onto the controls, which a refresh must not have changed. */
function applyViewOptions(): void {
  layoutSelect.value = viewOptions.layout;
  rankerSelect.value = viewOptions.ranker;
  syncRankerControl();
}
layoutSelect.addEventListener('change', () => {
  viewOptions.layout = layoutSelect.value as SequenceLayout;
  syncRankerControl();
  canvas.setOptions({ layout: viewOptions.layout });
  updateMinimap();
});

rankerSelect.addEventListener('change', () => {
  viewOptions.ranker = rankerSelect.value as Ranker;
  canvas.setOptions({ ranker: viewOptions.ranker });
  updateMinimap();
});

const laneBasisSelect = select('lane-basis');
laneBasisSelect.addEventListener('change', () => {
  viewOptions.laneBasis = laneBasisSelect.value as LaneBasisValue;
  renderCurrent();
});
laneBasisSelect.value = viewOptions.laneBasis;

applyViewOptions();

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

// A narrow panel turns the side column into a drawer, so it starts closed rather than covering the view.
const narrowViewport = typeof window.matchMedia === 'function'
  ? window.matchMedia('(max-width: 720px)')
  : null;

function applyNarrowLayout(): void {
  const shell = element<HTMLDivElement>('shell');
  const button = element<HTMLButtonElement>('toggle-panel');
  if (narrowViewport?.matches) {
    shell.classList.add('details-hidden');
    button.setAttribute('aria-pressed', 'true');
    button.textContent = 'Show details';
  }
}

applyNarrowLayout();
narrowViewport?.addEventListener('change', applyNarrowLayout);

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

/** Whether the export covers the open sequence or every C# file in the repository. */
function chosenScope(): 'sequence' | 'repo' {
  const picked = document.querySelector<HTMLInputElement>('input[name="workflow-scope"]:checked');
  return picked?.value === 'repo' ? 'repo' : 'sequence';
}

function chosenReport(): WorkflowReportKind {
  // A repository-wide export has one subject — its risks — so the report choice cannot contradict it.
  if (chosenScope() === 'repo') {
    return 'risks';
  }
  const picked = document.querySelector<HTMLInputElement>('input[name="workflow-report"]:checked');
  const value = picked?.value as WorkflowReportKind | undefined;
  return value && WORKFLOW_REPORT_KINDS.includes(value) ? value : 'sequence';
}

function chosenFormat(): WorkflowReportFormat {
  const picked = document.querySelector<HTMLInputElement>('input[name="workflow-format"]:checked');
  return picked?.value === 'csv' ? 'csv' : picked?.value === 'markdown' ? 'markdown' : 'json';
}

function updateExportHint(): void {
  const scope = chosenScope();
  const report = chosenReport();
  for (const kind of WORKFLOW_REPORT_KINDS) {
    input(`report-${kind}`).disabled = scope === 'repo';
  }
  element<HTMLParagraphElement>('export-hint').textContent = scope === 'repo'
    ? `Repository risks as ${WORKFLOW_FORMAT_LABEL[chosenFormat()]}: ${WORKFLOW_REPO_RISKS_DESCRIPTION}`
    : `${WORKFLOW_REPORT_TITLE[report]} as ${WORKFLOW_FORMAT_LABEL[chosenFormat()]}: `
      + `${WORKFLOW_REPORT_DESCRIPTION[report]} What is on screen is what gets written.`;
}

for (const kind of WORKFLOW_REPORT_KINDS) {
  input(`report-${kind}`).addEventListener('change', updateExportHint);
}
for (const format of ['json', 'csv', 'markdown'] as const) {
  input(`format-${format}`).addEventListener('change', updateExportHint);
}
for (const scope of ['sequence', 'repo'] as const) {
  input(`scope-${scope}`).addEventListener('change', updateExportHint);
}
updateExportHint();

element<HTMLButtonElement>('export-run').addEventListener('click', () => {
  if (chosenScope() === 'repo') {
    vscode.postMessage({ type: 'export', scope: 'repo', report: 'risks', format: chosenFormat() });
    closeFlyouts();
    return;
  }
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

/* ------------------------------------------------------------------ reading modes */

/** Shows the host of the active mode and hides the rest, so one mode is on screen at a time. */
function showMode(mode: ViewMode): void {
  for (const candidate of VIEW_MODES) {
    element<HTMLDivElement>(`mode-${candidate}`).hidden = candidate !== mode;
  }
  select('view-mode').value = mode;
}

function selectRecord(id: string | null): void {
  selectWorkflowRecord(id);
}

/** The context every mode renderer works from: the shared state plus the two things it may do. */
function modeContext(): WorkflowModeContext {
  return {
    state: getWorkflowState(),
    select: selectRecord,
    reveal: (file: string, line: number) => vscode.postMessage({ type: 'reveal', file, line }),
    toggleGroup: toggleWorkflowCollapsed,
    toggleHandler: toggleWorkflowExpanded,
  };
}

/** The record the shared selection names, in the sequence as it currently reads. */
function selectedRecord(view: DrawnSequence): ViewRecord | null {
  const id = getWorkflowState().selectedId;
  return id ? recordById(view, id) : null;
}

/** Every `on` step that has handler children, so Show all steps really expands everything (FR-008). */
function handlerStepIds(sequence: DrawnSequence | undefined): string[] {
  const ids: string[] = [];
  const collect = (step: DrawnStep): void => {
    if (step.children && step.children.length > 0) {
      ids.push(step.id);
      for (const child of step.children) {
        collect(child);
      }
    }
  };
  for (const step of sequence?.steps ?? []) {
    collect(step);
  }
  return ids;
}

function revealSelected(): void {
  const view = currentSequence;
  const record = view ? selectedRecord(view) : null;
  if (!record) {
    return;
  }
  if (record.kind === 'step') {
    vscode.postMessage({ type: 'reveal', file: record.step.file, line: record.step.line });
  } else {
    vscode.postMessage({ type: 'reveal', file: record.fork.file, line: record.fork.line });
  }
}

const METRIC_PRESET: Record<OverviewMetric, KindPreset> = {
  entry: 'everything',
  steps: 'everything',
  decisions: 'everything',
  unresolved: 'failures',
  boundary: 'failures',
  risks: 'risky',
};

/** Paints the overview figures from the projection on screen, and marks the empty ones. */
function renderOverview(view: DrawnSequence): void {
  const counts = visibleCounts(view);
  const figures: Record<OverviewMetric, number> = {
    entry: 1,
    steps: counts.steps,
    decisions: counts.decisions,
    unresolved: counts.unresolved,
    boundary: counts.boundary,
    risks: counts.risks,
  };

  const entry = element<HTMLButtonElement>('overview-entry');
  entry.textContent = `Entry: ${view.entry.method}`;

  for (const metric of OVERVIEW_METRICS) {
    element<HTMLButtonElement>(`overview-${metric}`).classList.toggle('is-empty', figures[metric] === 0);
    if (metric !== 'entry') {
      element<HTMLSpanElement>(`overview-${metric}-value`).textContent = String(figures[metric]);
    }
  }
}

/** Selects the record a clicked figure points at, so the count leads somewhere. */
function focusMetric(view: DrawnSequence, metric: OverviewMetric): void {
  const first = (predicate: (step: DrawnStep) => boolean): DrawnStep | undefined =>
    view.steps.find(predicate);

  switch (metric) {
    case 'entry':
    case 'steps':
      selectRecord(view.steps[0]?.id ?? null);
      return;
    case 'decisions':
      selectRecord(view.forks[0]?.id ?? null);
      return;
    case 'unresolved': {
      selectRecord((first((step) => step.unresolved) ?? first((step) => step.boundary))?.id ?? null);
      return;
    }
    case 'boundary':
      selectRecord(first((step) => step.boundary)?.id ?? null);
      return;
    case 'risks':
      selectRecord(first((step) => step.riskIds.length > 0)?.id ?? null);
      return;
    default:
      return;
  }
}

for (const metric of OVERVIEW_METRICS) {
  element<HTMLButtonElement>(`overview-${metric}`).addEventListener('click', () => {
    applyPreset(METRIC_PRESET[metric]);
    if (currentSequence) {
      focusMetric(filterByKinds(currentSequence, kinds), metric);
    }
  });
}

/* ------------------------------------------------------------------ tabs */

let activeTab: (typeof WORKFLOW_TABS)[number] = WORKFLOW_TABS[0];

function showTab(tab: (typeof WORKFLOW_TABS)[number]): void {
  activeTab = tab;
  decisionsHost.hidden = tab !== 'decisions';
  risksHost.hidden = tab !== 'risks';
  for (const candidate of WORKFLOW_TABS) {
    element<HTMLButtonElement>(`tab-${candidate}`).setAttribute('aria-selected', String(candidate === tab));
  }
}

/* ---------------------------------------------------------------- risks */

/** Which risks the tab lists, and the repository-wide answer once the host has sent it. */
let riskScope: RiskScope = 'sequence';
let repoRiskSpots: RiskSpot[] | undefined;
let repoRiskNote = '';

function riskScopeOptions(): RiskScopeOptions {
  return {
    scope: riskScope,
    onScope: (scope) => {
      riskScope = scope;
      if (scope === 'repo' && !repoRiskSpots) {
        repoRiskNote = 'Reading every C# file…';
        vscode.postMessage({ type: 'repoRisks' });
      }
      drawRisks(currentSequence);
    },
    onReveal: (file, line) => vscode.postMessage({ type: 'reveal', file, line }),
    ...(riskScope === 'repo' ? { repoNote: repoRiskNote } : {}),
  };
}

/**
 * Draws the risk list for the chosen scope.
 *
 * A sequence's list is filtered by the kinds on screen, and the spots its filter hides are counted.
 * The repository list is not filtered: it exists to show every spot, including those no open
 * sequence draws (FR-013, FR-024).
 */
function drawRisks(view?: DrawnSequence): void {
  if (riskScope === 'repo') {
    const spots = repoRiskSpots ?? [];
    renderRisks(risksHost, { riskSpots: spots }, (stepId) => selectRecord(stepId), 0, riskScopeOptions());
    element<HTMLSpanElement>('tab-risks-count').textContent = String(spots.length);
    return;
  }

  const visibleSteps = new Set(view?.steps.map((step) => step.id) ?? []);
  // A spot with no step belongs to no drawn method, so it is always shown rather than hidden.
  const visibleSpots = (view?.riskSpots ?? []).filter(
    (spot) => !spot.stepId || visibleSteps.has(spot.stepId),
  );
  const hiddenSpots = currentSequence
    ? currentSequence.riskSpots.filter((spot) => spot.stepId && !visibleSteps.has(spot.stepId)).length
    : 0;
  renderRisks(risksHost, { riskSpots: visibleSpots }, (stepId) => selectRecord(stepId), hiddenSpots, riskScopeOptions());
  element<HTMLSpanElement>('tab-risks-count').textContent = String(visibleSpots.length);
}

for (const tab of WORKFLOW_TABS) {
  element<HTMLButtonElement>(`tab-${tab}`).addEventListener('click', () => {
    showTab(tab);
    // Without a sequence the risk panel is still readable, so the scope bar is drawn on demand.
    if (tab === 'risks' && !currentSequence) {
      drawRisks();
    }
  });
}

/* ------------------------------------------------------------------ navigation */

/** Where the selection sits in walk order, or -1 when nothing in the sequence is selected. */
function selectionIndex(view: DrawnSequence): number {
  const id = getWorkflowState().selectedId;
  return id ? view.steps.findIndex((step) => step.id === id) : -1;
}

element<HTMLButtonElement>('next-step').addEventListener('click', () => {
  const view = currentSequence ? filterByKinds(currentSequence, kinds) : undefined;
  if (!view || view.steps.length === 0) {
    return;
  }
  const next = view.steps[(selectionIndex(view) + 1) % view.steps.length];
  selectRecord(next.id);
});

element<HTMLButtonElement>('previous-step').addEventListener('click', () => {
  const view = currentSequence ? filterByKinds(currentSequence, kinds) : undefined;
  if (!view || view.steps.length === 0) {
    return;
  }
  const index = selectionIndex(view);
  const previous = index <= 0 ? view.steps[view.steps.length - 1] : view.steps[index - 1];
  selectRecord(previous.id);
});

/** Moves to the next item of a list, wrapping, starting after whatever is selected now. */
function stepThrough(ids: string[], currentId: string | null): string | null {
  if (ids.length === 0) {
    return null;
  }
  const index = currentId ? ids.indexOf(currentId) : -1;
  return ids[(index + 1) % ids.length];
}

element<HTMLButtonElement>('next-decision').addEventListener('click', () => {
  const view = currentSequence ? filterByKinds(currentSequence, kinds) : undefined;
  if (!view) {
    return;
  }
  selectRecord(stepThrough(view.forks.map((fork) => fork.id), getWorkflowState().selectedId));
});

element<HTMLButtonElement>('next-risk').addEventListener('click', () => {
  const view = currentSequence ? filterByKinds(currentSequence, kinds) : undefined;
  if (!view) {
    return;
  }
  const risky = view.steps.filter((step) => step.riskIds.length > 0).map((step) => step.id);
  selectRecord(stepThrough(risky, getWorkflowState().selectedId));
});

element<HTMLButtonElement>('open-source').addEventListener('click', revealSelected);

element<HTMLButtonElement>('show-all-steps').addEventListener('click', () => {
  expandAllWorkflowGroups();
  setWorkflowExpanded(handlerStepIds(currentSequence));
});

element<HTMLButtonElement>('show-complete-sequence').addEventListener('click', () => {
  expandAllWorkflowGroups();
  setWorkflowExpanded(handlerStepIds(currentSequence));
  setWorkflowMode('flow');
});

for (const focus of Object.keys(PATH_FOCUS_PRESET) as (keyof typeof PATH_FOCUS_PRESET)[]) {
  element<HTMLButtonElement>(`focus-${focus}`).addEventListener('click', () => {
    applyPreset(PATH_FOCUS_PRESET[focus]);
    for (const candidate of Object.keys(PATH_FOCUS_PRESET)) {
      element<HTMLButtonElement>(`focus-${candidate}`)
        .setAttribute('aria-pressed', String(candidate === focus));
    }
  });
}

select('view-mode').addEventListener('change', () => {
  setWorkflowMode(select('view-mode').value as ViewMode);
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

/**
 * Draws the sequence once, in the active mode, from one filtered projection.
 *
 * The selection is read from the shared state rather than kept per surface, so every view points
 * at the same record and switching modes keeps the reader's place (FR-002, FR-022).
 */
function render(view: DrawnSequence): void {
  const state = getWorkflowState();
  showMode(state.mode);
  const context = modeContext();
  const flow = state.mode === 'flow';

  if (flow) {
    // The Flow renderer reports what the canvas should draw: a collapsed group's members are off.
    const drawn = renderFlow(element<HTMLDivElement>('mode-flow'), view, context);
    canvas.draw(drawn, state.expanded);
    const record = selectedRecord(view);
    if (record?.kind === 'step') {
      canvas.selectStep(record.step.id);
    } else if (record?.kind === 'fork') {
      canvas.selectFork(record.fork.id);
    } else {
      canvas.selectStep(null);
    }
    canvas.setHighlight(state.search);
  } else {
    if (state.mode === 'trace') {
      renderTrace(element<HTMLDivElement>('mode-trace'), view, context);
    } else if (state.mode === 'decisions') {
      renderPath(element<HTMLDivElement>('mode-decisions'), view, context);
    } else {
      renderLanes(
        element<HTMLDivElement>('mode-sequence'),
        view,
        context,
        viewOptions.laneBasis,
        new Map(Object.entries(lastLayers)),
      );
    }
    element<HTMLDivElement>('view-controls').hidden = true;
    element<HTMLDivElement>('minimap').hidden = true;
    element<HTMLDivElement>('zoom-rect').hidden = true;
  }

  if (flow) {
    element<HTMLDivElement>('view-controls').hidden = false;
  }

  renderInspector(inspectorHost, view, state);
  renderDecisions(decisionsHost, view, (forkId) => selectRecord(forkId), state.selectedId);

  // Counts describe what is on screen; spots belonging to hidden steps are named, never dropped.
  drawRisks(view);
  element<HTMLSpanElement>('tab-decisions-count').textContent = String(view.forks.length);

  showTab(activeTab);
  renderOverview(view);
  showBanner(view);

  // The chosen record is scrolled into view in whichever mode drew it (FR-013).
  const selected = state.selectedId;
  if (selected) {
    const row = element<HTMLDivElement>(`mode-${state.mode}`)
      .querySelector<HTMLElement>(`[data-record-id="${selected}"]`);
    row?.scrollIntoView?.({ block: 'nearest' });
  }

  if (flow) {
    syncSlider();
    updateMinimap();
  }
}

/** Draws the current sequence through the current kinds, so one projection feeds every surface. */
function renderCurrent(): void {
  if (currentSequence) {
    render(filterByKinds(currentSequence, kinds));
  }
}

function drawSequence(sequence: DrawnSequence): void {
  currentSequence = sequence;
  resetWorkflowForSequence();
  renderCurrent();
}

subscribeWorkflowState(() => {
  renderCurrent();
});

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
      applyViewOptions();
      renderTree(element<HTMLDivElement>('tree'), currentTree, (id) => {
        vscode.postMessage({ type: 'select', id });
      }, search);
      showStatus(message.folder, message.builtAt);
      break;

    case 'sequence':
      lastLayers = message.layers ?? {};
      drawSequence(message.sequence);
      break;

    case 'repoRisks':
      repoRiskSpots = message.riskSpots;
      repoRiskNote = `${message.truncated ? 'Stopped at the scan cap: ' : ''}`
        + `${message.riskSpots.length} ${message.riskSpots.length === 1 ? 'risk' : 'risks'} `
        + `in ${message.filesScanned} ${message.filesScanned === 1 ? 'C# file' : 'C# files'}.`;
      drawRisks(currentSequence);
      break;

    case 'error':
      element<HTMLDivElement>('status').textContent = `Failed: ${message.message}`;
      break;

    case 'focusStep': {
      // The cursor moved into a declaration this sequence draws, so that step is selected (FR-040).
      const at = message.focusStep;
      const drawn = currentSequence;
      if (!at || !drawn) {
        break;
      }
      let best: DrawnStep | undefined;
      for (const step of drawn.steps) {
        if (step.file !== at.file || step.line > at.line) {
          continue;
        }
        if (!best || step.line > best.line) {
          best = step;
        }
      }
      if (best) {
        selectRecord(best.id);
      }
      break;
    }

    default:
      break;
  }
});

vscode.postMessage({ type: 'ready' });
