# Tasks: UX and Workflow-Layout Upgrade

**Scale note**: 37 tasks across 8 phases and 22 source files. Watch two seams. Phase 2 lands the shared types, the test doubles, and the message payloads, because every story needs them. From Phase 3 on, each phase owns its files outright: `workflowCanvas.ts` is owned once, by Phase 4, and the Dependency Graph's `main.ts` is owned once, by Phase 7, so no two phases edit the same file.

## Phase 1: Setup

**Wave 1 — independent (different files):**

- [x] **T001** [P] Record the pre-change gate baseline: run `npm test`, `npm run coverage`, and `npm run selftest`, and note each result so later passes compare against it · (commands only, no file edit)

## Phase 2: Foundational

These block every story: shared workflow types, the motion helper, the editor-API doubles, and the new message payloads.

**Files**: `src/workflow/model.ts`, `src/workflow/walk.ts`, `src/webview/client/motion.ts`, `src/webview/panel.ts`, `test/support/vscode.ts`

**Wave 1 — independent (different files):**

- [x] **T002** [P] Add `stepIds` to `DrawnForkArm` and the `LaneBasis` and lane-options types to the model · `src/workflow/model.ts`
- [x] **T003** [P] Add the motion helper: a duration of 250 ms when motion is allowed, zero when the platform asks for reduced motion or a test override says so · `src/webview/client/motion.ts`
- [x] **T004** [P] Add stateful doubles for the code-action provider, the editor selection event, the extension registry, and the Git API, reset with the existing state reset · `test/support/vscode.ts`
- [x] **T005** [P] Add the host and client message payloads for source excerpts, focus requests, and changed files · `src/webview/panel.ts`

**⟶ Wait for Wave 1 to finish, then:**

- [x] **T006** Record each arm's exclusive step ids while the arm's nodes are walked, excluding ids claimed by a sibling arm · `src/workflow/walk.ts`

## Phase 3: User Story 1 — deterministic ordering, ranker, and layouts (P1)

**Files**: `src/webview/client/grid.ts`, `src/webview/client/workflowStyle.ts`, `src/webview/client/workflowLayout.ts`, `src/webview/workflowHtml.ts`, `src/webview/client/workflow.ts`

### Tests

- [x] **T007** Ordering and layout options: steps and arms come out in ascending source line order (FR-001, FR-002), repeated runs give identical order (FR-003), each of the three ranker values reaches the layered options, breadth-first is directed, and grid placement puts calling neighbours adjacent (FR-004 to FR-007) · `test/webview/workflowLayout.test.ts`
- [x] **T008** Toolbar shape and selections: the Logic Workflows toolbar still renders exactly 5 rows, the ranker and layout selects exist, and a refresh keeps both choices (FR-008, FR-058) · `test/webview/workflowToolbar.test.ts`

### Implementation

**Wave 1 — independent (different files):**

- [x] **T009** [P] Export the existing banded ordering helper and widen only its parameter type so it accepts any identified record, leaving the grid layout function untouched · `src/webview/client/grid.ts`
- [x] **T010** [P] Add the ranker catalogue and the two new layout entries with their labels and descriptions · `src/webview/client/workflowStyle.ts`
- [x] **T011** [P] Add the layout helper: source-line sorting, the ranker switch, the directed breadth-first options, and banded ordering for the grid · `src/webview/client/workflowLayout.ts`

**⟶ Wait for Wave 1 to finish, then:**

- [x] **T012** Add the ranker select and the two new layout options to the existing inputs row without adding a row · `src/webview/workflowHtml.ts`
- [x] **T013** Wire the new controls and keep the chosen layout and ranker across a refresh · `src/webview/client/workflow.ts`

**Checkpoint**: Ordering is deterministic, every ranking strategy and both new layouts are selectable, and the five-row toolbar is intact. Story 1 is testable on its own.

## Phase 4: User Story 3 — risk spine, and User Story 4 — collapsible arms (P2, P3)

Both stories own the same canvas file, so it has one owner: this phase.

**Files**: `src/webview/client/riskSpine.ts`, `src/webview/client/armFold.ts`, `src/webview/client/workflowCanvas.ts`

### Tests

- [x] **T014** Risk spine: branches holding a step flagged by any of the seven rules, a boundary call, or an unresolved call land on the leftmost spine, and a risk-free sequence still lays out (FR-015, FR-016, FR-018) · `test/webview/riskSpine.test.ts`
- [x] **T015** Arm extent: the walk records ids only that arm reaches, skips ids a sibling arm also reaches, and records nothing for an arm with no exclusive steps (FR-019, FR-023, FR-024) · `test/workflow/walk.test.ts`
- [x] **T016** Folding: activating an arm hides exactly its exclusive steps, activates back to the identical element set, and shows the count in the badge form (FR-020, FR-022) · `test/workflow/armFold.test.ts`

### Implementation

**Wave 1 — independent (different files):**

- [x] **T017** [P] Add the risk-spine position calculator: weighted placement of risky, boundary, and unresolved branches on the leftmost column · `src/webview/client/riskSpine.ts`
- [x] **T018** [P] Add the arm-fold helper: folded arms to a hidden step-id set, and the exclusive count for the badge · `src/webview/client/armFold.ts`

**⟶ Wait for Wave 1 to finish, then:**

- [x] **T019** Consume the layout helper: sorted nodes and arms, ranker and breadth-first options, banded grid ordering, and preset risk-spine positions before the overlay paints · `src/webview/client/workflowCanvas.ts`
- [x] **T020** Consume the fold helper: hide folded arms' exclusive steps, show the count badge, and animate only user-initiated relayouts through the motion helper · `src/webview/client/workflowCanvas.ts`

**Checkpoint**: Risk spine is selectable and folds work on the canvas. Stories 3 and 4 are testable together.

## Phase 5: User Story 2 — lane basis and dividers (P2)

**Files**: `src/workflow/views/lanes.ts`, `src/webview/client/workflowSequence.ts`, `src/webview/client/workflow.css`

### Tests

- [x] **T021** Lane basis: each basis produces the expected lane set and labels, the layer basis reads the supplied map, and cross-lane messages stay for the file and layer bases (FR-009, FR-012) · `test/workflow/viewsLanes.test.ts`
- [x] **T022** Sequence rendering: each lane is separated by a divider and the chosen basis survives a refresh (FR-011, FR-013) · `test/webview/workflowSequence.test.ts`

### Implementation

**Wave 1 — independent (different files):**

- [x] **T023** [P] Add the lane basis parameter and the declaring-type-to-layer map to the lane projection, and key cross-lane messages on lane identity outside the declaring-type basis · `src/workflow/views/lanes.ts`
- [x] **T024** [P] Add the lane divider styling · `src/webview/client/workflow.css`

**⟶ Wait for Wave 1 to finish, then:**

- [x] **T025** Render dividers from the lane set and pass the chosen basis through · `src/webview/client/workflowSequence.ts`

**Checkpoint**: All three lane bases render with dividers and keep their connections.

## Phase 6: User Story 5 — dependency graph toolbar and navigation core (P2)

**Files**: `src/webview/html.ts`, `src/webview/client/view.ts`, `src/webview/client/graphNav.ts`

### Tests

- [x] **T026** Path search: a directed shortest path is found, returns nothing when no directed path exists, terminates on a cycle, and is empty for identical endpoints (FR-026, FR-029) · `test/webview/graphNav.test.ts`
- [x] **T027** History and traversal: a snapshot restores every recorded field, forward and back walk the stack, and traversal picks an outgoing, incoming, or cycle-sibling candidate without moving when none exists (FR-030, FR-033, FR-035) · `test/webview/graphNav.test.ts`
- [x] **T028** Toolbar invariant: the Dependency Graph toolbar still renders exactly 3 rows, the new controls sit inside existing rows, and the checks row still holds no select (FR-057) · `test/webview/graphToolbar.test.ts`

### Implementation

**Wave 1 — independent (different files):**

- [x] **T029** [P] Add the directed path search export beside the existing visibility computation · `src/webview/client/view.ts`
- [x] **T030** [P] Add the navigation helpers: history push and position, snapshot capture and restore, and the arrow-key candidate choice · `src/webview/client/graphNav.ts`

**⟶ Wait for Wave 1 to finish, then:**

- [x] **T031** Add `Back`, `Forward`, the sync toggle, and the changed-only toggle inside the existing rows, keeping the three-row layout · `src/webview/html.ts`

**Checkpoint**: The new controls render in three rows and the navigation helpers are proven headlessly.

## Phase 7: User Stories 6, 7, and 8 — graph behaviours and host integration (P2, P3)

One phase because `main.ts` and `extension.ts` each have a single owner.

**Files**: `src/extension.ts`, `src/webview/client/reports.ts`, `src/webview/client/main.ts`

### Tests

- [x] **T032** Quick fixes: a fix is offered for each of the four deterministic violations and for no other line, and applying one changes only the offending line (FR-045, FR-046, FR-047) · `test/extension.codeActions.test.ts`
- [x] **T033** Cursor sync and excerpts: a selection on a known type focuses it, an unknown file or hidden panel changes nothing, an excerpt is centred on the cited line, and a missing file reports unavailability (FR-039 to FR-044) · `test/extension.selection.test.ts`
- [x] **T034** Git changes: changed paths are read when the API is present and the change set is empty, without error, when it is absent or not a repository (FR-054 to FR-056) · `test/extension.git.test.ts`
- [x] **T035** Prompt text: a copied prompt names the file, the line, the edges or guards, and the active rules for each of the three row kinds (FR-049) · `test/webview/copyPrompt.test.ts`
- [x] **T036** Page behaviour: path scope renders and clears on `Esc` and on the clear control, back and forward restore the view, arrow keys traverse, `Enter` reveals the source, `Space` toggles details, the banner shows once without a profile and not with one, and badges appear only with changed files (FR-025 to FR-028, FR-031, FR-032, FR-034, FR-038, FR-048, FR-050 to FR-053, FR-055) · `test/webview/main.graphUx.test.ts`

### Implementation

**Wave 1 — independent (different files):**

- [x] **T037** [P] Register the code-action provider for the four violations, the selection listener, the source-excerpt request, and the Git change query with its no-op fallback · `src/extension.ts`
- [x] **T038** [P] Add the prompt builder shared by cycle, risk flag, and convention violation rows · `src/webview/client/reports.ts`

**⟶ Wait for Wave 1 to finish, then:**

- [x] **T039** Consume the navigation helpers and the new host messages: path scope and focus bar text, history wiring and shortcuts, keyboard traversal, animated relayouts, sync focus, the details excerpt, the setup banner, the changed badge and filter, and the copy action · `src/webview/client/main.ts`

**Checkpoint**: Every graph affordance works end to end. Stories 6, 7, and 8 are testable.

## Phase 8: Polish

**Wave 1 — independent (different files):**

- [x] **T040** [P] Update the README and the panel command and setting tables for the new controls, messages, and degraded cases · `README.md`
- [x] **T041** [P] Confirm every new editor surface is covered by a stateful double and that no source file is excluded from coverage without a stated reason · `vitest.config.mts`

**⟶ Wait for Wave 1 to finish, then:**

- [x] **T042** Run the full gate set against the Success Criteria: `npm test`, `npm run coverage`, and `npm run selftest`, and confirm the four thresholds still hold · (commands only, no file edit)

## Dependencies & Execution Order

Setup → Foundational → the five story phases → Polish. Phase 2 blocks everything: its shared types, doubles, and messages are what the story phases consume.

- Phase 1: one wave, no dependencies.
- Phase 2: wave 1 (T002 to T005) is parallel; wave 2 (T006) waits on the model types.
- Phase 3: wave 1 (T009 to T011) is parallel; wave 2 (T012, T013) waits on the catalogue and helper.
- Phase 4: wave 1 (T017, T018) is parallel; wave 2 (T019, T020) is sequential on the one canvas file and waits on the helpers and on T006.
- Phase 5: wave 1 (T023, T024) is parallel; wave 2 (T025) waits on the lane projection.
- Phase 6: wave 1 (T029, T030) is parallel; wave 2 (T031) is independent of the helpers but owns the one toolbar file.
- Phase 7: wave 1 (T037, T038) is parallel; wave 2 (T039) waits on both and on the Phase 6 helpers.
- Phase 8: wave 1 (T040, T041) is parallel; wave 2 (T042) waits on every earlier phase.

## Phase 9: Convergence

- [x] T043 Thick code-behind: exclude `Application`, `Window` and `WindowEx`, require `.xaml.cs` or a `Page`/`UserControl` base, and count the statement kinds the conventions scan counts, reusing that scan's own test per FR-063, FR-064, FR-065, FR-066 (contradicts) · src/workflow/risks.ts
- [x] T044 Credential check: require a secret-bearing key among the matched keys and skip a literal whose every matched value is an interpolation hole per FR-067, FR-068 (contradicts) · src/conventions/scan.ts
- [x] T045 Risk attachment: record each drawn step's method span and attach a finding only inside it, otherwise report the finding with no step per FR-069, FR-070 (contradicts) · src/workflow/detail.ts, src/workflow/risks.ts
- [x] T046 Call resolution: consult the recorded receiver and skip the workspace-wide name fallback when it names a type the workspace does not declare per FR-071, FR-072 (contradicts) · src/workflow/calls.ts
- [x] T047 Cycle pass: do not close a group through an entry point's own construction when the only edge back is low confidence per FR-073, FR-074 (contradicts) · src/graph/findings.ts
- [x] T048 Exemptions: parse and validate a closed `findings.exemptions` section, report an unused entry, and list a suppressed finding marked with its reason per FR-075, FR-076, FR-077, FR-078 (missing) · src/graph/profile.ts, src/webview/client/reports.ts
- [x] T049 Tests for the accuracy fixes: a `Window` with 40 statements is not flagged, a plain `.cs` type ending in `Page` is not flagged, and a risk in a second method of the same file attaches to no step per FR-063 to FR-070 (partial) · test/workflow/risks.test.ts
- [x] T050 Tests for the credential check: the interpolated template is not flagged and `$"Server={s};Database={d};Password={p}"` is per FR-067, FR-068 (partial) · test/conventions/scan.test.ts
- [x] T051 Test for call resolution: with a workspace method named `Exists`, a `File.Exists` call does not resolve to it per FR-071, FR-072 (partial) · test/workflow/calls.test.ts
- [x] T052 Test for the cycle pass: an entry-point case produces no cycle finding per FR-073 (partial) · test/graph/findings.cycles.test.ts
- [x] T053 Tests for exemptions: the section parses and validates, an unused entry is reported, and a suppressed finding is listed with its reason per FR-075 to FR-078 (partial) · test/graph/profile.test.ts, test/webview/reports.test.ts
