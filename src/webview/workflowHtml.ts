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
import { makeNonce } from './html';

export interface WorkflowHtmlContext {
  webview: Webview;
  scriptUri: Uri;
  styleUri: Uri;
}

/**
 * The legend's rows: what each mark on the drawing means.
 *
 * Kept in the page markup rather than in the canvas because it is page text; the canvas only draws
 * the classes these names describe.
 */
const LEGEND: { swatch: string; name: string; meaning: string }[] = [
  { swatch: 'legend-step', name: 'Step', meaning: 'A call resolved inside the workspace.' },
  { swatch: 'legend-boundary', name: 'Boundary', meaning: 'The call leaves the workspace; the sequence ends there.' },
  { swatch: 'legend-unresolved', name: 'Unresolved', meaning: 'A call two types could own, so it is not guessed.' },
  { swatch: 'legend-repeat', name: 'Repeat', meaning: 'A loop body, or a method already on the path.' },
  { swatch: 'legend-fork', name: 'Decision', meaning: 'A fork, with each arm labelled on its edge.' },
  { swatch: 'legend-risk', name: 'Risk', meaning: 'A step one of the risk rules flagged.' },
  { swatch: 'legend-on', name: 'Event', meaning: 'A subscription; the handler folds out when chosen.' },
];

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

function legendRows(): string {
  return LEGEND.map((row) => `<tr><td><span class="legend-swatch ${row.swatch}"></span></td>`
    + `<td class="legend-name">${row.name}</td><td>${row.meaning}</td></tr>`)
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
    <div class="row inputs">
      <input id="search" type="search" placeholder="Filter sequences and steps  (Esc clears)" />
      <label class="field">Layout<select id="layout" title="How the sequence is arranged">
        <option value="layered-tb" selected>Layered ↓</option>
        <option value="layered-lr">Layered →</option>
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
    <table class="legend-table">
        ${legendRows()}
    </table>
  </div>

  <div id="export-flyout" class="flyout" hidden>
    <div class="flyout-head">
      <span class="flyout-title">Export</span>
      <button id="export-close" type="button" title="Close (Esc)">Close</button>
    </div>
    <div class="flyout-group">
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
      <div id="cy"></div>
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
    <div id="side"></div>
  </div>

  <div id="status"></div>
  <div id="banner" hidden></div>

</div>
<script nonce="${nonce}" src="${scriptUri.toString()}"></script>
</body>
</html>`;
}
