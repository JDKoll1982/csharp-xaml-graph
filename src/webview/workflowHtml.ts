import type { Uri, Webview } from 'vscode';
import {
  KIND_PRESETS,
  KIND_PRESET_DESCRIPTION,
  KIND_PRESET_LABEL,
  STEP_KINDS,
  STEP_KIND_DESCRIPTION,
  STEP_KIND_LABEL,
} from '../workflow/decisions';
import {
  WORKFLOW_FORMAT_LABEL,
  WORKFLOW_REPORT_DESCRIPTION,
  WORKFLOW_REPORT_FORMATS,
  WORKFLOW_REPORT_KINDS,
  WORKFLOW_REPORT_TITLE,
} from '../workflow/export';
import { PATH_FOCUS } from '../workflow/views/shared';
import { makeNonce } from './html';
import {
  armStroke,
  BOUNDARY_STROKE,
  DECISION_STROKE,
  DEFAULT_LANE_BASIS,
  DEFAULT_RANKER,
  LANE_BASES,
  LANE_BASIS_DESCRIPTION,
  LANE_BASIS_LABEL,
  OVERVIEW_METRICS,
  OVERVIEW_METRIC_LABEL,
  PATH_FOCUS_LABEL,
  RANKERS,
  RANKER_DESCRIPTION,
  RANKER_LABEL,
  SEQUENCE_GROUPINGS,
  SEQUENCE_GROUPING_DESCRIPTION,
  SEQUENCE_GROUPING_LABEL,
  SEQUENCE_LAYOUT_DESCRIPTION,
  SEQUENCE_LAYOUT_GROUPS,
  SEQUENCE_LAYOUT_LABEL,
  SPINE_STROKE,
  VIEW_MODES,
  VIEW_MODE_DESCRIPTION,
  VIEW_MODE_LABEL,
  viewModeClass,
  WORKFLOW_CLASS,
  WORKFLOW_TABS,
  WORKFLOW_TAB_LABEL,
  type WorkflowStroke,
} from './client/workflowStyle';

export interface WorkflowHtmlContext {
  webview: Webview;
  scriptUri: Uri;
  styleUri: Uri;
}

/**
 * The legend's rows: what each mark on the drawing means.
 *
 * Kept in the page markup rather than in the canvas because it is page text; the shape and the
 * stroke come from the same table the canvas draws with, so the legend cannot promise a line the
 * picture draws differently.
 */
const SHAPES: { swatch: string; name: string; meaning: string }[] = [
  { swatch: shapeSwatch('<rect x="7" y="5" width="13" height="9" rx="2" fill="#3a3d41" stroke="#8a8a8a"/>'), name: 'Step', meaning: 'A call resolved inside the workspace.' },
  { swatch: shapeSwatch('<rect x="7" y="5" width="13" height="9" rx="2" fill="#2b3a4a" stroke="#4d657d"/>'), name: 'Event', meaning: 'A subscription; the handler folds out when chosen.' },
  { swatch: shapeSwatch('<rect x="7" y="5" width="13" height="9" rx="2" fill="none" stroke="#c04141" stroke-dasharray="3 2"/>'), name: 'Boundary', meaning: 'The call leaves the workspace; the sequence ends there.' },
  { swatch: shapeSwatch('<rect x="7" y="5" width="13" height="9" rx="2" fill="#6e2b2b" stroke="#c04141"/>'), name: 'Unresolved', meaning: 'A call two types could own, so it is not guessed.' },
  { swatch: shapeSwatch('<ellipse cx="13" cy="9" rx="6" ry="4.5" fill="#3a3d41" stroke="#8a8a8a"/>'), name: 'Repeat', meaning: 'A loop body, or a method already on the path.' },
  { swatch: shapeSwatch('<polygon points="13,2.5 19,9 13,15.5 7,9" fill="#4b3f1f" stroke="#8a7a3a"/>'), name: 'Decision', meaning: 'A fork, with each arm labelled on its edge.' },
  { swatch: shapeSwatch('<rect x="7" y="5" width="13" height="9" rx="2" fill="#3a3d41" stroke="#f48771" stroke-width="2"/>'), name: 'Risk', meaning: 'A step one of the risk rules flagged.' },
  { swatch: shapeSwatch('<rect x="3" y="2" width="21" height="15" rx="3" fill="none" stroke="#9b8cff" stroke-dasharray="3 2"/>'), name: 'Group frame', meaning: 'The steps one file or folder declares. Chosen with Groups.' },
];

const LINES: { swatch: string; name: string; meaning: string }[] = [
  { swatch: lineSwatch(SPINE_STROKE), name: 'Sequence link', meaning: 'The step on the path to the step that calls it.' },
  { swatch: lineSwatch(DECISION_STROKE), name: 'Into a decision', meaning: 'The path reaches a fork here; each arm leaves the fork.' },
  { swatch: lineSwatch(armStroke(0)), name: 'First arm', meaning: 'The arm the walk takes when its guard holds.' },
  { swatch: lineSwatch(armStroke(1)), name: 'Second arm', meaning: 'A second way out of the same fork.' },
  { swatch: lineSwatch(armStroke(2)), name: 'Further arm', meaning: 'A third or later arm; colour and dash both name it.' },
  { swatch: lineSwatch(BOUNDARY_STROKE), name: 'Leaves the workspace', meaning: 'The call leaves the workspace, so the walk ends at that step.' },
];

/** A shape drawn at the size the legend cell gives it. */
function shapeSwatch(body: string): string {
  return `<svg width="26" height="18" viewBox="0 0 26 18" aria-hidden="true">${body}</svg>`;
}

/** A line with its arrowhead, in the exact stroke the canvas draws. */
function lineSwatch(stroke: WorkflowStroke): string {
  return `<svg width="34" height="12" viewBox="0 0 34 12" aria-hidden="true">`
    + `<line x1="1" y1="6" x2="27" y2="6" stroke="${stroke.colour}" stroke-width="${stroke.width}"`
    + `${stroke.dash ? ` stroke-dasharray="${stroke.dash}"` : ''}/>`
    + `<path d="M27 2.5 L33 6 L27 9.5 Z" fill="${stroke.colour}"/></svg>`;
}

function kindRows(): string {
  return STEP_KINDS.map((kind) => `<label class="check" title="${STEP_KIND_DESCRIPTION[kind]}">`
    + `<input id="kind-${kind}" type="checkbox" checked />${STEP_KIND_LABEL[kind]}</label>`)
    .join('\n        ');
}

function presetButtons(): string {
  return KIND_PRESETS.map((preset) => `<button id="preset-${preset}" type="button" `
    + `title="${KIND_PRESET_DESCRIPTION[preset]}">${KIND_PRESET_LABEL[preset]}</button>`)
    .join('\n        ');
}

/** What an export covers: the sequence on screen, or every C# file in the repository. */
function scopeRows(): string {
  return [
    '<label class="check"><input type="radio" name="workflow-scope" id="scope-sequence"'
      + ' value="sequence" checked />This sequence</label>',
    '<label class="check"><input type="radio" name="workflow-scope" id="scope-repo"'
      + ' value="repo" />Whole repository (risks only)</label>',
  ].join('\n        ');
}

function reportRows(): string {
  return WORKFLOW_REPORT_KINDS.map((kind) => `<label class="check">`
    + `<input type="radio" name="workflow-report" id="report-${kind}" value="${kind}"`
    + `${kind === 'sequence' ? ' checked' : ''} />${WORKFLOW_REPORT_TITLE[kind]}`
    + `<span class="note">${WORKFLOW_REPORT_DESCRIPTION[kind]}</span></label>`)
    .join('\n        ');
}

function formatRows(): string {
  return WORKFLOW_REPORT_FORMATS.map((format) => `<label class="check">`
    + `<input type="radio" name="workflow-format" id="format-${format}" value="${format}"`
    + `${format === 'json' ? ' checked' : ''} />${WORKFLOW_FORMAT_LABEL[format]}</label>`)
    .join('\n        ');
}

function legendRows(rows: { swatch: string; name: string; meaning: string }[]): string {
  return rows.map((row) => `<tr><td class="legend-swatch-cell">${row.swatch}</td>`
    + `<td class="legend-name">${row.name}</td><td>${row.meaning}</td></tr>`)
    .join('\n        ');
}

/** The layout dropdown: one option group per reason a reader would pick a layout. */
function layoutOptions(): string {
  return SEQUENCE_LAYOUT_GROUPS.map((group) => `<optgroup label="${group.label}">`
    + group.layouts.map((layout) => `<option value="${layout}"`
      + `${layout === 'layered-tb' ? ' selected' : ''}`
      + ` title="${SEQUENCE_LAYOUT_DESCRIPTION[layout]}">${SEQUENCE_LAYOUT_LABEL[layout]}</option>`).join('')
    + '</optgroup>')
    .join('\n        ');
}

/** The lane basis dropdown: the three ways the sequence reading mode may group its lanes (FR-009). */
function laneBasisOptions(): string {
  return LANE_BASES.map((basis) => `<option value="${basis}"`
    + `${basis === DEFAULT_LANE_BASIS ? ' selected' : ''}`
    + ` title="${LANE_BASIS_DESCRIPTION[basis]}">${LANE_BASIS_LABEL[basis]}</option>`)
    .join('\n        ');
}

/** The ranker dropdown: the three ways a layered layout may rank its steps (FR-004). */
function rankerOptions(): string {  return RANKERS.map((ranker) => `<option value="${ranker}"`
    + `${ranker === DEFAULT_RANKER ? ' selected' : ''}`
    + ` title="${RANKER_DESCRIPTION[ranker]}">${RANKER_LABEL[ranker]}</option>`)
    .join('\n        ');
}

/** The view-mode selector: the four ways to read one sequence, `Flow` first (FR-001). */
function modeOptions(): string {
  return VIEW_MODES.map((mode) => `<option value="${mode}"`
    + `${mode === 'flow' ? ' selected' : ''}`
    + ` title="${VIEW_MODE_DESCRIPTION[mode]}">${VIEW_MODE_LABEL[mode]}</option>`)
    .join('\n          ');
}

/** The four view hosts, one per mode, all inside the canvas column (FR-001, FR-002). */
function viewHosts(): string {
  return VIEW_MODES.map((mode) => `<div id="mode-${mode}" class="${WORKFLOW_CLASS.view} view-host `
    + `${viewModeClass(mode)}" role="region" aria-label="${VIEW_MODE_LABEL[mode]} view"`
    + `${mode === 'flow' ? '' : ' hidden'}>`
    + `${mode === 'flow' ? '\n        <div id="cy"></div>\n      ' : ''}</div>`)
    .join('\n      ');
}

/** The overview strip: one control per figure the Flow view counts (FR-007). */
function overviewButtons(): string {
  return OVERVIEW_METRICS.map((metric) => `<button id="overview-${metric}" type="button"`
    + ` class="overview-metric" aria-pressed="false"`
    + ` title="Focus the ${OVERVIEW_METRIC_LABEL[metric].toLowerCase()} in every view">`
    + `${OVERVIEW_METRIC_LABEL[metric]}`
    + `${metric === 'entry' ? '' : ` <span id="overview-${metric}-value" class="overview-value">0</span>`}`
    + '</button>')
    .join('\n        ');
}

/** The navigation actions, in the order the spec pins their labels (FR-008, FR-012, FR-017). */
function navigationButtons(): string {
  return [
    ['previous-step', 'Previous step', 'Select the previous step in walk order'],
    ['next-step', 'Next step', 'Select the next step in walk order'],
    ['next-decision', 'Next decision', 'Select the next recorded decision'],
    ['next-risk', 'Next risk', 'Select the next step a risk rule flagged'],
    ['open-source', 'Open source', 'Open the selected record at its exact file and line'],
    ['show-complete-sequence', 'Show complete sequence', 'Return to the Flow view with this selection'],
  ].map(([id, label, title]) => `<button id="${id}" type="button" title="${title}">${label}</button>`)
    .join('\n        ');
}

/** The Decisions focus choices, each mapped onto the kind preset the Kinds flyout already offers. */
function focusButtons(): string {
  return PATH_FOCUS.map((focus) => `<button id="focus-${focus}" type="button"`
    + ` aria-pressed="${focus === 'all' ? 'true' : 'false'}"`
    + ` title="Focus ${PATH_FOCUS_LABEL[focus].toLowerCase()} in every view">${PATH_FOCUS_LABEL[focus]}</button>`)
    .join('\n          ');
}

/** The Decisions and Risks tabs, each carrying its own count (FR-013). */
function tabButtons(): string {
  return WORKFLOW_TABS.map((tab, index) => `<button id="tab-${tab}" type="button" role="tab"`
    + ` class="workflow-tab" aria-selected="${index === 0 ? 'true' : 'false'}" aria-controls="side"`
    + ` title="Show the ${WORKFLOW_TAB_LABEL[tab].toLowerCase()} list">${WORKFLOW_TAB_LABEL[tab]}`
    + ` <span id="tab-${tab}-count" class="tab-count">0</span></button>`)
    .join('\n        ');
}

/** The group-by dropdown: off, one frame per file, or one frame per folder. */
function groupingOptions(): string {
  return SEQUENCE_GROUPINGS.map((grouping) => `<option value="${grouping}"`
    + `${grouping === 'none' ? ' selected' : ''}`
    + ` title="${SEQUENCE_GROUPING_DESCRIPTION[grouping]}">${SEQUENCE_GROUPING_LABEL[grouping]}</option>`)
    .join('\n        ');
}

/**
 * Builds the Logic Workflows webview document. The CSP and nonce are generated exactly as the
 * dependency graph page does them; every inline resource except the nonce'd script lives on disk.
 */
export function renderWorkflowHtml(context: WorkflowHtmlContext): string {
  const { webview, scriptUri, styleUri } = context;
  const nonce = makeNonce();
  const csp = [
    "default-src 'none'",
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${nonce}'`,
    `img-src ${webview.cspSource} data:`,
    `font-src ${webview.cspSource}`,
  ].join('; ');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy" content="${csp}" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<link rel="stylesheet" href="${styleUri.toString()}" />
<title>Logic Workflows</title>
</head>
<body>
<div id="shell">

  <div id="toolbar">
    <div class="row modes">
      <label class="field">View<select id="view-mode" title="How to read this sequence">
          ${modeOptions()}
      </select></label>
      <button id="show-all-steps" type="button" title="Expand every group without changing the filters">Show all steps</button>
    </div>
    <div id="overview-strip" class="row overview" role="group" aria-label="Overview">
        ${overviewButtons()}
    </div>
    <div class="row inputs">
      <input id="search" type="search" placeholder="Filter sequences and steps  (Esc clears)" />
      <label class="field">Layout<select id="layout" title="How the sequence is arranged">
        ${layoutOptions()}
      </select></label>
      <label class="field">Ranker<select id="ranker" title="How a layered layout ranks its steps">
        ${rankerOptions()}
      </select></label>
      <label class="field">Lanes<select id="lane-basis" title="What the sequence reading mode groups its lanes by">
        ${laneBasisOptions()}
      </select></label>
      <label class="field">Groups<select id="grouping" title="Frame the steps one file or folder declares">
        ${groupingOptions()}
      </select></label>
      <label class="field">Density<select id="density" title="Node size and spacing">
        <option value="compact">Compact</option>
        <option value="normal" selected>Normal</option>
        <option value="roomy">Roomy</option>
      </select></label>
      <label class="field">Labels<select id="labels" title="When step names are drawn">
        <option value="zoom">When zoomed in</option>
        <option value="always" selected>Always</option>
        <option value="hover">On hover</option>
        <option value="none">Never</option>
      </select></label>
    </div>
    <div class="row actions">
      <label class="check"><input id="dim-others" type="checkbox"
             title="Fade every step not linked to the selected one" />Dim others</label>
      <span class="spacer"></span>
      <button id="kinds-open" type="button" aria-expanded="false"
              title="Choose which kinds of step are drawn">Kinds</button>
      <button id="legend-open" type="button" title="What the shapes, colours and lines mean">Legend</button>
      <button id="fit" type="button" title="Frame the visible sequence">Fit</button>
      <button id="toggle-panel" type="button" aria-pressed="false"
              title="Give the sequence the full width">Hide details</button>
      <button id="export" type="button" aria-expanded="false"
              title="Save the drawing, the decisions or the risks as JSON, CSV or Markdown">Export</button>
      <button id="refresh" type="button" class="primary" title="Re-read the analysed folder">Refresh</button>
    </div>
    <div id="navigation" class="row navigation" role="group" aria-label="Navigation">
        ${navigationButtons()}
      <span class="focus-group" role="group" aria-label="Path focus">
          ${focusButtons()}
      </span>
    </div>
  </div>

  <div id="kinds-flyout" class="flyout" hidden>
    <div class="flyout-head">
      <span class="flyout-title">Kinds of step</span>
      <button id="kinds-close" type="button" title="Close (Esc)">Close</button>
    </div>
    <div class="flyout-presets">
        ${presetButtons()}
    </div>
    <div class="flyout-checks">
        ${kindRows()}
    </div>
  </div>

  <div id="legend-flyout" class="flyout" hidden>
    <div class="flyout-head">
      <span class="flyout-title">Legend</span>
      <button id="legend-close" type="button" title="Close (Esc)">Close</button>
    </div>
    <p class="legend-section-title">Shapes</p>
    <table class="legend-table">
        ${legendRows(SHAPES)}
    </table>
    <p class="legend-section-title">Lines</p>
    <table class="legend-table">
        ${legendRows(LINES)}
    </table>
    <p class="hint">Hover a step, a decision or a line to read its file, its flags and where it leads.
    Choosing a step opens its source; choosing an event step folds its handler out in place.</p>
  </div>

  <div id="export-flyout" class="flyout" hidden>
    <div class="flyout-head">
      <span class="flyout-title">Export</span>
      <button id="export-close" type="button" title="Close (Esc)">Close</button>
    </div>
    <div class="flyout-group">
      <span class="flyout-label">Scope</span>
        ${scopeRows()}
    </div>
    <div class="flyout-group" id="report-group">
      <span class="flyout-label">Report</span>
        ${reportRows()}
    </div>
    <div class="flyout-group">
      <span class="flyout-label">Format</span>
        ${formatRows()}
    </div>
    <p class="hint" id="export-hint"></p>
    <div class="flyout-actions">
      <button id="export-run" type="button" class="primary">Export</button>
    </div>
  </div>

  <div id="main">
    <div id="tree"></div>
    <div id="canvas">
      ${viewHosts()}
      <div id="view-controls" role="group" aria-label="View controls">
        <button id="zoom-region" type="button" aria-pressed="false"
                title="Drag a box over the canvas to zoom into it">Region zoom</button>
        <input id="zoom-slider" type="range" min="0" max="100" step="1" value="50"
               aria-label="Zoom" title="Zoom" />
        <button id="view-reset" type="button" title="Reset the view to normal">Reset</button>
      </div>
      <div id="zoom-rect" hidden></div>
      <div id="minimap" hidden role="img" aria-label="Overview of the sequence; click to move the view"></div>
    </div>
    <div id="side-column">
      <div id="tabs" class="tab-strip" role="tablist" aria-label="Decisions and risks">
        ${tabButtons()}
      </div>
      <div id="side" role="tabpanel" aria-labelledby="tab-decisions"></div>
    </div>
  </div>

  <div id="status"></div>
  <div id="banner" hidden></div>
  <div id="tooltip" hidden></div>

</div>
<script nonce="${nonce}" src="${scriptUri.toString()}"></script>
</body>
</html>`;
}
