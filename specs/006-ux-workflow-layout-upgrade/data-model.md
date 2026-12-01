# Data Model — UX and Workflow-Layout Upgrade

The feature adds no analysis and no new finding kind. It reshapes one existing record (`DrawnForkArm`), widens one existing projection function with options, and adds view data computed from what the model already carries. Nothing here is stored on `DrawnSequence`, exported with it, or written to disk except the suggested profile file the person accepts.

## Where the entities live

| Entity | Where it lives | Status |
| --- | --- | --- |
| `DrawnForkArm` | `src/workflow/model.ts` | Reshaped — one field added |
| `LaneProjection`, `Lane`, `LaneMessage` | `src/workflow/views/lanes.ts`, `src/workflow/model.ts` | Reshaped — options parameter, basis-keyed ids |
| `SequenceLayout`, `SEQUENCE_LAYOUTS` | `src/webview/client/workflowStyle.ts` | Extended — breadth-first and risk spine |
| `LayoutOptions` (`SequenceLayoutOptions`) | `src/webview/client/workflowCanvas.ts` | Extended — ranker, arm extent, motion |
| Risk spine positions | `src/webview/client/workflowCanvas.ts` | New, derived only |
| Arm fold state | `src/webview/client/workflowCanvas.ts` | New, session-scoped |
| `ViewState`, `ViewHistory`, `PathScope` | `src/webview/client/main.ts`, `src/webview/client/view.ts` | Extended |
| `SourceExcerpt` | `src/extension.ts` + `src/webview/panel.ts` | New, request/response |
| `QuickFixSuggestion`, `FixPrompt` | `src/extension.ts` | New, derived from existing findings |
| `SuggestedProfile` | `src/extension.ts` | New, derived from `ProfileEvidence` |
| `ChangedFileSet` | `src/extension.ts` | New, empty when Git is unavailable |
| `MotionPermission` | `src/webview/client/motion.ts` | New |

## Reshaped entities

### DrawnForkArm (existing, one field added)

| Field | Type | Rule |
| --- | --- | --- |
| `id` | `string` | Unchanged |
| `label` | `string` | Unchanged; never empty |
| `targetStepId` | `string \| null` | Unchanged. Still only the arm's first step; no view may read it as the arm's extent (FR-019) |
| `rejoins` | `boolean` | Unchanged |
| `stepIds` | `readonly string[]` | **New.** Every step that belongs exclusively to this arm: the slice of `walk.steps` added while the arm walked, minus every id any sibling arm also claimed |

Validation:

- `stepIds` is written once, in `visitFork()`, from the walk's own step range. It is never re-derived from position ranges, from `targetStepId`, or from the final array (nested forks and repeats interleave; later arms shift indices).
- The field holds step ids, not arm ids, so the handler-renaming pass in the same file does not invalidate them.
- A shared downstream step appears in no arm's `stepIds`. An arm with nothing exclusive carries `stepIds: []` (FR-023, FR-024).
- Every id in `stepIds` must resolve through `stepById(sequence, id)`; an id that does not is a defect, not a step to draw.

State transitions: none. Folding changes what is drawn, never what is recorded.

### LaneProjection options (new parameter on an existing function)

`projectSequence(sequence, options)` gains an options record; the returned `LaneProjection` shape is unchanged (FR-010).

| Field | Type | Rule |
| --- | --- | --- |
| `basis` | `'declaring-type' \| 'file' \| 'layer'` | Defaults to `'declaring-type'`, which reproduces today's grouping exactly (FR-009) |
| `layers` | `ReadonlyMap<string, string>` | Declaring type to layer name, computed host-side by the existing layer rules and passed in as plain data |

Labels these values are surfaced with are pinned verbatim: `By declaring type`, `By file`, `By layer`. The values themselves are not pinned.

Validation:

- The options parameter is the only change to the headless layer's input. `src/workflow/` still imports nothing from `vscode` (FR-060); the layer map is data, so no classification runs inside the headless layer.
- A missing type in `layers`, or a step with no `declaringType`, groups into one catch-all layer lane rather than dropping the step.

### Lane and LaneMessage (existing, ids keyed by basis)

| Field | Type | Rule |
| --- | --- | --- |
| `Lane.id` | `string` | `lane-<declaringType>` (declaring-type basis), `lane-file-<path>` (file basis, and today's fallback participant), `lane-layer-<layer>`, or the catch-all `lane-layer-unknown` |
| `Lane.label` | `string` | Short type name, file tail, or layer name |
| `Lane.fullLabel` | `string` | Full type name, full path, or layer name |
| `Lane.verified` | `boolean` | True only when a real `declaringType` produced the lane; a file lane and a layer lane are never verified |
| `Lane.stepIds` | `string[]` | Members in walk order |
| `LaneMessage.stepId` | `string` | The step the message belongs to |
| `LaneMessage.from` | `string` | The step's lane id |
| `LaneMessage.to?` | `string` | The callee's lane id, absent when either end has none |
| `LaneMessage.unresolved`, `LaneMessage.boundary` | `boolean` | Carried from the step |

Validation:

- On the declaring-type basis the existing guard stays: a step without a `declaringType`, or an unresolved or boundary call, gains no `to` and no arrow from a file-named lane.
- On the file and layer bases a lane id always exists, so a cross-lane message is emitted rather than suppressed (FR-012).
- Lane order follows first appearance in the walk on every basis; regrouping never reorders steps inside a lane (FR-021's walk order is preserved).

### SequenceLayout catalogue (existing, extended)

| Member | Type | Rule |
| --- | --- | --- |
| `SEQUENCE_LAYOUTS` | const tuple | Gains `breadthfirst` and `risk-spine`; the six existing ids keep their order ahead of them |
| `SequenceLayout` | union | Derives from the tuple |
| Layout for `breadthfirst` | options | `{ name: 'breadthfirst', directed: true }` — edge direction only (FR-006) |
| Layout for `risk-spine` | options | `{ name: 'preset', positions: <risk spine positions> }` (FR-017) |
| Layout label for `risk-spine` | `string` | `Risk Spine` (verbatim) |
| `SequenceRanker` | `'network-simplex' \| 'tight-tree' \| 'longest-path'` | Applied to every layered layout (FR-004, FR-005); default `network-simplex`, today's dagre behaviour |

Validation: `SequenceRanker` is only read by the layered options; the other layouts accept the value and ignore it, and the control states that when another layout is chosen. The grid layout continues to call the existing `bandedOrder()` Cuthill–McKee ordering (FR-007); the helper's parameter type is loosened to `{ id(): string }[]` and its body is untouched.

### SequenceLayoutOptions (existing, extended)

| Field | Type | Rule |
| --- | --- | --- |
| `layout` | `SequenceLayout` | Unchanged |
| `density` | `SequenceDensity` | Unchanged |
| `ranker` | `SequenceRanker` | New; defaults to `network-simplex` |
| `foldedArms` | `ReadonlySet<string>` | New; `DrawnForkArm.id`s currently folded |
| `motion` | `number` (ms) | New; `250` on a user-initiated relayout, `0` on any redraw (FR-036, FR-037) |

Validation: `foldedArms` is written only by a canvas activation and cleared on refresh, reopen, or sequence change. `motion` is only ever non-zero for a layout or unpack change the person asked for; a redraw of an unchanged sequence passes `0` because `animate: false` is the protection against measuring removed elements mid-animation.

## New derived view data

All of the following are computed per render and never stored on the sequence.

### RiskSpinePositions

| Field | Type | Rule |
| --- | --- | --- |
| `positions` | `Map<string, { x: number; y: number }>` | One entry per drawn element; the leftmost column belongs to spine members |
| `spineIds` | `string[]` | Every step and fork on the spine, in source order |
| `columnWidth` | `number` | Derived from existing node sizes; never configured |

Validation:

- A step is a spine member when `riskIds.length > 0`, `boundary`, or `unresolved` (FR-015, FR-016). The seven risk rule ids honoured are the model's `RiskRuleId` list; no rule is added.
- A branch is a spine member when any step in it is. Every other branch sits strictly to the right of the spine.
- With no risks at all the map is still complete and the layout runs without error (FR-018).
- Positions come from data already on the model (`riskIds`, `boundary`, `unresolved`, `riskSpots`); the client never re-runs risk evaluation and never consults a layout plugin.
- Switching away from Risk Spine discards the map; the next layout computes its own positions.

### ArmFoldState

| Field | Type | Rule |
| --- | --- | --- |
| `foldedArms` | `Set<string>` | `DrawnForkArm.id`s folded in this sequence render |
| `hiddenSteps` | `Set<string>` | Union of `stepIds` of every folded arm, computed, never stored |

Validation:

- Only an arm whose recorded `stepIds` is non-empty may be added to `foldedArms`; activating an empty arm changes nothing and shows no badge (FR-024).
- A shared step is in no arm's `stepIds`, so folding cannot hide it (FR-023).
- Unfolding removes the arm id only; the hidden steps reappear because `hiddenSteps` is recomputed, so the restored set is exactly the hidden set (FR-022).
- The badge text is `+N steps` where `N` is that arm's `stepIds.length` (FR-021).
- Refresh, reopen, and sequence change clear `foldedArms` (FR-019 edge case, US4 scenario 5).

### ViewState (existing, extended)

| Field | Type | Rule |
| --- | --- | --- |
| `module` | `string` | Existing; `'all'` or a module name |
| `focus` | `string \| null` | Existing |
| `focusDepth` | `number` | Existing; at least 1 |
| `unpacked` | `Set<string>` | Existing; group roots the person unpacked |
| `unpackedLayout` | `UnpackedLayout` | Existing; a setting, not a history field |
| `scope` | `readonly string[] \| null` | Existing |
| `scopeExact` | `boolean` | Existing |
| `pathScope` | `PathScope \| null` | **New.** Null whenever no path is highlighted |

Validation: the history snapshot covers `module`, `focus`, `focusDepth`, `unpacked`, `scope`, `scopeExact`, and the current pan and zoom (FR-030). `unpackedLayout`, the sync toggle, and the changed-only toggle are settings, not history: moving through history never flips a toggle the person set.

### PathScope

| Field | Type | Rule |
| --- | --- | --- |
| `from` | `string` | Source node id, from the context menu's node |
| `to` | `string` | Target node id the person chose |
| `nodeIds` | `string[]` | Every node on the shortest directed path, source first |
| `edgeIds` | `string[]` | Every edge on that path, in traversal order |
| `label` | `string` | What the focus bar states, naming both endpoints |

Validation:

- The walk is directed, built from `GraphEdge.source` to `GraphEdge.target`. The existing undirected adjacency helper is not reused.
- `from === to` yields `nodeIds: [from]`, `edgeIds: []`, and the person is told the path is empty.
- No directed path yields `pathScope: null`, an explicit message, and an unchanged view (FR-029). A cycle terminates: each node is visited at most once.
- Clearing with `Esc` or `Show everything` sets `pathScope: null` and restores the pre-search view, which is the recorded history entry, not a recomputation.
- A non-null `pathScope` never removes nodes; unrelated elements are dimmed only.

### HistoryEntry and ViewHistory

| Field | Type | Rule |
| --- | --- | --- |
| `entry.state` | snapshot of the `ViewState` history fields | Plain values, deep-copied; sets become arrays in the snapshot |
| `entry.pan` | `{ x: number; y: number }` | The Cytoscape instance's pan at snapshot time |
| `entry.zoom` | `number` | The instance's zoom at snapshot time |
| `history.entries` | `HistoryEntry[]` | Ordered oldest to newest |
| `history.index` | `number` | Points at the current entry; `-1` when nothing is recorded |

Validation:

- `Back` is enabled only when `index > 0`; `Forward` only when `index < entries.length - 1` (FR-031).
- Any view-state change while not restoring records a new entry and truncates the forward tail. Restoring never records.
- Pan and zoom are applied after the render pass that reapplies the snapshot; a snapshot taken from the state object alone would restore stale coordinates (SC-004).
- Entries are snapshots, never references: mutating `ViewState` after recording must not alter a recorded entry.
- The stack grows only on a user-initiated change, so an unchanged redraw cannot deepen it; no fixed cap is required, and no per-entry work happens on redraw.
- `Alt+Left` and `Alt+Right` invoke the same two operations (FR-032).

## Editor-side entities

### SourceExcerpt

| Field | Type | Rule |
| --- | --- | --- |
| `file` | `string` | Workspace-relative, as the node or step already states it |
| `citedLine` | `number` | The declaration, binding, or risk line that was opened |
| `startLine`, `endLine` | `number` | Clamped to the file's bounds; the window is eight lines, four above and four below |
| `lines` | `{ line: number; text: string; cited: boolean }[]` | Exactly one entry carries `cited: true` when `citedLine` falls in the window |
| `unavailable?` | `string` | Present instead of `lines` when the file cannot be read |

Validation:

- A five-to-ten line excerpt centred on the cited line is required; the eight-line window satisfies it (FR-042).
- A short file yields the lines that exist and no error (FR-044 edge case).
- A file deleted after analysis yields `unavailable` with a plain message; the pane never throws (FR-044).
- Activating the excerpt opens the file at `citedLine` (FR-043).
- The excerpt is fetched over the message channel when a details pane opens, so the model payload is unchanged. No excerpt is shown for a file the analysis did not read.

### QuickFixSuggestion

| Field | Type | Rule |
| --- | --- | --- |
| `ruleId` | one of `naming.private-field-underscore`, `naming.async-suffix`, `layout.file-scoped-namespace`, `xaml.themeresource-colours` | The only four rules that ever produce a fix (FR-045, verbatim ids) |
| `file` | `string` | The violation's recorded file |
| `line` | `number` | The violation's recorded one-based line, never a re-scan |
| `title` | `string` | Sentence case, naming the change, e.g. "Add the `_` prefix" |
| `kind` | `'rename-declaration' \| 'file-scoped-namespace' \| 'theme-resource'` | What shape of edit the fix makes |
| `newText` | `string` | The exact replacement text for the offending declaration, keyword, or attribute value |
| `edit` | `TextEdit`-equivalent range | Covers only the offending declaration or attribute (FR-046) |

Validation:

- Fixes are served from the violation list the last analysis produced, matched by file and recorded line (FR-045). No document re-scan runs.
- A line with none of the four violations offers no fix from this extension (FR-047, SC-006).
- A shifted line is never edited: the recorded line is what is matched, so a stale violation either matches the recorded text or yields no fix.
- A rename fix changes one declaration and no other occurrence; the remaining violations rely on the copied prompt (Assumptions).
- Applying a fix is always a person's action; nothing edits a file automatically.

### FixPrompt

| Field | Type | Rule |
| --- | --- | --- |
| `kind` | `'cycle' \| 'risk' \| 'violation'` | The row the action was invoked from |
| `markdown` | `string` | Complete Markdown naming the file path and line, the involved edges or guards where they exist, and the active profile and convention rules (FR-049) |
| `subject` | `string` | The cycle's node ids, the risk spot's rule id and step, or the violation's rule id |

Validation: the prompt always contains the file path, the line number, and at least one rule or guard reference (SC-007). The clipboard write is awaited, and a failure is reported rather than claimed as a copy; success is confirmed to the person (FR-050).

### SuggestedProfile

| Field | Type | Rule |
| --- | --- | --- |
| `evidence` | `ProfileEvidence` | Read from the loaded model; no second inspection runs |
| `profile` | `RepositoryProfile` | Derived from that evidence alone, in the format `formatProfile()` already writes |
| `folder` | workspace folder | The single folder the analysis resolved, stated in the banner when several exist |
| `dismissed` | `boolean` | Session-scoped; never persisted |

Validation:

- Shown only when the resolved folder has no `csharp-xaml-graph.profile.json` (FR-051, FR-053). An existing profile suppresses the banner.
- Accepting writes the file at the standard location inside that folder and re-analyzes; the reader is unchanged because the format is the one already read (FR-052, SC-008).
- Dismissal is remembered for the session only, so reopening the panel in the same session shows no banner; a new session may offer again.
- The banner supersedes the existing one-shot information message so the same condition is not asked twice.

### ChangedFileSet

| Field | Type | Rule |
| --- | --- | --- |
| `available` | `boolean` | False when the Git extension is absent, has no API, or the folder is not a repository |
| `repoRoot` | `string \| null` | The first repository's root, so a multi-folder workspace resolves to one stated folder |
| `paths` | `Set<string>` | Workspace-relative paths with staged or unstaged modifications; untracked files excluded |
| `reason?` | `string` | Why the set is empty, for logging only; never shown as an error |

Validation:

- `changedInGit` is derived, never stored: a `GraphNode` is badged when its `location.file` is in `paths`, and a `DrawnStep` is badged when its `file` is (FR-054).
- The badge label is `Changed in Git` (verbatim) on both views.
- The changed-only filter is a graph view toggle that restricts the canvas to badged types; it is hidden when `available` is false or `paths` is empty (FR-055).
- Any failure — no extension, no repository, thrown API call — degrades to `available: false`, `paths: new Set()`, zero badges, zero errors (FR-056, SC-009).

### CursorFocusRequest

| Field | Type | Rule |
| --- | --- | --- |
| `enabled` | `boolean` | The `Sync with editor` toggle; off by default and session-scoped |
| `kind` | `'type' \| 'step'` | Which panel the request targets |
| `id` | `string` | The `GraphNode.id` or `DrawnStep.id` resolved from the cursor's declaration |
| `file`, `line` | `string`, `number` | The declaration the cursor is in |

Validation:

- `enabled: false` produces no message at all: the selection listener returns before resolving (FR-038, FR-041).
- A file the model does not know, a hidden panel, or an in-progress analysis yields no message, so the current view is untouched (FR-041).
- Two open panels each receive their own request; neither takes focus (edge case).
- The request never triggers a re-analysis; it focuses an id already on the loaded model (SC-005).

### MotionPermission

| Field | Type | Rule |
| --- | --- | --- |
| `allowed` | `boolean` | False when `prefers-reduced-motion: reduce` matches, or in the headless test environment, or when a module-level override is set |
| `durationMs` | `number` | `250` when allowed, `0` otherwise (FR-036, FR-037) |

Validation: the duration is passed into layout options per call, never held in global layout state, because animation stays off for redraws. The module-level override exists so the guard is assertable in tests where `matchMedia` reports no preference.

## Message protocol additions

| Message | Direction | Payload | Rule |
| --- | --- | --- | --- |
| `focus` | host → webview | `CursorFocusRequest` without `enabled` | Sent only while syncing (FR-039, FR-040) |
| `requestExcerpt` | webview → host | `{ file, line }` | Sent when a details pane opens |
| `excerpt` | host → webview | `SourceExcerpt` | Answers the request; `unavailable` replaces `lines` when needed |
| `copyFixPrompt` | webview → host | `FixPrompt` | Host writes the clipboard and reports the outcome |
| `createProfile` | webview → host | `SuggestedProfile.profile` | Only after the banner is accepted |
| `gitChanges` | host → webview | `ChangedFileSet` | Sent with the model; empty rather than absent when Git is unavailable |

Validation: every new message rides the existing `PanelMessage` shape and the existing protocol; the model payload gains no field.

## Relationships

```text
DrawnSequence 1 ── * DrawnStep
DrawnSequence 1 ── * DrawnFork 1 ── * DrawnForkArm 1 ── * stepIds → DrawnStep
DrawnStep.riskIds ──→ RiskRuleId; RiskSpot.stepId ──→ DrawnStep
DrawnSequence + LaneBasis + layer map ──→ LaneProjection { Lane, LaneMessage }
DrawnStep.riskIds | boundary | unresolved ──→ RiskSpinePositions
DrawnForkArm.stepIds ──→ ArmFoldState.hiddenSteps
GraphModel ──→ ViewState (+ PathScope) ──→ HistoryEntry ──→ ViewHistory
GraphModel.profileEvidence ──→ SuggestedProfile ──→ csharp-xaml-graph.profile.json
GraphModel.nodes[*].location.file + ChangedFileSet.paths ──→ Changed in Git badge
GraphModel.conventionViolations[] ──→ QuickFixSuggestion
Cycle | RiskSpot | ConventionViolation ──→ FixPrompt
```

## State transitions

### View history, per graph session

| From | Event | To | Effect |
| --- | --- | --- | --- |
| Empty | any view state change | Recorded | First snapshot recorded; `Back` disabled, `Forward` disabled |
| Recorded | any view state change | Recorded | Snapshot appended, forward tail truncated |
| Recorded | `Back`, `Forward`, `Alt+Left`, `Alt+Right` | Restoring | Nothing recorded during the restore |
| Restoring | render pass completes | Recorded | Pan and zoom applied; `Back`/`Forward` enabled per `index` |

A restore never records and never flips a setting. `Show everything` clears `pathScope` inside a normal recorded change.

### Arm folding, per sequence render

| From | Event | To | Effect |
| --- | --- | --- | --- |
| Expanded | activate an arm with exclusive steps | Folded | Arm's `stepIds` hidden; `+N steps` badge shown |
| Folded | activate the folded arm | Expanded | Exactly the hidden steps return; badge removed |
| Expanded | activate an arm with no exclusive steps | Expanded | Nothing collapses, no badge |
| Folded | refresh, reopen, sequence change | Expanded | `foldedArms` cleared |

### Sync toggle, per session

| From | Event | To | Effect |
| --- | --- | --- | --- |
| Off (start) | toggle on | On | Selection listener resolves known declarations and posts focus |
| On | toggle off | Off | Listener returns before resolving |
| Either | panel hidden, analysis running, unknown file | Either | No message; view unchanged |

### Profile banner, per session

| From | Event | To | Effect |
| --- | --- | --- | --- |
| Hidden | panel opens with no profile file | Shown | Banner offers the suggested profile |
| Shown | accept | Hidden | File written, analysis re-run with it |
| Shown | dismiss | Dismissed | No banner for the rest of the session |
| Hidden | panel opens with a profile file present | Hidden | No banner |

## Session scoping summary

| Value | Lifetime | Survives refresh | Survives restart |
| --- | --- | --- | --- |
| Chosen layout and ranker | Session | Yes (FR-008) | No (non-goal) |
| Lane basis | Session | Yes (FR-013) | No (non-goal) |
| Arm fold state | One sequence render | No (FR-019 edge case) | No (non-goal) |
| Path scope | Until cleared | No | No |
| View history | Session | Yes | No (non-goal) |
| `Sync with editor` | Session | Yes | No (spec: opt-in per session) |
| Changed-only filter | Session | Yes | No |
| Dismissed banner | Session | Yes | No (FR-053) |
| Created profile file | Repository | — | Yes (it is a file) |

## Invariants checked across the feature

1. **Source order** — steps are handed to layout sorted by `line` ascending; each fork's `arms` are sorted by their own `line` ascending before elements are built. The sort is stable and runs on the sequence's recorded lines, so repeated renders are identical (FR-001 to FR-003, SC-001).
2. **Recorded, not inferred** — arm extent, risk spine membership, path chains, badges, and excerpts all come from fields the model already carries. Nothing is guessed from adjacency, name, or index (Principle II).
3. **Exclusive extent** — a step shared by two arms belongs to neither arm's `stepIds` (FR-019, FR-023).
4. **Headless purity** — no entity in `src/workflow/` gains a field typed by, or produced from, an editor API (FR-060).
5. **Defaults are the old behaviour** — declaring-type lanes, `network-simplex` ranking, existing layout ids, sync off, no path scope, no fold, no motion on redraw (FR-061).
6. **No new dependency** — risk spine uses `preset`, ordering uses the existing helper, Git is reached through the extension registry, the excerpt uses `workspace.fs` (FR-017, FR-059, SC-011).
7. **Toolbar rows** — the three graph rows and five workflow rows are counts, not budgets: new controls occupy existing rows (FR-057, FR-058).
8. **Testable without an editor** — every entity above is exercised through the extended doubles in `test/support/vscode.ts` (FR-062).

## Method Span

The first and last line a drawn step's own method occupies.

- Fields: `file`, `startLine`, `endLine`, and the step id it belongs to.
- Relationship: one per drawn step; consulted by risk attachment and by nothing else.
- Validation: a step with no determinable span attaches no finding. When two declarations claim the same lines, the finding is left unattached rather than guessed.
- Source: the method detail parse already knows where a method starts and ends, so no new parse is needed.

## Finding Exemption

A documented exception a repository records for one finding.

- Fields: `rule` (the rule or convention id), `file`, `line` (optional), and `reason`.
- Relationship: matched against findings after they are produced; a match marks the finding suppressed rather than removing it.
- Validation: a missing `reason` rejects the entry and names the key path. An entry matching nothing is reported as unused and does not invalidate the rest of the profile. When a line-specific and a file-wide exemption both match, the line-specific one decides.
- Storage: the existing profile's `findings.exemptions` list, so the accepted key set stays closed and an unrecognised key keeps being reported.

## Risk Spot, reshaped

- The existing fields are unchanged except `stepId`, which becomes optional: a finding whose line lies in no drawn step's method is reported with its file and line and no step.
- A spot marked suppressed keeps its coordinates and gains the exemption's `reason`.
