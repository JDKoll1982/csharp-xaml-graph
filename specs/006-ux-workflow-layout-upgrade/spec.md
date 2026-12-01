# Feature Specification: UX and Workflow-Layout Upgrade

**Feature Branch**: `006-ux-workflow-layout-upgrade`
**Created**: 2026-12-01
**Status**: Draft
**Input**: User description: "Implement a cohesive UX and workflow-layout upgrade across the Logic Workflows and C#/XAML Dependency Graph webviews and extension host, strictly adhering to existing architecture, zero-new-dependency rules, and the 94/94/85/94 Vitest coverage thresholds."

## User Scenarios & Testing

### User Story 1 - Read a workflow in the order the code is written (Priority: P1)

A developer opens a method's Logic Workflows view and expects the picture to read like the source: the first thing the method does sits first, the two arms of an `if` keep the order they appear in the file, and the branching layout does not shuffle siblings at random from one open to the next.

**Why this priority**: Without deterministic ordering every other layout improvement is unreliable, and reviewers cannot compare one screenshot of a workflow to the next.

**Independent Test**: Open the same sequence twice and confirm node and arm order is identical both times, and that it matches ascending source line order.

**Acceptance Scenarios**:

1. **Given** a sequence containing sequential calls on different source lines, **When** the workflow canvas is drawn, **Then** the calls appear in ascending source line order.
2. **Given** an `if` statement with `else` and `else if` arms, **When** the workflow canvas is drawn, **Then** the arms appear in the same order as their branches in the source.
3. **Given** the same sequence, **When** it is drawn again after a refresh, **Then** the order of nodes and arms is unchanged.
4. **Given** the branching layout is active, **When** the developer chooses any of the three ranking strategies from the toolbar, **Then** the picture re-lays out with that strategy and the choice survives a refresh.
5. **Given** the developer chooses the breadth-first layout, **When** the picture is drawn, **Then** it is laid out following edge direction only.
6. **Given** the developer chooses the grid layout, **When** the picture is drawn, **Then** nodes that call one another are placed in adjacent cells rather than far apart.

### User Story 2 - Group the sequence by what matters now (Priority: P2)

A developer reading a long sequence wants lanes grouped by declaring type, by file, or by layer, and wants visible separators between lanes so a call leaping across lanes is obvious.

**Why this priority**: The existing sequence reading mode already proves the value; choosing the grouping makes it useful for audit work (by file) and architectural review (by layer).

**Independent Test**: Switch the lane basis three times and confirm the lane set, lane labels, and dividers change accordingly while the step rows stay intact.

**Acceptance Scenarios**:

1. **Given** the sequence reading mode is open, **When** the developer picks the declaring-type basis, **Then** lanes are grouped by declaring type, matching today's default grouping.
2. **Given** the sequence reading mode is open, **When** the developer picks the file basis, **Then** each lane corresponds to one file and its label names that file.
3. **Given** the sequence reading mode is open, **When** the developer picks the layer basis, **Then** each lane corresponds to one architectural layer.
4. **Given** any lane basis, **When** lanes are shown, **Then** a vertical divider separates adjacent lanes and the gap between them is visibly resolvable.
5. **Given** a cross-lane call exists, **When** the lanes are shown, **Then** the connection between the two lanes is still rendered.
6. **Given** the developer switches basis, **When** the view redraws, **Then** the selected lane basis is remembered for the session.

### User Story 3 - Put the risky path on one spine (Priority: P2)

A reviewer wants one ordering that pulls every branch which leads to a risk finding, a boundary call, or an unresolved call onto a single leftmost vertical spine, with clean paths pushed to the right, so the review can start at the left edge.

**Why this priority**: It turns the risk list into a visual triage order without needing any new risk analysis.

**Independent Test**: Choose the risk-spine ordering on a sequence with both risky and clean branches and confirm every risky branch sits on the leftmost column while clean branches sit to its right.

**Acceptance Scenarios**:

1. **Given** a sequence with steps flagged by any of the seven risk rules, **When** the risk-spine ordering is applied, **Then** the branches containing those steps occupy the leftmost spine.
2. **Given** a sequence with boundary calls and unresolved calls, **When** the risk-spine ordering is applied, **Then** branches containing them also occupy the leftmost spine.
3. **Given** a sequence with no risks at all, **When** the risk-spine ordering is applied, **Then** the picture is still laid out without error and remains readable.
4. **Given** the risk-spine ordering, **When** the developer switches to any other layout, **Then** positions revert to that layout's own arrangement.

### User Story 4 - Fold away a decision I do not need to read (Priority: P3)

A developer looking at a decision node wants to collapse the steps that belong only to one arm, and see how many steps were hidden, then unfold it again.

**Why this priority**: It makes long workflows reviewable arm by arm instead of as one dense picture.

**Independent Test**: Click a decision node's arm, confirm the arm's exclusive steps disappear and a count badge appears, then click again and confirm they return exactly.

**Acceptance Scenarios**:

1. **Given** a decision node with an arm covering five exclusive downstream steps, **When** the developer activates that arm, **Then** those five steps collapse and a `+5 steps` badge is shown on that arm.
2. **Given** a collapsed arm, **When** the developer activates it again, **Then** exactly the steps that were hidden reappear in their original positions.
3. **Given** two arms that share a downstream step, **When** either arm is collapsed, **Then** the shared step is not hidden.
4. **Given** an arm with no exclusive downstream steps, **When** it is activated, **Then** nothing collapses and no badge is shown.
5. **Given** a collapsed arm, **When** the developer refreshes or reopens the sequence, **Then** folding state is reset to fully expanded.

### User Story 5 - Move around the dependency graph without losing my place (Priority: P2)

A developer investigating a dependency chain wants to trace the chain between two types, step back to the previous view, and move between connected types with the keyboard only.

**Why this priority**: The graph is the primary way this extension is used; navigation cost dominates every investigation.

**Independent Test**: Pick a source and a target, confirm the connecting chain is highlighted and everything else dimmed, go back and forward through the resulting views, then traverse from the target with arrow keys.

**Acceptance Scenarios**:

1. **Given** any node in the graph, **When** the developer chooses `Find Path to...` from its context menu and selects another node, **Then** every node and edge on the shortest directed path between them is highlighted and unrelated elements are dimmed.
2. **Given** a highlighted path, **When** the developer presses `Esc` or uses `Show everything`, **Then** the path highlight is cleared and the previous view returns.
3. **Given** no directed path exists between the two nodes, **When** the search runs, **Then** the developer is told no path exists and the view is unchanged.
4. **Given** the developer has changed scope, focus, hop depth, unpacked groups, module filter, or pan and zoom, **When** they use `Back`, **Then** the previous view state is restored exactly, including pan and zoom.
5. **Given** the developer has gone back, **When** they use `Forward`, **Then** the state they came back from is restored.
6. **Given** the canvas has focus and a node is selected, **When** the developer presses `Down`, **Then** the selection moves to a node it depends on; `Up` moves to a caller; `Left` and `Right` move between cycle siblings; `Enter` opens the source file at its line; `Space` toggles the details pane.
7. **Given** a layout or unpack change occurs, **When** the picture re-lays out, **Then** the transition is animated briefly and settles within a quarter second.
8. **Given** the operating system requests reduced motion, **When** any layout change occurs, **Then** no animation is played.
9. **Given** the minimap is visible, **When** any of the above navigation occurs, **Then** the minimap keeps reflecting the current view.

### User Story 6 - Keep the graph in step with my cursor (Priority: P2)

A developer clicking through the editor wants the open graph to follow the type they are looking at, and wants a short source preview inside the graph so a hop is not a round trip to the editor.

**Why this priority**: This is the difference between the graph being a report and being a working tool.

**Independent Test**: Turn on `Sync with editor`, move the cursor between two types, and confirm the graph focuses each in turn; then open a node's details and confirm a short source excerpt appears.

**Acceptance Scenarios**:

1. **Given** `Sync with editor` is off, **When** the cursor moves, **Then** nothing in the graph changes.
2. **Given** `Sync with editor` is on, **When** the cursor enters a type that the graph knows about, **Then** that type is focused and highlighted in the open panel.
3. **Given** `Sync with editor` is on, **When** the cursor enters a workflow step's declaration, **Then** the matching workflow step is focused.
4. **Given** the cursor is in a file the graph does not know about, **When** it moves, **Then** the current view is left alone.
5. **Given** the developer opens a node's or a step's details, **When** the details pane renders, **Then** a read-only excerpt of five to ten source lines centred on the declaration, binding, or risk line is shown, with the cited line marked.
6. **Given** the excerpt is shown, **When** the developer activates it, **Then** the source file opens at that line.
7. **Given** the source file has fewer lines than the excerpt window, **When** the excerpt renders, **Then** it shows the lines that exist without error.

### User Story 7 - Fix a finding where I see it (Priority: P3)

A developer reviewing a convention violation, a cycle, or a risk flag wants a fix offered in the editor and a ready-made prompt they can hand to an AI assistant when no mechanical fix exists.

**Why this priority**: It closes the loop from finding to change; the findings and the rules already exist.

**Independent Test**: Place the cursor on each of the four deterministic violation kinds and confirm a quick fix is offered; then use the copy action on a cycle, a risk flag, and a violation row and confirm the clipboard holds a complete prompt.

**Acceptance Scenarios**:

1. **Given** a private field without the required prefix, **When** the developer opens quick fixes on that line, **Then** a fix that adds the prefix is offered and applying it renames only that declaration.
2. **Given** an asynchronous method without the required suffix, **When** quick fixes are opened, **Then** a rename fix is offered.
3. **Given** a namespace that is not file-scoped, **When** quick fixes are opened, **Then** a fix that converts it to a file-scoped namespace is offered.
4. **Given** a raw colour literal in XAML where a matching theme resource exists, **When** quick fixes are opened, **Then** a fix that substitutes the theme resource is offered.
5. **Given** a line with no deterministic convention violation, **When** quick fixes are opened, **Then** no fix from this extension is offered.
6. **Given** a cycle row, a risk flag row, or a convention violation row, **When** the developer chooses `Copy AI Fix Prompt`, **Then** the clipboard receives a Markdown prompt naming the exact file, line, the involved edges or guards, and the active profile and convention rules.
7. **Given** the clipboard write succeeds, **When** it completes, **Then** the developer is told the prompt was copied.

### User Story 8 - Understand a new workspace without configuring it (Priority: P3)

A developer opening a repository that has never been set up wants the extension to work out a sensible profile for them and to point out which types their current change touches.

**Why this priority**: Setup friction is the first thing a new user hits, and knowing what changed is the first thing a returning user wants.

**Independent Test**: Open a workspace with no profile file and confirm an offer to create the suggested profile appears, can be dismissed, and comes back only when asked for; then modify a file and confirm the changed types are badged and filterable.

**Acceptance Scenarios**:

1. **Given** a workspace with no profile file, **When** the graph is opened, **Then** a dismissible banner offers to create the suggested profile from the workspace's own structure.
2. **Given** the banner is shown, **When** the developer accepts, **Then** a profile file is created from the suggestion and the graph re-analyzes with it.
3. **Given** the banner is dismissed, **When** the developer opens the graph again in the same session, **Then** the banner does not return.
4. **Given** a workspace that already has a profile file, **When** the graph is opened, **Then** no banner is shown.
5. **Given** Git reports modified files, **When** the graph renders, **Then** types defined in those files carry a `Changed in Git` badge and a filter toggle can show only them.
6. **Given** Git reports modified files, **When** the workflow view renders, **Then** steps declared in those files carry the same badge.
7. **Given** Git is unavailable or the workspace is not a repository, **When** the graph renders, **Then** no badge appears, no error is shown, and everything else works.

### User Story 9 - Trust what a finding points at (Priority: P1)

A developer receives a risk flag, a convention violation, or a cycle, follows it to the code it names, and finds the code that produced it. Today four of these point somewhere else: a shell window is judged by a page rule, a runtime-composed connection string is called a hard-coded credential, a risk spot is attached to a step in a different method, a base-class-library call resolves into a workspace method that merely shares its name, and a composition root's back-reference is reported as a cycle.

**Why this priority**: A finding a developer cannot act on costs more than no finding at all, and every one of these is reproducible in the extension's own output.

**Independent Test**: Re-run the three features on a repository that shows each defect and confirm the wrong finding is gone while the correct one still appears.

**Acceptance Scenarios**:

1. **Given** a type deriving from `Window` with forty statements, **When** the workflow risks are evaluated, **Then** no thick-code-behind risk is reported for it.
2. **Given** a class whose name ends in `Page` in a plain `.cs` file with no `Page` or `UserControl` base, **When** the workflow risks are evaluated, **Then** no thick-code-behind risk is reported for it.
3. **Given** a `.xaml.cs` page with branches, loops, a try, and returns, **When** the thick-code-behind risk is counted, **Then** those statements are counted, not only expression statements.
4. **Given** a connection string whose only keys are a server and a database and whose values are all interpolation holes, **When** the conventional credential check runs, **Then** nothing is reported.
5. **Given** a connection string carrying a password key, **When** the check runs, **Then** it is still reported.
6. **Given** a risk finding on a line inside a method that the sequence draws, **When** the finding is attached, **Then** it names a step whose own method contains that line.
7. **Given** a risk finding in a method the sequence does not draw, **When** the finding is attached, **Then** it is reported without a step reference instead of the nearest step.
8. **Given** a call whose receiver is a base-class-library type and a workspace method of the same name, **When** the call is resolved, **Then** it does not resolve to the workspace method.
9. **Given** a workspace method of the same name as a bare call, **When** the call is resolved, **Then** it still resolves as it does today.
10. **Given** a declared entry point that constructs a page, and the page holding a reference back to the entry point, **When** cycles are found, **Then** that pair is not reported as a cycle.

### User Story 10 - Record a documented exception (Priority: P3)

A repository with a deliberate deviation needs a way to say so once, in a place a reviewer reads, instead of excluding a whole file from every feature.

**Why this priority**: Without it the only lever removes the file from dependency edges, convention scanning, and workflow tracing together, which is why the deviation has to be parked as a permanent finding instead.

**Independent Test**: Record an exception for one finding and confirm the report shows it as suppressed with its reason, while every other finding is unchanged.

**Acceptance Scenarios**:

1. **Given** a repository records an exception naming a rule, a file, and a reason, **When** the findings are reported, **Then** the matching finding is marked as suppressed and carries the reason.
2. **Given** an exception names a line, **When** it is applied, **Then** only the finding at that line is suppressed.
3. **Given** an exception names a rule and file with no line, **When** it is applied, **Then** every finding of that rule in that file is suppressed.
4. **Given** an exception matches no current finding, **When** the repository is read, **Then** the repository is not rejected, and the unused exception is reported.
5. **Given** a repository records no exceptions, **When** findings are reported, **Then** nothing changes from today.

### Edge Cases

- A sequence with a single step, or with no decisions at all: every layout must still render without error.
- A decision arm whose steps are all shared with a sibling arm: folding must hide nothing and show no badge.
- A sequence wider than the canvas after Risk Spine ordering: the picture must remain zoomable and fit-able.
- A cycle in the dependency graph: `Find Path to...` must terminate and must not hang on a path search.
- Source and target are the same node: the path is empty and the developer is told so.
- History stack depth: unbounded growth must not degrade redraw, and back/forward must be disabled when there is nothing to go back to.
- Arrow traversal from a node with no outgoing dependency, no caller, or no cycle sibling: the selection must stay put rather than clear.
- Cursor syncing while the panel is hidden, mid-analysis, or on a file excluded from analysis: the sync must be a no-op.
- Two panels open (graph and workflows) with `Sync with editor` on: both must react without stealing focus from each other.
- A source file deleted after analysis but before an excerpt is requested: the excerpt must show an unavailable message rather than fail.
- A convention violation whose line has since shifted: the code action must use the line it was reported at and must not edit a different line.
- A workspace with multiple folders: git changes and profile detection must resolve to a single, stated folder.
- Extremely large graphs or sequences at the existing caps: new controls must not measurably slow rendering.
- A step whose method span cannot be determined: the risk is reported without a step reference rather than attached by proximity.
- Two methods in one file on the same line range because of partial classes: the finding attaches only when the span is unambiguous.
- A call whose receiver is a local variable, a field, or a chained expression rather than a type name: resolution keeps today's behaviour, because the receiver does not name a type.
- An exception recorded for a finding that no longer occurs, and two exceptions matching the same finding: the first is reported as unused; the more specific one decides.
- An exception file that cannot be parsed: the rest of the analysis still runs and the problem is named.

## Requirements

### Functional Requirements

**Deterministic ordering and layouts**

- **FR-001**: The system MUST order workflow nodes by ascending source line number before handing them to the layout engine.
- **FR-002**: The system MUST order the arms of a decision by ascending source line number, preserving the source's branch order.
- **FR-003**: Repeated renders of an unchanged sequence MUST produce an identical node and arm order.
- **FR-004**: The Logic Workflows toolbar MUST offer a ranking strategy choice with exactly three options: network simplex, tight tree, and longest path.
- **FR-005**: The chosen ranking strategy MUST be applied to every layered layout.
- **FR-006**: The layout list MUST include a breadth-first layout that follows edge direction.
- **FR-007**: The grid layout MUST place nodes that call one another in adjacent cells.
- **FR-008**: The selected layout and ranking strategy MUST survive a view refresh for the session.

**Sequence lanes**

- **FR-009**: The existing sequence reading mode MUST offer a lane-basis choice with exactly three options: declaring type, file, and layer.
- **FR-010**: Lane grouping MUST reuse the existing lane and lane-message projection rather than introducing a second, competing swimlane renderer.
- **FR-011**: Lanes MUST be separated by a visible vertical divider.
- **FR-012**: Cross-lane connections MUST remain visible after re-grouping.
- **FR-013**: The selected lane basis MUST survive a view refresh for the session.

**Risk spine**

- **FR-014**: The layout list MUST include a risk-spine ordering.
- **FR-015**: Risk-spine ordering MUST place branches containing a step flagged by any of the seven existing risk rules on the leftmost spine.
- **FR-016**: Risk-spine ordering MUST also place branches containing a boundary call or an unresolved call on the leftmost spine.
- **FR-017**: Risk-spine positions MUST be computed by the extension's own code, without adding any layout plugin.
- **FR-018**: Risk-spine ordering MUST render a sequence with no risks without error.

**Collapsible decision arms**

- **FR-019**: Each drawn decision arm MUST carry an explicit record of the steps that belong exclusively to it; the system MUST NOT infer that set from the arm's first target step.
- **FR-020**: Activating a decision arm on the canvas MUST hide that arm's exclusive downstream steps.
- **FR-021**: A collapsed arm MUST display a badge stating how many steps are hidden, in the form `+N steps`.
- **FR-022**: Activating a collapsed arm MUST restore exactly the previously hidden steps.
- **FR-023**: Steps shared with another arm MUST NOT be hidden by folding.
- **FR-024**: An arm with no exclusive steps MUST NOT collapse and MUST NOT show a badge.

**Dependency graph navigation**

- **FR-025**: The node context menu MUST offer a `Find Path to...` action.
- **FR-026**: Choosing a target MUST highlight every node and edge on the shortest directed path between the two nodes and dim everything else.
- **FR-027**: The focus bar MUST state that a path scope is active.
- **FR-028**: `Esc` or `Show everything` MUST clear the path highlight and restore the prior view.
- **FR-029**: When no directed path exists, the developer MUST be told so and the view MUST be unchanged.
- **FR-030**: The system MUST maintain a history of view states covering scope, focus node, hop depth, unpacked groups, module filter, and pan and zoom.
- **FR-031**: `Back` and `Forward` controls MUST restore the previous and next recorded view state, including pan and zoom.
- **FR-032**: `Alt+Left` and `Alt+Right` MUST perform the same actions as `Back` and `Forward`.
- **FR-033**: On a focused graph canvas, `Down` MUST select a node the current node depends on, `Up` MUST select a caller, and `Left` and `Right` MUST move between nodes in the same cycle.
- **FR-034**: `Enter` MUST open the selected node's source file at its line, and `Space` MUST toggle the details pane.
- **FR-035**: Arrow traversal MUST leave the selection unchanged when no candidate exists in that direction.
- **FR-036**: Layout and unpack changes MUST animate for 250 ms.
- **FR-037**: Animation MUST NOT run when the operating system requests reduced motion, and MUST NOT run in a headless test environment.

**Editor integration**

- **FR-038**: The graph panel MUST offer a `Sync with editor` toggle.
- **FR-039**: While the toggle is on, moving the cursor into a known type MUST focus and highlight that type in the open panel.
- **FR-040**: While the toggle is on, moving the cursor to a workflow step's declaration MUST focus that step in the open workflow panel.
- **FR-041**: Cursor movement involving an unknown file, a hidden panel, or an in-progress analysis MUST change nothing.
- **FR-042**: The details pane for a node or step MUST include a read-only source excerpt of five to ten lines centred on the declaration, binding, or risk line, with the cited line marked.
- **FR-043**: Activating the excerpt MUST open the source file at the cited line.
- **FR-044**: When the source file is unavailable, the details pane MUST state that the excerpt is unavailable instead of failing.

**Findings and fixes**

- **FR-045**: The extension MUST offer editor quick fixes for exactly four deterministic convention violations: a private field missing its required prefix, an asynchronous method missing its required suffix, a namespace that is not file-scoped, and a raw XAML colour where a matching theme resource exists.
- **FR-046**: Each offered fix MUST change only the offending declaration or attribute and MUST NOT touch other lines.
- **FR-047**: No quick fix from this extension MUST be offered on a line without one of those four violations.
- **FR-048**: Cycle rows, risk flag rows, and convention violation rows MUST offer a `Copy AI Fix Prompt` action.
- **FR-049**: The copied text MUST be Markdown naming the exact file path and line number, the involved edges or guards where they exist, and the active profile and convention rules.
- **FR-050**: The developer MUST be told when the prompt has been copied.

**Zero-configuration orientation**

- **FR-051**: When the graph is opened in a workspace with no profile file, the extension MUST derive a suggested profile from the workspace's own structure and show a dismissible banner offering to create it.
- **FR-052**: Accepting the banner MUST create the profile file at the standard location and re-analyze with it.
- **FR-053**: A dismissed banner MUST NOT return during the same session, and no banner MUST appear when a profile file already exists.
- **FR-054**: Types and workflow steps defined in files that Git reports as modified MUST be badged `Changed in Git`.
- **FR-055**: A filter toggle MUST be able to restrict the graph to badged types.
- **FR-056**: When Git is unavailable, not a repository, or has no changed files, the feature MUST degrade to showing no badges and no errors.

**Finding accuracy**

- **FR-063**: The thick-code-behind risk MUST NOT be reported for a type whose declared base is `Application`, `Window`, or `WindowEx`.
- **FR-064**: The thick-code-behind risk MUST apply only to a file ending in `.xaml.cs`, or to a type whose declared base is `Page` or `UserControl`.
- **FR-065**: The thick-code-behind risk MUST count the statement kinds the conventions scan treats as logic, including branches, loops, try statements, returns, and throws.
- **FR-066**: The two features MUST NOT state different thresholds for one shared subject without the difference being written down where a reader meets it.
- **FR-067**: A connection-string literal MUST be flagged only when at least one secret-bearing key appears among its matched keys.
- **FR-068**: A literal whose every matched value is an interpolation hole MUST NOT be flagged as a hard-coded credential.
- **FR-069**: A risk finding MUST be attached to a drawn step only when the finding's line lies inside that step's own method span.
- **FR-070**: A risk finding outside every drawn step's method span MUST be reported without a step reference rather than attached to the nearest step.
- **FR-071**: A call whose receiver names a base-class-library type MUST NOT resolve to a workspace method of the same name.
- **FR-072**: A receiver that names a property, a field, a local, or a workspace type MUST keep resolving as it does today, so the walk is not cut short by a receiver it merely fails to recognise as a type.
- **FR-073**: A group of types MUST NOT be reported as a cycle when its only closing edge is a low-confidence reference from a declared entry point to a type that entry point constructs.
- **FR-074**: Where such a group is still reported, it MUST be titled as an intended seam and carry no severity.

**Documented exceptions**

- **FR-075**: A repository MUST be able to record a documented exception naming a rule, a file, an optional line, and a reason.
- **FR-076**: A suppressed finding MUST still be listed in the report, marked suppressed with its reason, rather than disappearing.
- **FR-077**: An exception that matches no current finding MUST be reported as unused and MUST NOT invalidate the rest of the profile.
- **FR-078**: A repository with no exceptions MUST produce exactly the findings it produces today.

**Preserved behaviour and quality**

- **FR-057**: The Dependency Graph toolbar MUST remain exactly three rows, and no new row may be added.
- **FR-058**: The Logic Workflows toolbar MUST remain exactly five rows.
- **FR-059**: No runtime or development dependency may be added.
- **FR-060**: The headless workflow layer MUST NOT import the editor API.
- **FR-061**: Existing behaviour described nowhere in this spec MUST remain unchanged, and the full existing test suite MUST continue to pass.
- **FR-062**: Every new editor-facing capability MUST be exercisable in tests without a live editor.

### Key Entities

- **Drawn Workflow Sequence** *(existing)*: the projection of one method body into steps, decisions, and edges, each carrying a file and source line.
- **Decision Arm** *(existing, reshaped)*: one branch of a decision. Today it records only its first target step; this feature adds the set of steps that belong exclusively to it.
- **Lane** and **Lane Message** *(existing)*: the grouping and cross-lane connections used by the sequence reading mode.
- **Risk Rule** *(existing)*: one of seven rules whose findings flag a step as risky.
- **Risk Spot** *(existing)*: one recorded risk finding with rule, step, file, and line.
- **View State**: the developer's current graph view — scope, focus node, hop depth, unpacked groups, module filter, and pan and zoom.
- **View History**: an ordered list of View States with a current position.
- **Path Scope**: a source node, a target node, and the ordered chain of nodes and edges connecting them.
- **Convention Violation** *(existing)*: one recorded violation with rule, category, severity, file, and one-based line.
- **Suggested Profile**: evidence derived from the workspace's own files, from which a profile can be created in one action.
- **Changed File Set**: the set of workspace files with uncommitted or unstaged modifications, empty when Git is unavailable.
- **Method Span**: the first and last line a drawn step's own method occupies, used to decide whether a finding belongs to that step.
- **Finding Exemption** *(new)*: a recorded exception naming a rule, a file, an optional line, and the reason it applies, so a deliberate deviation is auditable rather than invisible.
- **Risk Spot** *(existing, reshaped)*: a recorded risk finding that may now carry no step reference when no drawn step's method contains its line.

## Success Criteria

### Measurable Outcomes

- **SC-001**: Rendering the same unchanged sequence twice yields identical node and arm ordering in 100% of cases.
- **SC-002**: For a sample sequence of 40 steps and 6 decisions, the developer can reach any decision arm with one click and read its exclusive step count without leaving the canvas.
- **SC-003**: A dependency path between two types in a 200-node graph is found and highlighted in under one second.
- **SC-004**: Returning to a prior view with `Back` restores pan and zoom to within one pixel and one zoom step of the recorded state.
- **SC-005**: With `Sync with editor` on, moving the cursor to a known type focuses that type in the open panel within one redraw and without more than one extra analysis pass.
- **SC-006**: A quick fix is offered on 100% of lines carrying one of the four deterministic violations and on 0% of lines carrying none.
- **SC-007**: A copied AI fix prompt contains the file path, the line number, and at least one rule or guard reference in 100% of cases.
- **SC-008**: On a workspace without a profile file, the developer reaches a working graph in one action from the banner, with no manual file editing.
- **SC-009**: Git-modified types are badged within one refresh after the change, and an unavailable Git produces zero errors.
- **SC-010**: All existing automated checks pass, and code coverage stays at or above the project's thresholds.
- **SC-011**: No new runtime or development dependency appears in the project manifest.
- **SC-012**: 100% of developers using reduced-motion settings experience no layout animation.
- **SC-013**: On a repository that reproduces the five accuracy defects, zero risk spots name a step whose own method does not contain the flagged line, and zero cycle findings arise from an entry point constructing a page it is referenced back from.
- **SC-014**: Zero thick-code-behind risks are reported for types deriving from `Application`, `Window`, or `WindowEx`, and zero connection-string findings are reported for literals with no secret-bearing key.
- **SC-015**: A recorded exception makes its finding appear marked suppressed with its reason in 100% of cases, and an unused exception is reported in 100% of cases.
- **SC-016**: On a repository with no exceptions recorded, the finding set is byte-for-byte identical to the set produced before this change.

## Non-goals

- Adding new risk rules, new convention rules, or new finding kinds.
- Replacing or re-implementing the existing minimap.
- A second, competing swimlane renderer alongside the existing sequence reading mode.
- Persisting view history, folding state, or lane basis across editor restarts.
- Editing files automatically without the developer invoking the fix.
- Supporting source control providers other than Git.
- Changing the graph's analysis output, node caps, or file caps.
- Adding any runtime or development dependency or layout plugin.
- Adding new risk rules or new convention rules; the accuracy work corrects where and whether existing rules fire.
- Making the profile's accepted key set open-ended: an exemption store either lives beside the profile or is a closed, validated section.
- Re-analysing a repository to match its current application code: the earlier reported false finding was corrected in that application and needs no extension change.

## Change-level rules

- No new runtime or development dependency; the project manifest's dependency sections stay untouched.
- The headless workflow layer keeps zero editor-API imports.
- The Dependency Graph toolbar stays exactly three rows and the Logic Workflows toolbar stays exactly five rows; new controls fit inside existing rows or the canvas overlay.
- Coverage thresholds are lines 94, statements 94, branches 85, functions 94, and must not be lowered.
- The existing test doubles for the editor API are extended rather than replaced, and every new editor API surface gets a stateful double.
- New UI copy uses sentence case and names the thing being acted on.
- Long sequences and large graphs must not become measurably slower; existing caps stay in force.

## Verification plan

1. Run the automated test suite; every existing and new test passes.
2. Run the coverage run and confirm lines 94, statements 94, branches 85, functions 94 are met.
3. Run the self-test and confirm the three-row toolbar assertion and all other existing assertions pass.
4. Open a workflow with decisions and confirm: source-order arms, each ranking strategy, breadth-first, grid adjacency, lane dividers for each lane basis, risk-spine placement, and arm folding with the `+N steps` badge.
5. Open the dependency graph and confirm: `Find Path to...` highlight and clearing, `Back`/`Forward` including pan and zoom, `Alt+Left`/`Alt+Right`, arrow-key traversal, `Enter` to open source, `Space` toggling details, and animated transitions that disappear under reduced motion.
6. Place the cursor on each of the four deterministic violations and confirm a quick fix; confirm no fix elsewhere.
7. Use `Copy AI Fix Prompt` on a cycle, a risk flag, and a violation and inspect the clipboard text.
8. Open a workspace without a profile file and confirm the banner, its dismissal, and one-click creation; then modify a file and confirm the `Changed in Git` badge and filter, and confirm no badge without Git.
9. Confirm the dependency manifest's dependency sections are unchanged.

## Assumptions

- The workflow toolbar's existing five rows have space for the ranking strategy select and the lane-basis select inside the existing inputs row, so no row is added.
- The `Sync with editor` toggle and the `Changed in Git` filter toggle fit inside the existing three dependency-graph rows or the canvas overlay.
- Lane basis for "by layer" uses the layer classification the extension already derives for its convention rules; a step with no derivable layer groups into a catch-all lane.
- The risk-spine minimum column width is derived from existing node sizes rather than configured.
- Folding state, lane basis, ranking strategy, and view history are session-scoped only.
- "Changed in Git" means files with uncommitted changes (staged and unstaged) in the workspace's tracked repositories; untracked files are excluded.
- Suggested-profile creation writes the same profile format the extension already reads, so no reader change is needed.
- Cursor syncing is opt-in per session and off by default, so it never moves the developer's view unexpectedly.
- The source excerpt window is eight lines with four above and four below the cited line, clamped to the file's bounds.
- An exemption is stored as `findings.exemptions` inside the existing profile, so no second file format is introduced; the profile stays closed and rejects unknown keys as it does today.
- "Secret-bearing key" means the password key family only; a host, a port, or a database name is not a credential.
- The thick-code-behind risk reuses the conventions scan's own statement counting rather than keeping a second definition, so the two features cannot drift again.
- The composition-root exemption is decided from the repository's declared entry points, which the profile already carries.
- The earlier `mvvm.thin-codebehind` entry recorded as a false finding is retracted: the application was changed, and no extension change is required for it.
- Quick fixes target only the four listed violations because they are the only ones with a single deterministic correction; the remaining violations rely on the copied AI prompt.

## Verbatim Constraints

Exact literals the result must match; downstream steps use these strings unchanged.

- Layout ranking option values: `network-simplex`, `tight-tree`, `longest-path`.
- Breadth-first layout value: `breadthfirst`, with `directed: true`.
- Lane basis option labels: `By declaring type`, `By file`, `By layer`.
- Back and forward control labels: `Back`, `Forward`.
- Back and forward shortcuts: `Alt+Left`, `Alt+Right`.
- Path search context-menu label: `Find Path to...`.
- Sync toggle label: `Sync with editor`.
- Changed badge label: `Changed in Git`.
- Copy action label: `Copy AI Fix Prompt`.
- Risk ordering label in the layout list: `Risk Spine`.
- Collapsed arm badge format: `+N steps`.
- Existing clearing label that must keep working: `Show everything`; clear key: `Esc`.
- Keys: `Down`, `Up`, `Left`, `Right`, `Enter`, `Space`.
- Animated transition duration: `250ms`.
- Profile file name: `csharp-xaml-graph.profile.json`.
- Convention rule ids the quick fixes cover: `naming.private-field-underscore`, `naming.async-suffix`, `layout.file-scoped-namespace`, `xaml.themeresource-colours`.
- Risk rule ids the risk spine honors: `workflow.swallowed-catch`, `workflow.catch-all`, `workflow.fire-and-forget`, `workflow.async-void`, `workflow.uncovered-throw`, `workflow.placeholder`, `workflow.unenforced-convention`.
- Coverage thresholds, all four: lines `94`, statements `94`, branches `85`, functions `94`.
- Toolbar row counts: Dependency Graph `3` rows, Logic Workflows `5` rows.
- Bases the thick-code-behind risk must exclude: `Application`, `Window`, `WindowEx`.
- Bases that keep a type in scope for that risk: `Page`, `UserControl`.
- File suffix that keeps a file in scope: `.xaml.cs`.
- Shared convention subject whose two thresholds must agree or be documented: `mvvm.thin-codebehind`.
- Secret-bearing connection-string keys that must be present before flagging: `Password`, `Pwd`.
- Library type names that stop a name-only resolution: the closed set in `BCL_TYPE_NAMES`, which includes `File`, `Directory`, `Path`, `Environment`, `Console` and `Math`.
- The risk rule id whose step reference changes: `workflow.unenforced-convention`.
- New profile section for documented exceptions: `findings.exemptions`.
- Existing closed profile sections that must keep working: `findings.entryPoints`, `findings.transparentBases`, `findings.generatedMembers`.
- Report wording for a suppressed finding: `suppressed`.
- Verification commands: `npm test`, `npm run coverage`, `npm run selftest`, and `node out/query.js <repo> --validate-all`.
