/**
 * Headless AI query CLI (`out/query.js`).
 *
 * Lets terminal/CLI AI agents query a C#/XAML repository across all three extension features
 * (dependency graph & findings, conventions, and workflow logic) without opening VS Code.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { ConventionCategory, ConventionSeverity } from './conventions/catalog';
import { analyzeWorkspace } from './graph/analyze';
import { compileConventions } from './graph/conventions';
import type { CSharpFile } from './graph/csharp/parser';
import { applyExemptions } from './graph/exemptions';
import { BUILT_IN_SELECTION } from './graph/files';
import { collectProjectFiles, collectSources } from './graph/inspect';
import type { FindingKind, FindingSeverity, NodeLayer } from './graph/model';
import { PROFILE_FILE_NAME, parseProfile } from './graph/profile';
import { parseXamlFile } from './graph/xaml/parser';
import { buildWorkflowIndex } from './workflow/index';
import type { StartKind } from './workflow/model';
import {
  buildValidationSnapshot,
  conventionsFromModel,
  queryConventionViolations,
  queryDependencyFindings,
  queryDependencySearch,
  queryRepoRisks,
  querySummary,
  queryTypeNeighborhood,
  queryWorkflowList,
  queryWorkflowTrace,
} from './ai/query';
import { installAiResources } from './ai/resources';
import { scanRepoRisks } from './workflow/repoRisks';

const extensionRoot = resolve(__dirname, '..');
const grammarWasmPath = join(extensionRoot, 'media', 'tree-sitter-c_sharp.wasm');
const NODE_CAP = 40000;

type Mode =
  | 'summary'
  | 'search'
  | 'type'
  | 'findings'
  | 'conventions'
  | 'workflows'
  | 'sequence'
  | 'risks'
  | 'validate-all'
  | 'install-ai-resources'
  | 'help';

interface Args {
  root?: string;
  mode: Mode;
  value?: string;
  layer?: NodeLayer;
  module?: string;
  hops?: number;
  kind?: FindingKind;
  severity?: string;
  category?: ConventionCategory;
  rule?: string;
  file?: string;
  query?: string;
  startKind?: StartKind;
  limit?: number;
  out?: string;
  skipInstructions?: boolean;
}

function parseArgs(argv: string[]): Args {
  const args: Args = { mode: 'help' };
  const positional: string[] = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = (): string | undefined => argv[++i];

    switch (arg) {
      case '--summary': args.mode = 'summary'; break;
      case '--search': args.mode = 'search'; args.value = next(); break;
      case '--type': args.mode = 'type'; args.value = next(); break;
      case '--findings': args.mode = 'findings'; break;
      case '--conventions': args.mode = 'conventions'; break;
      case '--workflows': args.mode = 'workflows'; break;
      case '--sequence': args.mode = 'sequence'; args.value = next(); break;
      case '--risks': args.mode = 'risks'; break;
      case '--validate-all': args.mode = 'validate-all'; break;
      case '--install-ai-resources': args.mode = 'install-ai-resources'; break;
    case '--skip-instructions': args.skipInstructions = true; break;
      case '--layer': args.layer = next() as NodeLayer; break;
      case '--module': args.module = next(); break;
      case '--hops': args.hops = Number(next()); break;
      case '--kind': args.kind = next() as FindingKind; break;
      case '--severity': args.severity = next(); break;
      case '--category': args.category = next() as ConventionCategory; break;
      case '--rule': args.rule = next(); break;
      case '--file': args.file = next(); break;
      case '--query': args.query = next(); break;
      case '--start-kind': args.startKind = next() as StartKind; break;
      case '--limit': args.limit = Number(next()); break;
      case '--out': args.out = next(); break;
      case '--help':
      case '-h':
        args.mode = 'help';
        break;
      default:
        if (arg.startsWith('-')) {
          throw new Error(`Unknown flag: ${arg}`);
        }
        positional.push(arg);
        break;
    }
  }

  args.root = positional[0];
  return args;
}

function usage(): string {
  return [
    'Usage: node out/query.js <repo-path> <mode> [options]',
    '',
    'Modes:',
    '  --summary                 Overview across dependency, conventions, and workflows',
    '  --search <term>           Search types by name/file/layer/module',
    '  --type <name>             Inspect a type neighborhood (--hops N)',
    '  --findings                List dependency findings (--kind, --severity, --file, --query)',
    '  --conventions             List convention violations (--category, --rule, --severity, --file, --query)',
    '  --workflows               List workflow entry points (--query, --start-kind, --file, --limit)',
    '  --sequence <id-or-label>  Trace a workflow sequence (steps, forks, riskSpots)',
    '  --risks                   List every risk spot in the repository (--rule, --severity, --file, --query, --limit)',
    '  --validate-all            Collect all 3 features for codebase validation (--out file)',
    '  --install-ai-resources    Install AI instructions, hooks, skills and scripts into <repo>/.github/',
    '    --skip-instructions     Leave the AI instruction file alone (a repository that keeps it at user scope)',
  ].join('\n');
}

async function analyzeRepo(root: string) {
  const profilePath = join(root, PROFILE_FILE_NAME);
  let profile;
  if (existsSync(profilePath)) {
    profile = parseProfile(readFileSync(profilePath, 'utf8')).profile;
  }
  const compiled = compileConventions(profile);
  const selection = profile?.files
    ? {
      include: profile.files.include ?? BUILT_IN_SELECTION.include,
      exclude: profile.files.exclude ?? BUILT_IN_SELECTION.exclude,
    }
    : BUILT_IN_SELECTION;

  const sources = collectSources(root, selection);
  const projectFiles = collectProjectFiles(root);
  const parsed: CSharpFile[] = [];

  const model = await analyzeWorkspace({
    workspaceRoot: root,
    csharp: sources.csharp,
    xaml: sources.xaml,
    grammarWasmPath,
    includeExternalTypes: true,
    maxNodes: NODE_CAP,
    conventions: compiled,
    projectFiles,
    onCSharpParsed: (file) => parsed.push(file),
  });

  const xaml = sources.xaml.map((entry) => parseXamlFile(entry.path, entry.text));
  const exemptions = profile?.findings?.exemptions;
  const workflowIndex = buildWorkflowIndex({
    files: sources.csharp.map((f) => f.path),
    parsed,
    xaml,
    entryTypes: compiled.entryPoints,
    exemptions,
  });
  const projectText = projectFiles.map((f) => f.text).join('\n');
  const readFile = async (rel: string): Promise<string> => readFileSync(join(root, rel), 'utf8');
  const scannedRisks = scanRepoRisks(sources.csharp, projectText, exemptions);

  // A documented exception keeps its place and gains its reason (FR-076); it is never dropped.
  const applied = applyExemptions(model.findings, exemptions, model.conventionViolations ?? [], scannedRisks.riskSpots);
  model.findings = applied.findings;
  model.conventionViolations = applied.violations;
  for (const exemption of applied.unused) {
    model.warnings.push(
      `A documented exception for ${exemption.rule} in ${exemption.file} matches no current result.`,
    );
  }
  const repoRisks = { ...scannedRisks, riskSpots: applied.riskSpots };

  return { model, workflowIndex, projectText, readFile, repoRisks };
}

export async function runQueryCli(argv: string[]): Promise<number> {
  let args: Args;
  try {
    args = parseArgs(argv);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.stderr.write(`${usage()}\n`);
    return 1;
  }

  if (args.mode === 'help' || !args.root) {
    process.stdout.write(`${usage()}\n`);
    return args.mode === 'help' ? 0 : 1;
  }

  const root = resolve(args.root);
  if (!existsSync(root)) {
    process.stderr.write(`Path does not exist: ${root}\n`);
    return 1;
  }

  if (args.mode === 'install-ai-resources') {
    const result = await installAiResources(root, { skipInstructions: args.skipInstructions });
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return result.error ? 1 : 0;
  }

  const { model, workflowIndex, projectText, readFile, repoRisks } = await analyzeRepo(root);
  const conventions = conventionsFromModel(model);

  let payload: unknown;
  switch (args.mode) {
    case 'summary':
      payload = querySummary(model, conventions, workflowIndex);
      break;
    case 'search':
      payload = queryDependencySearch(model, {
        query: args.value ?? args.query,
        layer: args.layer,
        module: args.module,
        limit: args.limit,
      });
      break;
    case 'type':
      if (!args.value) {
        process.stderr.write('--type requires a type name.\n');
        return 1;
      }
      payload = queryTypeNeighborhood(model, args.value, args.hops ?? 1);
      break;
    case 'findings':
      payload = queryDependencyFindings(model, {
        kind: args.kind,
        severity: args.severity as FindingSeverity | undefined,
        file: args.file,
        query: args.query,
        limit: args.limit,
      });
      break;
    case 'conventions':
      payload = queryConventionViolations(conventions, {
        category: args.category,
        severity: args.severity as ConventionSeverity | undefined,
        rule: args.rule,
        file: args.file,
        query: args.query,
        limit: args.limit,
      });
      break;
    case 'workflows':
      payload = queryWorkflowList(workflowIndex, {
        query: args.query,
        startKind: args.startKind,
        file: args.file,
        limit: args.limit,
      });
      break;
    case 'sequence':
      if (!args.value) {
        process.stderr.write('--sequence requires an id or label.\n');
        return 1;
      }
      payload = await queryWorkflowTrace(workflowIndex, args.value, readFile, projectText);
      break;
    case 'risks':
      payload = queryRepoRisks(repoRisks, {
        rule: args.rule,
        severity: args.severity as 'high' | 'medium' | 'low' | undefined,
        file: args.file,
        query: args.query,
        limit: args.limit,
      });
      break;
    case 'validate-all':
      payload = await buildValidationSnapshot(model, conventions, workflowIndex, readFile, projectText, {
        maxDependencyFindings: args.limit,
        maxConventionViolations: args.limit,
        repoRisks,
      });
      break;
  }

  const json = JSON.stringify(payload, null, 2);
  if (args.out) {
    const outPath = resolve(args.out);
    writeFileSync(outPath, `${json}\n`, 'utf8');
    process.stdout.write(`Wrote ${outPath}\n`);
  } else {
    process.stdout.write(`${json}\n`);
  }
  return 0;
}

if (require.main === module) {
  runQueryCli(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
      process.exitCode = 1;
    });
}
