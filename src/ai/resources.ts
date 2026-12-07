import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * Generated AI search instructions, hooks, skill, and validation prompt.
 *
 * Installed both in this repository's `.github/` and into any target C#/XAML repository via
 * `csharpXamlGraph.ai.installResources` or `node out/query.js <repo> --install-ai-resources`.
 */

export const AI_INSTRUCTIONS_PATH = '.github/instructions/csharp-xaml-graph-ai.instructions.md';
export const AI_VALIDATE_SKILL_PATH = '.github/skills/csharp-xaml-graph-validate/SKILL.md';
export const AI_VALIDATE_PROMPT_PATH = '.github/prompts/csharp-xaml-graph-validate.prompt.md';
export const AI_HOOK_JSON_PATH = '.github/hooks/csharp-xaml-graph-ai.json';
export const AI_HOOK_SCRIPT_PATH = '.github/hooks/csharp-xaml-graph-ai.py';

export const AI_GENERATED_MARKER =
  '<!-- csharp-xaml-graph: generated AI resource; edits are replaced on the next update. -->';
export const AI_PY_MARKER =
  '# csharp-xaml-graph: generated AI hook; edits are replaced on the next update.';
export const AI_JSON_MARKER = '__csharp_xaml_graph_ai__';

export interface AiResourceFile {
  path: string;
  content: string;
  marker: string;
}

function mdDocument(frontmatter: string[], body: string[]): string {
  return ['---', ...frontmatter, '---', AI_GENERATED_MARKER, '', ...body, ''].join('\n');
}

export function aiInstructionsMarkdown(): string {
  return mdDocument(
    [
      "description: 'Use the C#/XAML Dependency Graph extension tools and CLI to search C#/XAML repositories faster across Dependency, Conventions, and Workflow Logic.'",
      "applyTo: '**/*.cs,**/*.xaml,**/*.csproj'",
    ],
    [
      '# Fast C#/XAML Repository Search with C#/XAML Dependency Graph',
      '',
      'When exploring, searching, or reviewing a C# / XAML / WinUI 3 repository, prefer the',
      'extension\'s indexed tools or headless CLI over broad text greps. They give you resolved',
      'types, XAML bindings, DI registrations, convention violations, and call-chain workflows',
      'in one call.',
      '',
      '## 1. VS Code Language Model Tools (Copilot Chat / Agent Mode)',
      '',
      '- `csharpXamlGraph_summary` — Overview of node layers, edge kinds, dependency findings,',
      '  convention violations, and workflow entry points across the workspace.',
      '- `csharpXamlGraph_searchTypes` — Search types by name, file, layer (`view`, `viewmodel`,',
      '  `service`, `model`, `external`), or module, or inspect a type\'s `hops`-deep dependency',
      '  neighborhood.',
      '- `csharpXamlGraph_findings` — Query dependency graph findings (`cycle`, `dead-binding`,',
      '  `unbound-view`, `unused-type`, `unused-member`).',
      '- `csharpXamlGraph_conventions` — Query Microsoft-cited convention violations by category,',
      '  rule, severity, or file.',
      '- `csharpXamlGraph_workflows` — List/search entry points (`Command`, `UI event`, `Lifecycle`,',
      '  `Background`) or trace a sequence\'s steps, decision forks, and risk spots.',
      '- `csharpXamlGraph_risks` — List every risk spot the rules found in every C# file of the',
      '  repository, not just one sequence\'s files; filter by rule, severity, file or text.',
      '- `csharpXamlGraph_auditSnapshot` — Collect findings from all 3 features (dependency,',
      '  conventions, workflow logic) in one snapshot for codebase validation.',
      '',
      '## 2. Headless CLI (Terminal / Copilot CLI)',
      '',
      'The CLI ships as `out/query.js` inside the extension folder (or in its own checkout). When',
      'the extension\'s checkout is the workspace it is `./out/query.js`; otherwise resolve it from',
      'the installed extension folder (`<extensions>/*csharp-xaml-graph*/out/query.js`, overridable',
      'with the `CSHARP_XAML_GRAPH_CLI` environment variable) and run the commands below from that',
      'folder so the relative path resolves. When no `out/query.js` exists, ask the user to have it',
      'generated — `npm run compile` in this checkout, or install/update the extension:',
      '',
      '```bash',
      'node out/query.js <repo-path> --summary',
      'node out/query.js <repo-path> --search <term> [--layer view|viewmodel|service|model|external] [--limit 25]',
      'node out/query.js <repo-path> --type <TypeName> [--hops 2]',
      'node out/query.js <repo-path> --findings [--kind cycle|dead-binding|unbound-view|unused-type|unused-member] [--severity high|medium|low]',
      'node out/query.js <repo-path> --conventions [--category naming|layout|async|xaml|mvvm|dependency-injection|data|project] [--rule <substr>] [--file <substr>]',
      'node out/query.js <repo-path> --workflows [--query <term>] [--start-kind <kind>] [--limit 2000]',
      'node out/query.js <repo-path> --sequence <id-or-label>',
      'node out/query.js <repo-path> --risks [--rule <substr>] [--severity high|medium|low] [--file <substr>]',
      'node out/query.js <repo-path> --validate-all [--out csharp-xaml-graph.snapshot.json]',
      '```',
      '',
      '## 3. Validating Findings Against the Codebase',
      '',
      'When asked to validate the extension\'s findings, use the `csharp-xaml-graph-validate` skill',
      '(or `.github/prompts/csharp-xaml-graph-validate.prompt.md`): verify each reported finding',
      'against the actual C#/XAML files across **all three features** and write a report of any',
      'false findings. Do **not** investigate why the extension failed—only report **where** it',
      'failed so the extension can be updated.',
    ],
  );
}

export function aiValidateSkillMarkdown(): string {
  return mdDocument(
    [
      'name: csharp-xaml-graph-validate',
      "description: 'Validate C#/XAML Dependency Graph extension findings against the actual codebase across all 3 features (dependency, conventions, workflow logic) and report any false findings without investigating root causes.'",
    ],
    [
      '# Validate Extension Findings Against the Codebase',
      '',
      'Use this skill when asked to validate the extension\'s findings or audit its accuracy.',
      '',
      '## Rules',
      '',
      '1. **Cover all 3 features**:',
      '   - **Dependency**: `cycle`, `dead-binding`, `unbound-view`, `unused-type`, `unused-member`',
      '   - **Conventions**: violations from the convention scan',
      '   - **Workflow logic**: sequence entry points, traced steps, forks, and `riskSpots`',
      '2. **Verify against actual source files**: open/read the referenced `.cs`, `.xaml`, or',
      '   project files to check whether each finding is a true positive or a **false finding**.',
      '3. **Do NOT investigate why the extension failed**: do not debug parser internals or',
      '   extension source code to explain the bug. Only report **where** the extension failed',
      '   and what the actual codebase contains.',
      '',
      '## Steps',
      '',
      '1. Gather findings using `csharpXamlGraph_auditSnapshot` (or `node <extension-folder>/out/query.js <repo> --validate-all`).',
      '   If a feature has many findings, also inspect representative items with',
      '   `csharpXamlGraph_findings`, `csharpXamlGraph_conventions`, and `csharpXamlGraph_workflows`.',
      '2. Check each finding (or a thorough sample if the repo is huge, noting the sample size)',
      '   against the actual file and line in the repository.',
      '3. Write the report to `csharp-xaml-graph.false-findings.md` at the workspace root with',
      '   one section per feature (`## Dependency`, `## Conventions`, `## Workflow Logic`).',
      '',
      '## Report Format (`csharp-xaml-graph.false-findings.md`)',
      '',
      'For each false finding, record:',
      '- **Feature**: Dependency | Conventions | Workflow Logic',
      '- **Rule / Kind**: exact rule id or finding kind',
      '- **Target / Symbol**: type, member, or sequence id',
      '- **Location**: `file:line`',
      '- **Extension Claimed**: summary of the reported finding',
      '- **Actual Codebase**: what the source file actually shows',
      '',
      'Include a short summary table at the top with counts checked vs. false findings per feature.',
    ],
  );
}

export function aiValidatePromptMarkdown(): string {
  return mdDocument(
    [
      "description: 'Validate all 3 extension features (dependency, conventions, workflow logic) against the codebase and write a false-findings report.'",
      'mode: agent',
    ],
    [
      '# Validate C#/XAML Extension Findings',
      '',
      'Run the extension across all three features (**Dependency**, **Conventions**, and **Workflow Logic**)',
      'using `csharpXamlGraph_auditSnapshot` (or `node <extension-folder>/out/query.js . --validate-all`).',
      '',
      'Verify the findings against the actual C#/XAML files in this workspace. Do **not** explore',
      'why the extension failed—only report **where** it produced false findings so the extension',
      'can be updated.',
      '',
      'Write the report to `csharp-xaml-graph.false-findings.md` following `.github/skills/csharp-xaml-graph-validate/SKILL.md`.',
    ],
  );
}

export function aiHookJson(): string {
  return JSON.stringify({
    [AI_JSON_MARKER]: true,
    version: 1,
    hooks: {
      sessionStart: [
        {
          type: 'command',
          bash: `python3 ${AI_HOOK_SCRIPT_PATH} session`,
          powershell: `& 'python' '${AI_HOOK_SCRIPT_PATH}' 'session'`,
          timeoutSec: 10,
        },
      ],
      userPromptSubmitted: [
        {
          type: 'command',
          bash: `python3 ${AI_HOOK_SCRIPT_PATH} prompt`,
          powershell: `& 'python' '${AI_HOOK_SCRIPT_PATH}' 'prompt'`,
          timeoutSec: 10,
        },
      ],
    },
  }, null, 2) + '\n';
}

export function aiHookScript(): string {
  return `${AI_PY_MARKER}
import glob
import json
import os
import sys

KEYWORDS = (
    'dependency', 'dependencies', 'xaml', 'winui', 'mvvm', 'viewmodel',
    'convention', 'conventions', 'workflow', 'workflows', 'sequence',
    'binding', 'bindings', 'unused', 'cycle', 'find ', 'search ',
    'validate', 'false finding', 'csharp', '.cs',
)

CLI_ENV = 'CSHARP_XAML_GRAPH_CLI'
CLI_FLAGS = (
    '--summary', '--search', '--type', '--findings', '--conventions',
    '--workflows', '--sequence', '--risks', '--validate-all',
)
EXTENSION_DIRS = (
    os.path.join('.vscode', 'extensions'),
    os.path.join('.vscode-insiders', 'extensions'),
    os.path.join('.vscode-server', 'extensions'),
    os.path.join('.vscode-oss', 'extensions'),
    os.path.join('.cursor', 'extensions'),
    os.path.join('.windsurf', 'extensions'),
)
TOOLS = (
    'csharpXamlGraph_summary, csharpXamlGraph_searchTypes, csharpXamlGraph_findings, '
    'csharpXamlGraph_conventions, csharpXamlGraph_workflows, csharpXamlGraph_risks, '
    'csharpXamlGraph_auditSnapshot'
)

def emit(context: str) -> None:
    print(json.dumps({'additionalContext': context}))

def own_checkout() -> bool:
    """True when the workspace is this extension's own checkout, where \`npm run compile\` builds the CLI."""
    try:
        with open('package.json', 'r', encoding='utf-8') as handle:
            return json.load(handle).get('name') == 'csharp-xaml-graph'
    except (OSError, ValueError):
        return False

def cli_candidates():
    """Where the compiled CLI can live: an explicit override, this checkout, then the extension."""
    override = os.environ.get(CLI_ENV)
    if override:
        yield override
    if own_checkout():
        yield 'out/query.js'
    home = os.path.expanduser('~')
    roots = [os.environ.get('VSCODE_EXTENSIONS')]
    roots.extend(os.path.join(home, relative) for relative in EXTENSION_DIRS)
    for root in roots:
        if not root:
            continue
        for folder in sorted(glob.glob(os.path.join(root, '*csharp-xaml-graph*'))):
            yield os.path.join(folder, 'out', 'query.js')

def cli_path() -> str:
    for candidate in cli_candidates():
        if os.path.isfile(candidate):
            return candidate
    return ''

def cli_hint() -> str:
    found = cli_path()
    if found:
        return ' The headless CLI is at {0}; run \`node "{0}" <repo> {1}\`.'.format(found, '|'.join(CLI_FLAGS))
    if own_checkout():
        return (
            ' The headless CLI (\`out/query.js\`) is not built; prompt the user to generate it with '
            '\`npm run compile\` in this checkout, then retry.'
        )
    return (
        ' The headless CLI (\`out/query.js\`) was not found; prompt the user to install or update the '
        'C#/XAML Dependency Graph extension so it ships \`out/query.js\`, then retry.'
    )

def has_csharp_or_xaml() -> bool:
    for root, dirs, files in os.walk('.'):
        dirs[:] = [d for d in dirs if d not in ('.git', 'node_modules', 'bin', 'obj', 'out')]
        for name in files:
            low = name.lower()
            if low.endswith('.cs') or low.endswith('.xaml') or low.endswith('.csproj'):
                return True
        if root.count(os.sep) >= 2:
            break
    return False

def main() -> int:
    mode = sys.argv[1] if len(sys.argv) > 1 else 'session'
    raw = ''
    if not sys.stdin.isatty():
        try:
            raw = sys.stdin.read()
        except Exception:
            raw = ''

    if mode == 'session':
        emit(
            'C#/XAML Dependency Graph AI tools ({0}) are available for fast C#/XAML search and '
            'false-finding validation.{1} '
            'See .github/instructions/csharp-xaml-graph-ai.instructions.md.'.format(TOOLS, cli_hint())
        )
        return 0

    prompt_text = raw.lower()
    if any(k in prompt_text for k in KEYWORDS) or has_csharp_or_xaml():
        emit(
            'Reminder: for C#/XAML search, dependencies, conventions, or workflow logic, prefer '
            'csharpXamlGraph_* tools.{0} '
            'For finding validation, use \`.github/skills/csharp-xaml-graph-validate/SKILL.md\` '
            'and report where false findings occur without debugging why.'.format(cli_hint())
        )
    else:
        print(json.dumps({}))
    return 0

if __name__ == '__main__':
    raise SystemExit(main())
`;
}

export function aiResourceFiles(): AiResourceFile[] {
  return [
    { path: AI_INSTRUCTIONS_PATH, content: aiInstructionsMarkdown(), marker: AI_GENERATED_MARKER },
    { path: AI_VALIDATE_SKILL_PATH, content: aiValidateSkillMarkdown(), marker: AI_GENERATED_MARKER },
    { path: AI_VALIDATE_PROMPT_PATH, content: aiValidatePromptMarkdown(), marker: AI_GENERATED_MARKER },
    { path: AI_HOOK_JSON_PATH, content: aiHookJson(), marker: AI_JSON_MARKER },
    { path: AI_HOOK_SCRIPT_PATH, content: aiHookScript(), marker: AI_PY_MARKER },
  ];
}

export interface AiResourcePlan {
  writes: AiResourceFile[];
  unchanged: string[];
  owned: string[];
}

export type AiResourceReader = (path: string) => string | undefined | Promise<string | undefined>;

export async function planAiResources(read: AiResourceReader): Promise<AiResourcePlan> {
  const plan: AiResourcePlan = { writes: [], unchanged: [], owned: [] };
  for (const file of aiResourceFiles()) {
    const existing = await read(file.path);
    if (existing !== undefined && !existing.includes(file.marker)) {
      plan.owned.push(file.path);
      continue;
    }
    if (existing === file.content) {
      plan.unchanged.push(file.path);
      continue;
    }
    plan.writes.push(file);
  }
  return plan;
}

export interface AiResourceInstallResult {
  written: string[];
  unchanged: string[];
  owned: string[];
  error?: { path: string; message: string };
}

function readOrUndefined(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return undefined;
  }
}

export async function installAiResources(root: string): Promise<AiResourceInstallResult> {
  const plan = await planAiResources((rel) => readOrUndefined(join(root, rel)));
  const written: string[] = [];

  for (const file of plan.writes) {
    const target = join(root, file.path);
    try {
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, file.content, 'utf8');
      written.push(file.path);
    } catch (error) {
      return {
        written,
        unchanged: plan.unchanged,
        owned: plan.owned,
        error: { path: file.path, message: error instanceof Error ? error.message : String(error) },
      };
    }
  }

  return { written, unchanged: plan.unchanged, owned: plan.owned };
}
