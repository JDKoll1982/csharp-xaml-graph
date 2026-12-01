# Tasks: Logic Workflows

**Scale note**: 17 files across the parser, a new headless analysis package, a new panel with its own client bundle, and the extension host. Two files are deliberate integration seams: `src/workflow/index.ts` and `src/webview/client/workflow.ts` are created by the story that first needs them and later stories add one line to each (marked **seam**). Every other file has exactly one owner.

## File ownership at a glance

| Phase | Owns |
| --- | --- |
| 1 Setup | `package.json`, `scripts/build.mjs` |
| 2 Foundational | `src/graph/csharp/parser.ts`, `src/workflow/model.ts`, `src/workflow/calls.ts`, `src/workflow/detail.ts`, `src/webview/workflowHtml.ts`, `src/webview/client/workflow.css`, `src/webview/workflowPanel.ts` |
| 3 US1 | `src/workflow/entrypoints.ts`, `src/workflow/tree.ts`, `src/workflow/index.ts`, `src/webview/client/workflow.ts`, `src/webview/client/workflowTree.ts`, `src/webview/client/workflowCanvas.ts`, `src/webview/client/workflowDecisions.ts`, `src/webview/client/workflowRisks.ts`, `src/extension.ts` |
| 4 US2 | `src/workflow/walk.ts`, seam line in `src/workflow/index.ts` |
| 5 US3 | `src/workflow/decisions.ts`, seam line in `src/workflow/index.ts` |
| 6 US4 | `src/workflow/risks.ts`, seam line in `src/workflow/index.ts` |
| 7 US5 | none new; verification and refresh wiring in `src/extension.ts` |
| 8 Polish | `README.md`, `src/menu/menuView.ts`, `src/menu/menuHtml.ts` |

---

## Phase 1: Setup

**Wave 1 — independent (different files):**

- [x] **T001** [P] Contribute `csharpXamlGraph.showWorkflows` titled `Show Logic Workflows` under category `C#/XAML Graph`, add its `onCommand:` activation event and a command-palette entry · `package.json`
- [x] **T002** [P] Add a second webview entry `out/webview/workflow.js` from `src/webview/client/workflow.ts` and copy `workflow.css` beside the existing stylesheet · `scripts/build.mjs`

**⟶ Wait for Wave 1 to finish, then:**

- [x] **T003** Confirm the build still produces the four existing bundles and that `npm run typecheck` passes with the new entry absent from source (build fails until Phase 3 creates the entry file, so land T001 and T002 only when Phase 3's first task is ready) · `scripts/build.mjs`

---

## Phase 2: Foundational

Blocks every story. No command, no page behaviour, nothing a user can reach yet.

**Wave 1 — independent (different files):**

- [x] **T004** [P] Add an opt-in `collectMethodCalls` option to the C# parse that records `(ownerType, ownerMethod, ownerLine, receiver, name, line, site)` for every invocation, creation and `+=` subscription, into a new optional `CSharpFile.methodCalls`, leaving `TypeDecl.calls` and every other field untouched · `src/graph/csharp/parser.ts`
- [x] **T005** [P] Define the workflow types: `MethodCall`, `MethodKey`, `EntryPoint`, `Sequence`, `WorkflowTree`, `SequenceDetail`, `BodyNode`, `Arm`, `DrawnStep`, `DrawnFork`, `DrawnSequence`, `RiskRule`, `RiskSpot` · `src/workflow/model.ts`
- [x] **T006** [P] Write the page skeleton and CSP nonce reuse, plus the workflow stylesheet, with empty regions for tree, canvas and side panel · `src/webview/workflowHtml.ts`, `src/webview/client/workflow.css`
- [x] **T007** [P] Test the opt-in collection: plain non-generic calls, creations, `+=` subscriptions, and a `CSharpFile` parsed without the option carrying no `methodCalls`, with `TypeDecl.calls` byte-identical to today · `test/graph/csharpParserMethodCalls.test.ts`

**⟶ Wait for Wave 1 to finish, then:**

- [x] **T008** Index collected calls by `type::method` and resolve a call to a `MethodKey` by name in its owning type first, then across the workspace, leaving two matching candidates unresolved · `src/workflow/calls.ts`
- [x] **T009** Parse one file into `MethodDetail`: ordered `Step`, `Fork` (`if`, `else if`, `switch` cases), `Try` with catch arms (type plus `when` filter) and `finally`, `Loop` markers, and `Subscribe` nodes · `src/workflow/detail.ts`
- [x] **T010** Build the `WorkflowPanel` singleton with view type `csharpXamlGraphWorkflow`, title `Logic Workflows`, an `out`-scoped `localResourceRoots`, a generic host interface, and a type-discriminated message switch that posts whatever the host gives it · `src/webview/workflowPanel.ts`
- [x] **T011** Test the call index and resolution, including the two-candidate case that must stay unresolved · `test/workflow/calls.test.ts`
- [x] **T012** Test the detail parse over in-memory C#: if/else, else-if chain, switch with `default`, catch with a filter, finally, loop markers, `+=` subscription · `test/workflow/detail.test.ts`

**⟶ Wait for T010 to finish, then:**

- [x] **T013** Test the panel lifecycle: `ready` triggers the initial push, an unknown message is ignored, dispose clears the singleton · `test/webview/workflowPanel.test.ts`

---

## Phase 3: User Story 1 — every sequence can be reached (P1)

**Files**: `src/workflow/entrypoints.ts`, `src/workflow/tree.ts`, `src/workflow/index.ts`, `src/webview/client/workflow.ts`, `src/webview/client/workflowTree.ts`, `src/webview/client/workflowCanvas.ts`, `src/webview/client/workflowDecisions.ts`, `src/webview/client/workflowRisks.ts`, `src/extension.ts`

**Goal**: the command opens the view and the tree lists folders, start kinds and sequences with counts.

**Independent Test**: run the command in a repository with several features and read the tree without opening a sequence.

### Tests

- [x] **T014** [US1] Entry points from XAML handler names and XAML-bound commands, each yielding the right start kind (`Command`, `UI event`), and nothing invented from a name that appears in neither · `test/workflow/entrypoints.test.ts`
- [x] **T015** [US1] Lifecycle entry points from a required override and the application constructor, and `Background` from a hosted service · `test/workflow/entrypoints.test.ts`
- [x] **T016** [US1] Tree grouping: folder then start kind then sequence, counts on every branch equal to the sequences beneath, a folder with no entry point absent, and a repository with no XAML still showing folders and commands with an empty UI event group · `test/workflow/tree.test.ts`
- [x] **T017** [US1] The command opens the panel and the panel posts a tree whose counts a reader can trust, through the host interface · `test/webview/workflowPanel.test.ts`

### Implementation

**Wave 1 — independent (different files):**

- [x] **T018** [P] [US1] Discover entry points from the existing `XamlFile.handlerNames`, `className` and command bindings, plus lifecycle overrides and the application constructor from parsed declarations · `src/workflow/entrypoints.ts`
- [x] **T019** [P] [US1] Group sequences into folder then start kind with counts, omitting folders with no entry point · `src/workflow/tree.ts`
- [x] **T020** [P] [US1] Build the page: state, protocol, layout, a tree renderer, a canvas that draws `state.sequence` when present, a decision list, a risk list and the all-steps/risky-only filter · `src/webview/client/workflow.ts`, `src/webview/client/workflowTree.ts`, `src/webview/client/workflowCanvas.ts`, `src/webview/client/workflowDecisions.ts`, `src/webview/client/workflowRisks.ts`

**⟶ Wait for Wave 1 to finish, then:**

- [x] **T021** [US1] Orchestrate the index: `buildWorkflowIndex` from parsed calls plus entry points and tree, and `openSequence` returning the drawn sequence (delegating the walk, which Phase 4 fills) · `src/workflow/index.ts`

**⟶ Wait for T021, then:**

- [x] **T022** [US1] Register the command through `register()`, cache the workflow index beside the graph model under the same `ANALYSIS_KEYS` invalidation, supply the file reader, and name the analysed folder · `src/extension.ts`

**Checkpoint**: the command opens a working page whose tree lists every sequence in the repository with correct counts. The canvas area is empty until US2 supplies steps.

---

## Phase 4: User Story 2 — a sequence drawn start to finish (P1)

**Files**: `src/workflow/walk.ts`, seam line in `src/workflow/index.ts`

**Goal**: choosing a sequence draws it top to bottom with every fork labelled.

**Independent Test**: open one known sequence and compare the drawing with the source.

### Tests

- [x] **T023** [US2] Walk order and depth: steps follow source order, a call to workspace code is followed, a call that leaves the workspace ends the arm marked as boundary · `test/workflow/walk.test.ts`
- [x] **T024** [US2] `if`/`else` draws both arms labelled, an else-if chain draws each test, a `switch` draws each `case` and `default` · `test/workflow/walk.test.ts`
- [x] **T025** [US2] `try`/`catch`/`finally`: each catch arm labelled with its exception type and filter, `finally` drawn as a rejoining arm · `test/workflow/walk.test.ts`
- [x] **T026** [US2] An event subscription is an `on` step naming event and handler and is expandable, and a loop is a repeat marker rather than a fork · `test/workflow/walk.test.ts`
- [x] **T027** [US2] A shared sub-path is drawn once with its caller count, recursion stops at a repeat marker, and a capped sequence reports truncated with the step that stopped it · `test/workflow/walk.test.ts`
- [x] **T028** [US2] An unresolvable call is drawn unresolved and never as an edge to a guess · `test/workflow/walk.test.ts`

### Implementation

**Wave 1 — single task:**

- [x] **T029** [US2] Implement the walk: cap at 300 steps and 200 files, follow calls, expand forks and arms, mark boundary, unresolved, shared paths and repeat markers, and report truncation · `src/workflow/walk.ts`

**⟶ Wait for T029 to finish, then:**

- [x] **T030** [US2] Wire the walk into `openSequence` so a chosen sequence returns its steps and forks · `src/workflow/index.ts` (seam)

**Checkpoint**: selecting any sequence draws it in full, with labelled forks and a panel listing its decision points.

---

## Phase 5: User Story 3 — working through a sequence from the side panel (P2)

**Files**: `src/workflow/decisions.ts`, seam line in `src/workflow/index.ts`

**Goal**: the side panel lists decision points, selects the matching fork, and opens source at a step's line.

**Independent Test**: click each decision row and confirm the fork highlights, then click a step and confirm the editor opens at its line.

### Tests

- [x] **T031** [US3] The decision list carries every decision point with file, line, guard and each arm's outcome · `test/workflow/decisions.test.ts`
- [x] **T032** [US3] A sequence with no decision points produces an explicit empty list, not a blank panel · `test/workflow/decisions.test.ts`
- [x] **T033** [US3] Selecting a decision row selects its fork and selecting a step posts `reveal` with its file and line; the risky-only filter leaves the list and the drawing agreeing · `test/webview/workflowPage.test.ts`

### Implementation

**Wave 1 — single task:**

- [x] **T034** [US3] Build the decision-point list from a drawn sequence, including the risky-only projection used by both the list and the drawing · `src/workflow/decisions.ts`

**⟶ Wait for T034 to finish, then:**

- [x] **T035** [US3] Return the decision list with the drawn sequence · `src/workflow/index.ts` (seam)

**Checkpoint**: a reader can move from the list to the fork and from a step to its source.

---

## Phase 6: User Story 4 — trouble visible in both places (P2)

**Files**: `src/workflow/risks.ts`, seam line in `src/workflow/index.ts`

**Goal**: the seven risk rules mark steps on the drawing and list in the panel, filterable.

**Independent Test**: a sequence with a planted instance of each rule shows seven marks; a healthy sequence shows almost none.

### Tests

- [x] **T036** [US4] Swallowed catch, catch-all, and fire-and-forget are found on planted code and not on a healthy neighbour · `test/workflow/risks.test.ts`
- [x] **T037** [US4] `async void` outside a handler is found; an `async void` handler is not · `test/workflow/risks.test.ts`
- [x] **T038** [US4] An uncovered throw is found when a callee is known to throw inside this repository and the enclosing try cannot catch it · `test/workflow/risks.test.ts`
- [x] **T039** [US4] A placeholder step (`NotImplementedException`, `TODO`) is found · `test/workflow/risks.test.ts`
- [x] **T040** [US4] The unenforced-conventions rule reports `project.nullable-enabled`, `data.no-credentials` and `mvvm.thin-codebehind` unchanged, and the catalogue holds exactly seven rules each with a source and a statement · `test/workflow/risks.test.ts`

### Implementation

**Wave 1 — single task:**

- [x] **T041** [US4] Implement the seven rules in their own catalogue and evaluate them per step, one spot per rule and step, each with one plain sentence of detail · `src/workflow/risks.ts`

**⟶ Wait for T041 to finish, then:**

- [x] **T042** [US4] Attach risk spots to drawn steps and to the returned sequence · `src/workflow/index.ts` (seam)

**Checkpoint**: risk spots appear on the drawing and in the panel, and the risky-only filter shows them alone.

---

## Phase 7: User Story 5 — the graph that already works is untouched (P3)

**Files**: verification only; `src/extension.ts` for the refresh prompt

**Goal**: the dependency graph's output and speed are unchanged, and opening a sequence reads only its files.

**Independent Test**: run the existing suite unmodified and compare a graph render before and after.

### Tests

- [x] **T043** [US5] The existing suite passes with no test modified, and `analyzeWorkspace` returns identical nodes, edges and findings with the workflow index built or not · `test/graph/analyze.test.ts`
- [x] **T044** [US5] Opening a sequence asks the injected reader only for files on that sequence, and never re-runs the full analysis · `test/workflow/index.test.ts`
- [x] **T045** [US5] The page states the analysed folder and offers a refresh that asks for a re-read · `test/webview/workflowPage.test.ts`

### Implementation

**Wave 1 — single task:**

- [x] **T046** [US5] Add the analysed folder and refresh prompt to the host push, invalidated by the same settings and profile watcher as the graph · `src/extension.ts`

**Checkpoint**: the two views can be open at once and neither changes the other.

---

## Phase 8: Polish

**Wave 1 — independent (different files):**

- [x] **T047** [P] Add the new command to the README's command table and the commands panel's table, with one sentence on what the view answers · `README.md`, `src/menu/menuView.ts`, `src/menu/menuHtml.ts`
- [x] **T048** [P] Document the workflow limits (caps, what is not traced, name-based resolution) in the README's limits section · `README.md`

**⟶ Wait for Wave 1 to finish, then:**

- [x] **T049** Validate against the Success Criteria: SC-001 to SC-011 checked on this repository, and `npm run typecheck`, `npm test`, `npm run coverage`, `npm run selftest` all green · all suites

---

## Dependencies & Execution Order

**Phase order**: Setup → Foundational → US1 → US2 → US3 → US4 → US5 → Polish. US2, US3 and US4 each need US1's page and index; US5 needs all of them because it verifies their cost.

**Per phase**

- Setup: Wave 1 (T001, T002) → T003. T003 lands only once US1's page entry exists.
- Foundational: Wave 1 (T004, T005, T006, T007) → Wave 2 (T008, T009, T010, T011, T012) → T013.
- US1: Wave 1 (T018, T019, T020) → T021 → T022. Tests T014 to T017 may be written against Wave 1 as each lands.
- US2: T029 → T030. Tests T023 to T028 before T029, against the failing walk.
- US3: T034 → T035. Tests T031 to T033 before T034.
- US4: T041 → T042. Tests T036 to T040 before T041.
- US5: T046, with T043 to T045 around it.
- Polish: Wave 1 (T047, T048) → T049.

**Parallel opportunities**: T004, T005, T006 and T007 in Foundational; T018, T019 and T020 in US1; T047 and T048 in Polish. The seam lines T030, T035 and T042 are one line each and must not be merged with each other.

## Phase 9: Convergence

- [x] **T050** Draw the entry method as a single step when a sequence makes no resolvable workspace call, so the named edge case "a workspace with entry points but no resolvable calls at all, so every sequence is a single step" is met per spec.md Edge Cases (partial)
- [x] **T051** Measure the analysis cost of collecting method calls: time a parse with and without the listener over generated sources and assert the difference stays small, per FR-028 (partial)
- [x] **T052** State the field-initializer limit in the README's logic-workflows limits paragraph, so a reader meets it where the view is described, per FR-006 (partial)
