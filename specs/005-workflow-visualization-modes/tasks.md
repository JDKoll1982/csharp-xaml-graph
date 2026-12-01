# Tasks — Logic Workflows Visualization Modes

**Scale note**: about sixteen files across the headless workflow layer, the webview client, the shell markup and stylesheet, and the test suite. A reader should watch two seams: the two additive fields on the drawn model, and the single page pipeline that every mode plugs into.

**File ownership rule used here**: one phase owns each file. The page shell is written once in Foundational and imports the inspector plus the four mode renderers, which arrive in their own story phases. That is deliberate: a bundled webview needs one static import list, so the shell names them up front and the gates run once, in Polish.

## Phase 1: Setup

**Wave 1 — independent (different files):**

- [x] **T001** [P] Capture the pre-change baseline: run `npm run typecheck`, `npm test` and `npm run coverage`, and record the pass state and the four coverage numbers in the session record so any later move is visible · `specs/005-workflow-visualization-modes/`

## Phase 2: Foundational

Blocks every story. No story work begins until this phase is done.

**Wave 1 — independent (different files):**

- [x] **T002** [P] Add `declaringType?: string` to `DrawnStep`, `kind: 'if' | 'switch' | 'try'` to `DrawnFork`, and the view-data types (`FlowGroup`, `TraceRow`, `PathNode`, `PathArm`, `Lane`, `LaneMessage`, `SequenceFragment`, `ViewMode`) · `src/workflow/model.ts`
- [x] **T003** [P] Create the shared projection helpers: record lookup by id, visible counts over a filtered sequence, and the table mapping the pinned focus labels to the existing kind presets · `src/workflow/views/shared.ts`
- [x] **T004** [P] Create page state: `mode`, `selectedId`, `search`, `kinds`, `collapsed`, `expanded`, the reset-on-new-sequence rules, and a subscribe/notify pair · `src/webview/client/workflowState.ts`
- [x] **T005** [P] Add the mode table (`Flow`, `Trace`, `Decisions`, `Sequence`), the overview metric labels, the tab labels, the path focus labels and the renderer class vocabulary · `src/webview/client/workflowStyle.ts`
- [x] **T006** [P] Add to the shell markup: the view-mode selector, the overview strip with one control per metric, the four view hosts, the Decisions and Risks tabs, and the navigation action buttons · `src/webview/workflowHtml.ts`

**⟶ Wait for Wave 1 to finish, then:**

- [x] **T007** Populate `declaringType` in `visitStep` and `drawHandler` from `MethodCall.ownerType`, and `kind` in `visitFork` from the parsed `Fork.kind`, leaving each absent where the source supplied nothing · `src/workflow/walk.ts`
- [x] **T008** Add layout for the four view hosts, the tab strip, the overview strip, the navigation row, and the narrow-panel drawer that replaces the side column below 720 pixels · `src/webview/client/workflow.css`
- [x] **T009** Rewrite the page shell: one render pipeline that picks the projection by mode, owns `selectedId` and the reveal path, and wires the selector, the overview metrics, the tabs and the navigation actions to it · `src/webview/client/workflow.ts`

**⟶ Wait for Wave 2 to finish, then every story may start.**

## Phase 3: User Story 1 — Read a long sequence at a glance (P1)

Files: `src/workflow/views/flow.ts`, `src/webview/client/workflowFlow.ts`
Tests: `test/workflow/viewsFlow.test.ts`, `test/webview/workflowFlow.test.ts`

### Tests

- [x] **T010** [P] [US1] Write the Flow projection tests, failing first: group eligibility for FR-003 (handler children, a recorded repeat, a run of four or more steps sharing file and declaring type, and the entry step never collapsed), card counts for FR-004, expand and collapse round trip preserving every id and its order for FR-004 and FR-021, and overview figures plus metric focus for FR-007 · `test/workflow/viewsFlow.test.ts`
- [x] **T011** [P] [US1] Write the Flow page test, failing first: an 80-step synthetic sequence opens with the entry point and collapsed groups rather than every step for SC-001, expanding then collapsing keeps the selected record for FR-002 and FR-004, and clicking a metric focuses the matching records for FR-007 · `test/webview/workflowFlow.test.ts`

### Implementation

**Wave 1 — independent (different files):**

- [x] **T012** [P] [US1] Implement `projectFlow`: eligible groups only, per-card counts, the overview figures, and identity of every member · `src/workflow/views/flow.ts`

**⟶ Wait for T011 to finish, then:**

- [x] **T013** [US1] Implement the Flow renderer: group cards, expand and collapse in place, `Show all steps`, metric focus, and the non-colour state treatments required by FR-006 · `src/webview/client/workflowFlow.ts`

**Checkpoint**: the Flow view is independently usable and testable, and the other three modes still render their empty states.

## Phase 4: User Story 2 — Follow a long sequence step by step (P1)

Files: `src/workflow/views/trace.ts`, `src/webview/client/workflowTrace.ts`
Tests: `test/workflow/viewsTrace.test.ts`, `test/webview/workflowTrace.test.ts`

### Tests

- [x] **T014** [P] [US2] Write the Trace projection tests, failing first: rows reproduce walk order for FR-009, handler children sit at depth 1 and a fork does not renumber later steps for FR-010, an arm with no target reports unknown and never an invented one for FR-016, and badges carry only the flags the record has for FR-006 · `test/workflow/viewsTrace.test.ts`
- [x] **T015** [P] [US2] Write the Trace page test, failing first: a 67-step sequence walks end to end with only the next and previous actions for SC-005, a risk item selects and scrolls to its row for FR-013, and Enter, Space and Escape work on focused rows for FR-025 · `test/webview/workflowTrace.test.ts`

### Implementation

**Wave 1 — independent (different files):**

- [x] **T016** [P] [US2] Implement `projectTrace`: numbered rows, depth, badges, inline decision children, and the navigation stops the actions move between · `src/workflow/views/trace.ts`

**⟶ Wait for T013 to finish, then:**

- [x] **T017** [US2] Implement the Trace renderer: the numbered outline, inline decision expansions, `Next step`, `Previous step`, `Next decision`, `Next risk` and `Open source`, plus row selection into the shared inspector · `src/webview/client/workflowTrace.ts`

**Checkpoint**: the Trace view is independently usable, and the inspector reports the selected record from either view.

## Phase 5: User Story 5 — Switch views without losing my place (P2)

Files: `src/webview/client/workflowInspector.ts`, `src/webview/client/workflowDecisions.ts`, `src/webview/client/workflowRisks.ts`
Tests: `test/webview/workflowModes.test.ts`, `test/webview/workflowTabs.test.ts`

### Tests

- [x] **T018** [P] [US5] Write the mode-switch tests, failing first: a selection made in one mode is selected in another for FR-002 and FR-022, a search and a kind filter survive a switch and every mode reports the same counts for FR-024, and a selection inside a collapsed group is reported rather than cleared · `test/webview/workflowModes.test.ts`
- [x] **T019** [P] [US5] Write the tab tests, failing first: the Decisions and Risks tabs carry counts, clicking an item selects the matching record for FR-013, and the Risks tab names how many spots belong to steps the current filter hides for FR-024 · `test/webview/workflowTabs.test.ts`

### Implementation

**Wave 1 — independent (different files):**

- [x] **T020** [P] [US5] Implement the shared inspector: full name and declaring type where known, exact location, kind, status flags, caller count, related records and linked risks, with the hidden-selection note for FR-011 and FR-022 · `src/webview/client/workflowInspector.ts`
- [x] **T021** [P] [US5] Turn the decisions list into the Decisions tab: counts, selection into the shared pipeline, and the focus chosen by the reader for FR-013 · `src/webview/client/workflowDecisions.ts`

**⟶ Wait for T021 to finish, then:**

- [x] **T022** [US5] Turn the risks list into the Risks tab: counts, selection into the shared pipeline, and the muted line naming spots hidden by the current filter for FR-013 and FR-024 · `src/webview/client/workflowRisks.ts`

**Checkpoint**: a reader moves between the modes that exist so far without losing selection, search or filters, and both tabs operate the same pipeline.

## Phase 6: User Story 3 — Investigate branches and error paths (P2)

Files: `src/workflow/views/paths.ts`, `src/webview/client/workflowPath.ts`
Tests: `test/workflow/viewsPaths.test.ts`, `test/webview/workflowPath.test.ts`

### Tests

- [x] **T023** [P] [US3] Write the Decisions projection tests, failing first: every visible decision maps to exactly one recorded fork for SC-003, arm labels and rejoin flags come through verbatim and a null target stays unknown for FR-016, a segment expands to its original steps in order for FR-015, a loop is a repeat and never a branch for FR-016, and each focus choice agrees with the preset counts for FR-017 · `test/workflow/viewsPaths.test.ts`
- [x] **T024** [P] [US3] Write the Decisions page test, failing first: risk focus keeps only routes holding a risk spot and matches the Risks tab count for FR-017, and `Show complete sequence` returns to the Flow view with the same selection for FR-022 · `test/webview/workflowPath.test.ts`

### Implementation

**Wave 1 — independent (different files):**

- [x] **T025** [P] [US3] Implement `projectDecisions`: branch-first nodes from recorded forks, linear segments retaining their step ids, and the four focus choices mapped onto the existing presets · `src/workflow/views/paths.ts`

**⟶ Wait for T024 to finish, then:**

- [x] **T026** [US3] Implement the Decisions renderer: decision nodes with guards, arms with labels and unknown connections, segments that expand, and `Show complete sequence` · `src/webview/client/workflowPath.ts`

**Checkpoint**: the Decisions view is independently usable and its filters agree with every other surface.

## Phase 7: User Story 4 — See which part of the application calls which (P3)

Files: `src/workflow/views/lanes.ts`, `src/webview/client/workflowSequence.ts`
Tests: `test/workflow/viewsLanes.test.ts`, `test/webview/workflowSequence.test.ts`

### Tests

- [x] **T027** [P] [US4] Write the Sequence projection tests, failing first: one lane per verified declaring type and a file-based fallback lane when the type is absent for FR-018, no `to` lane for an unresolved or boundary step for FR-019, two same-named calls staying distinct records for FR-030, and branch, exception, subscription and repeat fragments for FR-020 · `test/workflow/viewsLanes.test.ts`
- [x] **T028** [P] [US4] Write the Sequence page test, failing first: the inspector shows the full type name while the lane header shows the short one for FR-018, and an `on` step expands to its handler steps for FR-020 and FR-010 · `test/webview/workflowSequence.test.ts`

### Implementation

**Wave 1 — independent (different files):**

- [x] **T029** [P] [US4] Implement `projectSequence`: lanes in first-appearance order, messages with both ends only when both are known, and the fragments the model supports · `src/workflow/views/lanes.ts`

**⟶ Wait for T028 to finish, then:**

- [x] **T030** [US4] Implement the Sequence renderer: lanes, message arrows, fragments, and the expanded handler steps, using plain HTML and CSS over the existing theme variables · `src/webview/client/workflowSequence.ts`

**Checkpoint**: all four modes are usable and the story set is complete.

## Phase 8: Polish

**Wave 1 — independent (different files):**

- [x] **T031** [P] Document the four modes, the pinned action labels, the keyboard behaviour and the narrow-panel drawer in the Logic Workflows section · `README.md`
- [x] **T032** [P] Add a test proving the exported sequence, decisions and risks reports are byte-identical to the pre-change shape, so the two new model fields never reach a report · `test/workflow/export.test.ts`

**⟶ Wait for Wave 1 to finish, then:**

- [x] **T033** Run `npm run selftest` against the sample checkout and update a source-assertion expectation only where the asserted fact genuinely changed, stating the reason in the task record · `src/selftest.ts`

**⟶ Wait for T033 to finish, then:**

- [x] **T034** Validate against Success Criteria: `npm run typecheck`, `npm test`, `npm run coverage`, `npm run build`, `npm run selftest` and `npm run validate` all pass, with coverage never below lines 94, statements 94, branches 85 and functions 94 · repository root

## Dependencies & Execution Order

- **Phase 1 → Phase 2 → stories → Phase 8.** The baseline in Phase 1 makes a later gate regression visible; Phase 2 supplies the model fields, the shared helpers, the page state, the markup and the shell every mode plugs into.
- **Phase 2 waves**: Wave 1 (T002–T006, independent files) then Wave 2 (T007, T008, T009, each depending on Wave 1) then stories. The shell in T009 names the inspector and the four renderers that arrive later, so the bundle only completes once the story phases land.
- **Phase 3**: T012 after the two test tasks; T013 after T012.
- **Phase 4**: T016 after the two test tasks; T017 after T016.
- **Phase 5**: T020 and T021 in parallel after the two test tasks; T022 after T021.
- **Phase 6**: T025 after the two test tasks; T026 after T025.
- **Phase 7**: T029 after the two test tasks; T030 after T029.
- **Phase 8**: T031 and T032 in parallel; T033 after them; T034 last, because it is the only place the full gate set runs.

## Requirement coverage

| Requirement | Tasks |
| --- | --- |
| FR-001, FR-002 | T004, T005, T006, T009, T018 |
| FR-003, FR-004, FR-005, FR-006 | T010, T012, T013 |
| FR-007 | T006, T010, T012, T013 |
| FR-008 | T013 |
| FR-009, FR-010, FR-012 | T014, T016, T017 |
| FR-011 | T020 |
| FR-013 | T015, T019, T021, T022 |
| FR-014, FR-015, FR-016, FR-017 | T023, T025, T026 |
| FR-018, FR-019, FR-020 | T027, T029, T030 |
| FR-021 | T010, T012, T023, T025, T027, T029 |
| FR-022 | T004, T009, T018, T020, T026 |
| FR-023 | T009, T020 |
| FR-024 | T018, T019, T022 |
| FR-025 | T015, T017 |
| FR-026 | T008, T031 |
| FR-027 | T002, T003, T007 |
| FR-028 | T032 |
| FR-029 | T001, T034 |
| FR-030 | T027, T029 |

## Phase 9: Convergence

- [x] **T035** Exercise all four modes under a light theme, a dark theme and a narrow viewport, asserting the same records stay reachable and the inspector moves to the drawer per SC-007 (partial)
