# Implementation Plan: Logic Workflows

**Feature Branch**: `003-logic-workflow-map`

**Scale note**: This change spans the C# parser, a new analysis surface, a new panel with its own client bundle, a new command, and tests across all of them — roughly 16 files in four areas. A reader should watch two seams: the parser stays additive so the type graph is byte-identical, and the workflow pass owns its own state so the graph cannot be changed by it.

## Summary

Add a Logic Workflows panel, opened by its own command, that lists every sequence in the repository by folder and start kind and draws the chosen one from its entry point to its end, with each fork labelled and risk spots on both the drawing and a side panel.

The design note's chosen split is what this plan implements: the normal parse gains a cheap, opt-in method-to-call-name index, and everything expensive — guards, arms, event subscriptions, risk rules — is read on demand from only the files a sequence touches. The parser change is purely additive: `TypeDecl.calls` keeps its exact current meaning and the graph output is unchanged. The new view is a second singleton panel with its own webview bundle, reusing the CSP and asset conventions the existing panel already follows.

## Project Structure

```text
src/
  graph/
    csharp/parser.ts        + opt-in method-call index on CSharpFile (additive; existing fields untouched)
  workflow/                 new — headless, imports nothing from vscode
    model.ts                types: entry point, sequence, step, fork, arm, risk spot, risk rule
    calls.ts                flat method-call records, indexed by owning method
    detail.ts               per-file ordered statements, forks, subscriptions, loops
    entrypoints.ts          entry points from XAML bindings, lifecycle overrides, app constructor
    tree.ts                 folder -> start kind -> sequence, with counts
    walk.ts                 one sequence: caps, shared sub-path counts, recursion cut, boundary, unresolved
    risks.ts                the seven risk rules, shaped like the convention catalogue
    index.ts                build the index, open a sequence, given an injected file reader
  webview/
    workflowPanel.ts        new — WorkflowPanel singleton and message handling
    workflowHtml.ts         new — page skeleton and CSP, reusing makeNonce from html.ts
    client/
      workflow.ts           new — tree, cytoscape layered-tb canvas, side panel, filters
      workflow.css          new — styles for the workflow page
  extension.ts              + command registration, workflow cache beside the model, file reader
package.json                + contributes.commands, activationEvents, menu row
scripts/build.mjs           + second webview entry out/webview/workflow.js
test/
  workflow/                 new — calls, detail, entrypoints, tree, walk, risks, index
  webview/workflowPanel.test.ts  new — protocol and lifecycle
  graph/csharpParser.test.ts     unchanged — must keep passing as written
```

**Structure Decision**: the analysis lives under `src/workflow/` with no editor imports, matching the constitution's editor boundary, so it is testable headlessly like `src/graph/`. The panel and its page live beside the existing ones in `src/webview/` and reuse `makeNonce` and the `out`-scoped `localResourceRoots` rather than introducing a second convention.

## Call paths

```calls opening the view
  register @ src/extension.ts:363
+   csharpXamlGraph.showWorkflows @ src/extension.ts:363
+     WorkflowPanel.show **new** @ src/webview/workflowPanel.ts
+     buildWorkflowIndex **new** @ src/workflow/index.ts
+       discoverEntryPoints **new** @ src/workflow/entrypoints.ts
+       buildTree **new** @ src/workflow/tree.ts
~   GraphPanel.show @ src/webview/panel.ts:88
```
note: The existing panel is untouched; the new one is a sibling singleton with its own view type and title.

```calls opening a sequence
+ WorkflowPanel.onMessage **new** @ src/webview/workflowPanel.ts
+   openSequence **new** @ src/workflow/index.ts
+     parseFileDetail **new** @ src/workflow/detail.ts
+     walkSequence **new** @ src/workflow/walk.ts
+     evaluateRisks **new** @ src/workflow/risks.ts
```
note: Only the files on the chosen sequence are read and parsed; the cached graph model is never rebuilt.

```calls normal analysis
  analyse @ src/extension.ts:336
~   analyzeWorkspace @ src/graph/analyze.ts:83
~     collectCalls @ src/graph/csharp/parser.ts:350
```
note: `collectCalls` keeps its behaviour. The new index is a separate opt-in walk over the same tree, so the graph's calls, edges and findings do not move.

## States

```states the workflow page
Browsing: The tree is shown, nothing chosen yet. (start) shows workflow
Loading: A sequence was chosen and its files are being read. shows workflow
Drawn: The sequence is on the canvas and the panel lists its decision points. shows workflow
Truncated: The drawing stopped at the step cap and says so. shows workflow
Failed: A file on the sequence could not be read; the reason is shown and the tree stays. shows workflow
Browsing -> Loading: choose a sequence
Loading -> Drawn: steps returned
Loading -> Truncated: cap reached
Loading -> Failed: read error
Drawn -> Loading: choose another sequence
Truncated -> Loading: choose another sequence
Failed -> Loading: choose another sequence
grid:
Browsing | Loading | Drawn
Failed   | Truncated | .
```
note: Refresh returns any state to Loading, and a discarded sequence leaves the tree in Browsing.

## Screens

```screen workflow Logic Workflows
title: Logic Workflows
row:
  text: Tree of folders, then start kinds, then sequences, each with its count (new)
  text: Canvas drawing the chosen sequence top to bottom (new)
  text: Side panel of decision points and risk spots (new)
  button: Refresh (new)
  text: The analysed workspace folder (new)
list: All steps | Risky only
text: Rows give file and line, the guard, and what each arm leads to (new)
text: Risk rows name the rule and explain it in plain words (new)
text: Truncated sequences say how far they were drawn (new)
```
1. **Tree.** Folder counts total their start kinds, and start kinds count their sequences; a folder with no entry point is absent.
2. **Canvas.** Forks draw both arms with the guard on the arm; a loop is a repeat marker on the step, never a fork.
3. **Side panel.** Choosing a row selects its fork; choosing a step opens the source at that line.
4. **Refresh.** Names the analysed folder and re-reads only what it needs when sources changed.
5. **Honesty.** A step that leaves the workspace is marked at the boundary; an unresolvable call is drawn unresolved rather than guessed.

## Constitution Check

| Principle | Verdict | Basis |
| --- | --- | --- |
| I. The analysed repository is read, never written | PASS | The view only reads sources. Nothing in this plan writes to the analysed folder; no profile, export or request is created by the feature. |
| II. Evidence over inference | PASS | FR-015 forbids a guessed edge and draws the unresolved call instead. FR-008 and SC-011 require every arm to carry the guard that leads to it, and FR-007 requires the spine to follow real calls. |
| III. Behaviour-preserving defaults | PASS | FR-027 and SC-008 hold the graph and the existing suite fixed. The parser change is a new opt-in field, so a workspace with no profile produces the same nodes, edges and findings. |
| IV. Verification gates before "done" | PASS | The verification plan runs `npm run typecheck`, `npm test`, `npm run coverage` and `npm run selftest`, and compares the recorded baseline before and after. |
| V. Self-contained and local | PASS | No new runtime dependency: the existing grammar, `web-tree-sitter`, `htmlparser2` and Cytoscape. `src/workflow/` imports nothing from `vscode`, keeping it headless like `src/graph/`. |
| VI. Plain language, documentation in the same change | PASS | Risk titles and details are written as plain sentences (FR-024, FR-026). The README command table and the panel tab's command table gain the new command in the same change. |

No violations, so no Complexity Tracking table.
