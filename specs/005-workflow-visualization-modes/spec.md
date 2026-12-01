# Logic Workflows — Multiple Views over One Static Sequence

**Source**: major_refactor/images/workflow_logic/csharp-xaml-graph-visualization-proposals.md

## Overview

The Logic Workflows panel currently draws one long sequence as a single expanded node-link diagram. Past a few dozen steps the diagram becomes a tall wall of equally weighted boxes with crossing branch connectors, so the reader cannot see the entry point, the normal path, or where the sequence actually diverges.

This feature keeps the same static-analysis evidence but offers four ways to read it: a calmer default flow map with collapsible groups, a numbered trace outline for long sequences, a branch-first decision explorer, and an optional call-sequence (swimlane) timeline. The reader picks the view that answers their question, and their selection, search, and filters follow them across views.

Nothing here adds a new analysis. Every view projects the sequence the analyzer already produced.

## User Scenarios & Testing

### User Story 1 - Read a long sequence at a glance (Priority: P1)

A developer opens a long lifecycle sequence such as an app start-up. Instead of scrolling a wall of boxes, they see the entry point, a small number of readable groups, and an overview strip telling them how many steps, decisions, unresolved or boundary calls, and risks the sequence contains.

**Why this priority**: this is the everyday reading task and the reason the panel exists. Delivering only this already rescues the feature.

**Independent Test**: open a synthetic sequence of 60 to 100 steps and confirm the first screen shows the entry point plus a collapsed, countable overview rather than every step expanded, and that the overview numbers match the sequence.

**Acceptance Scenarios**:

1. **Given** a selected sequence with 60 or more steps, **When** the user opens the Flow view, **Then** the entry point is visually prominent and the body appears as collapsed groups and readable steps, not as one long row of equally weighted nodes.
2. **Given** a collapsed group, **When** the user expands it, **Then** every original step and decision it represents appears exactly once, in original order, with its original file and line.
3. **Given** an expanded group, **When** the user collapses it, **Then** the group stays in its previous position and the current selection is unchanged.
4. **Given** a sequence with unresolved calls, boundary calls, repeats, and risks, **When** the user looks at the summary strip, **Then** each count is shown and clicking a count focuses the matching items.

### User Story 2 - Follow a long sequence step by step (Priority: P1)

A developer investigating "what runs, in what order" switches to the Trace view: numbered rows in walk order, each with a short name, a kind icon, its file and line, and only the state badges that matter. A side inspector describes the selected step, and next/previous step, next decision, and next risk jump around without scrolling.

**Why this priority**: it gives the biggest navigation win for long sequences and needs no graph geometry.

**Independent Test**: with a 67-step sequence, walk it from first to last row using only the next/previous controls, confirming order matches the analyzer's walk and that every row can be selected.

**Acceptance Scenarios**:

1. **Given** the Trace view, **When** the user selects a step row, **Then** the inspector shows its full name, kind, file and line, status flags, caller count where known, and any linked risks.
2. **Given** a decision in the sequence, **When** the user expands it in the trace, **Then** each arm and its target are stated using the analyzer's own arm labels and rejoin facts.
3. **Given** an event-subscription step, **When** the user expands it, **Then** the handler's steps appear beneath it in their original order.
4. **Given** the Decisions or Risks list, **When** the user clicks an item, **Then** the trace scrolls to and selects that exact step or decision.
5. **Given** keyboard-only use, **When** the user presses Enter or Space on a focused row, **Then** it activates, and Escape clears focus.

### User Story 3 - Investigate branches and error paths (Priority: P2)

A developer asks "where can this sequence diverge, and what evidence exists for each route?". The Decision Path view makes decisions the structure: each decision shows its real guard, its arms with their labels, and a rejoin only where the analyzer recorded one.

**Why this priority**: it serves the investigation case that the proposals call out, but the flow and trace views already cover ordinary reading.

**Independent Test**: open a sequence with several decisions, confirm every visible decision maps to exactly one recorded decision of the sequence and that arms show only labels and targets the analyzer provided.

**Acceptance Scenarios**:

1. **Given** the Decision Path view, **When** the user selects a path segment between decisions, **Then** it expands to the exact original steps in order.
2. **Given** an arm whose target is unknown, **When** it is drawn, **Then** it is shown as an explicit unknown or unresolved connection and never receives an invented target.
3. **Given** a loop in the sequence, **When** the Decision Path is drawn, **Then** the loop appears as a repeat marker, not as a decision branch.
4. **Given** the risk-paths focus, **When** it is switched on, **Then** only routes containing risk spots remain visible and the count agrees with the Risks list.

### User Story 4 - See which part of the application calls which (Priority: P3)

A developer asks "which participant hands control to which participant, in what order?". The Sequence (swimlane) view shows one lane per declaring type the analyzer actually verified, with message arrows only where both sides are known.

**Why this priority**: valuable but optional, and it depends on retaining declaring-type identity that the current drawn projection may not carry.

**Independent Test**: with a sequence whose steps come from two known types and one unresolved call, confirm two lanes appear, the unresolved call has no arrow and no invented lane, and the inspector shows full type names.

**Acceptance Scenarios**:

1. **Given** a step whose declaring type is known, **When** the Sequence view is shown, **Then** the step sits in that type's lane and the inspector shows the full type name.
2. **Given** a step whose declaring type is not known, **When** it is shown, **Then** it is placed in a clearly labelled file-based participant, never in a guessed type lane.
3. **Given** two calls to the same method from different source locations, **When** either is selected, **Then** they remain separately selectable and are not merged by name.
4. **Given** an `if`/`switch` or `try`/`catch`, **When** the sequence is drawn, **Then** each appears as a labelled fragment, and a loop appears as a loop or repeat fragment rather than a decision.

### User Story 5 - Switch views without losing my place (Priority: P2)

A developer selects a step in one view and switches to another. The same source record stays selected, the search text and kind filters still apply, and the counts agree in every view.

**Why this priority**: without it the four views are four unrelated tools and the feature feels broken.

**Independent Test**: select a risk-bearing step in Flow, switch to Trace and then Decisions, and confirm the same record is selected and the counts are unchanged.

**Acceptance Scenarios**:

1. **Given** a selected step in any view, **When** the user switches view mode, **Then** the same source record is selected in the new view.
2. **Given** active search or kind filters, **When** the view changes, **Then** the filters still apply and every view reports the same visible and total counts.
3. **Given** a filter is applied, **When** the view redraws, **Then** nodes that remain visible are not needlessly rearranged.
4. **Given** a step selected anywhere, **When** the user opens source, **Then** the existing editor reveal lands on that record's exact file and line.

## Edge Cases

- A sequence with a single step: overview strip and all four views stay meaningful and no empty group is invented.
- A truncated sequence: the truncation state stays visible in every view and is never presented as a complete sequence.
- A sequence with zero decisions: the Decisions view says so plainly and offers no empty branch tree.
- A decision whose arm targets are all unknown: arms are listed as unknown rather than omitted or connected.
- Two calls with the same method name at different call sites: never merged unless the model marks a repeat relationship.
- A collapsed group containing the selected step: the group stays collapsed but still shows that it holds the selection.
- Narrow panel widths: the side inspector must not squeeze the trace or canvas; it becomes a drawer or tab.
- An `on` step whose handler produced no steps: the step stays visible and reports that no steps were found.
- Switching views before a sequence is selected: no view renders a stale sequence.
- Restoring an expanded or collapsed state after re-analysis: state is dropped cleanly rather than pointing at ids that no longer exist.

## Requirements

### Functional Requirements

- **FR-001**: The panel MUST offer four view modes in a selector named `Flow`, `Trace`, `Decisions`, and `Sequence`, with `Flow` selected by default.
- **FR-002**: All modes MUST project the single selected sequence; changing mode MUST preserve the current selection and filters.
- **FR-003**: `Flow` MUST show the entry point prominently and MUST collapse only groups that the model can defend: a nested handler body, a contiguous block whose ownership is proven, or an explicit repeat or caller-count relationship. It MUST NOT infer phases from method names.
- **FR-004**: A collapsed group MUST show its label, step count, source-file count, decision count and risk count, and expanding it MUST reveal every original step and decision exactly once, in original order, with exact file and line.
- **FR-005**: Decisions MUST be visually distinct from method-call steps, each arm label MUST sit beside the arm it describes, and a rejoin marker MUST appear only when the model records that the arm rejoins.
- **FR-006**: Unresolved, boundary, repeat and risk states MUST be distinguishable without relying on colour, using distinct icon, shape or line treatment plus a legend.
- **FR-007**: `Flow` MUST show an overview strip with the entry point, step count, decision count, unresolved and boundary counts, and risk count, and each metric MUST be clickable to focus or filter the matching items.
- **FR-008**: A `Show all steps` action MUST restore the fully expanded view.
- **FR-009**: `Trace` MUST render numbered rows in exact walk order, each showing a short name, a compact kind icon, its file and line, and only the state badges that apply.
- **FR-010**: `Trace` MUST let the user expand an event-subscription step to its handler steps and MUST show decisions inline as labelled expansions stating each arm and target with the model's rejoin and end facts.
- **FR-011**: `Trace` MUST provide an inspector for the selected step showing full name and declaring type where available, exact source location, kind, status flags, caller count, related incoming and outgoing records where the model provides them, and linked risk details.
- **FR-012**: `Trace` MUST provide `Next step`, `Previous step`, `Next decision`, `Next risk`, and `Open source` actions.
- **FR-013**: Decisions and risks MUST be presented as compact tabs or collapsible sections carrying counts, rather than two always-visible tall lists, and selecting an item MUST select and scroll to the matching record.
- **FR-014**: `Decisions` MUST build a branch-first structure from the recorded decisions and their arm targets and rejoin flags, summarising ordinary linear stretches as path segments.
- **FR-015**: A path segment MUST retain the identifiers of every original step it represents, and expanding it MUST yield those steps in original order.
- **FR-016**: `Decisions` MUST show only the arms, labels, targets and rejoin states the model provides; a missing target MUST be shown as unknown and MUST NOT be given an invented target, and a loop MUST appear as a repeat rather than a branch.
- **FR-017**: `Decisions` MUST offer path focus choices `All paths`, `Risk paths`, `Unresolved or boundary`, and `Clean path` that agree with the filters used by the other modes.
- **FR-018**: `Sequence` MUST place each step in a lane for its verified declaring type, showing the full type name in the inspector and a shortened label in the lane header, and MUST use a clearly labelled file-based participant when the declaring type is unknown.
- **FR-019**: `Sequence` MUST order calls by static walk order and MUST draw a message arrow only when both the caller and callee participants are known; unresolved and boundary calls MUST keep their explicit treatment.
- **FR-020**: `Sequence` MUST show `if`/`switch` and `try`/`catch` as labelled fragments, loops as loop or repeat fragments rather than decisions, and event subscriptions as a subscription relationship whose handler steps can be expanded.
- **FR-021**: Every visible aggregate, in any mode, MUST retain the identifiers of the original steps and decisions it represents.
- **FR-022**: Selecting a record in any view, list, inspector or risk entry MUST select the same source record in every other view.
- **FR-023**: Opening source from any view MUST open the record's file at its line through the existing editor reveal path, and a single click MUST select while a double click MUST open source.
- **FR-024**: Search MUST highlight and navigate to matches in every view without removing the branch context needed to understand them, and reported counts MUST describe the visible projection.
- **FR-025**: Keyboard use MUST activate focused items with Enter or Space, clear focus or close transient UI with Escape, and show visible focus states.
- **FR-026**: Every mode MUST be readable in light and dark themes using the editor's own theme variables, and MUST remain usable in narrow and wide panels, moving the inspector to a drawer or tab when space is short.
- **FR-027**: Every mode MUST present results as static analysis and MUST NOT claim or imply runtime execution, and MUST preserve unresolved, boundary, repeat and truncation states as explicit facts.
- **FR-028**: Existing export output MUST remain unchanged; any new field added to exported data MUST be covered by a test.
- **FR-029**: The change MUST NOT add a runtime dependency for the new views.
- **FR-030**: Two calls with the same method name at different source locations MUST remain distinct unless the model records a repeat or caller-count relationship.

### Key Entities

- **Sequence** *(existing)*: one selected workflow to read, identified by its entry, folder and start kind.
- **Step** *(existing)*: a static call or event subscription in walk order, with method, file, line and state flags.
- **Decision** *(existing)*: a recorded fork with its guard, source location, arms, arm labels and rejoin facts.
- **Risk spot** *(existing)*: a finding attached to a step by rule, with severity and location.
- **Drawn step** *(existing)*: the projection the views read; it carries method, file, line and flags but not the declaring type, which the `Sequence` view needs.
- **View mode**: one of `Flow`, `Trace`, `Decisions`, `Sequence`, plus the selection, search and filter state shared across them.
- **Group**: an aggregate shown in `Flow` or `Decisions`, carrying its own label and the identifiers of every step and decision it represents.

## Success Criteria

### Measurable Outcomes

- **SC-001**: A synthetic sequence of 60 to 100 steps opens with an entry point and a collapsed, countable overview, and no single column exceeds the panel height by more than one screen at default zoom.
- **SC-002**: Expanding and collapsing groups preserves step order, decision targets, risk identifiers and source file and line for 100 percent of records in an automated test.
- **SC-003**: Every visible decision in `Decisions` maps to exactly one recorded decision, and no view shows a rejoin marker the model does not record (zero false rejoins in tests).
- **SC-004**: Selection, search and filter state survive a switch between all four modes, with identical counts reported by each mode.
- **SC-005**: A test can walk a 67-step sequence end to end in `Trace` using only next and previous actions.
- **SC-006**: Typecheck, build, unit tests, self-test and coverage all pass without lowering the configured coverage thresholds.
- **SC-007**: Light theme, dark theme and a narrow panel are each exercised in a test without loss of readability or interaction.

## Non-goals

- No runtime tracing, profiling, or claims about execution order beyond the static walk.
- No new analysis pass, and no change to entry-point discovery, call resolution, or risk rules.
- No change to the dependency-graph or conventions views.
- No new graph or charting library.
- No redesign of the sequence picker tree or the folder, kind, sequence hierarchy.

## Change-level rules

- Keep the existing drawn-sequence contract unless a missing field is demonstrated by a failing view; if the declaring type is added, add it where the call is already known and never infer ownership from labels or file names.
- Reuse Cytoscape for graph-shaped views and plain HTML, CSS and SVG for list, sequence and timeline views.
- Keep the static walk, the risk rules and the export serializers as the single source of truth.

## Verification plan

1. Run the repository's typecheck, build, unit test, self-test and coverage commands.
2. Open a 60 to 100 step synthetic sequence and confirm the Flow overview, then expand and collapse every group.
3. Walk a long sequence in Trace using only the keyboard and the next/previous actions.
4. Open a sequence with decisions and confirm each arm label, target and rejoin matches the analyzer's records, including one unknown target and one loop.
5. Open a sequence spanning two known types plus one unresolved call and confirm lane assignment, the missing arrow, and the file-based fallback participant.
6. Switch modes repeatedly with a search and a kind filter active, and confirm selection and counts stay consistent.

## Assumptions

- The four view modes reuse the existing single webview panel, toolbar and sequence tree; no second panel or command is introduced.
- `Flow` replaces the current canvas as the default view, and the current layered, force, radial, grid and circle arrangements remain available inside it.
- The proposals' fourth idea (swimlane) is included but last, and it may require enriching the drawn step with its declaring type; if the analyzer cannot supply that for a step, the file-based participant is the accepted fallback.
- Collapsing a group is allowed only for handler bodies, provable ownership blocks, and explicit repeat or caller-count relationships; no other heuristic is added.
- Export formats stay as they are; this feature changes reading, not output.

## Verbatim Constraints

- View mode labels: `Flow`, `Trace`, `Decisions`, `Sequence`
- Flow actions: `Show all steps`
- Trace actions: `Next step`, `Previous step`, `Next decision`, `Next risk`, `Open source`
- Decisions focus choices: `All paths`, `Risk paths`, `Unresolved or boundary`, `Clean path`
- Decisions action: `Show complete sequence`
