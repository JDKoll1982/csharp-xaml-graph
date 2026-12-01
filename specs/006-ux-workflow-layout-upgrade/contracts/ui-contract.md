# UI Contract: UX and Workflow-Layout Upgrade

The feature exposes no public API, no CLI flag and no file schema. Its interface is two webview
surfaces plus one editor integration, so this contract pins the identifiers a consumer or a test
codes against: page identity, toolbar rows, control ids, option values, labels, key names, and the
editor-facing code-action surface.

Routes are panel identities, not URLs: the **Dependency Graph** page (`src/webview/html.ts`) and the
**Logic Workflows** page (`src/webview/workflowHtml.ts`). The message protocol between each page and
its host is pinned in `message-contract.md`.

## 1. Pinned identifiers (copied from the spec's Verbatim Constraints)

These strings are used unchanged, character for character.

| Kind | Value |
| --- | --- |
| Layout ranking option values | `network-simplex`, `tight-tree`, `longest-path` |
| Breadth-first layout value | `breadthfirst`, with `directed: true` |
| Lane basis option labels | `By declaring type`, `By file`, `By layer` |
| Back and forward control labels | `Back`, `Forward` |
| Back and forward shortcuts | `Alt+Left`, `Alt+Right` |
| Path search context-menu label | `Find Path to...` |
| Sync toggle label | `Sync with editor` |
| Changed badge label | `Changed in Git` |
| Copy action label | `Copy AI Fix Prompt` |
| Risk ordering label in the layout list | `Risk Spine` |
| Collapsed arm badge format | `+N steps` |
| Clearing label that must keep working | `Show everything`; clear key: `Esc` |
| Keys | `Down`, `Up`, `Left`, `Right`, `Enter`, `Space` |
| Animated transition duration | `250ms` |
| Profile file name | `csharp-xaml-graph.profile.json` |
| Convention rule ids the quick fixes cover | `naming.private-field-underscore`, `naming.async-suffix`, `layout.file-scoped-namespace`, `xaml.themeresource-colours` |
| Risk rule ids the risk spine honors | `workflow.swallowed-catch`, `workflow.catch-all`, `workflow.fire-and-forget`, `workflow.async-void`, `workflow.uncovered-throw`, `workflow.placeholder`, `workflow.unenforced-convention` |
| Coverage thresholds, all four | lines `94`, statements `94`, branches `85`, functions `94` |
| Toolbar row counts | Dependency Graph `3` rows, Logic Workflows `5` rows |
| Verification commands | `npm test`, `npm run coverage`, `npm run selftest` |

Values marked *contract-owned* below are not in that list; they are pinned here so tests have one
spelling.

## 2. Logic Workflows toolbar

Exactly `5` rows, in this order, no row added. New controls go inside the existing `row inputs` row.

| # | Row | Existing selector | Contract |
| --- | --- | --- | --- |
| 1 | Modes | `<div class="row modes">` | unchanged; hosts `#view-mode` and `#show-all-steps` |
| 2 | Overview | `<div id="overview-strip" class="row overview">` | unchanged |
| 3 | Inputs | `<div class="row inputs">` | gains `#lane-basis` and `#ranker`; keeps `#search`, `#layout`, `#grouping`, `#density`, `#labels` |
| 4 | Actions | `<div class="row actions">` | unchanged |
| 5 | Navigation | `<div id="navigation" class="row navigation">` | unchanged |

A test asserts the row count from the served page: `5` rows, the first three carrying
`row modes`, `row overview`, `row inputs`, then `row actions` and `row navigation`.

### 2.1 Lane basis select

- Element: `<select id="lane-basis">`, label text `Lane basis`, inside `row inputs`.
- Option values and labels, in this order:

| `value` | Label (verbatim) |
| --- | --- |
| `declaring-type` *(contract-owned)* | `By declaring type` |
| `file` *(contract-owned)* | `By file` |
| `layer` *(contract-owned)* | `By layer` |

- Default `declaring-type`, which reproduces today's grouping.
- Read only in the `sequence` reading mode (`#view-mode` value `sequence`); the other modes ignore it.
- Selecting a value re-projects lanes through the existing `projectSequence(sequence, options)`
  projection (`src/workflow/views/lanes.ts`); no second swimlane renderer.
- Chosen value survives a `sequence` message (a refresh) for the session.
- `By file` collides textually with the existing `#grouping` option label `By file`; they are distinct
  controls and must not be selected by label text in a test.

### 2.2 Ranker select

- Element: `<select id="ranker">`, label text `Ranker`, inside `row inputs`.
- Option values and labels, in this order:

| `value` (verbatim) | Label *(contract-owned)* |
| --- | --- |
| `network-simplex` | `Network simplex` |
| `tight-tree` | `Tight tree` |
| `longest-path` | `Longest path` |

- Default `network-simplex`.
- Applied to every layered layout (`layered-tb`, `layered-lr`) and to `risk-spine`'s layered pass;
  ignored by `force`, `radial`, `grid`, `circle`, `breadthfirst`.
- The control is disabled, with a `title` stating the reason, when the selected layout is not layered.
- Chosen value survives a refresh for the session.

### 2.3 Layout catalogue additions

`#layout` (`<select id="layout">`) options keep their existing values
(`layered-tb`, `layered-lr`, `force`, `radial`, `grid`, `circle`) and gain:

| `value` | Label (verbatim) | Notes |
| --- | --- | --- |
| `breadthfirst` | `Breadth-first` *(contract-owned)* | passes `directed: true` to the breadth-first layout |
| `risk-spine` *(contract-owned)* | `Risk Spine` | positions computed by this extension's own code; no layout plugin |

- `grid` must keep placing nodes that call one another in adjacent cells (existing `bandedOrder()` and
  `gridLayout()` behaviour in `src/webview/client/grid.ts`).
- `risk-spine` puts branches containing a step flagged by any of the seven risk rule ids, a boundary
  call, or an unresolved call on the leftmost spine, with clean branches to its right; it renders a
  sequence with no risks without error.
- Chosen layout survives a refresh for the session.

### 2.4 Canvas marks

| Mark | Identifier | Contract |
| --- | --- | --- |
| Lane host | `class="workflow-lane"` (existing) | unchanged |
| Lane divider | `class="workflow-lane-divider"` *(contract-owned)* | visible vertical rule between adjacent lanes; present while the `sequence` mode is shown |
| Cross-lane message | `class="workflow-message"` (existing) | still rendered when lanes are regrouped |
| Decision arm | `class="workflow-arm"` (existing) | carries an element with `data-arm-id` |
| Collapsed arm badge | `class="workflow-arm-badge"` *(contract-owned)* | text is exactly `+N steps` with `N` replaced by the hidden count, e.g. `+5 steps` |

- Activating an arm with exclusive downstream steps hides exactly those steps and shows the badge;
  activating it again restores exactly the hidden steps in their original positions.
- An arm with no exclusive steps, or whose steps are all shared with a sibling arm, does not collapse
  and shows no badge.
- A `sequence` refresh resets folding to fully expanded.

### 2.5 Step ordering

Nodes and arms are laid out in ascending source `line` order before elements are built, so two renders
of one unchanged sequence yield an identical order. No element id changes.

## 3. Dependency Graph toolbar

Exactly `3` rows, in this order, no row added. New controls go inside existing rows or the canvas
overlay.

| # | Row | Existing selector | Contract |
| --- | --- | --- | --- |
| 1 | Inputs | `<div class="row inputs">` | unchanged control set |
| 2 | Checks | `<div class="row checks">` | gains `#sync-editor` and `#changed-only` |
| 3 | Actions | `<div class="row actions">` | gains `#history-back` and `#history-forward` |

A test asserts `<div class="row inputs">`, `<div class="row checks">`, `<div class="row actions">` in
that order and nothing else; the pattern `3` must hold after the change.

| Control | Element id *(contract-owned)* | Label (verbatim) | Contract |
| --- | --- | --- | --- |
| Sync toggle | `#sync-editor` | `Sync with editor` | checkbox in `row checks`; off by default; while off a cursor move changes nothing |
| Changed-only filter | `#changed-only` | `Changed in Git only` *(contract-owned label)* | checkbox in `row checks`; hidden when the changed set is empty; while on only badged types are drawn |
| Back | `#history-back` | `Back` | button in `row actions`; `title` names `Alt+Left`; disabled when there is no prior entry |
| Forward | `#history-forward` | `Forward` | button in `row actions`; `title` names `Alt+Right`; disabled when there is no next entry |

- `Back`/`Forward` restore scope, focus node, hop depth, unpacked groups, module filter, **and** pan and
  zoom. A restore is one step, not field by field.
- A restore must not itself record a new history entry.

## 4. Dependency Graph canvas overlay

| Surface | Identifier *(contract-owned)* | Contract |
| --- | --- | --- |
| Focus bar | `#focus-bar` (existing) | unchanged id; a path scope renders inside it |
| Path scope text | `Path: <strong>{from}</strong> → <strong>{to}</strong> · {n} nodes` | states that a path scope is active and names both endpoints |
| Path scope clear | `#focus-bar button`, text `Show everything` | clears the path highlight and restores the prior view; the existing `Clear focus` text is kept when only a focus, not a path, is active |
| Setup banner | `#setup-banner` | dismissible; shown only when no `csharp-xaml-graph.profile.json` exists in the opened folder |
| Banner accept | `#setup-banner-accept`, text `Create profile` | creates `csharp-xaml-graph.profile.json` at the folder root and re-analyzes |
| Banner dismiss | `#setup-banner-dismiss`, text `Dismiss` | the banner does not return for the session; no banner when a profile file already exists |
| Changed badge | `class="change-badge"`, text `Changed in Git` | on a node whose declaring file is in the changed set, and on a workflow step declared in such a file |
| Details excerpt | `#details-excerpt` | read-only, `5`–`10` lines, eight by default (`4` above and `4` below the cited line, clamped to the file) |
| Excerpt line | `class="excerpt-line"`, the cited line adds `is-cited` | cited line marked |
| Excerpt unavailable | text `Source excerpt unavailable` | shown instead of failing when the file cannot be read |

- Activating `#details-excerpt` opens the source file at the cited line (the existing `reveal` message).
- No badge and no error appears when Git is unavailable, the folder is not a repository, or nothing
  changed.

## 5. Context menu

`#node-menu` (existing) gains, for a node selection, and the finding rows gain the copy action:

| Item | Label (verbatim) | Contract |
| --- | --- | --- |
| Path search | `Find Path to...` | asks for a target node, then highlights every node and edge on the shortest **directed** path and dims everything else |
| AI prompt | `Copy AI Fix Prompt` | offered on a cycle row, a risk flag row and a convention violation row; writes the Markdown prompt pinned in `message-contract.md` §5 and reports `AI fix prompt copied to the clipboard` |

- No directed path, or the same node chosen twice: the developer is told no path exists and the view is
  unchanged.
- `Esc`, or `Show everything`, clears the highlight.

## 6. Keyboard contract (Dependency Graph canvas with focus)

| Key (verbatim `event.key`) | Effect |
| --- | --- |
| `Down` | select a node the current node depends on |
| `Up` | select a caller |
| `Left` / `Right` | move between nodes in the same cycle |
| `Enter` | open the selected node's source file at its line |
| `Space` | toggle the details pane |
| `Esc` | clear the path highlight and the scope |
| `Alt+Left` (`event.altKey` + `ArrowLeft`) | `Back` |
| `Alt+Right` (`event.altKey` + `ArrowRight`) | `Forward` |

Arrow traversal with no candidate in that direction leaves the selection unchanged; it never clears it.

## 7. Motion contract

- Layout and unpack changes animate for `250ms` when motion is permitted.
- Motion is not permitted when the OS requests reduced motion (`prefers-reduced-motion: reduce`) or in a
  headless test environment.
- Redraws that are not user-initiated layout or unpack changes stay non-animated.

## 8. Editor-facing surface

### 8.1 Code actions

- Provider kind: `vscode.CodeActionKind.QuickFix`.
- Selectors: `{ scheme: 'file', language: 'csharp' }` and `{ scheme: 'file', language: 'xaml' }`.
- Offered for exactly the four rule ids listed in §1, matched by recorded `file` and one-based `line`
  against the conventions the last analysis produced; the line that was reported is the line that is
  edited.
- Titles *(contract-owned)*:

| Rule id | Title |
| --- | --- |
| `naming.private-field-underscore` | `Add the _ prefix to {name}` |
| `naming.async-suffix` | `Add the Async suffix to {name}` |
| `layout.file-scoped-namespace` | `Convert to a file-scoped namespace` |
| `xaml.themeresource-colours` | `Replace the colour with {resource}` |

- Each fix edits only the offending declaration or attribute; no other line changes.
- No fix from this extension is offered on a line without one of those four violations.

## 9. Session-scoped state

Survives a refresh within the session; never persisted across editor restarts (a non-goal).

| State | Scope | Reset |
| --- | --- | --- |
| Selected layout, ranker, lane basis | Logic Workflows page | never reset by a refresh |
| Arm folding | Logic Workflows page | reset to fully expanded by a refresh or reopen |
| `Sync with editor` | Dependency Graph page | off at open |
| View history and its position | Dependency Graph page | empty at open |
| Path scope | Dependency Graph page | cleared by `Esc`, `Show everything`, or a new analysis |
| Dismissed setup banner | Extension host, per session | cleared only by a window reload |

## 10. What must not change

- Toolbar row counts: Dependency Graph `3`, Logic Workflows `5`.
- Every existing control id asserted in `test/webview/html.test.ts` stays present.
- No runtime or development dependency is added; the dependency sections of `package.json` stay untouched.
- The headless workflow layer (`src/workflow/`) imports no editor API.
- Analysis output, node caps and file caps are unchanged.
- `npm test`, `npm run coverage` and `npm run selftest` pass, with lines `94`, statements `94`,
  branches `85`, functions `94`.
