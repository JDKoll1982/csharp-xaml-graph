# Implementation Plan: UX and Workflow-Layout Upgrade

**Scale note**: This change spans roughly 30 files across five areas: the headless workflow model, the Logic Workflows webview client, the Dependency Graph webview client, the extension host with its test doubles, and the analyzers whose findings must point at the code that produced them. A reader should watch three seams. First, the headless layer gains data (`DrawnForkArm` extent, lane basis options) that every projection view reads, so the walk change lands before the views. Second, animation is deliberately off today for a documented reason, so the motion helper has to be per-call rather than global. Third, the accuracy fixes change what the analysis reports on repositories that show the five defects, so they run against a recorded baseline and are proven finding by finding, not absorbed.

## Summary

The workflow and dependency-graph views get a coordinated upgrade in three groups: deterministic layout and lane reading for workflows, navigation and polish for the dependency graph, and editor-side affordances that turn findings into actions. Everything is built inside the existing architecture: the headless workflow layer stays free of editor imports, the two toolbars keep their row counts, and no dependency is added. Design decisions are settled in `research.md`; entity shapes are in `data-model.md`; the identifiers a test or consumer codes against are pinned in `contracts/`.

## Project Structure

```text
src/
  workflow/
    model.ts          DrawnForkArm gains exclusive stepIds; Lane/LaneMessage unchanged
    walk.ts           visitFork records the arm extent
    views/
      lanes.ts        projectSequence(sequence, options) gains lane basis + layer map
      shared.ts       unchanged exports reused by the new options
  webview/
    html.ts           3-row graph toolbar; new controls go inside existing rows
    workflowHtml.ts   5-row workflow toolbar; new selects go in the inputs row
    panel.ts          new client and host message types
    client/
      grid.ts         bandedOrder exported
      motion.ts       new: motion permission and duration
      main.ts         path scope, history, keyboard, copy prompt, banner, badges
      view.ts         findPath
      workflowCanvas.ts  ordering, ranker, breadth-first, risk spine, arm fold
      workflowStyle.ts   Ranker, lane basis and layout catalogue entries
      workflowSequence.ts lane dividers and lane basis
      workflow.ts     toolbar wiring
      workflow.css    lane dividers
  extension.ts        code actions, selection listener, git changes, excerpt
  conventions/scan.ts credential check narrows to a secret-bearing key
  workflow/
    risks.ts          thick-code-behind reuses the conventions test; spots attach by method span
    calls.ts          receiver-aware resolution, no bare name match for a library type
    detail.ts         records each drawn step's method span
  graph/
    findings.ts       an entry point's own construction is not a cycle
    profile.ts        findings.exemptions parses, validates, and reports unused entries
  graph/inspect.ts    unchanged; its evidence feeds the banner
test/
  support/vscode.ts   languages, extensions, selection emitter, git double
```

**Structure Decision**: Follow the existing split exactly. Ordering, extent, and lane projection are data and live in `src/workflow/`. Anything that reads the editor lives in `src/extension.ts` or `src/webview/panel.ts`. The webview clients stay browser-only and take their data from the message protocol.

## Call paths

```calls arm folding, from walk to canvas
  walkSequence() @ src/workflow/walk.ts:400
~   visitFork() @ src/workflow/walk.ts:250
~     drawnArm() @ src/workflow/walk.ts:242
    mountCanvas() @ src/webview/client/workflowCanvas.ts:350
~   draw() @ src/webview/client/workflowCanvas.ts:693
+     armExtent() @ src/webview/client/workflowCanvas.ts:693
```
note: The extent is written once in the walk and read once in the canvas; no view re-derives it.

```calls a quick fix, from cursor to edit
  activate() @ src/extension.ts:404
+   registerCodeActionsProvider @ src/extension.ts:404
+     actionsFor() @ src/extension.ts:404
      model.conventionViolations @ src/graph/model.ts:221
```
note: The provider reads the violation list from the last analysis, so no new scan runs.

```calls a risky branch reaching the spine
  mountCanvas() @ src/webview/client/workflowCanvas.ts:350
    layoutOptionsFor() @ src/webview/client/workflowCanvas.ts:63
+     riskSpinePositions() @ src/webview/client/workflowCanvas.ts:63
      DrawnStep.riskIds @ src/workflow/model.ts:187
```
note: Positions come from the evaluated risks already on the model.

## Reading the findings fixes

Six defects, each with a located cause, so each fix is small and each is proven by a test that
fails first.

| Defect | Where it is produced | The fix | Proven by |
| --- | --- | --- | --- |
| D1 thick code-behind judged by a page rule | `src/workflow/risks.ts` risk walk | Reuse the conventions scan's own test: exclude `Application`, `Window`, `WindowEx`, require `.xaml.cs` or a `Page`/`UserControl` base, and count the statement kinds that scan counts | `test/workflow/risks.test.ts` |
| D2 runtime connection string called a credential | `src/conventions/scan.ts` literal check | Require a secret-bearing key, and skip a literal whose every matched value is an interpolation hole | `test/conventions/scan.test.ts` |
| D3 risk spot attached to a step in another method | `src/workflow/risks.ts` nearest-step fallback | Attach only inside the step's own method span, otherwise report without a step | `test/workflow/risks.test.ts` |
| D4 a library call resolving into the workspace | `src/workflow/calls.ts` name fallback | Consume the recorded receiver: skip the fallback when it names a type the workspace does not declare | `test/workflow/calls.test.ts` |
| D5 a composition-root back-reference called a cycle | `src/graph/findings.ts` cycle pass | Do not close a group through an entry point's own construction when the only edge back is low confidence | `test/graph/findings.cycles.test.ts` |
| D6 no way to record an exception | `src/graph/profile.ts` accepted keys | Add a closed `findings.exemptions` section, and list a suppressed finding with its reason | `test/graph/profile.test.ts`, `test/webview/reports.test.ts` |

Baseline discipline: D1, D2, D3, D4, and D5 each change what the analysis reports for a repository
that shows the defect, and nothing else. SC-016 pins the no-exceptions case to a byte-identical
finding set, so every moved number is attributed to the defect it removes.

## States

```states view history, per graph session
Empty: No snapshot yet, Back and Forward are disabled. (start)
Recorded: At least one prior view state exists. shows graph
Restoring: A snapshot is being reapplied; further snapshots are not recorded.
Empty -> Recorded: any view state change
Recorded -> Restoring: Back or Forward
Restoring -> Recorded: render pass completes (proposed)
grid:
Empty | Recorded | Restoring
.     | .        | .
.     | .        | .
```
note: Any navigation action in `Recorded` records a new snapshot; `Restoring` never is.

```states arm folding, on the workflow canvas
Expanded: Every arm shows all of its steps. (start) shows workflow
Folded: One arm hides its exclusive steps behind a count badge.
Expanded -> Folded: activate an arm with exclusive steps
Folded -> Expanded: activate the folded arm
Expanded -> Expanded: refresh or reopen resets to this state (proposed)
grid:
Expanded | Folded | .
.        | .      | .
.        | .      | .
```
note: An arm with no exclusive steps stays `Expanded`.

## Screens

```screen workflow Logic Workflows
title: Logic Workflows
row:
  field: Reading mode (changed)
  field: Lane basis (new) (1)
  field: Layout (changed) (2)
  field: Ranker (new) (3)
  field: Density (changed)
  field: Labels (changed)
row:
  text: Canvas with lanes and vertical dividers (changed) (5)
  text: Decision arm count badge (new) (4)
```
1: **Lane basis.** Only meaningful in the sequence reading mode; the other modes ignore it.
2: **Layout.** The list gains the breadth-first layout and the Risk Spine ordering.
3: **Ranker.** Applies to the layered layouts only, so it is stated as inactive otherwise.
4: **Badge.** Reads as a step count, and its arm unfolds on activation.
5: **Lane dividers.** Present only while the sequence reading mode is shown.

```screen graph Dependency Graph
title: Dependency Graph
row:
  field: Sync with editor (new) (1)
  field: Changed in Git only (new) (2)
row:
  button: Back (new) (3)
  button: Forward (new)
row:
  text: Path scope in the focus bar (new) (4)
  text: Dismissible setup banner (new) (5)
row:
  list: Find Path to... | Copy AI Fix Prompt
```
1: **Sync.** Off by default, so the view never moves unasked.
2: **Changed only.** Hidden when no changed files are known.
3: **History.** Both buttons are disabled when there is nothing to move to.
4: **Path scope.** Names both endpoints and clears on `Esc`.
5: **Banner.** Appears only when no profile file exists and closes for the session.

## Constitution Check

| Principle | Verdict | Basis |
| --- | --- | --- |
| I. The Analysed Repository Is Read, Never Written | PASS | The only write is the suggested profile file, created only after the person accepts the banner, inside the opened workspace folder. Quick fixes edit only when a person applies them. |
| II. Evidence Over Inference | PASS | Every new surface cites what it already has: ordering uses recorded source lines, the risk spine uses evaluated risk findings, the path scope names the edges it highlights, quick fixes use the reported rule and line. The findings fixes serve this principle directly: a risk spot now cites a step only when that step's own method contains its line, a library call no longer resolves into the workspace by name, and a suppressed finding still appears with its reason. |
| III. Behaviour-Preserving Defaults | PASS | Sync with editor defaults off, the lane basis defaults to declaring type, ordering is a stable sort over existing data, and every new control has the pre-change behaviour as its default. The five accuracy fixes do change reported findings, which this principle requires be proven rather than absorbed: SC-016 pins a no-exceptions repository to a byte-identical finding set, and each fix is proven by a test that fails without it. |
| IV. Verification Gates Before "Done" | PASS | `npm run typecheck`, `npm test`, `npm run coverage`, and `npm run selftest` all run before completion, and the coverage thresholds are unchanged. |
| V. Self-Contained and Local | PASS | No dependency is added; the Git integration is reached through the editor's own extension registry, and its absence degrades to no badges. Nothing leaves the machine. |
| VI. Plain Language, and Documentation in the Same Change | PASS | New copy names the thing acted on, and the README, command table, and spec artifacts move with the change. |

No violations, so no Complexity Tracking section.

## Phase 1 design artifacts

- `data-model.md` — the reshaped arm, lane basis options, view state, path scope, history entry, suggestion, and changed-set types.
- `contracts/` — the toolbar and message contracts, with every pinned identifier copied from the spec's Verbatim Constraints.
