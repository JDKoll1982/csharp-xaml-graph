# Phase 0 Research: UX and Workflow-Layout Upgrade

Each entry records what the code leaves open, the choice made, and what was rejected.

## Deterministic ordering

**Decision**: Export `bandedOrder()` from `src/webview/client/grid.ts` and loosen only its parameter type to a structural `{ id(): string }[]`, leaving its body, `gridLayout()`, and `src/webview/client/packing.ts` untouched.

**Rationale**: The helper already is Cuthill–McKee and `gridLayout()` already calls it, so the logic is proven. Loosening the parameter type costs nothing at runtime and lets the workflow canvas feed plain step records; keeping the concrete `NodeSingular[]` type would force the workflow path to fabricate Cytoscape nodes before ordering them.

**Alternatives considered**: Duplicating the algorithm in the workflow canvas (rejected: two orderings drift); passing already-built Cytoscape nodes (rejected: ordering must happen before layout, and the elements are not collected yet).

## Node and arm ordering

**Decision**: Sort `DrawnSequence` steps and each `DrawnFork.arms` by `line` immediately before building elements in `draw()`, using the sequence's own recorded line numbers.

**Rationale**: `DrawnStep.line` and `DrawnFork.line` are AST-sourced, so the sort is deterministic and needs no new data. Sorting after the walk keeps `src/workflow/walk.ts` unchanged for ordering purposes.

**Alternatives considered**: Sorting inside `walkSequence` (rejected: the walk's order carries meaning for handler children and repeat depth); sorting in the projection views (rejected: every view would repeat it).

## Arm step extent

**Decision**: Add `stepIds: readonly string[]` to `DrawnForkArm`, filled in `visitFork()` from the slice of `walk.steps` added while that arm walks, minus every id claimed by a sibling arm.

**Rationale**: The range is exact at that point. `targetStepId` is only the first step, which the spec forbids relying on. The ids are step ids, not arm ids, so the handler-renaming pass in the same file does not invalidate them.

**Alternatives considered**: Deriving the extent later from position ranges across the final array (rejected: nested forks and repeats interleave); storing first and last index (rejected: indices shift when a later arm adds steps).

## Risk Spine ordering

**Decision**: Compute positions in the webview client from `DrawnStep.riskIds`, `boundary`, `unresolved`, and `DrawnSequence.riskSpots`, then apply them with Cytoscape's built-in `preset` layout.

**Rationale**: Everything needed is already evaluated. A preset position map is the existing no-plugin mechanism, and it satisfies the sealed no-dependency rule without adding a layout extension.

**Alternatives considered**: A Cytoscape extension (rejected: new dependency); re-running risk evaluation in the client (rejected: risks already ride on the model, and repeated evaluation is not idempotent).

## Lane basis

**Decision**: Add an options parameter to `projectSequence(sequence, options)` carrying the chosen basis and a plain declaring-type-to-layer map; extend `laneIdOf` to key on that basis.

**Rationale**: Lanes must keep using the existing `Lane` and `LaneMessage` projection. The headless layer cannot classify a type's layer itself, so the map is computed host-side by the existing layer rules and passed in as data, which keeps `src/workflow/` free of editor imports.

**Alternatives considered**: A second swimlane renderer (rejected by the spec); classifying layers inside the workflow layer (rejected: layer rules live in the host-side conventions compile and would duplicate them).

## Cross-lane messages

**Decision**: Keep the "both ends must have a declaring type" guard for the declaring-type basis, and key messages on lane identity for the file and layer bases.

**Rationale**: The guard exists because a type-less step has no type lane. With file and layer bases a lane id always exists, so suppressing the message would contradict the requirement that cross-lane connections stay visible.

**Alternatives considered**: Dropping the guard everywhere (rejected: the declaring-type basis would emit messages with no destination lane).

## Animated layout transitions

**Decision**: Add one small client helper that answers whether motion may run, returning an animation duration of 250 ms when it may and zero when it may not, and pass that into layout options on user-initiated layout and unpack changes only.

**Rationale**: `animate: false` is deliberate today, with a documented reason: an animation still running when the next draw arrives makes Cytoscape measure removed elements. Applying animation only to user-initiated relayouts preserves that protection on redraw, and a module-level override keeps the behaviour assertable in tests where `matchMedia` reports no preference.

**Alternatives considered**: Turning animation on globally (rejected: reintroduces the removed-element measurement hazard); relying on the media query alone (rejected: headless tests report no preference, so the guard would never be exercised).

## Two-node pathfinder

**Decision**: Add `findPath(model, from, to)` to `src/webview/client/view.ts`, walking a directed adjacency built from the model's edges, and record the result as a new path-scope field on the existing view state.

**Rationale**: The existing adjacency helper links both directions on purpose, so reusing it would find paths that do not exist in the directed graph. A dedicated directed walk is short and independently testable, and the focus bar already renders a scope label that the path scope can extend.

**Alternatives considered**: Reusing the undirected adjacency (rejected: wrong answers on one-way dependencies); filtering the graph to the path and re-laying out (rejected: loses the surrounding context the developer is inspecting).

## Navigation history

**Decision**: Snapshot the view state fields plus the current pan and zoom into an ordered stack, and restore pan and zoom after the render pass that reapplies the snapshot.

**Rationale**: View state lives in a module-level object while pan and zoom live on the Cytoscape instance, so a snapshot taken only from the state object would restore stale coordinates. Restoring after the render pass is what makes the restoration stick.

**Alternatives considered**: Storing the whole Cytoscape state (rejected: opaque and not serialisable for tests); per-field undo (rejected: one `Back` must undo a whole view change).

## Cursor synchronization and source excerpt

**Decision**: The extension host watches selection changes, resolves the declaration at the cursor against the loaded model, and posts a focus message; the source excerpt is fetched on demand over the same message channel when a details pane opens.

**Rationale**: Both need file reads that only the host may perform, and both are per-interaction, so pushing them through the existing message protocol keeps the model payload unchanged and avoids a second analysis pass.

**Alternatives considered**: Sending excerpts in the model (rejected: pays for every node, not the one opened); re-analyzing on each cursor move (rejected: cost and flicker).

## Convention quick fixes

**Decision**: Serve quick fixes from the violation list the last analysis already produced, matched by file and the recorded one-based line, for the four rules with a deterministic correction.

**Rationale**: The four rules already emit at a known line, so no new analysis is needed. Matching on the recorded line rather than re-scanning keeps the fix aligned with what the developer was shown.

**Alternatives considered**: Re-scanning the document on demand (rejected: cost and possible divergence from the reported line); offering fixes for all rules (rejected: most have no single deterministic correction).

## Zero-configuration profile banner

**Decision**: Read the profile evidence already carried on the loaded model and show a dismissible banner in the webview, superseding the existing one-shot information message.

**Rationale**: The evidence is already produced by the inspection and attached to the model, so the banner needs no second inspection. Superseding the message avoids two prompts for the same condition.

**Alternatives considered**: A second inspection call (rejected: duplicates work already done); keeping both prompts (rejected: the duplicate is exactly the friction the requirement removes).

## Git change overlay

**Decision**: Ask the built-in Git extension for its API through the extension registry, read the changed paths from its first repository, and treat every failure as an empty change set.

**Rationale**: The extension ID and API version are stable editor surface, and the capability-probe idiom for degrading gracefully already exists in the host. No dependency is added because the API is reached through the editor's extension registry.

**Alternatives considered**: Shelling out to a Git executable (rejected: a new process dependency and no editor integration); declaring Git as a hard extension dependency (rejected: breaks the no-Git case the spec requires to work).

## Test doubles

**Decision**: Extend `test/support/vscode.ts` with a `languages` namespace, an `extensions` namespace, a `window.onDidChangeTextEditorSelection` emitter, and a Git API double, following the existing pattern of a single mutable state object reset by `resetVscodeState()`.

**Rationale**: Every editor surface this feature touches must be exercised without a live editor. The existing mock already has the exact shape needed: listener arrays with a fire method, writes recorded on the shared state, and one reset function.

**Alternatives considered**: A separate mock module (rejected: two aliased modules for the same API); stubbing per test file (rejected: the alias already resolves one module, and per-file stubs drift).

## Findings accuracy

**Decision**: The thick-code-behind risk reuses the conventions scan's own eligibility test and statement counting rather than keeping a second definition.

**Rationale**: Both features already answer the same question about the same subject. One of them excluded the composition root and counted branches; the other did not. Calling the one implementation means the two can never disagree again, which is what FR-066 asks for.

**Alternatives considered**: Copying the exclusion list into the risk walk (rejected: two definitions drift again, which is the defect being fixed); lowering the workflow threshold to match the convention rule (rejected: the two features measure different things and the difference is worth keeping, so the threshold is documented instead).

**Decision**: A risk finding attaches to a drawn step only when its line falls inside that step's own method span, and is otherwise reported without a step.

**Rationale**: The nearest-line fallback has no distance cap and no notion of which method a step belongs to, so a finding in one method lands on a step in another. Recording the span is exact and needs nothing new: the detail parse already knows where each method starts and ends.

**Alternatives considered**: A distance cap (rejected: the reproduced cases are over a hundred lines apart, so a cap small enough to help would wrongly reject legitimate attachments); dropping the step-less findings entirely (rejected: the file and line are correct and still worth reporting).

**Decision**: The receiver recorded on a call decides whether the workspace-wide name fallback may run.

**Rationale**: The receiver is already captured and simply unused. When it names a type the workspace does not declare, a same-named workspace method is not the callee.

**Alternatives considered**: Restricting the fallback to the caller's project (rejected: it is stricter than needed and depends on project references the analysis does not read); removing the fallback entirely (rejected: bare calls and lambda-local methods rely on it).

**Decision**: A cycle is not reported when its only closing edge is a low-confidence reference from a declared entry point to a type that entry point constructs.

**Rationale**: That edge is the seam a composition root exists to make, and the profile already names the entry points, so the test needs no new input and produces nothing on repositories without that shape.

**Alternatives considered**: Reporting the group as an intended seam with no severity (kept as the fallback when the profile does not name the entry point); a profile key listing intended seams (rejected as scaffolding for a case the entry point already answers).

**Decision**: Documented exceptions live in a closed `findings.exemptions` section of the existing profile, and a suppressed finding still appears in the report marked with its reason.

**Rationale**: The profile is the one place a repository records its own reading, and the report is the audit trail. Keeping the section closed preserves the existing behaviour of naming and ignoring an unrecognised key.

**Alternatives considered**: A separate exemptions file (rejected: a second format to parse, validate, and document for no gain); dropping suppressed findings from the report (rejected: the reason is the audit trail).
