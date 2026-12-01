# Logic workflow map — design

**Size: project.** A new parser pass, a new analysis pass, a new view, a new command, and tests
across three of the four. Written 2026-11-30.

## Intent

The graph answers "what depends on what". It does not answer "what happens when someone clicks
Save". The request, in the requester's words: *"I want to see each logical sequence in the
application from when it starts to when it finishes, including off-chutes (if/then, try/catch, on,
when, etc.)"* — *"everything but not at once, categories but easy to navigate"*.

It serves the person working in this repository: reading unfamiliar code, reviewing a change, or
asking why one path fails while another does not. No other audience, no runtime tracing.

## Success looks like

1. A command opens a Logic Workflows panel. On the left, a tree: **folder → how the sequence starts
   → sequence**. Counts on every branch of the tree.
2. Choosing a sequence draws it top to bottom: a spine of steps, and at every decision point a fork
   with both arms drawn and each arm labelled with its guard (the `if` condition, the `case`, the
   exception type, the event name).
3. A side panel lists every decision point in the selected sequence with file:line, the guard, and
   what each arm leads to. Clicking a row selects the fork on the canvas; clicking a step opens the
   source at that line.
4. Risk spots appear in both places: marked on the step in the diagram and listed in the panel,
   filterable.
5. Opening the workflow view never changes what the existing dependency graph draws, and does not
   make a normal graph run measurably slower.

## Goals, non-goals, anti-goals

- **Goals**
  - Every sequence in the repository is reachable by navigation, including the small ones.
  - A step is a method call into workspace code; the walk follows calls to the end of the
    workspace, not into framework or NuGet code.
  - Forks are drawn, not summarised: `if/else`, `switch` (per arm), `try/catch/finally` (catch arms
    labelled with the exception type, `finally` drawn as a rejoining arm), and event subscription
    (`+=` on an event) drawn as an "on" node pointing at the handler it wires.
  - Loops are drawn as a repeat marker on the step, not as a fork, because a loop does not end the
    sequence.
  - Seven risk rules mark the steps where trouble lives (below).
- **Non-goals**
  - Runtime behaviour. Nothing is executed, instrumented, or traced.
  - Data-flow or value tracking. A step is a call, not a taint path.
  - Editing, refactoring, or rewriting code from the view.
  - Starting a sequence from an arbitrary selected method. It is the natural follow-up and the
    walker is the same code, but it is not in this scope.
- **Anti-goals** — each of these means the feature failed even if it runs:
  - A sequence that shows an invented edge. A guessed call is worse than a missing one.
  - A diagram so dense that a 60-step sequence is unreadable; collapsing that is the work, not a
    later tuning pass.
  - Risk spots that cry wolf. A rule that fires on every method trains the reader to ignore all of
    them.
  - Slower normal analysis. If a graph run goes from 3 s to 10 s, the feature is not worth having.

## Constraints

- **Static only, via tree-sitter.** The extension parses C# with `web-tree-sitter` and the
  `tree-sitter-c-sharp` grammar. There is no Roslyn, no project load, no compile. Anything needing
  semantic type binding is out of reach; resolution is by name within the workspace.
- **Today's parser cannot supply this.** [parser.ts](../../src/graph/csharp/parser.ts) records a call
  only when it is a generic `receiver.Method<T>(...)` or carries a `typeof(...)` argument, and
  records it on the *type*, not on the method that made it. Both must change.
- **One analysis pass, cached.** [extension.ts](../../src/extension.ts) parses the workspace once and
  caches the model; a re-analysis is forced only by settings that change what is read.
- **Scale.** Repositories in the profile validation set reach 1,522 C# files. Path expansion is
  combinatorially explosive; the design has to bound it rather than discover the bound later.
- **The existing graph must not change.** 400+ existing tests in [test/](../../test) encode its
  current behaviour. Parser changes are additive; the type-graph output stays byte-identical.

## Approaches considered

| Approach | How it would work | Trades off | Verdict |
| --- | --- | --- | --- |
| Mode inside the existing graph panel | Swap the canvas model and add a Sequences tab beside Details / Problems / Conventions | One window and one refresh; but a second diagram type inside a 3,382-line client tuned for a type graph, with no shared state | Rejected — risks the view that already works to save one command |
| **Own panel, own command** | "Show Logic Workflows" opens its own page; shares the analysis and the panel plumbing only | A second command, page and client entry; two windows to keep straight | **Chosen** — the two views answer different questions and share almost no state; can sit beside the graph |
| Report in an editor tab | Render the tree and paths as clickable Markdown/HTML | Cheapest and printable, but a document cannot draw a fork you can expand | Rejected — the request is for a diagram |
| Full control-flow graph | Build a real CFG per method with join/dominance analysis, then compose per path | Faithful, and far beyond what the question needs; the interesting content is "which way can it go", not which statements dominate | Rejected |
| **Statement tree from the CST** | Walk each method body and emit an ordered step list where a decision becomes a fork node with its arms | Not a true CFG: a join is a guess and loops are a marker; but it draws exactly what was asked | **Chosen** — honest about what it is |
| Extract branch detail up front | Record every guard and arm for every method during the normal parse | One pass, nothing to fetch later; but it inflates the parse for every user, including those who never open the view | Rejected |
| **Extract call edges up front, branch detail on demand** | Normal parse records method → called-method names; opening a sequence re-reads only the files on it to get guards and arms | Two data paths, and a re-read on open | **Chosen** — normal runs pay almost nothing; detail is bounded by the sequence |

## Decisions

**Theirs**
- See every sequence, not all at once; categorised and easy to navigate.
- First grouping is the **feature folder** the sequence begins in; the start type is the second cut.
- "Edge cases" means **the off-chutes themselves** — every `if/then`, switch arm, try/catch, `on`,
  `when` is listed with its condition — with risk spots reported and shown on top of that.
- All seven risk spots are in scope: swallowed catch, catch-all, fire-and-forget, `async void`
  outside a handler, an uncovered throw (a `try` whose catch cannot cover what the callee is known
  to throw in this repo), placeholder steps (`NotImplementedException` / `TODO`), and unenforced
  documented conventions (nullable off, credentials on the path, thick code-behind).
- The view lives in **its own panel with its own command**.

**Mine**
- The second cut is *how the sequence starts* — Lifecycle, Command, UI event, Background — because
  the start is what makes something a sequence. Inside a folder the list reads
  "Lifecycle (2) · Commands (7) · UI events (4)".
- Entry points are only those provable from the code: handler names collected from XAML, framework
  overrides the app must define (`OnLaunched`, `OnNavigatedTo`, …), commands bound in XAML, and the
  app constructor. Anything else would be a guess.
- A "finish" is a step that calls nothing further inside the workspace. Framework and package calls
  are drawn as the last step of an arm, marked as the boundary.
- Call edges are extracted during the existing parse; guards and arms are fetched lazily when a
  sequence is opened, by re-reading only its files.
- Repeated sub-paths collapse to one shared block carrying a count (a service method reached from
  fifty places is not drawn fifty times); recursion is cut with a repeat marker; a sequence is
  capped at a few hundred steps and says so on screen rather than silently truncating.
- The workflow pass must not share mutable state with the type-graph pass, so a bug in one cannot
  change what the other draws.
- The seven risk rules live in their own module with the same shape as the convention rules
  (`id`, `title`, category, reference, location), so they read as one family and can be documented
  the same way.
- Unenforced conventions reuse the existing category rather than inventing one: `project.nullable-enabled`,
  `data.no-credentials`, `mvvm.thin-codebehind` are in
  [catalog.ts](../../src/conventions/catalog.ts) already; what is missing is the path-level check.

## Open questions

- Which exact overrides count as lifecycle entry points beyond `OnLaunched` / `OnNavigatedTo`
  (`OnActivated`, `OnSuspending`, …). Settled by listing them in the profile rather than in code, if
  the profile proves able to carry it; otherwise a fixed list in the extension.
- Whether an event subscription should expand its handler inline or only on click. My default is
  on click, because a handler is often another whole sequence.

## Left to the builder

- File and module layout inside `src/`, page markup, the cytoscape layout used for the path
  (a layered top-down with labelled edges), colours, and iconography.
- The exact caps (steps per sequence, files re-read per open) and how a truncation is worded.
- The wording of every risk rule's title and detail sentence.
- Test shape, following the existing pattern: fixture C# under `test/`, rule tests beside them, and
  a golden small sequence asserted end to end.
- How the tree behaves on a repository with no XAML at all (folders and Commands still appear; the
  UI event group is empty).

Must not change: the type-graph model, its findings, the existing panel's behaviour, or the meaning
of `analyzeWorkspace`'s current output.

## Hand-off

```text
/speckit-specify design note: specs/brainstorms/2026-11-30-logic-workflow-map-design.md — a Logic Workflows view that draws each sequence in the repository from its entry point to its end, with every fork labelled, grouped by folder then start type, and risk spots marked on the diagram and listed in a side panel.
```
