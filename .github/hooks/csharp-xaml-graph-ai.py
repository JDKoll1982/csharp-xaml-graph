# csharp-xaml-graph: generated AI hook; edits are replaced on the next update.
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
    """True when the workspace is this extension's own checkout, where `npm run compile` builds the CLI."""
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
        return ' The headless CLI is at {0}; run `node "{0}" <repo> {1}`.'.format(found, '|'.join(CLI_FLAGS))
    if own_checkout():
        return (
            ' The headless CLI (`out/query.js`) is not built; prompt the user to generate it with '
            '`npm run compile` in this checkout, then retry.'
        )
    return (
        ' The headless CLI (`out/query.js`) was not found; prompt the user to install or update the '
        'C#/XAML Dependency Graph extension so it ships `out/query.js`, then retry.'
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
            'For finding validation, use `.github/skills/csharp-xaml-graph-validate/SKILL.md` '
            'and report where false findings occur without debugging why.'.format(cli_hint())
        )
    else:
        print(json.dumps({}))
    return 0

if __name__ == '__main__':
    raise SystemExit(main())
