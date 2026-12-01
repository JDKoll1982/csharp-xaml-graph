# Feature Specification: Logic Workflows

**Feature Branch**: `003-logic-workflow-map`

**Created**: 2026-11-30

**Status**: Draft

**Input**: Design note at `specs/brainstorms/2026-11-30-logic-workflow-map-design.md` — a Logic Workflows view that draws each sequence in the repository from its entry point to its end, with every fork labelled, grouped by folder then start type, and risk spots marked on the diagram and listed in a side panel.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Every sequence can be reached without reading the code (Priority: P1)

A developer opens the Logic Workflows view. The left side holds a tree: first the folder the sequence begins in, then how it starts, then the sequence itself. Every branch carries a count, so a large folder can be skimmed instead of opened. Nothing in the repository that can start a sequence is missing from the tree.

**Why this priority**: without navigation there is no way to reach a sequence, so every other story depends on this one. It is also the whole answer to "everything, but not all at once".

**Independent Test**: open the view in a repository with several features and confirm the tree lists exactly the folders that contain an entry point, with counts that match the sequences beneath them, without opening any sequence.

**Acceptance Scenarios**:

1. **Given** a workspace with C# sources and XAML views, **When** the view opens, **Then** the tree shows folders containing entry points, each expandable to start kinds, each expandable to sequence names.
2. **Given** an expanded folder, **When** the developer reads it, **Then** each start kind shows its sequence count and the folder shows the total.
3. **Given** a folder with no entry point, **When** the tree is shown, **Then** the folder is absent rather than shown empty.
4. **Given** a repository with no XAML files at all, **When** the tree is shown, **Then** folders and commands still appear and the UI event group is simply empty.
5. **Given** a narrow, unselected sequence, **When** the developer scans the tree, **Then** it is reachable like any other; small sequences are never omitted or summarised away.

---

### User Story 2 - A sequence is drawn from its start to its finish, with every off-chute (Priority: P1)

The developer selects a sequence and sees it drawn top to bottom: a spine of steps from the entry point to the last call inside the workspace, and wherever the code can go two ways, a fork with both arms drawn and each arm labelled with what leads to it — the `if` condition, the `case` label, the exception type, the event name. Steps that leave the repository are drawn at the boundary and marked as such. Repeated sub-paths appear once, carrying how many places reach them, and an oversized sequence says on screen that it was cut short.

**Why this priority**: this is the feature. Navigation has nothing to show without it.

**Independent Test**: select one known sequence and confirm every call it makes to workspace code appears in order, every `if`, switch arm and catch in it is drawn as a labelled fork, and the last step is a call that leaves the workspace or nothing at all.

**Acceptance Scenarios**:

1. **Given** a selected sequence, **When** it is drawn, **Then** steps appear top to bottom in the order the code runs them.
2. **Given** a step that calls workspace code, **When** the walk continues, **Then** the called method's steps follow it, to the end of the workspace and not into framework or package code.
3. **Given** an `if` with an `else`, **When** it is drawn, **Then** both arms appear, each labelled with its condition, and both rejoin the spine.
4. **Given** a `switch`, **When** it is drawn, **Then** each `case` is a separately labelled arm.
5. **Given** a `try` with one or more `catch` clauses, **When** it is drawn, **Then** each catch arm is labelled with its exception type (including a filtered `when` clause if present) and any `finally` is drawn as an arm that rejoins.
6. **Given** a subscription such as `button.Click += Handler`, **When** it is drawn, **Then** it appears as an "on" step naming the event and the handler it wires, expandable to the handler's own steps on request rather than drawn inline.
7. **Given** a loop, **When** it is drawn, **Then** the step carries a repeat marker and no fork is invented, because a loop does not end the sequence.
8. **Given** a call to a method outside the workspace, **When** it ends an arm, **Then** it is marked as the boundary rather than followed or silently dropped.
9. **Given** two places that reach the same sub-path, **When** the sequence is drawn, **Then** that sub-path is drawn once with a count of how many callers reach it.
10. **Given** recursion, **When** it is drawn, **Then** the walk stops at the repeated method with a repeat marker and does not loop forever.
11. **Given** a sequence longer than the cap, **When** it is drawn, **Then** it stops at the cap and states on screen that it was truncated and where.
12. **Given** a call that cannot be resolved to a workspace method, **When** it is drawn, **Then** it is shown as unresolved and never drawn as a guessed edge.

---

### User Story 3 - The developer can work through a sequence from the side panel (Priority: P2)

Beside the drawing, a side panel lists every decision point in the selected sequence with its file and line, the guard, and what each arm leads to. Selecting a row highlights that fork on the drawing; selecting a step opens the source at that line.

**Why this priority**: the drawing alone is hard to use on a long sequence; the list is how a reader moves through it and gets back to the code.

**Independent Test**: open a sequence with at least three decision points, click each row in turn, and confirm the matching fork is highlighted; then click a step and confirm the editor opens at that step's line.

**Acceptance Scenarios**:

1. **Given** a selected sequence, **When** the panel is shown, **Then** it lists every decision point in the sequence with file, line, guard and the outcome of each arm.
2. **Given** a row in the panel, **When** the developer selects it, **Then** the corresponding fork is selected and brought into view on the drawing.
3. **Given** a step, **When** the developer selects it, **Then** the editor opens the file at that step's line.
4. **Given** a sequence with no decision points, **When** the panel is shown, **Then** it says so plainly instead of showing an empty list.
5. **Given** the developer is reading the list, **When** they switch between all steps and risky only, **Then** the list and the drawing agree on what is shown.

---

### User Story 4 - Trouble is visible in both places (Priority: P2)

Risk spots are marked on the step in the drawing and listed in the side panel, with the rule that fired. The developer can filter down to risky steps only, and a rule that would fire on nearly every method does not exist.

**Why this priority**: the first two stories answer "what happens"; this answers "where will it hurt", which is why a reviewer opens the view.

**Independent Test**: open a sequence known to contain a swallowed catch and a placeholder step, and confirm both are marked on the drawing, listed in the panel with the rule name, and survive the risky-only filter; open a healthy sequence and confirm it is mostly unmarked.

**Acceptance Scenarios**:

1. **Given** a sequence containing any of the seven risk kinds, **When** it is drawn, **Then** the affected steps are marked.
2. **Given** the same sequence, **When** the panel is shown, **Then** each risk spot is listed with the rule, the file and line, and a plain-language explanation.
3. **Given** a risk spot row, **When** the developer selects it, **Then** its step is selected on the drawing.
4. **Given** the risky-only filter, **When** it is applied, **Then** only steps carrying a risk spot remain, in both the drawing and the panel.
5. **Given** a sequence with no risk spots, **When** it is shown, **Then** it is drawn normally and the panel does not manufacture a finding.

---

### User Story 5 - The new view never costs the graph that already works (Priority: P3)

The dependency graph keeps drawing exactly what it draws today, at the speed it draws it, and opening a workflow never triggers a full re-analysis or changes a single node, edge or finding in the existing view.

**Why this priority**: the existing view is the product. A second view that degrades it fails, however good the second view is.

**Independent Test**: run the existing suite unchanged, compare a dependency graph render before and after the feature, and time a normal analysis on a large repository.

**Acceptance Scenarios**:

1. **Given** the existing test suite, **When** it runs after the change, **Then** every existing test passes without being altered.
2. **Given** a repository analysed before the change, **When** the same repository is analysed after, **Then** nodes, edges and findings are unchanged.
3. **Given** a normal analysis on a large repository, **When** timings are compared, **Then** the difference is not measurable to a person.
4. **Given** a sequence selected in the workflow view, **When** it opens, **Then** only the files on that sequence are read and no full re-analysis runs.
5. **Given** sources changed since the last analysis, **When** the view is open, **Then** it offers a refresh and names the workspace folder it analysed.

---

### Edge Cases

- A repository with no XAML: folders and commands appear, the UI event group is empty, and nothing errors.
- Two types in different folders declaring a method of the same name: resolution must pick the one in scope, and where it cannot, the call is drawn unresolved rather than attached to one of them.
- Entry points declared in a partial type split across files, or in a file the analysis excluded.
- A sequence whose start is a constructor that itself registers handlers, so the walk begins before any framework callback fires.
- A catch clause with a filter (`catch (IOException ex) when (ex.HResult == …)`) and a bare `catch` with no type.
- An event subscription whose handler is in another folder, or whose handler cannot be found in the workspace.
- A decision whose two arms both rejoin immediately, or an arm that ends in `return` / `throw` and never rejoins the spine.
- A workspace with entry points but no resolvable calls at all, so every sequence is a single step.
- The selected sequence's source changing on disk while the view is open.
- A very wide fork (many `case` labels) meeting a very long spine at the same time.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The extension MUST provide a Logic Workflows view in its own panel with its own command, separate from the dependency graph panel, and both can be open at once.
- **FR-002**: The view MUST present sequences as a tree: folder, then start kind, then sequence.
- **FR-003**: Start kinds MUST be exactly four — Command, UI event, Lifecycle, Background — and each sequence appears under exactly one.
- **FR-004**: Every tree branch (folder and start kind) MUST display the number of sequences beneath it.
- **FR-005**: An entry point MUST be recognised only from evidence in the code: an event handler name bound in XAML, a framework lifecycle override the app must define, a command bound in XAML, and the application constructor. Nothing entered by hand and nothing guessed.
- **FR-006**: A step MUST be a call into workspace code, and the walk MUST follow such calls to the end of the workspace, never into framework or package code.
- **FR-007**: The view MUST draw a selected sequence top to bottom as an ordered spine of steps.
- **FR-008**: Every decision point MUST be drawn as a fork with all arms drawn and each arm labelled with its guard.
- **FR-009**: `if`/`else` MUST draw both arms; `else if` chains MUST draw each test as its own labelled fork whose false arm continues the chain.
- **FR-010**: `switch` MUST draw each `case` as its own labelled arm, including `default` when present.
- **FR-011**: `try`/`catch`/`finally` MUST draw each `catch` as an arm labelled with its exception type (and its filter, where one exists), and `finally` as an arm that rejoins.
- **FR-012**: An event subscription MUST be drawn as an "on" step naming the event and the wired handler, and its handler's steps MUST be reachable by expanding that step rather than drawn inline.
- **FR-013**: A loop MUST be marked on its step as repeating and MUST NOT be drawn as a fork.
- **FR-014**: A call that leaves the workspace MUST be drawn at the boundary and marked as such.
- **FR-015**: A call that cannot be resolved to a workspace method MUST be drawn as unresolved and MUST NOT be drawn as an edge to a guessed target.
- **FR-016**: A sub-path reached from more than one place MUST be drawn once carrying the number of callers that reach it.
- **FR-017**: Recursion MUST terminate at a repeat marker.
- **FR-018**: A sequence MUST be capped at a bounded number of steps and MUST state on screen that it was truncated, and where, rather than stopping silently.
- **FR-019**: The side panel MUST list every decision point in the selected sequence with its file, line, guard and the outcome of each arm.
- **FR-020**: Selecting a decision point row MUST select the corresponding fork on the drawing; selecting a step MUST open the source at its line.
- **FR-021**: The view MUST evaluate seven risk rules per step: swallowed catch, catch-all catch, fire-and-forget async call, `async void` outside an event handler, an uncovered throw (a `try` whose catches cannot cover what the callee is known to throw in this repository), placeholder steps (`NotImplementedException` or `TODO`), and unenforced documented conventions.
- **FR-022**: Risk spots MUST be marked on the step in the drawing and listed in the panel with their rule and explanation.
- **FR-023**: The panel MUST offer a filter between all steps and risky steps only, applied consistently to the drawing and the list.
- **FR-024**: The seven risk rules MUST live in their own catalogue whose entries carry an identifier, a title, a category, a reference and a location, matching the shape of the existing convention rules so both read as one family.
- **FR-025**: The unenforced-conventions rule MUST reuse the published convention identifiers rather than invent new ones: `project.nullable-enabled`, `data.no-credentials`, `mvvm.thin-codebehind`.
- **FR-026**: A risk rule MUST NOT fire on a pattern so common that its findings would be ignored; each rule states what it measures and every finding names the code that triggered it.
- **FR-027**: The dependency graph's model, findings and rendering MUST be unchanged by this feature, and the existing test suite MUST pass unaltered.
- **FR-028**: A normal dependency-graph analysis MUST NOT become measurably slower; call information gathered for the workflow view MUST add no more than a negligible cost to it.
- **FR-029**: Selecting and drawing a sequence MUST NOT trigger a full re-analysis; only the files on that sequence are read again.
- **FR-030**: The workflow pass MUST NOT share mutable state with the type-graph pass, so a defect in one cannot change what the other draws.
- **FR-031**: The view MUST state which workspace folder was analysed and MUST offer a refresh when sources have changed.
- **FR-032**: Opening a sequence MUST complete fast enough to feel like browsing: a sequence from a large repository (1,500+ C# files) appears without a perceivable wait.

### Key Entities

- **Workspace model** *(existing)*: the parsed and resolved picture of the repository that analysis already produces and caches. Extended additively with method-level call information; its existing shape and meaning do not change.
- **Sequence**: one path through the application from a recognisable start to its finish. Attributes: the entry method, its folder, its start kind.
- **Start kind**: how a sequence begins — Command, UI event, Lifecycle, Background. Determines the second level of the tree.
- **Entry point**: a method the repository's own evidence proves the application calls: a XAML-bound handler, a XAML-bound command, a required lifecycle override, or the application constructor.
- **Step**: one method call into workspace code, belonging to a sequence and carrying its file and line. A step that calls nothing further in the workspace, or that leaves the workspace, ends its arm.
- **Decision point (fork)**: a place where the sequence can go two or more ways, with its guard and its arms. Types: `if`/`else`, switch case, catch, event subscription.
- **Arm**: one branch of a decision point, labelled with the guard that leads to it, and either rejoining the spine or ending it.
- **Risk spot**: a step flagged by one of the seven risk rules, carrying the rule, a plain-language explanation and its location.
- **Risk rule**: one of the seven checks, with an identifier, title, category, reference and the pattern it measures; shaped like an existing convention rule.
- **Convention rule** *(existing)*: a documented convention with a published identifier, title, category and Microsoft reference. Reused for the unenforced-conventions risk rule.

### Success Criteria *(mandatory)*

- **SC-001**: A developer who has never opened the view can reach any sequence in the repository in three clicks or fewer from the tree root.
- **SC-002**: Every count shown on the tree matches the number of sequences actually listed beneath it, for a repository with at least 50 sequences.
- **SC-003**: For a sampled set of 10 sequences, a reviewer comparing the drawing with the source finds every workspace call present and no edge that the source does not support.
- **SC-004**: Every `if`, switch `case`, `catch` and event subscription in the sampled sequences is drawn as a labelled fork; none is missing and none is merged into another.
- **SC-005**: A 60-step sequence can be read and followed without zooming in to disambiguate a label.
- **SC-006**: Selecting a sequence in a repository of 1,500+ C# files shows its drawing within one second on a developer machine.
- **SC-007**: On the same repository, a normal dependency-graph analysis is no slower than before by any amount a stopwatch can attribute reliably across repeated runs.
- **SC-008**: The existing test suite passes with no test modified.
- **SC-009**: For the sampled sequences, every deliberately planted instance of each of the seven risk kinds is found, and no healthy step in those sequences is flagged.
- **SC-010**: Selecting a decision point row highlights its fork and selecting a step opens the right line, on 10 out of 10 attempts across two sequences.
- **SC-011**: Every drawn arm carries a non-empty label naming its guard.

### Non-goals

- Runtime behaviour: nothing is executed, instrumented or traced.
- Data-flow or value tracking: a step is a call, not a taint path.
- Editing, refactoring or rewriting code from the view.
- Starting a sequence from an arbitrary method the developer selects; it is the natural follow-up and uses the same walker, but it is out of scope here.
- Coverage or reachability percentages.
- Changing the dependency graph's model, findings, or rendering.

### Change-level rules

- No new runtime dependency: the existing C# grammar, the existing parsing runtime and the existing canvas library are what this feature uses.
- The existing parser's output shape and the existing analysis output stay as they are; new information is added alongside, never folded into existing fields.
- The 400+ existing tests are left untouched and must pass.
- The workflow pass owns its own state and never mutates anything the type-graph pass reads.
- The view inherits the repository's existing settings for which files are analysed; it introduces no new file-selection rules.

### Verbatim Constraints

- The panel is named `Logic Workflows`.
- The command that opens it is titled `Show Logic Workflows`.
- The four start kinds are spelled, and capitalised, exactly: `Command`, `UI event`, `Lifecycle`, `Background`.
- The unenforced-conventions risk rule uses these identifiers unchanged: `project.nullable-enabled`, `data.no-credentials`, `mvvm.thin-codebehind`.
- The markup node type for an event subscription is drawn as an `on` step.
- Sequence caps and file re-read caps are stated on screen in plain words ("showing the first N steps").

### Verification plan

1. Open the Logic Workflows command in this repository and check the tree against the source: folders, start kinds, counts, and the absence of folders with no entry point.
2. Pick three sequences — one small, one with a switch, one with a try/catch — and compare each drawing to its source line by line.
3. Plant one instance of each of the seven risk kinds in a test repository and confirm each is marked on the drawing and listed in the panel, and that a healthy neighbour is not.
4. Click decision rows and steps and confirm selection and source navigation.
5. Run the existing suite unmodified, and compare a dependency-graph render before and after.
6. Time a normal analysis and a sequence open on the largest available repository.

### Assumptions

- Lifecycle entry points beyond the framework's mandatory overrides are listed in the repository profile where it can carry them, and otherwise in a fixed list in the extension.
- An event subscription's handler is expanded on click rather than drawn inline, because a handler is often a sequence in its own right.
- Shared sub-paths collapse to one block carrying a caller count; recursion is cut with a repeat marker; the step cap is a few hundred steps and its wording is decided during implementation.
- The view lives in its own panel with its own command rather than as a mode inside the dependency graph panel.
- Guards and arms are fetched when a sequence is opened, by re-reading only that sequence's files, rather than recorded for every method during a normal parse.
- A sequence may begin before any framework callback fires when its entry point is a constructor that wires its own handlers.
