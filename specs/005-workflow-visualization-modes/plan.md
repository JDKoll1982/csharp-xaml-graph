# Implementation Plan — Logic Workflows Visualization Modes

**Scale note**: this change spans the goal-free analysis layer, the sequence walk, the webview client, the markup, the stylesheet and the test suite: roughly fourteen files across four areas. A reader should watch two things as they read: that the drawn model gains only fields the walk already knows, and that every new view is a pure projection of one drawn sequence rather than a second analysis.

## Summary

Read one static sequence four ways instead of one: a calm Flow map with collapsible groups and an overview strip, a numbered Trace outline with an inspector, a branch-first Decisions view, and a Sequence (swimlane) timeline. A single page-level selection, search and kind filter feed all four, so switching views keeps the reader's place.

The technical shape is the one the feature already uses: pure functions in `src/workflow/` project a `DrawnSequence` into view data, and dumb DOM renderers in `src/webview/client/` draw that data. Two evidence-preserving fields are added to the drawn model where the walk already holds the fact: the declaring type on a step and the fork kind. Nothing new decides what the code does; the views only change how it is read.

## Project Structure

```text
src/workflow/
  model.ts            add declaringType to DrawnStep, kind to DrawnFork, view-data types
  walk.ts             populate both new fields from the values already in hand
  views.ts            new: project a DrawnSequence into groups, trace rows, path tree, lanes
  decisions.ts        shared step-kind vocabulary and presets (unchanged behaviour)
src/webview/
  workflowHtml.ts     view selector, overview strip, trace/decisions/sequence hosts, tabs
  client/workflow.ts  page state: mode, selection, search, filters; one render pipeline
  client/workflowCanvas.ts   select on tap, reveal on double tap, collapsed group nodes
  client/workflowTrace.ts    new: numbered outline and inspector
  client/workflowPath.ts     new: branch-first decision view
  client/workflowSequence.ts new: swimlane lanes and message arrows
  client/workflowStyle.ts    new tables: modes, path focus, metric labels
  client/workflow.css        layout for the four modes and the narrow-panel drawer
test/workflow/views.test.ts      new: projections, identity, ordering, filters
test/webview/workflowModes.test.ts new: mode switching, selection sync, keyboard
```

**Structure Decision**: keep the headless-projection rule the constitution requires. Everything that decides *what is shown* lives under `src/workflow/` and imports nothing from `vscode`; everything that decides *how it looks* is a renderer taking a host element, the projection and an `onSelect` callback, exactly as the decisions and risks lists do today.

## Call paths

```calls one sequence becomes four view data sets
  openSequence() @ src/workflow/index.ts:68
~   walkSequence() @ src/workflow/walk.ts:381
+   stepDeclaringType() @ src/workflow/walk.ts:159
~   visitFork() @ src/workflow/walk.ts:245
+   projectFlow() **new** @ src/workflow/views.ts
```
note: the walk gains two assignments, not new traversal; risk spots still arrive from `openSequence` after the walk, so every projection runs on the returned sequence.

```calls selecting a record reaches every view
  renderCurrent() @ src/webview/client/workflow.ts:452
~   mountCanvas() @ src/webview/client/workflowCanvas.ts:333
+   selectRecord() @ src/webview/client/workflow.ts:452
+   renderTrace() **new** @ src/webview/client/workflowTrace.ts
+   renderPath() **new** @ src/webview/client/workflowPath.ts
+   renderLanes() **new** @ src/webview/client/workflowSequence.ts
```
note: selection moves out of the canvas into page state; `select` keeps its current meaning (open a sequence from the tree), so record selection stays client-side and the host protocol does not change.

```calls switching view mode
  renderWorkflowHtml() @ src/webview/workflowHtml.ts:133
+   modeRows() @ src/webview/workflowHtml.ts:133
+   setMode() @ src/webview/client/workflow.ts:452
~   renderCurrent() @ src/webview/client/workflow.ts:452
```
note: the mode survives a sequence change; the expanded-handler and collapsed-group sets are dropped when a different sequence arrives.

## States

```states the modes the reader moves between
Flow: Default map with groups and overview. (start) shows flowview
Trace: Numbered outline with inspector. shows traceview
Decisions: Branch-first decision view.
Sequence: Swimlane timeline by declaring type.
Flow -> Trace: switch mode
Trace -> Decisions: switch mode
Decisions -> Sequence: switch mode
Sequence -> Flow: switch mode
grid:
Flow     | Trace   | Decisions | Sequence
.        | .       | .         | .
.        | .       | .         | .
```
note: mode switches freely in any direction, so only four of the arrows are drawn; selection, search and filters are unchanged by a switch.

```states what a reader can do to a group
Expanded: Every original step is visible. (start)
Collapsed: One card stands for its members.
Collapsed -> Expanded: expand
Expanded -> Collapsed: collapse
grid:
Expanded | Collapsed | . | .
.        | .         | . | .
.        | .         | . | .
```
note: collapse never hides a selection, it reports that the selection is inside the card.

## Screens

```screen flowview Flow map
title: Logic Workflows
row:
  field: View mode (new) (1)
  button: Show all steps (new) (2)
row:
  text: Overview strip: entry, steps, decisions, unresolved, boundary, risks (new) (3)
  button: Kinds (changed)
row:
  text: File frames and collapsed group cards (changed) (4)
  text: Canvas with zoom, minimap, legend (changed)
row:
  text: Inspector for the selected record (changed) (5)
```
1: **One selector, four modes.** Each mode keeps the existing toolbar controls that still apply.
2: **Restores the full picture.** It expands every collapsed group without changing filters.
3: **Counts that filter.** Clicking a metric focuses the matching records in every view.
4: **Defensible groups only.** A card shows label, step, file, decision and risk counts, and never a group the model cannot defend.
5: **Persistent inspector.** It describes the same record the canvas, outline and lists point at.

```screen traceview Trace outline
title: Logic Workflows
row:
  text: Numbered rows: name, kind icon, file and line, state badges (new) (1)
  button: Next step / Previous step (new) (2)
row:
  text: Inline decisions with arm labels and targets (new) (3)
  list: Decisions | Risks (changed) (4)
row:
  text: Inspector with type, location, flags, callers, risks (new) (5)
```
1: **One row per record.** Order is the walk order, not an alphabetised list.
2: **Move without scrolling.** Next decision and next risk sit beside the step actions.
3: **Only recorded arms.** Unknown targets are named as unknown, never given a destination.
4: **Counts in the tabs.** Clicking an item selects and scrolls to its row.
5: **Full identity where known.** The declaring type is shown when the call supplied one.

## Constitution Check

| Principle | Assessment | Basis |
| --- | --- | --- |
| I. The analysed repository is read, never written | PASS | The views read `DrawnSequence`; no analyser writes to a workspace. Export stays the only write and keeps its save dialog. |
| II. Evidence over inference | PASS | Groups collapse only handler bodies, proven ownership blocks and recorded repeats; the two new fields are copied from `MethodCall.ownerType` and `Fork.kind` at the point they are known; loop extent is not invented. |
| III. Behaviour-preserving defaults | PASS | Analysis output, entry points, call resolution, risk rules and export payloads are unchanged; the new fields are additive and not exported. |
| IV. Verification gates before done | PASS | Typecheck, tests, coverage, self-test and validate all run; coverage thresholds stay at lines 94, statements 94, branches 85, functions 94. |
| V. Self-contained and local | PASS | No new dependency; Cytoscape, plain DOM, CSS and the existing theme variables are enough. |
| VI. Plain language, documentation in the same change | PASS | Mode names, empty states, legends and the inspector use the reader's words, and the README section for Logic Workflows is updated in the same change. |
