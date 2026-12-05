---
name: csharp-xaml-graph-validate
description: 'Validate C#/XAML Dependency Graph extension findings against the actual codebase across all 3 features (dependency, conventions, workflow logic) and report any false findings without investigating root causes.'
---
<!-- csharp-xaml-graph: generated AI resource; edits are replaced on the next update. -->

# Validate Extension Findings Against the Codebase

Use this skill when asked to validate the extension's findings or audit its accuracy.

## Rules

1. **Cover all 3 features**:
   - **Dependency**: `cycle`, `dead-binding`, `unbound-view`, `unused-type`, `unused-member`
   - **Conventions**: violations from the convention scan
   - **Workflow logic**: sequence entry points, traced steps, forks, and `riskSpots`
2. **Verify against actual source files**: open/read the referenced `.cs`, `.xaml`, or
   project files to check whether each finding is a true positive or a **false finding**.
3. **Do NOT investigate why the extension failed**: do not debug parser internals or
   extension source code to explain the bug. Only report **where** the extension failed
   and what the actual codebase contains.

## Steps

1. Gather findings using `csharpXamlGraph_auditSnapshot` (or `node <extension-folder>/out/query.js <repo> --validate-all`).
   If a feature has many findings, also inspect representative items with
   `csharpXamlGraph_findings`, `csharpXamlGraph_conventions`, and `csharpXamlGraph_workflows`.
2. Check each finding (or a thorough sample if the repo is huge, noting the sample size)
   against the actual file and line in the repository.
3. Write the report to `csharp-xaml-graph.false-findings.md` at the workspace root with
   one section per feature (`## Dependency`, `## Conventions`, `## Workflow Logic`).

## Report Format (`csharp-xaml-graph.false-findings.md`)

For each false finding, record:
- **Feature**: Dependency | Conventions | Workflow Logic
- **Rule / Kind**: exact rule id or finding kind
- **Target / Symbol**: type, member, or sequence id
- **Location**: `file:line`
- **Extension Claimed**: summary of the reported finding
- **Actual Codebase**: what the source file actually shows

Include a short summary table at the top with counts checked vs. false findings per feature.
