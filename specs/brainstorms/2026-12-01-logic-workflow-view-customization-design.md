# Logic workflow view customization — design

## Intent

The dependency graph page and the Logic Workflows page are siblings with very different toolbars. The
graph lets a reader search, choose a layout, adjust density and labels, hide layers, zoom, fit, use a
minimap and legend, and export; the workflow page offers one checkbox and a Refresh button.

The owner asked, on 2026-12-01: *"look at all the customization features available in the dependency
graph and add the same customization features to the logic workflows ui"*. Told that seven of the
graph's controls have no meaning for a single sequence, they chose to add **everything that has a
meaning** and drop the rest.

## Success looks like

- Opening **Logic Workflows** presents view controls in the graph's order and idiom: search, Layout,
  Density, Labels, the checkbox row, a Kinds flyout, Fit, minimap, legend, and Hide details.
- A reader on a light theme can read the workflow canvas. Today it is hardcoded dark and unreadable there.
- Unticking a kind (say, Boundary) removes those steps from the drawing and the two side lists in the
  same way "Risky only" does today, and a preset reproduces today's Risky only result exactly.
- Export produces a file that describes what is on the screen, in the format chosen.
- No control exists that renders without an effect — the class of bug just fixed for the
  "Show logic workflows" button.

## Goals, non-goals, anti-goals

- **Goals:** view-control parity with the graph for everything a single sequence can express; a
  theme-aware canvas; kind-based visibility replacing the lone *Risky only* box; exporting the drawn
  sequence; search across the sequence tree and the drawing.
- **Non-goals:** remembering view options between sessions (see Decisions); the graph's module scope,
  card order, hops, card ports, group captions, module frames and unlinked band; any change to the
  analysis or to what counts as a sequence.
- **Anti-goals:** a second, divergent implementation of theme reading, minimap or pan/zoom; a
  regression in the graph page; a filter that changes what the canvas shows but not what the side
  panel shows.

## Constraints

- The workflow bundle deliberately "shares only the conventions of the graph client" (`scripts/build.mjs`).
  Graph client files are not to be edited.
- `src/webview/client/theme.ts` (`readTheme()`), `minimap.ts` (`renderMinimap()`) and `overlay.ts`
  (`createOverlay()`) are DOM-generic — none imports graph model types — so the workflow bundle may
  import them directly. This was verified before writing this note.
- The page is nonce-locked (`script-src 'nonce-…'`): no inline handlers; listeners are attached from
  the bundled script. Inline styles are permitted.
- `src/workflow/**` imports nothing from `vscode`, so any projection or file-building logic belongs
  there and stays testable headlessly.
- The workflow `WorkflowHost` today exposes `state`, `openSequence` and `refresh`. Export needs one
  more message; the save dialog the graph export already uses is the natural place to write the file.
- The canvas stylesheet is currently a hardcoded dark palette in `workflowCanvas.ts`.

## Approaches considered

| Approach | How it would work | Trades off | Verdict |
| --- | --- | --- | --- |
| A — Import the generic modules, build the rest workflow-local | Import `theme.ts`, `minimap.ts`, `overlay.ts`; add toolbar, Kinds/Legend/Export flyouts, search, zoom cluster and CSS inside `workflow*.ts` and `workflow.css`. Host gains one `export` message. | The flyout shell is written a second time (~40 lines that differ anyway). No graph file touched. | **Chosen** |
| B — Extract a shared flyout layer | Move the graph's open/close/Esc mechanics into `flyout.ts` and refactor `main.ts` to use it. | Saves ~60 lines but edits a 130k-line working client for no user-visible gain. | Rejected — regression risk exceeds the saving |
| C — Copy the graph's controls and prune | Copy toolbar/flyout code wholesale, delete what does not apply. | Carries module/card/hops concepts into a page that has no use for them; two copies of zoom, minimap and theme logic that will drift. | Rejected |

## Decisions

**Theirs**

- Scope: everything that has a meaning for a single sequence.
- Drop the seven controls with no analogue (module scope, card order, hops, card ports, group captions,
  module frames, unlinked band).
- Approach A.

**Mine**

- **Kinds flyout replaces Risky only** rather than sitting beside it, so the control exists once. Its
  *Risky only* preset must reproduce `riskOnly()` exactly: steps carrying a risk, plus the forks that
  still reach one. Proposed so one concept has one home.
- **Five kinds**: Boundary, Unresolved, Repeat, Risk-flagged, and Unflagged (steps with none of those).
  A step is visible when its kind is ticked. Four presets: **Everything**, **Risky only**,
  **Failures** (boundary + unresolved), **Clean path** (unflagged only).
- **Search** narrows the sequence tree by sequence/step name and highlights matching steps in the
  drawn sequence. Proposed because the tree is the only list of sequences, and highlighting is the
  honest analogue of the graph's node filter.
- **Dim others** fades steps that are not linked to the selected step along the sequence.
- **Layout** offers Layered ↓ and Layered →; **Density** offers Compact/Normal/Roomy mapping to dagre
  node and rank separation; **Labels** offers Zoomed/Always/Hover/Never as the graph does.
- **Export reports**: Sequence JSON (the drawn projection, including forks and risks), Decisions CSV,
  Risks CSV, Sequence Markdown. Written by a headless builder in `src/workflow/`, saved through the
  dialog the graph export already uses.
- **No persistence.** The graph does not remember its view between sessions, so mirroring it keeps the
  two pages honest; persistence is a separate decision.
- **No graph-client edits.** If a shared module ever needs a change, it must stay behaviour-identical
  for the graph.

## Open questions

None outstanding. The one deferred question is whether view options should persist across sessions;
it applies to both pages and is deliberately out of scope.

## Left to the builder

Free to decide: CSS class names and placement in `workflow.css`; the exact grouping and order of the
toolbar rows; whether the zoom cluster reuses the graph's look verbatim or compresses it; how
highlighting is drawn (class versus overlay); the wording of preset tooltips; the file names the
export dialog suggests.

Must not: change the analysis or the workflow model; edit graph client files; add persistence; alter
what `riskOnly()` returns; leave any control that does not affect the page.

## Hand-off

```text
/speckit-specify design note: specs/brainstorms/2026-12-01-logic-workflow-view-customization-design.md — add the dependency graph's in-page customization to the Logic Workflows page
```
