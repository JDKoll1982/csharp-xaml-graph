---
description: 'Use the C#/XAML Dependency Graph extension tools and CLI to search C#/XAML repositories faster across Dependency, Conventions, and Workflow Logic.'
applyTo: '**/*.cs,**/*.xaml,**/*.csproj'
---
<!-- csharp-xaml-graph: generated AI resource; edits are replaced on the next update. -->

# Fast C#/XAML Repository Search with C#/XAML Dependency Graph

When exploring, searching, or reviewing a C# / XAML / WinUI 3 repository, prefer the
extension's indexed tools or headless CLI over broad text greps. They give you resolved
types, XAML bindings, DI registrations, convention violations, and call-chain workflows
in one call.

## 1. VS Code Language Model Tools (Copilot Chat / Agent Mode)

- `csharpXamlGraph_summary` — Overview of node layers, edge kinds, dependency findings,
  convention violations, and workflow entry points across the workspace.
- `csharpXamlGraph_searchTypes` — Search types by name, file, layer (`view`, `viewmodel`,
  `service`, `model`, `external`), or module, or inspect a type's `hops`-deep dependency
  neighborhood.
- `csharpXamlGraph_findings` — Query dependency graph findings (`cycle`, `dead-binding`,
  `unbound-view`, `unused-type`, `unused-member`).
- `csharpXamlGraph_conventions` — Query Microsoft-cited convention violations by category,
  rule, severity, or file.
- `csharpXamlGraph_workflows` — List/search entry points (`Command`, `UI event`, `Lifecycle`,
  `Background`) or trace a sequence's steps, decision forks, and risk spots.
- `csharpXamlGraph_risks` — List every risk spot the rules found in every C# file of the
  repository, not just one sequence's files; filter by rule, severity, file or text.
- `csharpXamlGraph_auditSnapshot` — Collect findings from all 3 features (dependency,
  conventions, workflow logic) in one snapshot for codebase validation.

## 2. Headless CLI (Terminal / Copilot CLI)

The CLI ships as `out/query.js` inside the extension folder (or in its own checkout). When
the extension's checkout is the workspace it is `./out/query.js`; otherwise resolve it from
the installed extension folder (`<extensions>/*csharp-xaml-graph*/out/query.js`, overridable
with the `CSHARP_XAML_GRAPH_CLI` environment variable) and run the commands below from that
folder so the relative path resolves. When no `out/query.js` exists, ask the user to have it
generated — `npm run compile` in this checkout, or install/update the extension:

```bash
node out/query.js <repo-path> --summary
node out/query.js <repo-path> --search <term> [--layer view|viewmodel|service|model|external] [--limit 25]
node out/query.js <repo-path> --type <TypeName> [--hops 2]
node out/query.js <repo-path> --findings [--kind cycle|dead-binding|unbound-view|unused-type|unused-member] [--severity high|medium|low]
node out/query.js <repo-path> --conventions [--category naming|layout|async|xaml|mvvm|dependency-injection|data|project] [--rule <substr>] [--file <substr>]
node out/query.js <repo-path> --workflows [--query <term>] [--start-kind <kind>] [--limit 2000]
node out/query.js <repo-path> --sequence <id-or-label>
node out/query.js <repo-path> --risks [--rule <substr>] [--severity high|medium|low] [--file <substr>]
node out/query.js <repo-path> --validate-all [--out csharp-xaml-graph.snapshot.json]
```

## 3. Validating Findings Against the Codebase

When asked to validate the extension's findings, use the `csharp-xaml-graph-validate` skill.
It ships a script that collects the snapshot for you:

```powershell
pwsh -File .github/skills/csharp-xaml-graph-validate/scripts/Invoke-FindingsValidation.ps1 -RepoPath .
```

Verify each reported finding against the actual C#/XAML files across **all three features** and
write a report of any false findings. Do **not** investigate why the extension failed—only report
**where** it failed so the extension can be updated.
