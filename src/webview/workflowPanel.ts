import * as vscode from 'vscode';
import { renderWorkflowHtml } from './workflowHtml';

/**
 * What the panel asks the extension for. The panel owns no analysis: it forwards a choice and
 * posts whatever message comes back, so the workflow pass stays editor-free and testable.
 */
export interface WorkflowHost {
  /** The first message the page needs: the tree, the analysed folder, and whether to refresh. */
  state(): Promise<unknown>;
  /** One sequence chosen in the tree. */
  openSequence(id: string): Promise<unknown>;
  /** The reader asked for a re-read of the analysed folder. */
  refresh(): Promise<unknown>;
}

interface PanelMessage {
  type?: string;
  id?: string;
  file?: string;
  line?: number;
}

/** The Logic Workflows page: its own panel, its own command, its own bundle. */
export class WorkflowPanel {
  private static current: WorkflowPanel | undefined;

  private ready = false;

  private constructor(
    private readonly panel: vscode.WebviewPanel,
    context: vscode.ExtensionContext,
    private readonly host: WorkflowHost,
  ) {
    this.panel.webview.html = renderWorkflowHtml({
      webview: this.panel.webview,
      scriptUri: this.panel.webview.asWebviewUri(
        vscode.Uri.joinPath(context.extensionUri, 'out', 'webview', 'workflow.js'),
      ),
      styleUri: this.panel.webview.asWebviewUri(
        vscode.Uri.joinPath(context.extensionUri, 'out', 'webview', 'workflow.css'),
      ),
    });

    this.panel.webview.onDidReceiveMessage(
      (message: PanelMessage) => this.onMessage(message),
      undefined,
      context.subscriptions,
    );

    this.panel.onDidDispose(() => {
      WorkflowPanel.current = undefined;
    }, undefined, context.subscriptions);
  }

  static show(context: vscode.ExtensionContext, host: WorkflowHost): WorkflowPanel {
    if (WorkflowPanel.current) {
      WorkflowPanel.current.panel.reveal(undefined, false);
      return WorkflowPanel.current;
    }

    const panel = vscode.window.createWebviewPanel(
      'csharpXamlGraphWorkflow',
      'Logic Workflows',
      vscode.ViewColumn.Active,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'out')],
      },
    );

    WorkflowPanel.current = new WorkflowPanel(panel, context, host);
    return WorkflowPanel.current;
  }

  /** The open panel, or undefined when it has been closed. */
  static instance(): WorkflowPanel | undefined {
    return WorkflowPanel.current;
  }

  /** Pushes a message the host built, so the extension never has to know the page's shapes. */
  async post(message: unknown): Promise<void> {
    if (!this.ready) {
      return;
    }
    await this.panel.webview.postMessage(message);
  }

  private async onMessage(message: PanelMessage): Promise<void> {
    switch (message?.type) {
      case 'ready':
        this.ready = true;
        await this.deliver(() => this.host.state());
        break;

      case 'select':
        if (message.id) {
          await this.deliver(() => this.host.openSequence(message.id as string));
        }
        break;

      case 'reanalyze':
        await this.deliver(() => this.host.refresh());
        break;

      case 'reveal':
        await WorkflowPanel.reveal(message.file, message.line);
        break;

      default:
        break;
    }
  }

  /** A host failure becomes a message the page can show, never a silent blank panel. */
  private async deliver(build: () => Promise<unknown>): Promise<void> {
    try {
      const message = await build();
      if (message !== undefined) {
        await this.panel.webview.postMessage(message);
      }
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      await this.panel.webview.postMessage({ type: 'error', message: text });
      void vscode.window.showErrorMessage(`Logic Workflows failed: ${text}`);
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
