import * as path from 'node:path';
import * as vscode from 'vscode';
import type { AnalyzeInput } from './graph/analyze';
import { analyzeWorkspace } from './graph/analyze';
import { compileConventions, type CompiledConventions } from './graph/conventions';
import { collectProjectFiles } from './graph/inspect';
import { applyExemptions } from './graph/exemptions';
import { FIXABLE_RULES, quickFixFor } from './graph/quickFix';
import type { CSharpFile } from './graph/csharp/parser';
import type { GraphModel, ProfileEvidence } from './graph/model';
import type { XamlFile } from './graph/xaml/parser';
import { parseXamlFile } from './graph/xaml/parser';
import { buildWorkflowIndex, openSequence, type WorkflowIndexInput } from './workflow/index';
import { filterByKinds, STEP_KINDS, type StepKind } from './workflow/decisions';
import {
  buildRepoRisksReport,
  buildWorkflowReport,
  WORKFLOW_FORMAT_EXTENSION,
  WORKFLOW_FORMAT_LABEL,
  type WorkflowExport,
} from './workflow/export';
import type { WorkflowIndex, WorkflowTree } from './workflow/model';
import { scanRepoRisks, type RepoRiskScan, type RepoRiskSource } from './workflow/repoRisks';
import { buildTree } from './workflow/tree';
import { WorkflowPanel } from './webview/workflowPanel';
import {
  PROFILE_FILE_NAME,
  formatProfile,
  mergeProfile,
  parseProfile,
  profileWarningText,
  recordsNothing,
  type Exemption,
  type ProfileProblem,
  type RepositoryProfile,
} from './graph/profile';
import { buildRefreshPrompt, buildSetupPrompt, nothingToProfile } from './graph/profilePrompt';
import { planProfileResources, PROFILE_REFERENCES, type ProfileReferences, type ResourcePlan } from './graph/profileResources';
import {
  AI_INSTRUCTIONS_PATH,
  AI_VALIDATE_SCRIPT_PATH,
  AI_VALIDATE_SKILL_PATH,
  applyFolderCase,
  detectFolderCase,
  planAiResources,
  toWorkspacePath,
  type FolderCase,
} from './ai/resources';
import { registerAiTools } from './ai/tools';
import {
  ANALYSIS_FILE_CAP,
  assessCompatibility,
  buildUpdateRequest,
  compatibilityNote,
  compatibilityWarningText,
  slugFor,
} from './graph/compatibility';
import { gatherStructure, writeUpdateRequest } from './structure';
import { MenuViewProvider } from './menu/menuView';
import { candidatesForFile, candidatesForPosition, type Candidate } from './symbols/resolve';
import { DebugPanel } from './webview/debugPanel';
import { GraphPanel, isSyncEnabled, type ModelLoader } from './webview/panel';
/**
 * The number of files `findFiles` will return before it stops.
 *
 * It is the same constant the compatibility verdict counts against, so a repository the walk calls too
 * large is one this analysis would also have truncated.
 */


/** Workspaces already warned about multi-root scope, so the notice appears once per session. */
const multiRootWarned = new Set<string>();

/** The shape of the built-in Git extension's API that this file reads, and nothing more. */
interface GitChangeSets {
  repositories: { state: { workingTreeChanges: { uri: vscode.Uri }[]; indexChanges: { uri: vscode.Uri }[] } }[];
}

/**
 * The workspace-relative paths Git reports as modified, staged or unstaged (FR-054).
 *
 * Reached through the editor's own extension registry, so no dependency is added. Every way this can
 * fail is the same answer: no changed files, no badges, no error (FR-056).
 */
async function changedInGit(): Promise<string[]> {
  try {
    const git = vscode.extensions.getExtension<{ getAPI(version: number): GitChangeSets }>('vscode.git');
    const api = git?.exports;
    if (!api) {
      return [];
    }
    const paths = new Set<string>();
    for (const repository of api.getAPI(1).repositories ?? []) {
      for (const change of [...repository.state.workingTreeChanges, ...repository.state.indexChanges]) {
        paths.add(vscode.workspace.asRelativePath(change.uri, false).split(path.sep).join('/'));
      }
    }
    return [...paths];
  } catch {
    return [];
  }
}

function toInputs(uris: vscode.Uri[]): Promise<AnalyzeInput[]> {
  return Promise.all(uris.map(async (uri) => {
    const bytes = await vscode.workspace.fs.readFile(uri);
    return {
      path: vscode.workspace.asRelativePath(uri, false).split(path.sep).join('/'),
      text: Buffer.from(bytes).toString('utf8'),
    };
  }));
}

async function collectSources(
  folder: vscode.WorkspaceFolder,
  conventions: CompiledConventions,
): Promise<{ csharp: AnalyzeInput[]; xaml: AnalyzeInput[]; warning?: string }> {
  const folders = vscode.workspace.workspaceFolders ?? [];

  // Paths are made relative to the analysed folder, so files from any other root would collide with
  // them and could not be opened again. One folder is analysed; the reader is told which.
  if (folders.length > 1 && !multiRootWarned.has(folder.uri.fsPath)) {
    multiRootWarned.add(folder.uri.fsPath);
    void vscode.window.showWarningMessage(
      `This workspace has ${folders.length} folders. The dependency graph analyses the first (${folder.name}) only;`
      + ' open a single folder to analyse another.',
      'Show graph',
    );
  }

  const configuration = vscode.workspace.getConfiguration('csharpXamlGraph');
  // A pattern the person configured wins over the profile's file selection, because that setting is
  // the escape hatch when a profile is wrong. Each list is decided on its own.
  const include = explicitlyConfigured(configuration, 'include')
    ? configuration.get<string[]>('include', conventions.include)
    : conventions.include;
  const exclude = explicitlyConfigured(configuration, 'exclude')
    ? configuration.get<string[]>('exclude', conventions.exclude)
    : conventions.exclude;

  const includePattern = include.length === 1 ? include[0] : `{${include.join(',')}}`;
  const excludePattern = exclude.length === 0
    ? undefined
    : (exclude.length === 1 ? exclude[0] : `{${exclude.join(',')}}`);

  const uris = await vscode.workspace.findFiles(
    new vscode.RelativePattern(folder, includePattern),
    excludePattern,
    ANALYSIS_FILE_CAP,
  );

  // A full result set means the remainder was dropped silently, which reads as a missing type later.
  if (uris.length >= ANALYSIS_FILE_CAP) {
    void vscode.window.showWarningMessage(
      `The analysis stopped at ${ANALYSIS_FILE_CAP} files; the rest were not read. Narrow csharpXamlGraph.include or add`
      + ' patterns to csharpXamlGraph.exclude.',
    );
  }

  const csharpUris = uris.filter((uri) => uri.path.toLowerCase().endsWith('.cs'));
  const xamlUris = uris.filter((uri) => uri.path.toLowerCase().endsWith('.xaml'));

  // An empty canvas with no explanation reads as a broken tool rather than as a selection that
  // matched nothing, so the reader is told which patterns produced nothing.
  const warning = uris.length === 0
    ? `No file matched ${include.length > 0 ? include.join(', ') : 'the include list'}. Nothing was analysed;`
      + ' check the patterns in csharpXamlGraph.include and in the profile.'
    : undefined;

  return {
    csharp: await toInputs(csharpUris),
    xaml: await toInputs(xamlUris),
    warning,
  };
}

/**
 * True when the person set this value, rather than it being the contributed default.
 *
 * The profile's file selection has to lose to a setting the reader wrote, and only to that: reading
 * the effective value cannot tell the two apart, so the levels are inspected instead.
 */
function explicitlyConfigured(
  configuration: vscode.WorkspaceConfiguration,
  key: string,
): boolean {
  const inspected = configuration.inspect<unknown>(key);
  if (!inspected) {
    return false;
  }
  return inspected.globalValue !== undefined
    || inspected.workspaceValue !== undefined
    || inspected.workspaceFolderValue !== undefined;
}

/**
 * Reads the profile beside the analysed folder.
 *
 * A folder with no profile is the normal case, not a failure, so a missing file produces no problem
 * at all. A file that exists but cannot be used produces a problem per thing that could not be read,
 * and the analysis carries on with the built-in conventions for whatever was lost.
 */
async function loadProfile(
  folder: vscode.WorkspaceFolder,
): Promise<{ profile?: RepositoryProfile; problems: ProfileProblem[] }> {
  const uri = vscode.Uri.joinPath(folder.uri, PROFILE_FILE_NAME);
  let text: string;
  try {
    const bytes = await vscode.workspace.fs.readFile(uri);
    text = Buffer.from(bytes).toString('utf8');
  } catch {
    return { problems: [] };
  }
  return parseProfile(text);
}

/** How one profile problem reads in the model's warning list: the file, the path in it, and why. */
const profileWarning = profileWarningText;

/**
 * The workbench command that fills the chat input with a prepared question.
 *
 * It is an internal command rather than a published API, so every call site checks that this host
 * has it before using it; when it is absent the prompt goes to the clipboard instead.
 */
const CHAT_OPEN = 'workbench.action.chat.open';

/**
 * Opens VS Code's chat with the prompt in the input box, unsent.
 *
 * `isPartialQuery` fills the box without submitting, so nothing leaves the machine until the
 * developer presses Enter — the extension never calls a model itself.
 */
async function openChat(prompt: string): Promise<boolean> {
  const available = await vscode.commands.getCommands(true);
  if (!available.includes(CHAT_OPEN)) {
    return false;
  }
  try {
    await vscode.commands.executeCommand(CHAT_OPEN, { query: prompt, isPartialQuery: true });
    return true;
  } catch {
    return false;
  }
}

/** The path taken when this host has no chat: the prompt is put where it can still be used. */
async function offerPromptByClipboard(prompt: string): Promise<void> {
  await vscode.env.clipboard.writeText(prompt);
  void vscode.window.showInformationMessage(
    'Copilot Chat is not available here. The prompt is on your clipboard; paste it into any assistant,'
    + ' then run Import Profile Reply from the C#/XAML Graph panel.',
  );
}

/**
 * Writes the reference files the profile prompts link to, before a prompt is built.
 *
 * The prompt names those paths instead of repeating the profile format, so a folder that cannot
 * receive them is said out loud rather than turned into a prompt that points at nothing.
 */
async function ensureProfileResources(folder: vscode.WorkspaceFolder): Promise<void> {
  const uriOf = (path: string): vscode.Uri => vscode.Uri.joinPath(folder.uri, ...path.split('/'));

  const read = async (path: string): Promise<string | undefined> => {
    try {
      const bytes = await vscode.workspace.fs.readFile(uriOf(path));
      return Buffer.from(bytes).toString('utf8');
    } catch {
      return undefined;
    }
  };

  let plan: ResourcePlan;
  try {
    plan = await planProfileResources(read);
    for (const file of plan.writes) {
      const segments = file.path.split('/');
      const directory = segments.slice(0, -1).join('/');
      if (directory) {
        await vscode.workspace.fs.createDirectory(uriOf(directory));
      }
      await vscode.workspace.fs.writeFile(uriOf(file.path), Buffer.from(file.content, 'utf8'));
    }
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    void vscode.window.showWarningMessage(
      `The profile reference files could not be written (${text}). The profile prompt links to them,`
      + ' so the assistant may ask you for the format instead.',
    );
  }
}

/**
 * Writes a workflow report the reader asked for.
 *
 * The page chose the report and format; this only asks where the bytes should land, exactly as the
 * graph's export does, so a sequence export and a graph export behave the same way.
 */
async function saveWorkflowReport(file: WorkflowExport): Promise<void> {
  if (!file.content) {
    void vscode.window.showWarningMessage('Nothing to export yet.');
    return;
  }

  const label = WORKFLOW_FORMAT_LABEL[file.format];
  const folder = vscode.workspace.workspaceFolders?.[0];
  const target = await vscode.window.showSaveDialog({
    filters: { [label]: [WORKFLOW_FORMAT_EXTENSION[file.format]] },
    saveLabel: `Export ${label}`,
    defaultUri: vscode.Uri.joinPath(folder?.uri ?? vscode.Uri.file(process.cwd()), file.fileName),
  });

  if (!target) {
    return;
  }

  await vscode.workspace.fs.writeFile(target, Buffer.from(file.content, 'utf8'));
  void vscode.window.showInformationMessage(
    `${file.title} exported to ${target.fsPath} (${file.summary})`,
  );
}

/** True when a name the page sent is one of the workflows step kinds. */
function isStepKind(value: string): value is StepKind {
  return (STEP_KINDS as readonly string[]).includes(value);
}

/** The first fenced block of a reply, or the whole reply when it carries none. */function replyText(reply: string): string {
  const fenced = /```(?:json)?\s*\r?\n([\s\S]*?)```/i.exec(reply);
  return fenced ? fenced[1] : reply;
}

/** Why a reply was refused, in the words of the problems that caused it. */
function refusal(problems: ProfileProblem[], profile: RepositoryProfile): string {
  const first = problems.find((problem) => problem.severity === 'error') ?? problems[0];
  if (first) {
    return profileWarningText(first);
  }
  return profile.layers || profile.links || profile.findings || profile.files
    ? `${PROFILE_FILE_NAME} could not be read from the clipboard.`
    : `${PROFILE_FILE_NAME} would record nothing: the reply names no layer rule, link, findings rule`
      + ' or file selection.';
}

type ProgressReport = (phase: string, completed: number, total: number) => void;

/** The parsed facts the workflow index is built from, gathered during the one analysis pass. */
interface WorkflowSources {
  files: string[];
  /** The C# text as it was read, so the repository-wide risk scan needs no second read. */
  csharp: RepoRiskSource[];
  xaml: XamlFile[];
  /** The type names the profile (or the built-in conventions) say start the application. */
  entryTypes: string[];
}

async function buildModel(
  context: vscode.ExtensionContext,
  onProgress?: ProgressReport,
  onCSharpParsed?: (file: CSharpFile) => void,
): Promise<{ model: GraphModel; sources: WorkflowSources }> {
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) {
    throw new Error('Open the workspace folder that contains the C# and XAML you want to analyse.');
  }

  const configuration = vscode.workspace.getConfiguration('csharpXamlGraph');
  onProgress?.('Reading the profile', 0, 0);
  const { profile, problems } = await loadProfile(folder);
  const conventions = compileConventions(profile);
  onProgress?.('Reading the files', 0, 0);
  const { csharp, xaml, warning } = await collectSources(folder, conventions);
  onProgress?.(`Read ${csharp.length + xaml.length} files`, 0, csharp.length + xaml.length);

  const model = await analyzeWorkspace({
    workspaceRoot: folder.uri.fsPath,
    csharp,
    xaml,
    grammarWasmPath: path.join(context.extensionUri.fsPath, 'media', 'tree-sitter-c_sharp.wasm'),
    includeExternalTypes: configuration.get<boolean>('includeExternalTypes', true),
    maxNodes: configuration.get<number>('maxNodes', 4000),
    progress: onProgress,
    conventions,
    projectFiles: collectProjectFiles(folder.uri.fsPath),
    onCSharpParsed,
  });

  // A profile problem costs a warning, never the graph: what could be read has already been applied,
  // and each problem names the part of the file that could not be.
  model.warnings.push(...problems.map(profileWarningText));
  if (warning) {
    model.warnings.push(warning);
  }
  return {
    model,
    sources: {
      files: [...csharp.map((input) => input.path), ...xaml.map((input) => input.path)],
      csharp: csharp.map((input) => ({ path: input.path, text: input.text })),
      xaml: xaml.map((input) => parseXamlFile(input.path, input.text)),
      // The workflow pass shares the graph's reading of what starts the application, so a profile
      // that names an entry type places that type's constructor in both views.
      entryTypes: [...conventions.entryPoints],
    },
  };
}

/** Shows the picker when a right-click could mean more than one graph, then opens the panel. */
async function showChosen(
  context: vscode.ExtensionContext,
  loader: ModelLoader,
  candidates: Candidate[],
  emptyMessage: string,
): Promise<void> {
  if (candidates.length === 0) {
    void vscode.window.showWarningMessage(emptyMessage);
    return;
  }

  let chosen = candidates[0];
  if (candidates.length > 1) {
    const picked = await vscode.window.showQuickPick(
      candidates.map((candidate) => ({
        label: candidate.label,
        description: candidate.description,
        detail: candidate.detail,
        candidate,
      })),
      {
        title: 'Show dependency graph',
        placeHolder: 'Which dependency graph do you want to show?',
        matchOnDescription: true,
        matchOnDetail: true,
      },
    );
    if (!picked) {
      return;
    }
    chosen = picked.candidate;
  }

  const panel = GraphPanel.show(context, loader);
  await panel.focus(chosen.request);
}

export function activate(context: vscode.ExtensionContext): void {
  /** The folder names this checkout already uses, so `Skills` is never given a second `skills`. */
  const folderCaseOf = async (current: vscode.WorkspaceFolder): Promise<FolderCase> => {
    try {
      const entries = await vscode.workspace.fs.readDirectory(vscode.Uri.joinPath(current.uri, '.github'));
      return detectFolderCase(entries.filter(([, kind]) => kind === vscode.FileType.Directory).map(([name]) => name));
    } catch {
      return detectFolderCase([]);
    }
  };

  /** The profile reference paths, spelled the way this checkout spells its folders. */
  const referencesOf = (casing: FolderCase): ProfileReferences => ({
    instructions: toWorkspacePath(PROFILE_REFERENCES.instructions, casing),
    replyShape: toWorkspacePath(PROFILE_REFERENCES.replyShape, casing),
    skill: toWorkspacePath(PROFILE_REFERENCES.skill, casing),
  });

  let cached: GraphModel | undefined;
  let cachedAt: number | undefined;
  let invalidated = false;
  let workflowInput: WorkflowIndexInput | undefined;
  let workflowIndex: WorkflowIndex | undefined;
  // The C# text as read, so the repository-wide risk scan needs no second read.
  let workflowCsharp: RepoRiskSource[] = [];
  // The repository-wide risk scan, built once per analysis and rebuilt with the index.
  let repoRiskScan: RepoRiskScan | undefined;
  // Read once per analysis, not once per sequence: project files are not part of any sequence.
  let workflowProjectText = '';
  // The profile's documented exceptions, kept for the workflow index and the repository-wide scan.
  let profileExemptions: Exemption[] | undefined;
  const registeredCommands: string[] = [];

  /**
   * Analyses the workspace behind a real progress bar.
   *
   * A notification with `increment` gives the reader a bar they can see even when the panel is behind
   * another editor. Every report also goes to the open graph panel, so the canvas shows the same
   * number instead of a static "analysing…".
   */
  const analyse = () => vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: 'C#/XAML dependency graph',
      cancellable: false,
    },
    async (progress) => {
      let lastPercent = -1;
      const onProgress: ProgressReport = (phase, completed, total) => {
        const percent = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0;
        const message = total > 0 ? `${phase} (${percent}%)` : phase;

        // Only move the bar forward; a phase change resets `completed`, and a bar that jumps backwards
        // reads as a restart.
        if (percent > lastPercent && total > 0) {
          progress.report({ message, increment: percent - Math.max(0, lastPercent) });
          lastPercent = percent;
        } else {
          progress.report({ message });
        }

        GraphPanel.instance()?.showProgress(message, percent, total > 0);
      };

      const parsed: CSharpFile[] = [];
      const { model, sources } = await buildModel(context, onProgress, (file) => parsed.push(file));
      // Applied on every analysis, so a reason from the compatibility gate survives a re-analyse.
      applyNotes(model);
      // Then the documented exceptions, so a suppressed result is still reported with its reason (FR-076).
      const folder = vscode.workspace.workspaceFolders?.[0];
      profileExemptions = undefined;
      if (folder) {
        const loaded = await loadProfile(folder);
        profileExemptions = loaded.profile?.findings?.exemptions;
        const applied = applyExemptions(
          model.findings,
          profileExemptions,
          model.conventionViolations ?? [],
        );
        model.findings = applied.findings;
        model.conventionViolations = applied.violations;
        for (const exemption of applied.unused) {
          model.warnings.push(
            `A documented exception for ${exemption.rule} in ${exemption.file} matches no current result.`,
          );
        }
      }
      workflowInput = {
        files: sources.files,
        parsed,
        xaml: sources.xaml,
        entryTypes: sources.entryTypes,
        exemptions: profileExemptions,
      };
      workflowIndex = undefined;
      workflowCsharp = sources.csharp;
      repoRiskScan = undefined;
      workflowProjectText = collectProjectFiles(vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '')
        .map((file) => file.text)
        .join('\n');
      return model;
    },
  );

  const loader: ModelLoader = async (force) => {
    if (force || !cached) {
      cached = await analyse();
      cachedAt = Date.now();
      invalidated = false;
      void offerProfileOnce();
      const panel = GraphPanel.instance();
      if (panel) {
        void changedInGit().then((paths) => panel.pushChanges(paths));
        const folder = vscode.workspace.workspaceFolders?.[0];
        const profile = folder?.uri ? await loadProfile(folder) : undefined;
        void panel.pushProfileState(Boolean(profile?.profile));
      }
    }
    return cached;
  };

  // A change to what is read invalidates the analysed model; a presentational change such as the
  // unpacked layout only needs to reach the open panel.
  const ANALYSIS_KEYS = ['include', 'exclude', 'includeExternalTypes', 'maxNodes'];
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (!event.affectsConfiguration('csharpXamlGraph')) {
        return;
      }
      if (ANALYSIS_KEYS.some((key) => event.affectsConfiguration(`csharpXamlGraph.${key}`))) {
        cached = undefined;
        cachedAt = undefined;
        workflowInput = undefined;
        workflowIndex = undefined;
        repoRiskScan = undefined;
        invalidated = true;
      }
      void GraphPanel.instance()?.pushSettings();
    }),
  );

  const register = (command: string, handler: (...args: never[]) => unknown): void => {
    registeredCommands.push(command);
    context.subscriptions.push(
      vscode.commands.registerCommand(command, handler as (...args: unknown[]) => unknown),
    );
  };

  // Held so the profile watcher can flip the panel's Set up / Update button when the file appears,
  // changes or is deleted outside this window.
  const menuProvider = new MenuViewProvider(context);  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      MenuViewProvider.viewId,
      menuProvider,
    ),
  );

  // Quick fixes for the four violations that have one deterministic correction (FR-045 to FR-047).
  // The fix is built from the violation the reader was shown, so it edits the line that was reported.
  context.subscriptions.push(
    vscode.languages.registerCodeActionsProvider(
      [{ language: 'csharp' }, { language: 'xml', pattern: '**/*.xaml' }],
      {
        provideCodeActions(document, range): vscode.CodeAction[] {
          const file = vscode.workspace.asRelativePath(document.uri, false).split(path.sep).join('/');
          const line = range.start.line + 1;
          const text = document.getText();
          const rows = text.split(/\r?\n/);
          const actions: vscode.CodeAction[] = [];

          for (const violation of cached?.conventionViolations ?? []) {
            if (violation.file !== file || violation.line !== line) {
              continue;
            }
            if (!(FIXABLE_RULES as readonly string[]).includes(violation.rule)) {
              continue;
            }
            const fix = quickFixFor(violation, text);
            if (!fix) {
              continue;
            }

            const edit = new vscode.WorkspaceEdit();
            let applied = false;
            for (const item of fix.edits) {
              const source = rows[item.line - 1] ?? '';
              // A word boundary, not a substring: `private int i;` must not become `pr_ivate`.
              const at = source.search(new RegExp(`\\b${item.from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`));
              if (at < 0) {
                continue;
              }
              edit.replace(
                document.uri,
                new vscode.Range(item.line - 1, at, item.line - 1, at + item.from.length),
                item.to,
              );
              applied = true;
            }
            if (!applied) {
              continue;
            }

            const action = new vscode.CodeAction(fix.title, vscode.CodeActionKind.QuickFix);
            action.edit = edit;
            actions.push(action);
          }

          return actions;
        },
      },
      { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] },
    ),
  );

  // Cursor syncing: only while the reader has it on, and only for a file in the workspace, so a
  // hidden panel or an unrelated editor changes nothing (FR-039, FR-041).
  context.subscriptions.push(
    vscode.window.onDidChangeTextEditorSelection((event) => {
      if (!isSyncEnabled()) {
        return;
      }
      const editor = event.textEditor as vscode.TextEditor | undefined;
      if (!editor || editor.document.uri.scheme !== 'file') {
        return;
      }
      const file = vscode.workspace.asRelativePath(editor.document.uri, false).split(path.sep).join('/');
      const line = (event.selections?.[0]?.active.line ?? 0) + 1;
      void GraphPanel.instance()?.pushFocus(file, line);
      // The workflow panel follows the same cursor, so a step declared there is focused too (FR-040).
      void WorkflowPanel.instance()?.post({ type: 'focusStep', focusStep: { file, line } });
    }),
  );

  register('csharpXamlGraph.show', async () => {
    const panel = GraphPanel.show(context, loader);
    // Show reuses the cached model when there is one; Refresh is the command that forces a re-read.
    await panel.refresh();
  });

  register('csharpXamlGraph.refresh', async () => {
    const panel = GraphPanel.show(context, loader);
    await panel.refresh(true);
  });

  /** The workflow index, built once beside the graph model and rebuilt when the analysis changes. */
  const workflowModel = async (): Promise<WorkflowIndex> => {
    if (!workflowIndex) {
      if (!workflowInput) {
        await loader(false);
      }
      workflowIndex = buildWorkflowIndex(workflowInput!);
    }
    return workflowIndex;
  };

  /**
   * The repository-wide risk scan, built once per analysis.
   *
   * It answers what the rules find anywhere in the checkout, so it reads every C# file the analysis
   * read rather than the files one sequence's walk touched.
   */
  const repoRisks = async (): Promise<RepoRiskScan> => {
    if (!repoRiskScan) {
      if (!workflowInput) {
        await loader(false);
      }
      repoRiskScan = scanRepoRisks(workflowCsharp, workflowProjectText, profileExemptions);
    }
    return repoRiskScan;
  };

  /** Reads one workspace-relative file as utf8, for the on-demand sequence reader. */
  const readWorkflowFile = async (file: string): Promise<string> => {
    const current = vscode.workspace.workspaceFolders?.[0];
    if (!current) {
      throw new Error('Open the workspace folder that contains the C# and XAML you want to analyse.');
    }
    const uri = vscode.Uri.joinPath(current.uri, ...file.split('/'));
    const bytes = await vscode.workspace.fs.readFile(uri);
    return Buffer.from(bytes).toString('utf8');
  };

  register('csharpXamlGraph.showWorkflows', async () => {
    const current = vscode.workspace.workspaceFolders?.[0];
    if (!current) {
      void vscode.window.showWarningMessage('Open the workspace folder that contains the C# and XAML you want to analyse.');
      return;
    }

    const state = async (): Promise<{ type: 'state'; tree: WorkflowTree; folder: string; builtAt: number }> => {
      const index = await workflowModel();
      return {
        type: 'state',
        tree: buildTree(index.entryPoints, index.files),
        folder: current.name,
        builtAt: index.analysisAt,
      };
    };

    WorkflowPanel.show(context, {
      state,
      openSequence: async (id: string) => {        const index = await workflowModel();
        const sequence = await openSequence(index, id, readWorkflowFile, workflowProjectText);
        // The layer a declaring type belongs to comes from the analysed graph, so the page can group
        // its lanes by layer without deciding it itself (FR-009).
        const layers: Record<string, string> = {};
        for (const node of cached?.nodes ?? []) {
          layers[node.fullName] = node.layer;
        }
        return { type: 'sequence', sequence, layers };
      },
      refresh: async () => {
        await loader(true);
        return state();
      },
      repoRisks: async () => ({ type: 'repoRisks', ...await repoRisks() }),
      exportReport: async (choice) => {
        // A repository-wide report names no sequence: it lists every spot the rules found, so it is
        // built from the scan rather than from one walk.
        if (choice.scope === 'repo') {
          await saveWorkflowReport(buildRepoRisksReport(choice.format, await repoRisks()));
          return;
        }
        const index = await workflowModel();
        // The page names the sequence and the kinds it was showing, so the file is the projection on
        // screen rather than the whole sequence the reader had filtered out of.
        const drawn = await openSequence(index, choice.id as string, readWorkflowFile, workflowProjectText);
        const chosen = new Set(choice.kinds.filter(isStepKind));
        const shown = chosen.size > 0 ? filterByKinds(drawn, chosen) : drawn;
        await saveWorkflowReport(buildWorkflowReport(choice.report, choice.format, shown));
      },
    });
  });

  register('csharpXamlGraph.debug', async () => {
    DebugPanel.show(context, {
      getModel: () => cached,
      getModelAge: () => (cachedAt === undefined ? undefined : Date.now() - cachedAt),
      isCacheInvalidated: () => invalidated,
      registeredCommands: [...registeredCommands, 'csharpXamlGraph.debug'],
      getGraphPanel: () => GraphPanel.instance(),
      reanalyze: async () => {
        await loader(true);
      },
    });
  });

  register('csharpXamlGraph.showForSelection', async () => {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      void vscode.window.showWarningMessage('Open a C# or XAML file, then right-click the type you want to see.');
      return;
    }

    const model = await loader(false);
    const position = editor.selection.isEmpty ? editor.selection.active : editor.selection.start;
    const candidates = await candidatesForPosition(editor.document, position, model);
    await showChosen(
      context,
      loader,
      candidates,
      'Nothing on that line maps to a type in the analysed workspace.',
    );
  });

  register('csharpXamlGraph.showForFile', async (uri?: unknown) => {
    const target = uri instanceof vscode.Uri ? uri : vscode.window.activeTextEditor?.document.uri;
    if (!target) {
      void vscode.window.showWarningMessage('Select a C# or XAML file first.');
      return;
    }

    const model = await loader(false);
    await showChosen(
      context,
      loader,
      candidatesForFile(target, model),
      'That file declares nothing the analysis can place on the graph.',
    );
  });

  register('csharpXamlGraph.export', async () => {
    const panel = GraphPanel.show(context, loader);
    await panel.refresh();
    await panel.requestExport();
  });

  register('csharpXamlGraph.openSettings', async () => {
    await vscode.commands.executeCommand('workbench.action.openSettings', '@ext:mtm-local.csharp-xaml-graph');
  });

  register('csharpXamlGraph.openMenu', async () => {
    await vscode.commands.executeCommand('workbench.view.extension.csharpXamlGraphPanel');
  });

  /* ---------------------------------------------------------------- the profile */

  const folder = () => vscode.workspace.workspaceFolders?.[0];

  /**
   * The evidence a prompt quotes.
   *
   * The analysis attaches it to the model. A model built by an older cached run has none, and then
   * the prompts still work: they ask the same questions and quote only the file counts.
   */
  const evidenceOf = (model: GraphModel): ProfileEvidence => model.profileEvidence ?? {
    nameSuffixes: [], namePrefixes: [], namespaceSegments: [], calls: [], baseTypes: [],
    methodAttributes: [], fieldAttributes: [], xamlRootTags: [],
    csharpFiles: model.stats.csharpFiles,
    xamlFiles: model.stats.xamlFiles,
  };

  /**
   * The compatibility note each folder's verdict produced, kept for the session.
   *
   * It lives here rather than on one model because a re-analyse builds a new model: the reason has to
   * survive the dialog, the dismissal, and the next analysis, or FR-028 is met only until the reader
   * presses Re-analyse.
   */
  const sessionNotes = new Map<string, string[]>();

  /** Folders the offer has been put to, so it is asked once per folder per session. */
  const askedRequests = new Set<string>();

  /** Replaces the compatibility notes on a model with what this session recorded for the folder. */
  const applyNotes = (model: GraphModel): void => {
    const current = folder();
    const notes = current ? sessionNotes.get(current.uri.fsPath) ?? [] : [];
    model.warnings = model.warnings
      .filter((warning) => compatibilityNote(warning) === undefined)
      .concat(notes);
  };

  /**
   * Issues the verdict before any convention is gathered, and returns whether profile work may go on.
   *
   * `compatible` proceeds exactly as it did before this gate existed. `unknown` proceeds too, with one
   * note saying the structure could not be checked. `incompatible` names each structure it cannot
   * handle and asks one question, and nothing is written until that question is answered.
   */
  const gate = async (current: vscode.WorkspaceFolder): Promise<boolean> => {
    const verdict = assessCompatibility(
      gatherStructure(current.uri.fsPath),
      ANALYSIS_FILE_CAP,
      slugFor(current.name),
    );
    sessionNotes.set(
      current.uri.fsPath,
      verdict.verdict === 'compatible' ? [] : verdict.reasons.map(compatibilityWarningText),
    );

    if (verdict.verdict !== 'incompatible') {
      if (verdict.verdict === 'unknown') {
        applyNotes(await loader(false));
      }
      return true;
    }

    // The reason is on the model before the question is asked, so it outlives the dialog that goes on
    // to ask it.
    applyNotes(await loader(false));
    void GraphPanel.instance()?.refresh();

    if (askedRequests.has(current.uri.fsPath)) {
      return false;
    }
    askedRequests.add(current.uri.fsPath);

    const choice = await vscode.window.showWarningMessage(
      [
        `${current.name} cannot be analysed by this extension.`,
        ...verdict.reasons.map((reason) => reason.message),
      ].join('\n'),
      'Start a new specification',
      'Not now',
    );
    // A dismissed notification is an answer, and the answer is no: nothing is written.
    if (choice !== 'Start a new specification') {
      return false;
    }

    const request = buildUpdateRequest(verdict);
    const written = writeUpdateRequest(
      context.extensionUri.fsPath,
      slugFor(current.name),
      request,
    );
    if (written.ok) {
      void vscode.window.showInformationMessage(
        `The request for ${current.name} is in ${written.path}. Run it with /speckit-companion-specify.`,
      );
    } else {
      // The extension folder can be read-only, and a request that vanishes because of that is worse
      // than one on the clipboard: the path is named either way.
      await vscode.env.clipboard.writeText(request);
      void vscode.window.showInformationMessage(
        `${written.path} could not be written (${written.error}). The request is on your clipboard; paste it`
        + ' into that file, then run it with /speckit-companion-specify.',
      );
    }
    return false;
  };

  const openSetupChat = async (): Promise<void> => {
    const current = folder();
    if (!current) {
      void vscode.window.showWarningMessage('Open the workspace folder that contains the C# and XAML you want to profile.');
      return;
    }
    if (!await gate(current)) {
      return;
    }
    const model = await loader(false);
    const evidence = evidenceOf(model);
    if (evidence.csharpFiles + evidence.xamlFiles === 0) {
      void vscode.window.showInformationMessage(nothingToProfile(current.name));
      return;
    }
    const prompt = buildSetupPrompt(evidence, current.name, referencesOf(await folderCaseOf(current)));
    await ensureProfileResources(current);
    if (!await openChat(prompt)) {
      await offerPromptByClipboard(prompt);
    }
  };

  register('csharpXamlGraph.profile.initialize', openSetupChat);

  /**
   * Offers to create the profile once per session, without blocking the analysis.
   *
   * A repository with no profile is analysed by the built-in conventions, which is often exactly
   * right; the offer is there for the repository that has never had the chance. Dismissing it is an
   * answer, so it is not asked again until the window is reloaded.
   */
  let offeredProfile = false;
  const offerProfileOnce = async (): Promise<void> => {
    if (offeredProfile) {
      return;
    }
    offeredProfile = true;
    const current = folder();
    if (!current) {
      return;
    }
    if ((await loadProfile(current)).profile) {
      return;
    }
    const choice = await vscode.window.showInformationMessage(
      `${current.name} has no conventions profile yet, so the graph is reading it by the built-in`
      + ' conventions. You can record what this repository actually does and commit the file with the code.',
      'Set up profile',
      'Not now',
    );
    if (choice === 'Set up profile') {
      await openSetupChat();
    }
  };

  /**
   * Watches the profile so a change made outside the import command is picked up in this session.
   *
   * A hand-edited or freshly pulled profile would otherwise be ignored until the reader pressed
   * Re-analyse, which reads as the profile having no effect.
   */
  const profileWatcher = () => {
    const current = folder();
    if (!current) {
      return undefined;
    }
    const watcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(current, PROFILE_FILE_NAME),
    );
    // A profile can appear (a checkout, a pull, a teammate's copy) or disappear as well as change,
    // and both leave the cached model describing a file that is no longer what is on disk.
    const invalidate = (): void => {
      cached = undefined;
      cachedAt = undefined;
      workflowInput = undefined;
      workflowIndex = undefined;
      repoRiskScan = undefined;
      invalidated = true;
      void GraphPanel.instance()?.refresh(true);
      // The command panel offers Update only once a profile exists, so it has to hear about this.
      void menuProvider.postProfileState();
    };
    watcher.onDidChange(invalidate);
    watcher.onDidCreate(invalidate);
    watcher.onDidDelete(invalidate);
    return watcher;
  };
  const watcher = profileWatcher();
  if (watcher) {
    context.subscriptions.push(watcher);
  }

  register('csharpXamlGraph.profile.import', async () => {
    const current = folder();
    if (!current) {
      void vscode.window.showWarningMessage('Open the workspace folder whose profile you want to import into.');
      return;
    }

    const parsed = parseProfile(replyText(await vscode.env.clipboard.readText()));
    if (!parsed.profile) {
      // Nothing is written: a half-understood reply is worse than none, because the file is committed.
      void vscode.window.showWarningMessage(
        `Nothing was written: ${refusal(parsed.problems, { version: 1 })}`,
      );
      return;
    }

    // A reply can parse and still record nothing — a section whose contents were all unusable, or a
    // reply with only a version. Writing that would leave a file that looks authoritative and says
    // nothing, so it is refused with the part that could not be read named. The judgement is made on
    // the merged profile, because a reply that adds nothing to a file that already says something is
    // a harmless no-op rather than an empty file.
    const existing = await loadProfile(current);
    const merged = mergeProfile(existing.profile ?? { version: 1 }, parsed.profile);
    if (recordsNothing(merged)) {
      void vscode.window.showWarningMessage(
        `Nothing was written: ${refusal(parsed.problems, parsed.profile)}`,
      );
      return;
    }

    const uri = vscode.Uri.joinPath(current.uri, PROFILE_FILE_NAME);
    await vscode.workspace.fs.writeFile(uri, Buffer.from(formatProfile(merged), 'utf8'));

    const document = await vscode.workspace.openTextDocument(uri);
    await vscode.window.showTextDocument(document, { preview: true });

    // The file just changed under the cache, so the graph reads it again in this session.
    cached = undefined;
    cachedAt = undefined;
    invalidated = true;
    workflowInput = undefined;
    workflowIndex = undefined;
    repoRiskScan = undefined;
    workflowProjectText = '';
    await GraphPanel.instance()?.refresh(true);

    // The message says what the merge could not carry over, so nothing is dropped without a word.
    const skipped = parsed.problems.filter((problem) => problem.severity === 'warning');
    const inherited = existing.problems.filter((problem) => problem.severity === 'warning');
    const notes = [
      skipped.length > 0
        ? `${skipped.length} part(s) of the reply were skipped, starting at ${skipped[0].path}.`
        : '',
      inherited.length > 0
        ? `The file already held ${inherited.length} part(s) that could not be read; they are not in`
          + ' the merged file.'
        : '',
    ].filter(Boolean).join(' ');

    void vscode.window.showInformationMessage(
      `${PROFILE_FILE_NAME} saved in ${current.name}. Review it, then commit it with the code.`
      + (notes ? ` ${notes}` : ''),
    );
  });

  register('csharpXamlGraph.profile.refresh', async () => {
    const current = folder();
    if (!current) {
      void vscode.window.showWarningMessage('Open the workspace folder whose profile you want to update.');
      return;
    }
    if (!await gate(current)) {
      return;
    }

    const existing = await loadProfile(current);
    // Nothing to update yet, so the refresh becomes the setup rather than asking about a file that
    // is not there.
    if (!existing.profile) {
      await openSetupChat();
      return;
    }

    const model = await loader(false);
    const prompt = buildRefreshPrompt(evidenceOf(model), existing.profile, current.name, referencesOf(await folderCaseOf(current)));
    await ensureProfileResources(current);
    if (!await openChat(prompt)) {
      await offerPromptByClipboard(prompt);
    }
  });

  const ensureAiResources = async (current: vscode.WorkspaceFolder): Promise<{ written: number; owned: number }> => {
    const casing = await folderCaseOf(current);
    const uriOf = (rel: string): vscode.Uri => vscode.Uri.joinPath(current.uri, ...toWorkspacePath(rel, casing).split('/'));
    const read = async (rel: string): Promise<string | undefined> => {
      try {
        const bytes = await vscode.workspace.fs.readFile(uriOf(rel));
        return Buffer.from(bytes).toString('utf8');
      } catch {
        return undefined;
      }
    };
    const plan = await planAiResources(read);
    // A repository that keeps portable conventions at user scope promoted this instruction there and
    // deleted its own copy; writing it back would create the second copy the convention forbids.
    const skipInstructions = !vscode.workspace
      .getConfiguration('csharpXamlGraph')
      .get<boolean>('aiInstallInstructions', true);

    for (const file of plan.writes) {
      if (skipInstructions && file.path === AI_INSTRUCTIONS_PATH) {
        continue;
      }
      const segments = file.path.split('/');
      const directory = segments.slice(0, -1).join('/');
      if (directory) {
        await vscode.workspace.fs.createDirectory(uriOf(directory));
      }
      await vscode.workspace.fs.writeFile(uriOf(file.path), Buffer.from(applyFolderCase(file.content, casing), 'utf8'));
    }

    const written = plan.writes.filter((file) => !(skipInstructions && file.path === AI_INSTRUCTIONS_PATH));
    return { written: written.length, owned: plan.owned.length };
  };

  registerAiTools(context, {
    getModel: async () => await loader(false),
    getWorkflowIndex: workflowModel,
    readWorkflowFile,
    getProjectText: () => workflowProjectText,
    getRepoRisks: repoRisks,
  });

  register('csharpXamlGraph.ai.installResources', async () => {
    const current = folder();
    if (!current) {
      void vscode.window.showWarningMessage('Open the workspace folder you want to install AI resources into.');
      return;
    }
    const aiResult = await ensureAiResources(current);
    await ensureProfileResources(current);
    void vscode.window.showInformationMessage(
      `All AI features installed in ${current.name} `
      + `(${aiResult.written} AI resource(s) written, ${aiResult.owned} custom file(s) preserved, plus profile AI references).`,
    );
  });

  register('csharpXamlGraph.ai.validateFindings', async () => {
    const current = folder();
    if (!current) {
      void vscode.window.showWarningMessage('Open the workspace folder whose findings you want to validate.');
      return;
    }
    await ensureAiResources(current);
    const prompt = [
      `Read ${AI_VALIDATE_SKILL_PATH} and run ${AI_VALIDATE_SCRIPT_PATH}.`,
      `Run the extension across all three features (Dependency, Conventions, and Workflow Logic) for ${current.name}`,
      'using csharpXamlGraph_auditSnapshot (or the headless CLI), verify the findings against the actual',
      'C#/XAML codebase, and write a report of any false findings to csharp-xaml-graph.false-findings.md.',
      'Do not investigate why the extension failed—only report where it failed, following the skill.',
    ].join(' ');
    if (!await openChat(prompt)) {
      await vscode.env.clipboard.writeText(prompt);
      void vscode.window.showInformationMessage(
        'Copilot Chat is not available here. The validation prompt is on your clipboard.',
      );
    }
  });
}

export function deactivate(): void {
  // Nothing to release: the panel and the panel view own their own disposal.
}
