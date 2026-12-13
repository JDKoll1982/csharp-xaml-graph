import {existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildValidationSnapshot,
  conventionsFromModel,
  queryConventionViolations,
  queryDependencyFindings,
  queryDependencySearch,
  querySummary,
  queryTypeNeighborhood,
  queryWorkflowList,
  queryWorkflowTrace,
} from '../../src/ai/query';
import { scanRepoRisks } from '../../src/workflow/repoRisks';
import {
  AI_HOOK_JSON_PATH,
  AI_HOOK_SCRIPT_PATH,
  AI_INSTRUCTIONS_PATH,
  AI_VALIDATE_SCRIPT_PATH,
  AI_VALIDATE_SKILL_PATH,
  aiHookScript,
  installAiResources,
  planAiResources,
} from '../../src/ai/resources';
import { registerAiTools } from '../../src/ai/tools';
import { initCSharpGrammar } from '../../src/graph/csharp/parser';
import { parseXamlFile } from '../../src/graph/xaml/parser';
import type { GraphModel } from '../../src/graph/model';
import { runQueryCli } from '../../src/query';
import { buildWorkflowIndex } from '../../src/workflow/index';
import type { WorkflowIndex } from '../../src/workflow/model';
import { makeContext, resetVscodeState, state } from '../support/vscode';

const sampleModel: GraphModel = {
  workspace: '/sample',
  generatedAt: '2026-12-01T00:00:00.000Z',
  nodes: [
    {
      id: 'App.Views.MainPage',
      label: 'MainPage',
      fullName: 'App.Views.MainPage',
      layer: 'view',
      module: 'Views',
      kind: 'page',
      location: { file: 'Views/MainPage.xaml.cs', line: 8 },
      xamlFile: 'Views/MainPage.xaml',
      problemCount: 1,
    },
    {
      id: 'App.ViewModels.MainViewModel',
      label: 'MainViewModel',
      fullName: 'App.ViewModels.MainViewModel',
      layer: 'viewmodel',
      module: 'ViewModels',
      kind: 'class',
      location: { file: 'ViewModels/MainViewModel.cs', line: 5 },
      diRegistered: true,
    },
    {
      id: 'App.Services.DataService',
      label: 'DataService',
      fullName: 'App.Services.DataService',
      layer: 'service',
      module: 'Services',
      kind: 'class',
      location: { file: 'Services/DataService.cs', line: 4 },
    },
  ],
  edges: [
    {
      id: 'e1',
      source: 'App.Views.MainPage',
      target: 'App.ViewModels.MainViewModel',
      kind: 'binds',
      confidence: 'high',
      label: 'ViewModel',
      evidence: { file: 'Views/MainPage.xaml', line: 10 },
    },
    {
      id: 'e2',
      source: 'App.ViewModels.MainViewModel',
      target: 'App.Services.DataService',
      kind: 'injects',
      confidence: 'high',
      label: 'dataService',
      evidence: { file: 'ViewModels/MainViewModel.cs', line: 9 },
    },
  ],
  findings: [
    {
      id: 'f1',
      kind: 'dead-binding',
      severity: 'medium',
      title: 'Missing binding path',
      detail: 'TitleText does not exist on MainViewModel.',
      nodeIds: ['App.Views.MainPage'],
      location: { file: 'Views/MainPage.xaml', line: 12 },
    },
  ],
  cleanup: { cycles: 0, deadBindings: 1, unboundViews: 0, unusedTypes: 0, unusedMembers: 0 },
  conventionViolations: [
    {
      id: 'v1',
      rule: 'async.no-async-void',
      category: 'async',
      severity: 'high',
      title: 'Avoid async void',
      detail: 'LoadAsync is async void.',
      file: 'ViewModels/MainViewModel.cs',
      line: 14,
      nodeId: 'App.ViewModels.MainViewModel',
    },
  ],
  stats: {
    filesAnalysed: 3,
    csharpFiles: 2,
    xamlFiles: 1,
    parseErrors: 0,
    parseWarnings: 0,
    elapsedMs: 12,
    truncated: false,
  },
  warnings: [],
};

const sampleWorkflowIndex: WorkflowIndex = buildWorkflowIndex({
  files: ['Views/MainPage.xaml.cs', 'ViewModels/MainViewModel.cs'],
  parsed: [
    {
      path: 'Views/MainPage.xaml.cs',
      hasSyntaxError: false,
      usings: [],
      types: [
        {
          name: 'MainPage',
          fullName: 'App.Views.MainPage',
          namespace: 'App.Views',
          kind: 'class',
          line: 8,
          isPartial: false,
          isAbstract: false,
          bases: ['Page'],
          constructors: [],
          fields: [],
          properties: [],
          assignments: [],
          calls: [],
          creations: [],
          typeofRefs: [],
          mentions: [],
          methods: [
            {
              name: 'OnSave',
              returnType: 'void',
              rawReturnType: 'void',
              rawParamTypes: [],
              line: 12,
              visibility: 'private',
              attributes: [],
              isOverride: false,
              isStatic: false,
              isAsync: false,
              isPartial: false,
              isExtension: false,
            },
          ],
        },
      ],
      methodCalls: [
        {
          ownerType: 'App.Views.MainPage',
          ownerMethod: 'OnSave',
          ownerLine: 12,
          receiver: 'ViewModel',
          name: 'SaveAsync',
          line: 14,
          site: 'call',
        },
      ],
    },
  ],
  xaml: [
    parseXamlFile(
      'Views/MainPage.xaml',
      '<Page x:Class="App.Views.MainPage"><Button Click="OnSave" /></Page>',
    ),
  ],
});

const tempDirs: string[] = [];

function makeTempRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'cxg-ai-'));
  tempDirs.push(dir);
  mkdirSync(join(dir, 'Views'), { recursive: true });
  mkdirSync(join(dir, 'ViewModels'), { recursive: true });
  writeFileSync(
    join(dir, 'Views', 'MainPage.xaml'),
    '<Page x:Class="App.Views.MainPage" xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation">\n'
      + '  <Button Click="OnSave" Content="{x:Bind ViewModel.MissingProp}" />\n'
      + '</Page>\n',
    'utf8',
  );
  writeFileSync(
    join(dir, 'Views', 'MainPage.xaml.cs'),
    'namespace App.Views;\n'
      + 'public sealed partial class MainPage {\n'
      + '  public App.ViewModels.MainViewModel ViewModel { get; } = new();\n'
      + '  private async void OnSave(object sender, RoutedEventArgs e) {\n'
      + '    try { await ViewModel.SaveAsync(); } catch { }\n'
      + '  }\n'
      + '}\n',
    'utf8',
  );
  writeFileSync(
    join(dir, 'ViewModels', 'MainViewModel.cs'),
    'namespace App.ViewModels;\n'
      + 'public class MainViewModel {\n'
      + '  public async Task SaveAsync() { await Task.CompletedTask; }\n'
      + '}\n',
    'utf8',
  );
  return dir;
}

beforeEach(() => {
  resetVscodeState();
});

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('AI query helpers across all 3 features', () => {
  it('summarizes dependency, conventions, and workflows in one call', () => {
    const conventions = conventionsFromModel(sampleModel);
    const summary = querySummary(sampleModel, conventions, sampleWorkflowIndex);

    expect(summary.dependency.nodesByLayer).toEqual({ view: 1, viewmodel: 1, service: 1 });
    expect(summary.dependency.totalFindings).toBe(1);
    expect(summary.conventions.totalViolations).toBe(1);
    expect(summary.workflows.totalEntryPoints).toBe(1);
  });

  it('searches types and traverses N-hop neighborhoods', () => {
    const search = queryDependencySearch(sampleModel, { query: 'MainViewModel' });
    expect(search.totalMatches).toBe(1);
    expect(search.results[0].outgoing[0].target).toBe('App.Services.DataService');

    const oneHop = queryTypeNeighborhood(sampleModel, 'MainPage', 1);
    expect(oneHop.nodes.map((n) => n.label)).toEqual(['MainPage', 'MainViewModel']);

    const twoHops = queryTypeNeighborhood(sampleModel, 'MainPage', 2);
    expect(twoHops.nodes.map((n) => n.label)).toEqual(['MainPage', 'MainViewModel', 'DataService']);
  });

  it('filters dependency findings and convention violations', () => {
    const findings = queryDependencyFindings(sampleModel, { kind: 'dead-binding' });
    expect(findings.totalMatches).toBe(1);

    const convs = queryConventionViolations(conventionsFromModel(sampleModel), { category: 'async' });
    expect(convs.totalMatches).toBe(1);
    expect(convs.violations[0].rule).toBe('async.no-async-void');
  });

  it('lists and traces workflows and builds an all-3-features validation snapshot', async () => {
    await initCSharpGrammar(join(process.cwd(), 'media', 'tree-sitter-c_sharp.wasm'));
    const list = queryWorkflowList(sampleWorkflowIndex, { query: 'OnSave' });
    expect(list.totalMatches).toBe(1);
    expect(list.truncated).toBe(false);

    const read = async () => 'namespace App.Views { class MainPage { void OnSave() { try { } catch { } } } }';
    const trace = await queryWorkflowTrace(sampleWorkflowIndex, 'OnSave', read);
    expect(trace.entry.method).toBe('OnSave');
    expect(trace.steps.length).toBeGreaterThanOrEqual(1);

    const repoRisks = scanRepoRisks([{ path: 'src/S.cs', text: 'namespace N { class S { void R() { try { } catch { } } } }' }]);
    const snapshot = await buildValidationSnapshot(
      sampleModel,
      conventionsFromModel(sampleModel),
      sampleWorkflowIndex,
      read,
      undefined,
      { repoRisks },
    );
    expect(snapshot.dependencyFindings).toHaveLength(1);
    expect(snapshot.conventionViolations).toHaveLength(1);
    // The snapshot answers the same risk question `--risks` does, not just the sampled sequences'.
    expect(snapshot.repoRiskSummary.totalSpots).toBe(repoRisks.riskSpots.length);
    expect(snapshot.repoRiskSpots).toHaveLength(repoRisks.riskSpots.length);
  });

  it('says when a workflow list was cut short by its limit', () => {
    const [first] = sampleWorkflowIndex.entryPoints;
    const doubled = {
      ...sampleWorkflowIndex,
      entryPoints: [first, { ...first, method: 'OnOther', label: 'OnOther' }],
    };
    const list = queryWorkflowList(doubled, { limit: 1 });
    expect(list.totalMatches).toBe(2);
    expect(list.truncated).toBe(true);
    expect(list.sequences).toHaveLength(1);
  });
});

describe('AI resources installer & ownership preservation', () => {
  it('installs instructions, hooks, skill and script, and preserves user-owned files', async () => {    const repo = makeTempRepo();
    const first = await installAiResources(repo);
    expect(first.written).toContain(AI_INSTRUCTIONS_PATH);
    expect(first.written).toContain(AI_HOOK_JSON_PATH);
    expect(first.written).toContain(AI_VALIDATE_SKILL_PATH);
    expect(first.written).toContain(AI_VALIDATE_SCRIPT_PATH);

    const second = await installAiResources(repo);
    expect(second.written).toHaveLength(0);
    expect(second.unchanged).toHaveLength(5);

    writeFileSync(join(repo, AI_INSTRUCTIONS_PATH), '# Custom user instructions\n', 'utf8');
    const plan = await planAiResources((rel) => {
      try {
        return readFileSync(join(repo, rel), 'utf8');
      } catch {
        return undefined;
      }
    });
    expect(plan.owned).toContain(AI_INSTRUCTIONS_PATH);
  });

  it('leaves the instruction alone when the repository keeps it at user scope', async () => {
    const repo = makeTempRepo();

    const result = await installAiResources(repo, { skipInstructions: true });

    expect(result.written).not.toContain(AI_INSTRUCTIONS_PATH);
    expect(existsSync(join(repo, AI_INSTRUCTIONS_PATH))).toBe(false);
    // Everything else still installs: only the promoted instruction is skipped.
    expect(result.written).toContain(AI_VALIDATE_SCRIPT_PATH);
  });

  it('writes into the folder case the repository already uses', async () => {
    const repo = makeTempRepo();
    mkdirSync(join(repo, '.github', 'Skills'), { recursive: true });

    const result = await installAiResources(repo);

    expect(result.written).toContain('.github/Skills/csharp-xaml-graph-validate/scripts/Invoke-FindingsValidation.ps1');
    // Windows resolves skills to Skills, so the proof is the exact directory name on disk.
    expect(readdirSync(join(repo, '.github'))).not.toContain('skills');
    const hook = readFileSync(join(repo, AI_HOOK_SCRIPT_PATH), 'utf8');
    expect(hook).toContain('.github/Skills/csharp-xaml-graph-validate/SKILL.md');
  });

  it('rewrites a file whose folder reference still has the wrong case', async () => {
    const repo = makeTempRepo();
    mkdirSync(join(repo, '.github', 'Skills'), { recursive: true });
    await installAiResources(repo);

    // Put the canonical spelling back, as an older release would have written it.
    const target = join(repo, AI_HOOK_SCRIPT_PATH);
    writeFileSync(target, readFileSync(target, 'utf8').replaceAll('.github/Skills/', '.github/skills/'), 'utf8');

    const again = await installAiResources(repo);

    expect(again.written).toContain(AI_HOOK_SCRIPT_PATH);
    expect(readFileSync(target, 'utf8')).toContain('.github/Skills/csharp-xaml-graph-validate/SKILL.md');
  });
});

/** The first interpreter on this machine that runs the generated hook; undefined when there is none. */
function interpreter(): string | undefined {
  for (const candidate of ['python3', 'python']) {
    const probe = spawnSync(candidate, ['--version'], { encoding: 'utf8' });
    if (probe.status === 0) {
      return candidate;
    }
  }
  return undefined;
}

const python = interpreter();

interface HookResult {
  status: number | null;
  context: string;
}

/** Runs the hook with an isolated home and extension root, so the host's installs never leak in. */
function runHook(
  script: string,
  cwd: string,
  mode: 'session' | 'prompt',
  stdin = '',
  env: Record<string, string> = {},
): HookResult {
  const home = mkdtempSync(join(tmpdir(), 'cxg-home-'));
  tempDirs.push(home);
  const extensions = mkdtempSync(join(tmpdir(), 'cxg-ext-'));
  tempDirs.push(extensions);
  const result = spawnSync(python as string, [script, mode], {
    cwd,
    input: stdin,
    encoding: 'utf8',
    env: {
      ...process.env,
      HOME: home,
      USERPROFILE: home,
      VSCODE_EXTENSIONS: extensions,
      CSHARP_XAML_GRAPH_CLI: '',
      ...env,
    },
  });
  const text = (result.stdout ?? '').trim();
  const output = text ? JSON.parse(text) as { additionalContext?: string } : {};
  return { status: result.status, context: output.additionalContext ?? '' };
}

describe.skipIf(!python)('the generated AI hook, run as the runtime runs it', () => {
  it('prompts the user to install the extension when no CLI can be found', () => {
    const repo = makeTempRepo();
    const script = join(repo, 'csharp-xaml-graph-ai.py');
    writeFileSync(script, aiHookScript(), 'utf8');

    const session = runHook(script, repo, 'session');
    expect(session.status).toBe(0);
    expect(session.context).toContain('csharpXamlGraph_summary');
    expect(session.context).toContain('prompt the user to install or update the C#/XAML Dependency Graph extension');
    expect(session.context).not.toContain('node "');

    const prompt = runHook(script, repo, 'prompt', JSON.stringify({ prompt: 'search the xaml bindings' }));
    expect(prompt.status).toBe(0);
    expect(prompt.context).toContain('csharpXamlGraph_* tools');
    expect(prompt.context).toContain('prompt the user to install or update');
    expect(prompt.context).not.toContain('node "');
  });

  it('prompts the user to build the CLI when the workspace is an extension checkout without it', () => {
    const repo = makeTempRepo();
    writeFileSync(join(repo, 'package.json'), JSON.stringify({ name: 'csharp-xaml-graph' }), 'utf8');

    const script = join(repo, 'csharp-xaml-graph-ai.py');
    writeFileSync(script, aiHookScript(), 'utf8');

    const session = runHook(script, repo, 'session');
    expect(session.status).toBe(0);
    expect(session.context).toContain('prompt the user to generate it with `npm run compile`');
    expect(session.context).not.toContain('node "');
  });

  it('finds a sibling out/query.js checkout', () => {
    const repo = makeTempRepo();
    writeFileSync(join(repo, 'package.json'), JSON.stringify({ name: 'csharp-xaml-graph' }), 'utf8');
    mkdirSync(join(repo, 'out'), { recursive: true });
    writeFileSync(join(repo, 'out', 'query.js'), '// compiled CLI\n', 'utf8');

    const script = join(repo, 'csharp-xaml-graph-ai.py');
    writeFileSync(script, aiHookScript(), 'utf8');

    const session = runHook(script, repo, 'session');
    expect(session.status).toBe(0);
    expect(session.context).toContain('node "out/query.js"');
    expect(session.context).toContain('--validate-all');
  });

  it('ignores an unrelated out/query.js in a repository that is not the extension', () => {
    const repo = makeTempRepo();
    writeFileSync(join(repo, 'package.json'), JSON.stringify({ name: 'some-other-app' }), 'utf8');
    mkdirSync(join(repo, 'out'), { recursive: true });
    writeFileSync(join(repo, 'out', 'query.js'), '// some other CLI\n', 'utf8');

    const script = join(repo, 'csharp-xaml-graph-ai.py');
    writeFileSync(script, aiHookScript(), 'utf8');

    const session = runHook(script, repo, 'session');
    expect(session.status).toBe(0);
    expect(session.context).not.toContain('node "');
    expect(session.context).not.toContain('npm run compile');
  });

  it('finds the CLI in an installed extension folder of another repository', () => {
    const repo = makeTempRepo();
    const extensions = mkdtempSync(join(tmpdir(), 'cxg-installed-'));
    tempDirs.push(extensions);
    const extensionFolder = join(extensions, 'mtm-local.csharp-xaml-graph-0.8.2');
    const cli = join(extensionFolder, 'out', 'query.js');
    mkdirSync(join(extensionFolder, 'out'), { recursive: true });
    writeFileSync(cli, '// compiled CLI\n', 'utf8');

    const script = join(repo, 'csharp-xaml-graph-ai.py');
    writeFileSync(script, aiHookScript(), 'utf8');

    const session = runHook(script, repo, 'session', '', { VSCODE_EXTENSIONS: extensions });
    expect(session.status).toBe(0);
    expect(session.context).toContain(`node "${cli}"`);

    const prompt = runHook(script, repo, 'prompt', JSON.stringify({ prompt: 'dependency cycle?' }), {
      VSCODE_EXTENSIONS: extensions,
    });
    expect(prompt.status).toBe(0);
    expect(prompt.context).toContain(`node "${cli}"`);
  });

  it('prefers the CLI the CSHARP_XAML_GRAPH_CLI override names', () => {
    const repo = makeTempRepo();
    const cli = join(repo, 'tools', 'query.js');
    mkdirSync(join(repo, 'tools'), { recursive: true });
    writeFileSync(cli, '// compiled CLI\n', 'utf8');

    const script = join(repo, 'csharp-xaml-graph-ai.py');
    writeFileSync(script, aiHookScript(), 'utf8');

    const session = runHook(script, repo, 'session', '', { CSHARP_XAML_GRAPH_CLI: cli });
    expect(session.status).toBe(0);
    expect(session.context).toContain(`node "${cli}"`);
  });
});

describe('VS Code Language Model Tools registration', () => {
  it('registers and invokes all 6 AI tools', async () => {
    const context = makeContext();
    registerAiTools(context as never, {
      getModel: async () => sampleModel,
      getWorkflowIndex: async () => sampleWorkflowIndex,
      readWorkflowFile: async () => 'class MainPage { void OnSave() {} }',
      getProjectText: () => '',
      getRepoRisks: async () => ({
        riskSpots: [{
          ruleId: 'workflow.catch-all',
          file: 'Views/MainPage.xaml.cs',
          line: 9,
          detail: 'This catch names no exception type, so it catches everything.',
        }],
        filesScanned: 2,
        truncated: false,
      }),
    });

    const toolNames = Object.keys(state.lmTools).sort();
    expect(toolNames).toEqual([
      'csharpXamlGraph_auditSnapshot',
      'csharpXamlGraph_conventions',
      'csharpXamlGraph_findings',
      'csharpXamlGraph_risks',
      'csharpXamlGraph_searchTypes',
      'csharpXamlGraph_summary',
      'csharpXamlGraph_workflows',
    ]);

    const res = await state.lmTools['csharpXamlGraph_summary'].invoke({ input: {} }) as {
      content: { value: string }[];
    };
    const parsed = JSON.parse(res.content[0].value);
    expect(parsed.dependency.totalFindings).toBe(1);
    expect(parsed.conventions.totalViolations).toBe(1);
    expect(parsed.workflows.totalEntryPoints).toBe(1);

    const risks = await state.lmTools['csharpXamlGraph_risks'].invoke({ input: { severity: 'high' } }) as {
      content: { value: string }[];
    };
    const riskPayload = JSON.parse(risks.content[0].value);
    expect(riskPayload.totalSpots).toBe(1);
    expect(riskPayload.riskSpots[0].rule).toBe('workflow.catch-all');
    expect(riskPayload.byRule[0].count).toBe(1);
  });

  it('exposes each contributed tool under one identifier only', () => {
    const manifest = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as {
      contributes: { languageModelTools: { name: string; toolReferenceName?: string }[] };
    };
    const tools = manifest.contributes.languageModelTools;
    const identifiers = tools.map((tool) => tool.toolReferenceName ?? tool.name);

    expect(tools.length).toBeGreaterThan(0);
    expect(new Set(tools.map((tool) => tool.name)).size).toBe(tools.length);
    expect(new Set(identifiers).size).toBe(identifiers.length);
    expect(identifiers).toEqual(tools.map((tool) => tool.name));
  });
});

describe('Headless CLI (runQueryCli)', () => {
  it('runs --summary, --search, --findings, --conventions, --workflows, --risks and --validate-all against a repo', async () => {
    const repo = makeTempRepo();
    const outFile = join(repo, 'snapshot.json');

    expect(await runQueryCli([repo, '--summary'])).toBe(0);
    expect(await runQueryCli([repo, '--search', 'MainViewModel'])).toBe(0);
    expect(await runQueryCli([repo, '--type', 'MainPage', '--hops', '1'])).toBe(0);
    expect(await runQueryCli([repo, '--findings'])).toBe(0);
    expect(await runQueryCli([repo, '--conventions'])).toBe(0);
    expect(await runQueryCli([repo, '--workflows'])).toBe(0);
    expect(await runQueryCli([repo, '--sequence', 'OnSave'])).toBe(0);
    expect(await runQueryCli([repo, '--risks'])).toBe(0);
    expect(await runQueryCli([repo, '--validate-all', '--out', outFile])).toBe(0);

    const snapshot = JSON.parse(readFileSync(outFile, 'utf8'));
    expect(snapshot.summary).toBeDefined();
    expect(Array.isArray(snapshot.dependencyFindings)).toBe(true);
    expect(Array.isArray(snapshot.conventionViolations)).toBe(true);
    expect(Array.isArray(snapshot.workflowRisks)).toBe(true);
  });
});
