import type { Uri, Webview } from 'vscode';
import { makeNonce } from './html';

export interface WorkflowHtmlContext {
  webview: Webview;
  scriptUri: Uri;
  styleUri: Uri;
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
    <div class="row actions">
      <label class="check"><input id="risky-only" type="checkbox" />Risky only</label>
      <span class="spacer"></span>
      <button id="refresh" type="button" class="primary" title="Re-read the analysed folder">Refresh</button>
    </div>
  </div>

  <div id="main">
    <div id="tree"></div>
    <div id="canvas">
      <div id="cy"></div>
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
