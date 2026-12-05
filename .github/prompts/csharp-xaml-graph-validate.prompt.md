---
description: 'Validate all 3 extension features (dependency, conventions, workflow logic) against the codebase and write a false-findings report.'
mode: agent
---
<!-- csharp-xaml-graph: generated AI resource; edits are replaced on the next update. -->

# Validate C#/XAML Extension Findings

Run the extension across all three features (**Dependency**, **Conventions**, and **Workflow Logic**)
using `csharpXamlGraph_auditSnapshot` (or `node <extension-folder>/out/query.js . --validate-all`).

Verify the findings against the actual C#/XAML files in this workspace. Do **not** explore
why the extension failed—only report **where** it produced false findings so the extension
can be updated.

Write the report to `csharp-xaml-graph.false-findings.md` following `.github/skills/csharp-xaml-graph-validate/SKILL.md`.
