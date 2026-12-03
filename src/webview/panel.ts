import * as vscode from 'vscode';
import type { GraphModel } from '../graph/model';
import type { GraphRequest } from '../graph/request';
import { DEFAULT_GRAPH_SETTINGS, toUnpackedLayout, type GraphSettings } from '../graph/settings';
import type { ExportReport, ReportFormat } from './client/reports';
import {
  GLOSSARY_CLEANUP_FILE,
  GLOSSARY_CONVENTIONS_FILE,
  GLOSSARY_RISKS_FILE,
  planGlossary,
} from '../glossary';
import { makeNonce, renderHtml } from './html';

export type ModelLoader = (force?: boolean) => PromiseLike<GraphModel>;

/**
 * Whether the reader asked the graph to follow the editor cursor (FR-038).
 *
 * The toggle lives in the page and the selection listener lives in the host, so the flag is shared
 * here rather than duplicated: the host only ever reads it.
 */
let syncEnabled = false;

/** True while the reader has cursor syncing switched on. */
export function isSyncEnabled(): boolean {
  return syncEnabled;
}

/** The save-dialog filter each report format needs, and the button the dialog shows. */
const EXPORT_FILTERS: Record<ReportFormat, { label: string; extension: string }> = {
  json: { label: 'JSON', extension: 'json' },
  csv: { label: 'CSV', extension: 'csv' },
  markdown: { label: 'Markdown', extension: 'md' },
};

/** The settings the panel acts on. Read by the extension, applied by the webview. */
export function readGraphSettings(): GraphSettings {
  const configuration = vscode.workspace.getConfiguration('csharpXamlGraph');
  return {
    unpackedLayout: toUnpackedLayout(configuration.get('unpackedLayout', DEFAULT_GRAPH_SETTINGS.unpackedLayout)),
  };
}

interface PanelMessage {
  type?: string;
  file?: string;
  line?: number;
  text?: string;
  message?: string;
  /** Present on `export`: the report the page built, ready to write. */
  report?: ExportReport;
  /** Present on `diagnostics`: the canvas state the debug report needs. */
  facts?: Record<string, unknown>;
  /**
   * Present on `excerpt`: the source excerpt a details pane asked for (FR-042). `from` is the
   * one-based number of the first line in `text`, so the pane can mark the cited line.
   */
  excerpt?: { file: string; line: number; text: string; from: number };
  /** Present on `sync`: whether the reader turned cursor syncing on (FR-038). */
  sync?: boolean;
  /** Present on `focus`: the type the cursor moved into (FR-039). */
  focusType?: { file: string; line: number };
  /** Present on `changes`: workspace-relative paths Git reports as modified (FR-054). */
  changes?: string[];
  /** Present on `profileState`: whether the workspace already carries a profile file (FR-053). */
  profileExists?: boolean;
}

export class GraphPanel {
  private static current: GraphPanel | undefined;

  private readonly panel: vscode.WebviewPanel;

  private model: GraphModel | undefined;

  private busy = false;

  private ready = false;

  private pendingExport = false;

  private diagnosticsWaiter: ((facts: Record<string, unknown>) => void) | undefined;

  private pendingRequest: GraphRequest | undefined;

  private constructor(
    panel: vscode.WebviewPanel,
    private readonly context: vscode.ExtensionContext,
    private readonly loader: ModelLoader,
  ) {
    this.panel = panel;

    this.panel.webview.html = renderHtml({
      webview: this.panel.webview,
      scriptUri: this.panel.webview.asWebviewUri(
        vscode.Uri.joinPath(this.context.extensionUri, 'out', 'webview', 'main.js'),
      ),
      styleUri: this.panel.webview.asWebviewUri(
        vscode.Uri.joinPath(this.context.extensionUri, 'out', 'webview', 'style.css'),
      ),
      nonce: makeNonce(),
    });

    this.panel.webview.onDidReceiveMessage(
      (message: PanelMessage) => this.onMessage(message),
      undefined,
      this.context.subscriptions,
    );

    this.panel.onDidDispose(() => {
      // Cursor syncing belongs to a page that is gone, so it turns off with it (FR-038).
      syncEnabled = false;
      GraphPanel.current = undefined;
    }, undefined, this.context.subscriptions);
  }

  static show(context: vscode.ExtensionContext, loader: ModelLoader): GraphPanel {    if (GraphPanel.current) {
      GraphPanel.current.panel.reveal(undefined, false);
      return GraphPanel.current;
    }

    const panel = vscode.window.createWebviewPanel(
      'csharpXamlGraph',
      'C#/XAML Dependency Graph',
      vscode.ViewColumn.Active,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'out')],
      },
    );

    GraphPanel.current = new GraphPanel(panel, context, loader);
    return GraphPanel.current;
  }

  /** The open panel, or undefined when it has been closed. */
  static instance(): GraphPanel | undefined {
    return GraphPanel.current;
  }

  /** Asks the webview to hand back the visible subgraph, which is what gets written. */
  async requestExport(): Promise<void> {
    this.panel.reveal(undefined, false);
    if (!this.ready) {
      this.pendingExport = true;
      return;
    }
    await this.panel.webview.postMessage({ type: 'requestExport' });
  }

  /**
   * Asks the canvas for the state only it knows: the filters in force, what is drawn, and the recent
   * event log. Resolves undefined when the panel is closed or does not answer in time, so a debug
   * report still renders when the graph has never been opened.
   */
  async requestDiagnostics(timeoutMs = 1500): Promise<Record<string, unknown> | undefined> {
    if (!this.ready) {
      return undefined;
    }
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.diagnosticsWaiter = undefined;
        resolve(undefined);
      }, timeoutMs);
      this.diagnosticsWaiter = (facts) => {
        clearTimeout(timer);
        resolve(facts);
      };
      void this.panel.webview.postMessage({ type: 'requestDiagnostics' });
    });
  }

  /** Shows the panel and narrows it to what the reader asked for. */
  async focus(request: GraphRequest): Promise<void> {
    this.pendingRequest = request;
    this.panel.reveal(undefined, false);
    if (!this.model) {
      await this.refresh(false);
    }
    await this.flushRequest();
  }

  /** Sends a queued request once the webview has announced it is listening. */
  private async flushRequest(): Promise<void> {
    if (!this.ready || !this.pendingRequest) {
      return;
    }
    const request = this.pendingRequest;
    this.pendingRequest = undefined;
    await this.panel.webview.postMessage({ type: 'request', request });
  }

  /** Pushes the current settings into the panel. Called at startup and whenever they change. */
  async pushSettings(): Promise<void> {
    if (!this.ready) {
      return;
    }
    await this.panel.webview.postMessage({ type: 'settings', settings: readGraphSettings() });
  }

  /**
   * Mirrors the analysis progress onto the canvas, so an open panel shows the same number the
   * notification bar does. `known` is false while the phase has no measurable total yet.
   */
  showProgress(message: string, percent: number, known: boolean): void {
    if (!this.ready) {
      return;
    }
    void this.panel.webview.postMessage({ type: 'progress', message, percent, known });
  }
  async refresh(force = false): Promise<void> {
    if (this.busy) {
      // Silently dropping the request left the reader unsure whether anything happened.
      void vscode.window.setStatusBarMessage('C#/XAML Graph: analysis already running', 4000);
      return;
    }
    this.busy = true;
    this.showProgress('Starting analysis', 0, false);

    try {
      this.model = await this.loader(force);
      await this.panel.webview.postMessage({ type: 'model', model: this.model });
      await this.panel.webview.postMessage({ type: 'progress', message: '', percent: 100, known: true, done: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.panel.webview.postMessage({ type: 'progress', message: '', percent: 0, known: false, done: true });
      await this.panel.webview.postMessage({ type: 'error', message });
      void vscode.window.showErrorMessage(`Dependency graph analysis failed: ${message}`);
    } finally {
      this.busy = false;
    }
  }

  private async onMessage(message: PanelMessage): Promise<void> {
    switch (message?.type) {
      case 'ready':
        this.ready = true;
        await this.pushSettings();
        if (this.model) {
          await this.panel.webview.postMessage({ type: 'model', model: this.model });
        } else {
          await this.refresh();
        }
        await this.flushRequest();
        if (this.pendingExport) {
          this.pendingExport = false;
          await this.panel.webview.postMessage({ type: 'requestExport' });
        }
        break;

      case 'reanalyze':
        await this.refresh(true);
        break;

      case 'profile':
        // The page asks for the command rather than duplicating it, exactly as re-analyse does.
        await vscode.commands.executeCommand('csharpXamlGraph.profile.refresh');
        break;

      case 'export':
        await this.exportReport(message.report);
        break;

      case 'glossary':
        await this.writeGlossary();
        break;

      case 'reveal':
        await GraphPanel.reveal(message.file, message.line);
        break;

      case 'copy':
        if (message.text) {
          await vscode.env.clipboard.writeText(message.text);
        }
        break;

      case 'diagnostics':
        this.diagnosticsWaiter?.(message.facts ?? {});
        this.diagnosticsWaiter = undefined;
        break;

      case 'notice':
        if (message.text) {
          void vscode.window.showInformationMessage(message.text);
        }
        break;

      case 'sync':
        // The page owns the toggle; the host only remembers it, because the selection listener lives here.
        syncEnabled = message.sync === true;
        break;

      case 'excerpt':
        if (message.file) {
          await this.postExcerpt(message.file, message.line ?? 1);
        }
        break;

      default:
        break;
    }
  }

  /**
   * Reads a short window of lines around a cited one and posts it to the details pane (FR-042).
   *
   * The window is eight lines, four either side, clamped to the file. A file that has since gone is
   * reported as unavailable rather than failing the panel.
   */
  private async postExcerpt(file: string, line: number): Promise<void> {
    if (!this.ready) {
      return;
    }
    const folder = vscode.workspace.workspaceFolders?.[0];
    const target = folder ? vscode.Uri.joinPath(folder.uri, file) : undefined;
    try {
      if (!target) {
        throw new Error('no workspace folder');
      }
      const bytes = await vscode.workspace.fs.readFile(target);
      const lines = Buffer.from(bytes).toString('utf8').split(/\r?\n/);
      const centred = Math.min(Math.max(1, line), Math.max(1, lines.length));
      const from = Math.max(1, centred - 4);
      const to = Math.min(lines.length, centred + 4);
      await this.panel.webview.postMessage({
        type: 'excerpt',
        excerpt: { file, line: centred, from, text: lines.slice(from - 1, to).join('\n') },
      });
    } catch {
      await this.panel.webview.postMessage({
        type: 'excerpt',
        excerpt: { file, line, from: line, text: '' },
      });
    }
  }

  /** Sends the paths Git reports as modified, so the page can badge what changed (FR-054). */
  async pushChanges(changes: readonly string[]): Promise<void> {
    if (!this.ready) {
      return;
    }
    await this.panel.webview.postMessage({ type: 'changes', changes: [...changes] });
  }

  /** Sends whether the workspace has a profile file, so the setup banner can stay quiet when it does (FR-053). */
  async pushProfileState(exists: boolean): Promise<void> {
    if (!this.ready) {
      return;
    }
    await this.panel.webview.postMessage({ type: 'profileState', profileExists: exists });
  }

  /** Sends the place the editor cursor is in, so the page can focus the type there (FR-039). */
  async pushFocus(file: string, line: number): Promise<void> {
    if (!this.ready) {
      return;
    }
    await this.panel.webview.postMessage({ type: 'focusType', focusType: { file, line } });
  }

  /**
   * Writes the report the page built. The page owns both the data and the file's shape, so the host
   * never re-derives what is on screen: it only asks where the bytes should land.
   */
  private async exportReport(report?: Partial<ExportReport>): Promise<void> {
    if (!report?.content || !report.fileName) {
      void vscode.window.showWarningMessage('Nothing to export yet.');
      return;
    }

    const filter = EXPORT_FILTERS[report.format ?? 'json'] ?? EXPORT_FILTERS.json;
    // Save beside the code, not inside the extensions directory: that directory is read-only in some
    // remote and managed setups and is never where an export is wanted.
    const folder = vscode.workspace.workspaceFolders?.[0];
    const base = folder?.uri ?? this.context.extensionUri;
    const target = await vscode.window.showSaveDialog({
      filters: { [filter.label]: [filter.extension] },
      saveLabel: `Export ${filter.label}`,
      defaultUri: vscode.Uri.joinPath(base, report.fileName),
    });

    if (!target) {
      return;
    }

    await vscode.workspace.fs.writeFile(target, Buffer.from(report.content, 'utf8'));

    const summary = report.summary ? ` (${report.summary})` : '';
    void vscode.window.showInformationMessage(
      `${report.title ?? 'Report'} exported to ${target.fsPath}${summary}`,
    );
  }

  /**
   * Writes the AI glossary into the workspace root.
   *
   * The glossary is three Markdown dictionaries — conventions, risks and cleanup findings — built
   * from the extension's own catalogues, so an assistant reading an export can look up what a rule id
   * means instead of guessing. It is reference material rather than a report, so it lands at the root
   * with no save dialog, and a file without the generated marker (one the reader edited) is left alone.
   */
  private async writeGlossary(): Promise<void> {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) {
      void vscode.window.showWarningMessage(
        'Open the workspace folder you want the AI glossary written into.',
      );
      return;
    }

    const plan = await planGlossary(async (name) => {
      try {
        const bytes = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(folder.uri, name));
        return Buffer.from(bytes).toString('utf8');
      } catch {
        return undefined;
      }
    });

    let written = 0;
    try {
      for (const file of plan.writes) {
        await vscode.workspace.fs.writeFile(
          vscode.Uri.joinPath(folder.uri, file.name),
          Buffer.from(file.content, 'utf8'),
        );
        written += 1;
      }
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      void vscode.window.showWarningMessage(`The AI glossary could not be written (${text}).`);
      return;
    }

    const kept = plan.owned.length > 0
      ? `, ${plan.owned.length} hand-edited file(s) left alone`
      : '';
    const choice = await vscode.window.showInformationMessage(
      `AI glossary in ${folder.name}: ${written} written, ${plan.unchanged.length} unchanged${kept}.`,
      'Open conventions',
      'Open risks',
      'Open cleanup',
    );

    const open = choice === 'Open conventions' ? GLOSSARY_CONVENTIONS_FILE
      : choice === 'Open risks' ? GLOSSARY_RISKS_FILE
        : choice === 'Open cleanup' ? GLOSSARY_CLEANUP_FILE
          : undefined;
    if (!open) {
      return;
    }
    try {
      const document = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(folder.uri, open));
      await vscode.window.showTextDocument(document, { preview: true });
    } catch {
      // A file the reader deleted between the message and the click is not an error worth reporting.
    }
  }

  private static async reveal(file: string | undefined, line: number | undefined): Promise<void> {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder || !file) {
      return;
    }

    const uri = vscode.Uri.joinPath(folder.uri, ...file.split('/'));
    try {
      const document = await vscode.workspace.openTextDocument(uri);
      const position = new vscode.Position(Math.max(0, (line ?? 1) - 1), 0);
      await vscode.window.showTextDocument(document, {
        viewColumn: vscode.ViewColumn.Beside,
        selection: new vscode.Range(position, position),
        preview: true,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      void vscode.window.showErrorMessage(`Could not open ${file}: ${message}`);
    }
  }
}
