# C#/XAML Graph — Logic Workflow Visualization Proposals

**Purpose:** Improve the readability and navigation of long Logic Workflows sequences without weakening the static-analysis evidence or changing what the extension claims to know.

## What the repository already has

The current Logic Workflows feature already has a separate webview bundle and a shared workflow model. Its current UI is orchestrated by `src/webview/client/workflow.ts`; the Cytoscape renderer is `src/webview/client/workflowCanvas.ts`; the sequence tree, decision list, risk list, and styling live in `workflowTree.ts`, `workflowDecisions.ts`, `workflowRisks.ts`, and `workflow.css` respectively. The renderer already supports top-down and left-to-right layered layouts, force/radial/grid/circle arrangements, density and label controls, grouping, search highlighting, source reveal, minimap/zoom, and selected-step/fork highlighting.

The model already distinguishes:

- ordinary steps and event-subscription (`on`) steps;
- decision forks, their labels, nullable target step IDs, and whether arms rejoin;
- boundary calls, unresolved calls, repeats, caller counts, and risk IDs;
- nested handler steps for expandable event handlers;
- truncation state and risk spots.

Do not replace this analysis model or reinterpret a static call walk as a runtime trace. The proposed work is a better set of ways to *read the same evidence*.

## Recommendation

Make **Proposal 1 — Focused Flow Map** the default view, then add **Proposal 3 — Trace Explorer** as the fastest alternative for long sequences. Add Proposal 4 for people investigating conditions and error paths. Proposal 2 is the most visually expressive, but it may require enriching `DrawnStep` with the declaring type because the current drawn-step contract carries `method`, `file`, and `line` but does not explicitly expose the method's owner type.

Treat these as view modes over one selected sequence, not separate analysis passes. Keep the current sequence picker and make the active step selection, filters, and source navigation synchronize across modes.

---

# Shared implementation rules

Use these rules for every prompt below:

1. **Inspect before editing.** Read the current workflow model, walk/build logic, renderer, CSS, tests, and relevant HTML before proposing edits. Confirm the actual current branch and file names. Do not assume the README is a perfect description of the current checkout.
2. **Preserve evidence.** Do not invent missing calls, owners, branch arms, rejoin points, execution order, or runtime outcomes. A workflow is static analysis. Preserve unresolved and boundary states as explicit facts.
3. **Preserve identity.** Every visible aggregate must retain the IDs of the original steps/forks it represents. Expanding an aggregate must reveal the original records, in their original order, with exact file and line information.
4. **Do not deduplicate by label alone.** Two calls with the same method name may be different call sites. Only compress repeats when the existing model explicitly marks a repeat, recursion cut, caller count, or another verified grouping relationship.
5. **Keep interactions consistent.** Selecting a step or decision should highlight it, update the inspector, and preserve the existing VS Code source-reveal action. Search, kind filters, risk filters, zoom, and export must not disagree with the visible projection.
6. **Fit VS Code.** Use VS Code theme variables, support light and dark themes, keyboard navigation, visible focus states, tooltips that do not block clicks, and narrow panel widths. Avoid a toolbar that grows into several crowded rows.
7. **Keep dependencies stable.** Reuse Cytoscape.js for graph views and ordinary HTML/CSS/SVG for list or sequence views unless a concrete limitation justifies a new dependency. Do not add a large charting library for decorative effects.
8. **Test the semantics, not just pixels.** Add headless tests for grouping, visibility, branch targets, joins, repeated steps, missing targets, source identity, and selection synchronization. Add webview tests for interaction and responsive layout. Run the repository's existing typecheck, build, test, self-test, and coverage commands; do not lower coverage guards to make the change pass.

---

# Prompt 1 — Focused Flow Map (recommended default)

```text
You are updating the public VS Code extension in this repository: csharp-xaml-graph.

Goal: redesign the Logic Workflows canvas so a long call sequence is immediately understandable. The current view can show many individual step nodes and crossing branch connectors at once. Replace the default “everything expanded” experience with a progressive-disclosure flow map while preserving access to every original step and fork.

Start by inspecting the current checkout. Read the workflow model and sequence-walk implementation, then inspect:
- src/webview/client/workflow.ts
- src/webview/client/workflowCanvas.ts
- src/webview/client/workflowStyle.ts
- src/webview/client/workflow.css
- src/webview/client/workflowTree.ts
- the workflow tests and webview tests
Confirm exact current paths before editing.

Design:
1. Keep the entry point visually prominent at the top/left and make the normal path easy to follow.
2. Collapse only defensible groups: for example, a nested event-handler body, a contiguous block whose ownership can be proven from model data, or an explicitly repeated/caller-count group. Do not infer semantic “phases” from method names.
3. Represent a collapsed group as a compact card with its label, step count, source-file count, decision count, and risk count. Clicking it expands the original steps in place; collapsing it must preserve the group position and selection.
4. Keep decision points visually distinct from method-call steps. Put branch labels directly beside the branch they describe. Use clear join markers for arms whose model says they rejoin. Do not draw a join that the data does not support.
5. Make unresolved, boundary, repeat, and risk states visible without relying on colour alone. Use distinct icon/shape/line treatments and a compact legend.
6. Keep the minimap, fit/reset, zoom, search, kind presets, and source reveal. When a filter changes, do not unnecessarily rearrange unaffected nodes.
7. Add a concise overview strip above the canvas: entry point, step count, decision count, unresolved/boundary counts, and risk count. Each metric should be clickable to focus/filter the relevant items.

Interaction:
- Single click selects a step/group/fork and updates a persistent inspector.
- Double click a step opens its file and line through the existing VS Code message path.
- Enter/Space activates focused items; Escape clears focus or closes transient UI.
- Search highlights and navigates to matches; it must not silently remove context needed to understand a branch.
- A “Show all steps” action restores the fully expanded view.

Implementation constraints:
- Keep the existing DrawnSequence / DrawnStep / DrawnFork contract unless a specific missing field is demonstrated.
- Every group must carry the original IDs it represents. Expanding must restore every original step and fork exactly once.
- Do not collapse solely because labels match.
- Do not replace the static workflow walk or claim runtime execution.
- Reuse Cytoscape and the current theme system.

Tests and acceptance:
- A 60–100 step synthetic sequence opens with a readable overview rather than a tall wall of equally weighted nodes.
- Expanding and collapsing groups preserves original step order, fork targets, risk IDs, and source file/line.
- Repeated names at distinct call sites remain distinct unless the model explicitly marks a repeat relationship.
- Selecting a step in the canvas, tree, inspector, or risk list selects the same source record everywhere.
- Light and dark themes remain readable; the layout works in narrow and wide panels.
- Existing workflow semantics and export output remain unchanged unless a separately tested export change is necessary.

Before coding, report the proposed component split and tests. Then implement the smallest coherent increment and run the existing validation commands.
```

---

# Prompt 2 — Swimlane Call Sequence

```text
You are updating the public VS Code extension in this repository: csharp-xaml-graph.

Goal: add an optional Swimlane / Call Sequence view for Logic Workflows. It should answer “which part of the application hands control to which other part, and in what static call order?” It must not pretend to be a runtime profiler or a UML trace captured during execution.

Inspect the current workflow model, walk implementation, workflow.ts, workflowCanvas.ts, workflow.css, HTML template, and tests. Confirm the actual paths before editing.

Important model observation to verify: MethodCall includes ownerType and ownerMethod, but DrawnStep currently exposes method, file, and line without an explicit ownerType field. If the current walk drops information needed for swimlane participants, enrich DrawnStep at the point where the call is already known. Do not reconstruct class ownership from display labels or guess it from file names. Update fixtures and tests for any contract change.

Design:
1. Add a view selector such as “Flow | Sequence | Trace | Decisions”. Keep the existing Flow view available.
2. In Sequence mode, create one vertical lane per verified declaring type (or another source-backed participant). Use the full type name in the inspector and a shortened label in the lane header. If ownership is unavailable, use a clearly labelled file-based participant rather than guessing a type.
3. Place calls in static walk order down the page. Draw a message arrow from the caller lane to the callee lane only when both sides are known. Calls whose target is unresolved or outside the workspace must use explicit unresolved/boundary treatments.
4. Represent `if`/`switch` and `try`/`catch` paths as labelled framed fragments (“alt” / “catch”), and represent loops as loop fragments or repeat markers—not as decision branches.
5. Represent event subscriptions as a subscription/wiring relationship, and allow the handler's workspace steps to expand beneath it.
6. Show file and line on demand, with a persistent inspector for the selected call. Double-click opens the source location.
7. Support horizontal scrolling for many participants, vertical scrolling for long traces, fit-to-content, search, and focus on the selected participant or message.

Implementation constraints:
- Prefer native SVG/HTML for the swimlane geometry so labels and message arrows stay crisp; reuse the extension's current theme variables and interaction conventions.
- Keep the same DrawnSequence as the source of truth. If ownerType or call-site identity is added, document why and test it at the walk boundary.
- Never manufacture a target participant for unresolved calls.
- Preserve arm labels, rejoin flags, repeat semantics, risk IDs, truncation state, and original step IDs.
- Avoid adding dependencies unless a measured need is documented.

Tests and acceptance:
- Two calls to the same method from different source locations remain separately selectable.
- Messages appear in the same order as the workflow walk.
- Missing owner information never produces a guessed lane.
- Branch frames show only model-provided arms and correct rejoin/end states.
- Loop, event-subscription, boundary, unresolved, repeat, and risk semantics remain distinguishable.
- Theme, keyboard, source navigation, and long-sequence scrolling work.

First provide a short design note naming the exact model fields and files that need changes. Then implement and run typecheck, build, tests, self-test, and coverage.
```

---

# Prompt 3 — Execution Trace Explorer

```text
You are updating the public VS Code extension in this repository: csharp-xaml-graph.

Goal: add a Trace Explorer view for long Logic Workflows. This is a readable, searchable, step-by-step outline—not another node-link graph. It should make it easy to answer “what is this step, where did it come from, what comes next, and what is unusual about it?”

Inspect the current workflow model and walk implementation, then inspect workflow.ts, workflowTree.ts, workflowDecisions.ts, workflowRisks.ts, workflow.css, the HTML template, and tests. Confirm the current structure before editing.

Design:
1. Use a three-part layout: sequence/step outline on the left, ordered trace in the centre, selected-step inspector on the right. On narrow panels, convert the inspector to a drawer or tab rather than squeezing the trace.
2. Keep the existing folder → start kind → sequence tree. Once a sequence is selected, allow the left pane to switch to a step outline for that sequence.
3. Render the trace as numbered rows in exact walk order. Each row shows a short method label, compact type/kind icon, file:line, and only the important state badges (risk, unresolved, boundary, repeat, event handler).
4. Expand an `on` step to show its handler children. Show decisions inline as expandable labelled sections, with each arm and target clearly stated. Keep the model's join/end information.
5. If a step is an explicit repeat or recursion cut, show a repeat badge/count and let the user inspect its original record. Do not merge same-named calls just because their labels match.
6. The inspector should show the full method/type (where available), exact source location, call kind, status flags, caller count, incoming/outgoing relationship if the model provides it, and linked risk details.
7. Add “Next step”, “Previous step”, “Next decision”, “Next risk”, and “Open source” actions. Search should filter the outline and highlight matches in the trace without losing the selected step.
8. Convert Decisions and Risks from tall always-visible side lists into compact tabs or collapsible sections with counts. Clicking an item should select and scroll to the same step/fork in the trace.

Implementation constraints:
- This mode should not depend on graph layout or node coordinates.
- Keep original step and fork IDs as stable selection keys.
- Share filtering and selection state with the other workflow views; do not create a second interpretation of the model.
- Keep all exact source evidence and static-analysis caveats.
- Use accessible HTML controls and VS Code theme variables.

Tests and acceptance:
- A 67-step sample remains readable and scrollable without edge crossings or microscopic labels.
- The outline preserves order and every original record can be selected.
- Selecting a risk or decision scrolls to and selects the matching trace item.
- Search and kind presets produce consistent counts and selection behavior.
- Keyboard-only navigation, narrow panel behavior, light/dark themes, and source reveal are tested.
- Existing exports and analysis results remain unchanged.

Implement this as a new view module with a small, explicit integration point in workflow.ts. Run all existing validation commands and add tests for ordering, selection sync, filtering, and expansion.
```

---

# Prompt 4 — Decision Path Explorer

```text
You are updating the public VS Code extension in this repository: csharp-xaml-graph.

Goal: add a Decision Path view that makes branches, exception paths, joins, and risk points the main structure. It should answer “where can this sequence diverge, and what evidence does the analyzer have for each route?”

Inspect the workflow model, decision-building/filtering logic, sequence walk, current canvas, decisions list, risks list, CSS, and tests. Confirm exact paths and the relationship between DrawnFork.arms and DrawnStep IDs before editing.

Design:
1. Build a branch-first tree from the actual DrawnFork records and their targetStepId / rejoins fields. Decisions are the main nodes; ordinary linear stretches between decisions may be summarized as compact path segments.
2. Clicking a path segment expands its original steps in order. Each segment must retain all represented step IDs and source locations.
3. Show each arm's actual label beside the arm. Show “rejoins” only when the model says it rejoins; show an explicit terminal/end state only when supported by the data. A null target must not be assigned an invented target.
4. Distinguish `if`/`switch`, `try`/`catch`, loop/repeat, event subscriptions, boundary calls, unresolved calls, and risk markers. A loop is not a branch.
5. Provide branch focus modes: All paths, Risk paths, Unresolved/boundary, and Clean path. Reuse existing kind presets where appropriate so the filters agree with Flow and Trace modes.
6. The right inspector should show the selected guard, source file/line, arm labels, targets, rejoin states, and any connected risk spots. Clicking a row should focus the matching decision or step.
7. Provide a breadcrumb showing the selected route from the entry point and a “Show complete sequence” action to return to Flow mode.

Implementation constraints:
- Do not infer missing arms, branch polarity, control-flow joins, or path outcomes.
- If the available graph is insufficient to establish a full tree, show the known branch fragments and explicitly label the unknown/unresolved connection rather than fabricating a complete tree.
- Preserve stable IDs and all evidence from the current model.
- Keep the current Flow and Trace views available; this is an additional perspective.
- Reuse current theme and accessibility conventions; do not add a graph library.

Tests and acceptance:
- Every visible decision maps to exactly one source fork record.
- Each arm displays its real label, target, and rejoin state.
- Null or filtered targets are handled without phantom nodes or false “rejoin” claims.
- Linear compression expands to the exact original ordered steps.
- Loops remain repeats and are never drawn as decision branches.
- Risk and kind filters match the same underlying sequence projection used by other views.
- Source navigation, selection synchronization, keyboard operation, and themes are tested.

Before implementation, explain whether the current fork graph is sufficient for a complete branch tree. If not, specify the smallest evidence-preserving model change required. Then implement, test, and report any limits honestly.
```

---

## Suggested delivery order

1. **Flow Map first:** make the existing visualization calmer and easier to scan with groups, summaries, and deliberate expansion.
2. **Trace Explorer second:** this provides the biggest navigation benefit with the least dependence on graph geometry.
3. **Decision Path third:** it gives a dedicated way to investigate the eight fork records in the supplied sample.
4. **Swimlane fourth:** add this after verifying or preserving method-owner identity in the drawn-step model.

## Shared acceptance checklist

- [ ] No source calls, branch arms, targets, or execution results are fabricated.
- [ ] Every collapsed or summarized element can be expanded to the exact original records.
- [ ] Selection is synchronized across view modes, side panels, and the source editor.
- [ ] Risk, unresolved, boundary, repeat, event, and decision semantics remain visually distinct.
- [ ] Search, filters, counts, and export describe the same visible projection.
- [ ] Long sequences remain usable at normal VS Code panel widths.
- [ ] Light theme, dark theme, keyboard use, and narrow-panel layouts are tested.
- [ ] Existing analysis behavior and unrelated dependency-graph views are unchanged.
- [ ] Typecheck, build, test, self-test, and coverage all pass.
