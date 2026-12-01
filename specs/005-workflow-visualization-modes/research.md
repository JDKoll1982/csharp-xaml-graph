# Research — Logic Workflows Visualization Modes

## What the current checkout actually does

The workflow feature already separates analysis from drawing, and the separation is worth keeping:

- `src/workflow/model.ts` holds every shape the feature agrees on. `DrawnStep` (line 168) carries `id`, `label`, `type` (`step` or `on`), `method`, `file`, `line`, `boundary`, `unresolved`, `repeats`, `callerCount`, `riskIds` and optional `children`. `DrawnForkArm` (191), `DrawnFork` (198) and `DrawnSequence` (248) complete the projection.
- `src/workflow/walk.ts` builds that projection. `visitStep` (159) creates a step per call, `visitFork` (245) creates a fork with one arm per labelled branch, `drawHandler` (115) walks a subscribed handler into `children`.
- Identity is positional: a step is `step-<n>` in walk order, a fork is `fork-<n>`, an arm is `arm-<fork>-<index>`. Two same-named calls are therefore already distinct records, which satisfies FR-030 with no work.
- `src/workflow/decisions.ts` already projects and filters a drawn sequence (`decisionRows`, `filterByKinds`, `visibleSequence`) and holds the step-kind vocabulary and presets that markup and client share. That is the pattern the new views follow.
- `src/webview/client/workflow.ts` owns module state (`expanded`, line 89) and one render path (`renderCurrent`, 452; `drawSequence`, 458). `workflowCanvas.ts` wraps Cytoscape (`mountCanvas`, 333) and switches a single tap into a source reveal (518).
- `src/webview/workflowPanel.ts` forwards five message types, and `src/webview/workflowHtml.ts` builds all markup with stable ids.

Facts the spec did not have, found by reading:

1. The drawn model drops the declaring type. `MethodCall.ownerType` exists, but `visitStep` writes only the bare call name into `label` and `method`. The Sequence view has nothing to read, so the walk must keep the value it is already holding.
2. The drawn model drops the fork kind. `Fork.kind` distinguishes `if` from `switch` in `detail.ts`, but `visitFork` keeps only the guard text, and a `try` is pushed through the same function with the guard `try`.
3. A loop leaves no trace beyond `repeats = true` on the first step of its body. There is no loop start, end or extent in the drawn model.
4. Handler nesting is one level deep. `children` exists only on `on` steps.
5. Selection lives inside the canvas. The page has no `selectedId`, so the side lists can push a selection into the canvas but nothing else can read it.
6. `filterByKinds` filters steps and forks and leaves `riskSpots` untouched, so the Risks list can describe steps that are currently hidden.
7. A single tap on a node already opens source, and a double tap on an edge already has a handler elsewhere in the extension, so Cytoscape's `dbltap` is available and proven.

## Decisions

### D1 — Four views are pure projections, not four renderers with their own logic

**Decision**: add `src/workflow/views.ts` exporting `projectFlow`, `projectTrace`, `projectDecisions` and `projectSequence`, each taking a `DrawnSequence` and returning plain data.

**Rationale**: the existing code already proves this shape works, and it keeps every rule about what may be shown inside a module that imports nothing from `vscode`, which the constitution requires. The renderers stay small enough to test against literal fixtures.

**Alternatives considered**: extending `decisions.ts` with all four projections, which would have made one file the home of unrelated view data; building view logic inside the client, which would put testable rules in a module that only runs inside a webview.

### D2 — Keep the declaring type and the callee the walk already has

**Decision**: add an optional `declaringType` and an optional `calleeStepId` to `DrawnStep`. The declaring type is copied from `node.call.ownerType` in `visitStep` and from the handler's declaring type in `drawHandler`; the callee id is the first step drawn inside the callee's body, recorded immediately after that body is walked. Each is left undefined when the walk did not produce the fact.

**Rationale**: both values are present in the walk and are discarded today. Copying them at the point they are known satisfies the constitution's evidence rule; deriving a callee from the next record in walk order would draw an arrow that the model never recorded.

**Alternatives considered**: reconstructing ownership from `WorkflowIndex.typeFiles`, which maps a type to a file, not a call to a type, and would guess when two types share a file; and inferring the callee from walk adjacency, which is right only when the callee body happens to be drawn inline.

### D3 — Carry the fork kind, and say plainly that loops have no extent

**Decision**: add `kind` to `DrawnFork` (`if`, `switch` or `try`) from the value `detail.ts` already parsed. Do not add loop records. A loop is shown by its existing repeat marker on the first body step.

**Rationale**: the fork kind is a fact the walk throws away, and the Decisions and Sequence views need it to tell a conditional from an exception path. The loop extent is genuinely absent, and inventing start and end lines would break the "unresolved rather than guessed" rule. A repeat marker is the honest statement of what the model knows.

**Alternatives considered**: teaching the walk to record loop bounds. It is a real change to what the analysis holds, is not needed to satisfy any user story, and would need its own evidence tests. Recorded as a future option rather than smuggled in here.

### D4 — One selection in the page, pushed into every view

**Decision**: hold `selectedId` in the page module alongside `mode`, `search` and `kinds`. A single `selectRecord(id)` writes it and re-renders the inspector and the active view. The canvas keeps drawing the highlight, but no longer owns the value.

**Rationale**: FR-022 cannot be met while each surface keeps its own idea of what is selected. The page is the only place that sees all of them.

**Alternatives considered**: passing a selection store through every renderer, which adds an abstraction for four call sites.

### D5 — Single click selects, double click reveals, in every view

**Decision**: change the canvas tap handler to select, and add a `dbltap` handler that posts `reveal`.

**Rationale**: FR-023 requires the change, and the same `dbltap` gesture is already used in the dependency panel, so the interaction is consistent inside the extension.

**Alternatives considered**: keeping single-click reveal on the canvas and using double click only in new views. Two different click meanings in one panel is worse than one changed meaning.

### D6 — A group is only what the model can defend

**Decision**: the Flow view collapses exactly three things: the children of an `on` step, a recorded repeat or caller-count step, and a run of four or more consecutive steps that share both file and declaring type without crossing a fork. The entry step is never collapsed.

**Rationale**: FR-003 forbids invented phases. These three rest on facts the walk records or the call supplies. The minimum run length keeps the map from becoming a single card.

**Alternatives considered**: collapsing by label prefix, which is the exact inference the spec forbids.

### D7 — Reuse the preset vocabulary for the Decisions focus choices

**Decision**: map the four pinned focus labels onto the existing presets in `decisions.ts` through a table in `views.ts`. Do not create a second filter path.

**Rationale**: two vocabularies for one filter is how counts start disagreeing. The pinned labels are presentation; the preset keys stay the behaviour.

**Alternatives considered**: renaming the presets to the pinned labels, which would break the existing Kinds flyout copy and its tests.

### D8 — Counts describe what is visible, and say what is hidden

**Decision**: every count in the overview strip, the tabs and the inspector is computed from the visible projection. The Risks tab adds one muted line stating how many spots belong to steps the current filter hides.

**Rationale**: FR-024 requires counts to describe the visible projection. Naming the hidden remainder keeps the reader from believing the sequence is clean.

**Alternatives considered**: filtering the risk list with the steps, which would silently hide findings the reviewer may care about most.

### D9 — The narrow panel moves the inspector, it does not shrink the view

**Decision**: keep the existing `Hide details` control and add a media query that turns the side column into an overlay drawer below 720 pixels. The inspector in Trace and the details in every mode live in that column.

**Rationale**: FR-026 asks for a drawer rather than a squeezed outline. It reuses the control that already exists.

**Alternatives considered**: a tab in the toolbar, which would compete with the mode selector for the same row.

### D10 — Additive model fields need no export work, and are proven by tests

**Decision**: leave `src/workflow/export.ts` untouched. It lists fields explicitly, so the new fields cannot leak into a report. Add one test that the exported sequence JSON is unchanged apart from nothing.

**Rationale**: FR-028 keeps export stable, and the exporter's explicit field list already guarantees it. A test turns the guarantee into a checked fact.

**Alternatives considered**: adding the declaring type to exports, which would change a contract nobody asked to change.

## External facts and where they come from

- Cytoscape supports a `dbltap` gesture; this repository already uses it at `src/webview/client/main.ts:2060`, so no external claim rests on the documentation alone.
- VS Code theme variables are read through `src/webview/client/theme.ts`, which resolves the editor variables with luminance-based fallbacks, so the new views inherit light and dark support without a new mechanism.
