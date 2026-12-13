# C#/XAML Dependency Graph

A self-contained VS Code extension that reads the C# and XAML in a workspace and draws an
interactive dependency graph: which view binds to which view model, which view model the container
resolves for a page, and what each type injects, inherits from or constructs.

Nothing outside this folder is needed, referenced or modified. There is no `.csproj`, no `dotnet`
runtime requirement and no reference to any host application's build.

## Run it

```
npm install
npm run build          # bundles out/ and copies the C# grammar into media/
npm test               # the unit and integration suite (Vitest)
npm run coverage       # the same suite with the coverage report
npm run selftest       # analyses this workspace and asserts the known-broken-out-loud facts
node out/selftest.js <path>   # the generic invariants against any other repository
npm run package:vsix   # produces csharp-xaml-graph.vsix
code --install-extension csharp-xaml-graph.vsix
```

Then open the Command Palette and run **C#/XAML Graph: Show Dependency Graph**.

**Progress.** Analysis of this repository takes about a second; a large one takes longer, so it is
never silent. Two things move at once. A notification counts up in the status bar and in the
notification list, so the bar is visible even with the panel behind another editor. The graph panel
draws the same figure over the canvas — a message such as `Parsing C# — 640 of 815` with the
percentage beside it — and a bare sweeping bar while it is still reading files and cannot yet say how
far along it is. Both disappear when the graph is drawn. The percentage is files parsed out of files
to parse, so it only ever moves forward.

The extension also adds a **C#/XAML Graph** tab to the panel beside Terminal. That tab holds a
shortcut to every command and a settings form, so the extension can be driven without the Command
Palette.

To debug it in place, open this folder as its own VS Code window and press F5. The launch
configuration lives in this folder's `.vscode`. **Run Extension** analyses this repository, which
supplies the expected baseline; **Run Extension on another repository** analyses
`../MTM_Waitlist` — change that path, or add a configuration, to point at whichever repository you
want the graph to read.

## What it extracts

| Link | Evidence in source |
| --- | --- |
| view → view model | `pageService.Configure<TViewModel, TPage>()` |
| view → view model | `ViewModel = App.GetService<T>()` in a view constructor (any property name: `Panel`, `PasswordChange`, …) |
| view → view model | constructor parameter typed `*ViewModel`, including the `_viewModel = viewModel ?? throw …` pattern |
| view → view model | `services.GetRequiredService<T>()` on the navigation parameter |
| view → view model | `{x:Bind <root>.Member}` where `<root>` is a property on the view whose type is a `*ViewModel` |
| view → view model | a view property typed `*ViewModel` — the `DataContext` convention: `public ViewModel_X? ViewModel { get => DataContext as …; }`, whether or not the markup uses `x:Bind` |
| view → view model | a registration that pairs the two: `RegisterRoute(typeof(ViewModel_X), typeof(View_X))`, or the same `typeof` pair inside one navigation entry |
| view model → service | constructor parameter type |
| type → base / interface | the base list |
| type → type | `new X(...)` for view models and services, and assignment targets |
| view → row model | `DataTemplate x:DataType` — informational, hidden by default |

Two things are deliberately **not** treated as view-model links, because they are not:

- a binding inside a `DataTemplate` — its root is the row, not the page;
- a binding whose root matches an `x:Name` element — it addresses a control.

Classic `{Binding}` markup is read but never used to *prove* a link: it binds against a run-time
`DataContext` the analysis cannot follow, so those roots are left unresolved rather than guessed. The
two property and registration rows above are what connect a view to its view model in a repository
that binds that way.

## Reading the graph

The first version drew every node in one layout and collapsed into an unreadable line. The view now
opens on a scoped, legible subset and gives you explicit control over what is drawn.

**What you see first.** Views and view models only, with unconnected nodes hidden — 139 of 1,825
nodes in this repository. Everything else is one click away.

**Toolbar**

Three rows: the text and dropdown controls, then the checkboxes, then the buttons. The status line
and the focus bar sit over the canvas rather than in the toolbar, so the rows never overflow.

| Control | What it does |
| --- | --- |
| Search | Narrows to nodes whose name, namespace or module matches. `Esc` clears. |
| Module | Restricts the graph to one module **plus the partners it connects to**, so a view keeps the view model that lives in another project. |
| Layout | **Grid (by module)** — the default: each module is a card, the cards tile across the panel — plus Packed (auto), Layered →, Layered ↓, Force, Radial, Circle. |
| Cards | Where each card sits in the map: **By name** (stable, the default), By size, or By problems. |
| Density | Compact, Normal, Roomy — node size and spacing. |
| Labels | When zoomed in (default), Always, On hover, Never. |
| Hops | How far a focus reaches: 1, 2 or 3. |
| Hide unconnected | Drops a **service or model** with no edge in the current view — except flagged ones. A view or a view model always stays: its link to its partner may be an edge kind you have switched off, and pruning it would delete real structure from the picture. |
| Only problems | Restricts the canvas to types with a cleanup finding or in a cycle. |
| Layers &amp; edges | Opens the visibility flyout: every node layer and edge kind with live counts, plus presets (MVVM flow, Structure, Cleanup, Everything). |
| Legend | Opens the shape/colour/line key. |
| Fit | Frames whatever is currently drawn. |
| Profile | In the command panel: **Set up repository profile** the first time, **Update repository profile** once a profile exists, and **Import profile reply** to accept an assistant's answer. Update asks what the repository does that the profile does not record yet, so an existing profile is extended rather than replaced. |
| Re-pack group | Returns to the whole graph after a shape was unpacked. Only shown while something is unpacked. |
| Hide details | Gives the graph the full width. |
| Nodes / Edges rows | Per-layer and per-edge-kind checkboxes. All ten edge kinds are individually switchable. |

**Unpacking a shape.** Right-click any node and choose **Unpack this group**. The panel then shows
**only that shape**: every other type is hidden, and the shape is drawn at full density in the layout
chosen for unpacked shapes, from its starting root to the end of the chain. Partners outside the
shape are deliberately left out — you asked to see this shape, not the workspace around it. The
toolbar shows a `1 unpacked · Layered Down` badge and a **Re-pack group** button, and the bar above
the canvas names the scope with **Show everything** to return.

Unpacking also changes the layout **inside** that shape. Packed tiles are always drawn compressed, so
an unpacked shape uses `csharpXamlGraph.unpackedLayout` instead — **Layered Down** by default, which
puts each type above the types it depends on and reads top to bottom. **Re-pack group** in the
toolbar, or **Re-pack this group** in the same menu, puts it back.

**Zoom stack.** The upper-left corner of the canvas carries three controls, top to bottom:

| Control | What it does |
| --- | --- |
| Magnifier | Arms region zoom. Drag a box over the shapes you want; the box becomes the panel. `Esc` cancels. |
| Vertical slider | Zooms in as you drag up and out as you drag down, about the middle of the view. It follows wheel zoom too. |
| Circular arrow | Resets to the normal view: zoom, pan, focus, scope and any unpacked shapes all return to the opening state. |

| Unpack this group | Right-click a node | Redraws its packed shape at full size, above the tiles, in the layout chosen for unpacked shapes. |

**Framing.** A dependency graph is not one shape but many small ones — a view with its view model, a
view model with its services — and a plain layered layout stacks those disconnected pieces into a
single column 3,796 px tall. Packed arranges each piece internally, then tiles the pieces across the
panel, so the same 139 nodes occupy a 997 × 661 area (aspect 1.51 instead of 0.05).

Fitting always runs, then the zoom is clamped at a readable floor: a graph that legitimately fits
fills the panel, and one that cannot is panned rather than shrunk to a smear.

**Grid (by module), the default.** A plain grid fills row after row in element order, so on a
repository of a thousand types each module's screens are spread over the whole picture and every edge
has to cross it. This grid is built the other way round: every module gets a card of its own, each
card is ordered so a type sits near the types it depends on (Cuthill–McKee, which keeps the edges
short in a row-major arrangement) with its layers stacked top to bottom — screens, view models,
services and models — and the cards are then tiled in the order chosen in the **Cards** dropdown, so
**By name** always puts a module in the same corner of the map.

**Cards.** A card is the unit you think in, so it is interactive rather than an outline:

| Gesture | What it does |
| --- | --- |
| Click the header | Shows only that module's types. **Show everything** on the focus bar returns. |
| Drag the header | Moves the card and everything on it. It stays where you dropped it, and survives a filter change or a re-layout. |
| Chevron | Folds the card to its header, hiding its types but keeping its rectangle, so the map never re-flows under you. |
| ⋯ button, or right-click the header | Show only this card, fold/expand it, filter the Module dropdown to it, centre on it, copy its name. |
| Hover the header | Dims everything outside the card — its types, its frame, its port and its branches — so one module can be read inside a thousand types. |
| Widen cable bands | Appears only when a row has more crossings than its band holds; widens the band so every run keeps a lane. |

The header also carries the card's type count, a badge with its problem count, and its layer mix.

**Card terminals.** Every card carries two strips fixed **outside** its frame, so neither ever covers a
type: **In** on the left, where links **arrive**, and **Out** on the right, where links **leave**. A card
whose links all stay inside itself carries neither. Each strip holds one chip per line type, with a glyph
for the type, an arrow for the direction and the number of links in that direction — so a count always
means one thing, and a pair of modules that depend on each other draws two runs rather than a single
`out/in` chip that has to be read carefully.

| Gesture | What it does |
| --- | --- |
| Hover a chip | Fades every other run, so one line type can be followed across the map. |
| Click a chip | Switches that line type off, exactly like the same name in **Layers & edges**. A filtered type stays on its strip — dimmed, dashed, still counted — so one click brings it back. |
| Hover a cable or a branch | The same tooltip a line inside a card gives: both types, the kind, the confidence and the line of code that creates it. A cable is a counted trunk, so it names the first link it carries and says how many others run on the same line. |
| Double-click a cable or a branch | Opens the code that creates it, as double-clicking a line inside a card does. |

A cable and the branches inside a card are drawn in **the shape of the line they stand for** — the same
colour and the same dash the legend shows for that kind — so a dashed aqua line means a XAML binding
wherever it appears: inside a card, along a cable, or in the strip a crossing leaves from. One table
supplies the shape to the canvas, the cables and the legend, so the picture and the legend cannot drift
apart.

**How the lines run.** A cable never crosses a card. It leaves the underside of an **Out** chip, runs the
empty **band** under its row, and climbs into the far card's **In** chip from below; a link between two
rows changes row in the gap between the columns. Where a card is taller than its neighbours, or the reader
has dragged one into the band, the run moves to the nearest channel that clears it rather than being
drawn over it. Each run keeps a lane of its own.

The band is a fixed height, because a tray that jogs under every row stops reading as cable. When a row
has more crossings than its band holds, the toolbar offers **Widen cable bands** — that button appears
only in that case, and stays as **Compact cable bands** until you put it back. Zoomed out far enough
that a colour is no longer readable, a card pair's runs collapse into one, so the overview stays a map
rather than a loom.

**Packed (auto)** remains for following one chain of types: each connected piece is arranged
internally, then the pieces tile across the panel.

**Focus.** Click a node to inspect it. The details panel offers **Focus here** (1 hop) and
**Expand 2 hops**, and every neighbour name in its lists is clickable. A focus bar shows what you are
focused on with a one-click way back; `Esc` also clears it. Double-click any node to open its source.

**Filters keep the picture in place.** Ticking a layer, changing an edge kind, typing in Search or
toggling **Hide unconnected** removes and re-adds elements, but every node keeps the position it
already had, so the graph does not reshuffle under you. Only a layout change or revealing nodes the
canvas has never placed triggers a fresh arrangement.

**Hover.** Resting on a node for a moment opens a tooltip: the type's name, layer, kind, module and
source line, how many dependencies it has in each direction, and every cleanup finding that points at
it — ordered by severity, with a plain statement when there are none.

Resting on a **line** opens a tooltip for that dependency: a swatch in the line's own colour, the edge
kind, the pair it joins (short and full names), the member it came from, the exact `file:line` of the
evidence, and what the confidence means — "read straight from the source", "inferred from a reference"
or "a weak hint — worth checking". The hovered line is redrawn white and thicker so you can see which
one is being described, and **double-clicking a line opens that evidence line**. Both tooltips follow
the pointer and never block a click. The status line and focus bar sit over the canvas, which keeps
the toolbar to three rows at any panel width.

**Colour.** Node colour is the layer; edge colour and dash is the kind. A white ring marks a type the
container registers, a red ring marks a cycle, and an amber dashed ring marks a cleanup finding.
The **Legend** button opens a panel that shows every shape, ring and line with the same swatches the
canvas uses.

## Moving around the graph

| Control | What it does |
| --- | --- |
| **Find Path to...** | On a type's right-click menu. The next type you click becomes the target: the shortest directed route between them is highlighted and everything off it fades. `Esc`, or **Show everything** in the focus bar, clears it. |
| **Back** / **Forward** | Return to the view you were in, pan and zoom included. `Alt+Left` and `Alt+Right` do the same. |
| **Arrow keys** | With a type selected, `Down` follows a dependency, `Up` follows a caller, and `Left`/`Right` step between the types it is linked to. `Enter` opens the source, `Space` hides or shows the details pane. |
| **Sync with editor** | Follows the cursor: move into a type and the graph focuses it. Off by default, and it does nothing for a file the graph has not read. |
| **Changed in Git only** | Narrows the graph to the types your working-tree changes touch. Every changed type also carries a **Changed in Git** badge. Without Git, nothing is badged and nothing is reported. |

Each type's details pane also carries a short read-only excerpt of its source, centred on the
declaration, so a hop does not cost a trip to the editor. **Copy AI Fix Prompt** on a finding copies a
Markdown prompt naming the file, the line, the edges involved and the rules in force.

## Show the graph for one thing

Right-click in a C# or XAML file and choose one of two commands.

| Command | What it does |
| --- | --- |
| **Show Dependency Graph for Selection** | Draws the graph for the type, method, property or field under the cursor. |
| **Show Dependency Graph for File** | Draws the types declared in that file and their partners. Also available on a file in Explorer. |

Resolution goes through the editor's own language services: the definition of what is under the
cursor, then the document symbols around it. That means a click on a field typed
`SetupWorkOrderViewModel` lands on the view model's declaration, not on the field's own class.

**When more than one graph could match**, a picker opens and asks which one you mean. That happens
when a simple name exists in several namespaces, and for a file that declares several types — the
first entry there is always **Whole file**.

The panel then opens restricted to what you chose: the type, everything within the hops shown in the
**Hops** box, and a bar above the canvas naming the scope. **Show everything** clears it. The model is
type-level, so a method or field arrives as its declaring type plus the member name, and the
dependency lines that carry that member are highlighted in white.

## Logic workflows

The graph answers "what depends on what". **Show Logic Workflows** from the Command Palette answers a
different question: what happens when someone clicks Save.

Its panel lists every sequence in the repository in three cuts: the folder the sequence begins in, how
it starts (`Command`, `UI event`, `Lifecycle`, `Background`), then the sequence itself. Every branch
shows its count.

What counts as a start follows the repository's own profile. A XAML handler, a binding whose path
ends in `Command`, a lifecycle override, an `App` constructor and a hosted service's `StartAsync`
start a sequence; so does the constructor of any type listed under `findings.entryPoints`, which is
the same list the dependency graph reads. A repository that starts in a `Bootstrapper` names it once
and both views agree.

Choosing a sequence draws it top to bottom. Each call into workspace code is a step, followed to the
end of the workspace and never into framework or package code. Every place the code can go two ways is
drawn as a fork with both arms labelled: the `if` condition, each `case`, each `catch` with its
exception type and filter, and an event subscription as an `on` step naming the handler it wires. A
loop is a repeat marker on its step, not a fork. A call that leaves the workspace is drawn at the
boundary; a call that cannot be resolved is drawn as unresolved rather than guessed.

The side panel carries an inspector above two tabs. The inspector describes whatever is selected: the
full type and method where the call site named them, the exact file and line, the boundary, unresolved,
repeat and caller flags, and every risk spot attached to that step; a decision shows its guard and each
arm's target. The **Decisions** tab lists every decision point with its file, line, guard and where each
arm leads, and the **Risks** tab lists every risk spot, naming how many spots belong to steps the
current filter hides. The Risks tab also has a scope switch: **This sequence** lists the spots its walk
touched, and **Whole repository** lists every spot the rules found in every C# file, including files no
open sequence draws. Choosing a row selects that record everywhere; a single click selects a step and a
double click opens its source at the line.

### Quick fixes and the copied prompt

Four convention violations have one deterministic correction, so the editor offers it as a quick fix
(`Ctrl+.`) on the reported line: a private field missing its `_` prefix, an asynchronous method missing
its `Async` suffix, a block-scoped namespace where a file-scoped one is the convention, and a raw XAML
colour where the file defines a matching theme resource. Nothing else is offered, because a guessed
replacement is worse than none.

Every other finding is answered with **Copy AI Fix Prompt**, which copies a Markdown prompt naming the
file, the line, the edges or guard involved, and the rules in force.

### Reading modes
One sequence can be read four ways. The **View** selector in the toolbar switches between them, and the
selection, the search text and the kind filter follow you across.

- **Flow** is the default drawing. A stretch of the sequence can stand behind one card: an event
  handler's body, a step the walk marked as a repeat, or four or more consecutive steps that share both
  a file and a declaring type without crossing a branch arm. Each card states its step, file, decision
  and risk counts, and opening it restores every original step in its original order. Nothing is grouped
  because two names look alike, so a card never invents a phase the analysis did not record. The strip
  above the canvas counts the entry point, the steps, the decisions, the unresolved and boundary calls
  and the risks; choosing a figure filters to it. **Show all steps** opens every card again.
- **Trace** lists one numbered row per record in walk order: a short name, its kind, its exact file and
  line, and only the flags it actually carries. A decision sits above the step that opens its first arm
  and states each arm's target, saying "unknown step" where the model recorded none. **Next step**,
  **Previous step**, **Next decision** and **Next risk** move through the sequence, and **Open source**
  opens the selected record.
- **Decisions** makes decisions the structure. Each recorded decision shows its guard and its arms, a
  stretch between decisions stands as one row that opens to its exact steps, and the focus choices
  **All paths**, **Risk paths**, **Unresolved or boundary** and **Clean path** filter through the same
  presets the **Kinds** flyout uses. **Show complete sequence** returns to Flow with the same selection.
- **Sequence** draws one lane per declaring type the calls actually named, with the next call in walk
  order as a message and an arrow only when both ends are known. A call whose owner is unknown joins a
  lane named by its file rather than a guessed type, and an unresolved or boundary call keeps that
  state instead of gaining a destination.

Every mode reports the same figures for the same projection, and no mode claims to know anything the
static walk did not record.

**The view is customizable in the same way the dependency graph is.** The toolbar carries a search box
that narrows the tree by sequence or step name and highlights matching steps on the drawing; Layout,
Groups, Density and Labels; a **Dim others** box that fades every step not linked to the selected one;
and buttons for **Kinds**, **Legend**, **Fit**, **Hide details** and **Export**. In a narrow panel the
side column becomes a drawer over the view rather than squeezing it.

**Layout** offers six arrangements in four option groups: *Layered* (down, the default, or right),
*Free* (force), *Rings* (radial or circle) and *Plain* (grid). Every option carries the same sentence
the graph's layout menu does about what it is good for. **Groups** frames the drawing: *By file* draws
a captioned frame around the steps one file declares, *By folder* around the steps one folder declares,
and each group is laid out on its own and tiled beside its neighbours — the same arrangement the
graph's packed layout uses. The frame fades with its members when **Dim others** empties it.

**Hovering** a step, a decision or a line opens a tooltip: a step states its kind, its file and line,
its boundary, unresolved, repeat and risk flags, and what clicking it will do; a decision lists where
each arm leads; a line names its kind (sequence link, into a decision, decision arm, or leaves the
workspace), the two steps it joins, and the guard an arm carries. The **Legend** draws every shape and
every line with the same stroke table the canvas uses: the node silhouettes (step, event, boundary,
unresolved, repeat, decision, risk ring and the group frame) and the six line styles (the grey sequence
link, the dashed amber line into a decision, the four arm colours and dashes, and the red dashed line
that leaves the workspace).

**Kinds** replaces the old single *Risky only* box. It lists the five kinds of step — plain, boundary,
unresolved, repeat and risk-flagged — with a tick per kind, plus four presets: **Everything**, **Risky
only**, **Failures** (where the walk left the workspace or could not resolve a call) and **Clean path**
(only ordinary resolved steps). A step survives while any kind it carries is ticked, so a boundary step
that also carries a risk stays under either. A decision is drawn only while an arm still reaches a
drawn step. **Risky only** is exactly what the old checkbox showed.

Over the canvas sit a region-zoom button, a zoom slider and **Reset**; the overview beside them is
drawn from the canvas's own positions and pans the view when clicked. **Export** saves what is on
screen — the projection after the kinds and the expansion in force — as the sequence, its decisions or
its risks, in JSON, CSV or Markdown. Its **Scope** switch exports either that screen or **Whole
repository (risks only)**, which writes every risk spot in the checkout to `repo-risks.<ext>`. The canvas follows the editor theme, so a light theme draws light
nodes rather than white text on a dark fill.

Seven risk rules run per file: a catch that swallows the failure, a catch that names no type and
handles nothing, an async call that is never awaited, `async void` outside a handler or framework
override, a throw the enclosing `try` cannot catch, a placeholder (`NotImplementedException`, or a
`TODO` that is the whole body), and a documented convention the code does not follow
(`project.nullable-enabled`, `data.no-credentials`).

Each rule leaves a failure alone when something else already answers it: an empty catch inside a loop
that tries the next candidate, a cancelled wait, a step nested in another handler, or a statement after
the `try` that states the default. A `catch (Exception)` covers every throw, a throw written inside a
`catch` is that handler wrapping its own failure, and a `try` whose catches only rethrow is a
normalising wrapper rather than an error handler. Code-behind thickness is left to the Conventions
feature, which documents that rule: a statement count cannot tell control-tree work from logic a view
model could own.

The limits are deliberate. The walk is static: nothing is executed, instrumented or traced. A step
is a call, never a data flow. Resolution is by name inside the workspace, so a call whose name two
types share is drawn unresolved rather than attached to one of them. A sequence is drawn to 300 steps
and 200 files, and says on screen where it stopped when it hits either. Opening a sequence reads only
the files it touches and never re-analyses the workspace, so the dependency graph is unaffected. A
call made while a field is being initialised is not on any sequence path, so it is not drawn: the
walk begins at a method the application calls, not at the class that owns the field.

## Export

**Export** in the toolbar opens a flyout: pick a report and a format, then save it. Every report is
built from the model the panel already holds, so the file describes what the extension actually
drew — not what a re-parse might produce later.

| Report | Covers | File |
| --- | --- | --- |
| **Visible graph** | the subgraph on screen now, with the filters that produced it | `dependency-graph-view.*` |
| **Whole workspace** | every analysed type, edge and finding, ignoring the current view | `dependency-graph.*` |
| **Cleanup findings** | the problems in the current view, with the edges that prove them | `cleanup-findings.*` |
| **Module summary** | one row per module: types by layer, outgoing and incoming links, findings | `module-summary.*` |
| **Dependency matrix** | how many links run from each module to each other module | `dependency-matrix.*` |
| **Convention violations** | every place the code breaks a documented convention, with where each rule comes from | `convention-violations.*` |
| **AI glossary** | a dictionary for every convention, risk and cleanup finding the extension can report | `csharp-xaml-graph.*.glossary.md` |

Each report can be written as **JSON**, **CSV** or **Markdown**. JSON carries the full data, CSV is
one row per record (a type, a finding, a module or a module pair) so it pivots or imports directly,
and Markdown is a readable page with the counts as tables.

**AI glossary** is reference material rather than a report: it writes three Markdown dictionaries to
the workspace root — `csharp-xaml-graph.conventions.glossary.md`,
`csharp-xaml-graph.risks.glossary.md` and `csharp-xaml-graph.cleanup.glossary.md` — with no save
dialog. Each one explains, for every rule id the extension can declare in an export, what the rule
means, what counts as a violation, where the rule comes from, and which fields of an export carry it,
so an assistant reading a report can look an id up instead of guessing. The glossary is built from the
extension's own catalogues, so it cannot drift from what the analysis reports; a file you edited by
hand (it no longer carries the generated marker) is left alone. The format choices are pinned to
Markdown while the glossary is picked, because it has no JSON or CSV form.

The **Visible graph** JSON is the shape export has always written:

| Field | Contents |
| --- | --- |
| `scope` | the filters that produced the picture: layout, density, visible layers and edge kinds, module, search, focus and hops, Hide unconnected, Only problems, and any unpacked or scoped shape |
| `nodes`, `edges` | what is drawn, **plus the edges a finding needs to prove itself** even when that edge kind is switched off — a cycle built from type references is still a cycle. If a needed edge cannot be included, the finding is left out rather than exported unprovable. |
| `findings` | only findings that point at a drawn node and can show all of their evidence |
| `cleanup` | counts over the findings in this file |
| `modelTotals` | the same five counts over the whole analysed workspace, so a small export is not mistaken for a quiet codebase |
| `stats` | the visible counts alongside `totalNodes` and `totalEdges`, so the file still says what it was cut from |

Change a filter and export again and the file changes with it. The flyout names the file the current
pick would write, so a view export never silently overwrites a whole-workspace one.

The **C#/XAML Graph: Export Dependency Graph as JSON** command, and the **Export JSON** button in the
panel tab, skip the flyout and export the visible graph as JSON — the same default the flyout opens on.

## Debug report

**C#/XAML Graph: Open Debug Report** — or **Debug report** in the panel tab — opens a diagnostics
page organised by subsystem rather than by data type, so each section doubles as a map of the code
you are about to change. Every section names the files that own it and has a **Copy** button.

| Section | Answers | Files |
| --- | --- | --- |
| **Host** | Which VS Code, host, platform and workspace is this? A second workspace root explains an empty graph. | `package.json`, `extension.ts` |
| **Settings** | What is each key *actually* set to, and which scope supplied it — user, workspace or default? | `extension.ts`, `menu/menuView.ts`, `webview/panel.ts` |
| **Analysis** | Model age, cache state, file and edge counts, elapsed time, truncation, warnings. | `graph/analyze.ts`, `graph/model.ts` |
| **Parsers** | What the parse pass saw before any graph existed: types declared, partials merged, ambiguous simple names, XAML files with and without `x:Class`, `x:Bind` counts, elements, handlers, and the two edge counters — dropped (a missing endpoint, or a type pointing at itself) and merged (the same pair related the same way, met again, which is the normal case). | `graph/csharp/parser.ts`, `graph/csharp/symbols.ts`, `graph/xaml/parser.ts` |
| **Findings** | Counts by kind and severity, and every cycle with how many of its edges bind construction. | `graph/findings.ts` |
| **Canvas** | The exact filters `computeVisible` is running with, what is drawn, zoom, scope, unpacked set, and the last canvas events. | `webview/client/main.ts`, `view.ts`, `packing.ts` |
| **Commands** | Manifest versus live registration — the usual cause of a command that does nothing. | `package.json`, `extension.ts`, `menu/menuView.ts` |
| **Packaging** | Whether the grammar, bundles, stylesheet and icon the extension loads are present, with sizes. | `package.json`, `scripts/build.mjs`, `.vscodeignore` |

**Reading it while fixing a bug.** A missing edge is a **Parsers** question first: if the binding
count is healthy and the edge is absent, the resolver is at fault; if the count is low, the parser is.
A finding you disagree with is a **Findings** question, compared against the parser tallies. An empty
canvas is almost always **Canvas** — a layer switched off, a search still applied, or a scope left
behind. Nothing renders at all after an install is **Packaging**.

**Actions** in the report's toolbar: **Refresh report** re-collects both halves, **Re-analyse** clears
the cached model and re-reads the workspace, **Copy all** puts the plain-text report on the clipboard,
**Settings** opens the extension's settings, and **Panel tab** opens the commands tab.

The canvas half is fetched live from the open graph panel; when no graph is open, the report still
renders and says so. Copying a section produces plain text, so it can be pasted straight into a bug
note.

## The panel tab beside Terminal

The extension contributes a **C#/XAML Graph** tab to the panel, beside Terminal, Problems and
Output. It holds:

- **Shortcuts** — show the graph, re-analyse, export JSON, set up or import a repository profile, and
  open the extension's settings.
- **A command table** — what each command does and where to find it.
- **A settings form** — files to analyse, files to skip, the largest graph to draw, the layout used
  inside an unpacked shape, and whether framework types are shown. Saving writes to this workspace
  only; **Reset to defaults** removes the workspace overrides.

## Cleanup findings

The **Problems** tab lists what the graph implies about code health, each row carrying the file and
line so you can jump straight to it. A repository profile that could not be read in full is reported
at the top of that tab, before the findings: it is a note about how the repository was read, not a
finding about the code.

| Finding | How it is decided |
| --- | --- |
| **Cycle** | A strongly connected component across constructor injection, container registration, service location, bindings, composition **and every type reference** — property and field types, return and parameter types, locals, casts, `is`/`as`, `typeof`, attributes, generic constraints, static access and `catch` types. A self-dependency counts as its own finding. |

Cycle severity follows what the loop is made of, not how large it is:

- **High** — the construction edges inside the group form a loop of their own, so no member can be
  built first. This is the only case where the finding says construction is blocked.
- **Medium** — the loop closes through a plain reference (static access, `typeof`, a member typed as
  the other side), even if the group also contains construction edges that run one way. Nothing is
  blocked; it is a mutual dependency to unpick.
| **Dead binding** | An `x:Bind` path whose member does not exist on the type it is bound to — checked against the view for page-level bindings, and against the template's own `x:DataType` for bindings inside a `DataTemplate`. Members the MVVM generators add (`[RelayCommand] OnSave()` → `SaveCommand`, `[ObservableProperty] _x` → `X`) and positional record parameters count as present. |
| **Unbound view** | A view whose markup binds `ViewModel.*` but which declares no `ViewModel` member at all. |
| **Unused view** | A view that is neither registered with the container, nor navigated to, nor hosted as an element in another view's markup (`<views:SetUpPanel />`). |
| **Unused type** | A declared type with no incoming edge, no `typeof` reference, and no textual mention anywhere. Extension-method holders are credited to their methods. Test projects are excluded from the analysis, so a type exercised only by its tests is reported here — the finding says so, and it is not a delete-me verdict. |
| **Unused member** | A private method, field or property whose name occurs only where it is declared. Generated members, overrides, partial methods, `[RelayCommand]` and `[ObservableProperty]` are excluded. |

**Reference edges matter.** Without them the graph is a declaration map, and this repository looks
acyclic because a class holding another as a *property* drew nothing. With them, seven cycles appear —
including a 14-type loop through the NewRequest view models and a 6-type loop through the startup
pages. They are numerous (2,600+ here), so they are off on the canvas by default and on for cycle
detection; switch them on from **Layers & edges → Type reference**.

Three honest limits, all deliberate:
- **Dead-binding checks are `x:Bind` only.** `{Binding}` and `{TemplateBinding}` are parsed and counted
  (see the debug report's Parsers section), but they resolve against a run-time `DataContext` this
  extension does not model, so they are never reported as dead. On a WPF or MAUI repository expect
  zero dead-binding findings — that is the documented limit, not a clean bill of health.
- **`x:Bind` is compile-checked.** In a project that builds, a dead binding should not exist, so a
  zero is the expected answer rather than a missing feature. The check exists for the moment a
  binding path is changed in markup alone.
- **Tests are excluded by default.** A member used only by tests is reported as unused, because the
  analysis never saw the test. Add the test project to `csharpXamlGraph.include` if you want test
  usage counted.

**Only problems** restricts the canvas to flagged types, and a flagged type is never hidden as
"unconnected" — the finding is the reason you opened the panel.

## Documented conventions

Cleanup findings judge the *graph*. Documented conventions judge the *text*: naming, file layout,
XAML literals, code-behind, DI wiring, SQL and project files. They are kept apart on purpose — a
finding says "these types depend on each other in a loop", a convention says "this field should be
called `_orders`" — so neither list's counts are diluted by the other.

The catalogue is **Microsoft's own published guidance**, not a team's house style. Every rule cites
a first-party page — the C# and .NET style canon, the asynchronous-programming guidance, the WinUI
and Windows App SDK documentation, the .NET architecture guidance, or the NuGet docs — and the
extension carries the words the detector was written against. A practice Microsoft does not state is
not in the catalogue, however common it is elsewhere: where the platform owner says nothing, there is
no convention to report.

Twenty-three rules, in eight categories:

| Category | Rules |
| --- | --- |
| **Naming** | interface names begin with `I`; type names PascalCase; private fields `_camelCase`; private static fields `s_camelCase`; constants PascalCase; async methods end with `Async`; abbreviations avoided; test names state method, scenario and expectation; acronyms over two letters written as words |
| **File layout** | namespaces are file-scoped; `using` directives sit outside the namespace |
| **Async** | `async void` only for event handlers |
| **XAML** | only `Microsoft.UI.Xaml`; colours from `{ThemeResource}`; no raw `FontSize` in a page; spacing on the 4 epx scale; `PaneDisplayMode` stays `Auto` |
| **MVVM** | a page's code-behind is UI lifecycle only; a class using a source generator is `partial` |
| **Dependency injection** | services are registered where the host is composed |
| **Data access** | no credentials or connection strings in source |
| **Project files** | package versions central; nullable reference types enabled |

The catalogue is **fixed in the extension**. It is not a setting and no repository can switch a rule
off: a rule that can be switched off stops being a convention and becomes a preference. Where a
repository disagrees with a rule it has to change the code or change its own documentation.

Each rule is matched by its **meaning, not by a literal pattern**. A few are the reason that
distinction is written down:

- A colour **definition** is not a colour **use**. A keyed `SolidColorBrush` exists to hold the
  literal — that is what a theme brush is — and a resource dictionary is the theme itself, so neither
  is reported. A literal on `Background`, `Fill`, `Stroke` and their like is a use, and is. A hex
  string being *displayed* (`Text="#FF4682B4"` in a colour-picker demo) is neither.
- A `FontSize` that names a resource or a binding is not **raw**, which is the rule's own word, and a
  glyph size is still a size a page set.
- Spacing is measured against the guidance's own words — increments of 4 — not against the handful of
  values one design system happened to list, so `260` and `80` are on the scale and `6` is not.
- `async void` is allowed where the method is shaped like an event handler or where the markup or a
  `+=` wires it to one, not banned wherever the two words appear.
- A constant written in full capitals (`WAINACTIVE`, `PAGE_SIZE`) is not PascalCase; a native interop
  struct (`INPUT`) and a product name (`MySQL`) keep the casing their source gives them.
- A mediator's `Handle` keeps its name — the interface fixes it — and a test method is named for what
  it proves rather than for the `Async` convention.
- A test project is not application code: the runner discovers its classes, so its fixtures, dummy
  connection strings and throw-away service collections are out of scope.
- A type the markup names through an `xmlns` prefix — `{x:Bind ui:Show.If(...)}` — is used, even
  though the XAML compiler resolves it and no C# identifier names it.
- A test name is read the way Microsoft states it — method, scenario and expected behaviour, in
  underscore-separated parts — rather than against one team's vocabulary of categories.
- A page's `.xaml.cs` is scanned outside its event-handler bodies and its guard clauses; the
  application and the shell window are the composition root, not a page behind markup, and are out of
  scope.

Where a row can be reported twice on one line — two spacing attributes, two colour literals — both are
reported, because fixing one and leaving the row would be a puzzle.

### Where the results appear

- **Conventions** tab — the graphical reading. Tiles for the total, each severity, the affected files
  and how many of the catalogue's rules are broken; a bar per category, whose length is the count and
  whose colour is the worst severity in it; then the rules behind the bars. Select a bar to narrow the
  list to that category; open a rule to see every place it was broken, each one a link to
  `file:line`. The numbers and the drawing are separate functions, so the arithmetic is tested without
  a browser.
- **Problems** tab — a **Documented conventions** section above the cleanup findings: one row per
  failing rule, the first three places it was broken, and a count. The full list stays in the
  Conventions tab so a thousand violations cannot bury the findings beneath them.
- **Canvas** — a type a convention objects to is marked with a purple dotted outline. `Only problems`
  keeps those types, and `Hide unconnected` will not prune them: the violation is the reason you are
  looking. A cycle (red) or a cleanup finding (amber) draws over it, because a broken cycle is more
  urgent than a naming habit.
- **Export** — the **Convention violations** report in the flyout, as JSON (rules and violations),
  CSV (one row per violation) or Markdown (counts, rules, violations and each rule's provenance).

### What the scan reads

C# and XAML are the files the analysis already parses. `*.csproj` and `*.props` carry no types, so a
second bounded walk collects them for the two project rules about them — it skips `bin`, `obj`,
`node_modules`, `.git`, `.vs`, `out` and `TestResults`, and an unreadable file is left out rather than
failing the run.

Two limits worth knowing:
- **Test projects are outside the default file selection** (`**/*.Tests/**` is excluded), so the
  test-naming rule only fires for test files a run actually reads. Add the test folder to
  `csharpXamlGraph.include` to scan them.
- **SQL detection is case-sensitive on purpose.** The repositories write SQL in uppercase, and an
  English sentence is far more likely to say "select this from that" than to hold a statement, so a
  lowercase statement is not reported. The same rule set does not verify that data access goes
  through a stored procedure — only that no statement text is held in C#.

A `All*.sql` file is treated as a **bundle** that concatenates the artefacts beside it: it creates no
table of its own and pairs with no rollback by design, so it is exempt from both SQL rules and the
table it repeats is judged at the `create.sql` that owns it.

## The repository profile

A repository's C#/XAML conventions live in one file beside the code, not in this extension:

```text
<workspace folder>/csharp-xaml-graph.profile.json
```

It is plain JSON, committed and reviewed like code. Every section and every key inside it is
optional: an absent key keeps the extension's built-in convention, and a present array **replaces**
the built-in array rather than extending it. A repository with no profile is read exactly as it was
before profiles existed.

### Creating one

Three commands, all in the **C#/XAML Graph** category, and all three on the panel tab as buttons:

| Command | What it does |
| --- | --- |
| **Set up Repository Profile** | Opens VS Code's chat with a prepared prompt for this folder. The prompt asks before it proposes anything: what marks a service, what marks a view model, how a type is registered, which types start the application, and which files matter. Each question quotes this repository's own type names, namespaces and calls, so it can be answered from code you can see. |
| **Import Profile Reply** | Takes the assistant's reply from the clipboard, checks it, and merges it into the file. A reply that would not make a usable profile is refused, nothing is written, and the missing part is named. |
| **Update Repository Profile** | The **Update profile** button in the graph toolbar runs this. It opens chat pointing at the profile on disk and asks for conventions the profile does not cover yet. Additions only: every declaration already in the file is kept. |

Neither prompt repeats the profile format. Before the prompt is built, the extension installs four
reference files beside the repository's code and the prompt links to them instead of pasting the
contract, the reply shape or a copy of the existing profile into the conversation:

| File | Holds |
| --- | --- |
| `.github/instructions/csharp-xaml-graph-profile.instructions.md` | Every key the profile accepts, its shape, whether it is required, and what happens when it is absent. It applies to the profile file, so the rules load beside the file the assistant is writing. |
| `.github/skills/csharp-xaml-graph-profile/SKILL.md` | How to answer: answer from the evidence, leave out what you are unsure of, and propose additions only when the file already exists. |
| `.github/skills/csharp-xaml-graph-profile/references/reply-shape.md` | The shape a reply must take: one JSON object, keys limited to the accepted format. |
| `.github/skills/csharp-xaml-graph-profile/scripts/Get-ProfileEvidence.ps1` | Prints the conventions counts per category and whether a profile already exists, so a question can be answered from real evidence. |

Each file carries a marker line. A file the extension wrote is refreshed on the next run; a file whose
marker was removed belongs to the repository and is never overwritten, so a repository that keeps its
own wording keeps it.

An upgrade also deletes files the extension no longer ships. `.github/prompts/csharp-xaml-graph-profile.prompt.md`
and `.github/prompts/csharp-xaml-graph-validate.prompt.md` were prompts in earlier releases; prompt
files run only in VS Code's Local harness, so both workflows are skills now. A stale prompt carrying
the generated marker is removed, and one the reader wrote is left exactly where it is.

Chat is opened through the workbench command `workbench.action.chat.open` with a partial query, so
the prompt is placed in the input box and nothing is sent until you press Enter. Where that command
does not exist, the prompt goes to the clipboard instead and the notification says what to do with
it. The extension never calls a model itself.

### The file, by hand

A repository can also record the findings it has decided to live with, so a deliberate deviation is
auditable rather than invisible:

```json
{
  "findings": {
    "exemptions": [
      { "rule": "cycle", "file": "App.xaml.cs", "reason": "the compositions root builds the page" },
      { "rule": "data.no-credentials", "file": "Startup/Profile.cs", "line": 90, "reason": "a template, reviewed" }
    ]
  }
}
```

A suppressed result is still reported, marked `suppressed` with the reason beside it — whether it is a
dependency finding, a convention violation or a workflow risk spot. An exception that matches nothing
is named as unused, so a stale decision is visible.

This is a complete example for a repository whose services end in `Handler`, whose view models live in
a `Screens` folder, and whose registrations run through a `Wire<TScreen, TPage>()` call:

```json
{
  "version": 1,
  "repository": "Dunnage",
  "layers": {
    "rules": [
      { "layer": "service", "kinds": ["class", "interface"], "nameSuffixes": ["Handler"] },
      { "layer": "viewmodel", "namespaceSegments": ["Screens"], "unlessNameSuffixes": ["Row"] }
    ],
    "default": "model"
  },
  "links": {
    "genericPairCalls": ["Wire"],
    "dataContextCasts": ["is", "as"]
  },
  "findings": {
    "entryPoints": ["Bootstrap"],
    "transparentBases": ["Page", "UserControl"],
    "generatedMembers": [
      { "attribute": "TellCommand", "on": "method", "form": "commandSuffix" }
    ]
  },
  "files": {
    "include": ["src/**/*.cs", "src/**/*.xaml"],
    "exclude": ["**/obj/**", "**/Generated/**"]
  }
}
```

| Section | What it decides |
| --- | --- |
| `layers.rules` | Classification, in order: **the first rule that matches decides**, so precedence is the order you write. A rule matches when every condition it states holds — `kinds`, `nameSuffixes`, `namePrefixes`, `namespaceSegments` (whole segments only), `unlessNameSuffixes`. |
| `layers.default` | The layer for a type no rule matches. `model` is the built-in value. |
| `links` | Which calls draw a dependency: `genericPairCalls` (`x.Wire<TA, TB>()`), `typeofPairCalls` (`x.Map(typeof(TA), typeof(TB))`), `dependencyPropertyCall` (`DependencyProperty.Register(...)`, or a list such as `["Register", "RegisterAttached"]`), `addCallPattern` (a regular expression, `^Add[A-Z]` by default), `serviceLocator` (`GetService`, `GetRequiredService`), and `dataContextCasts` (`is`, `as`). |
| `findings` | `entryPoints` (never reported unused, and each named type also starts a Logic Workflows sequence at its constructor), `transparentBases` (bases that add no bindable member), and `generatedMembers` (an attribute plus the naming form it produces: `commandSuffix` for `Foo` → `FooCommand`, `pascalCaseWithoutPrefix` for `_foo` → `Foo`). |
| `files` | `include` and `exclude` globs. An explicit `csharpXamlGraph.include` or `csharpXamlGraph.exclude` setting **wins over this section**, one list at a time, because that setting is the escape hatch when a profile is wrong. |

### What a broken profile costs

A warning, never the graph. The file is read on every analysis, and:

- a missing file is the normal case — the built-in conventions apply and nothing is reported;
- a blank file is treated as missing, with a message that says so;
- a section that cannot be read is skipped and named, and the rest of the file still applies;
- a key the format does not recognise is reported and ignored;
- a file selection that matched nothing says so, rather than drawing an empty canvas.

The problems appear at the top of the **Problems** tab, above the findings, each one with its path in
the file (`layers.rules[2].kinds`) and a sentence saying what was expected. They are also carried in
the model's `warnings`, which is what the debug report shows. The tab badge keeps counting findings
only. Editing the file outside VS Code is noticed: the extension watches the profile and re-reads in
the same session.

## When a repository cannot be read

Before any profile question, the extension looks at the repository's **structure** — one path walk,
no file opened — and decides whether it can analyse it at all. It reads C# and XAML. A repository
built in another language, one with no C# or no XAML, or one larger than the analysis file cap, gets
an answer instead of a guess:

- the specific structures it cannot handle are named in a plain sentence, each with the evidence under
  it (`0 C# files`, `src/Other.fsproj`, `1 .fsproj project`);
- it then asks whether you want to start a new specification to make the extension compatible with
  that repository;
- nothing is created or changed before that question is answered.

**The two answers behave differently, and only one of them writes.**

| Answer | What happens |
| --- | --- |
| No | Nothing is written. The reason stays visible in the **Problems** tab for the rest of the session rather than disappearing with the dialog that asked. |
| Yes | `update_prompts/<repository>/request.md` is written. One folder per repository and one `request.md` inside it, so answering yes twice leaves one current request rather than a stack. |

The request file is for a person, not for this extension: every reason the verdict found becomes a
section, every change the extension would need becomes a subsection, and each one carries the
repository's own evidence. Its second line says to run it with `/speckit-companion-specify`, which is
how the request becomes a specification. The repository it is about is read and never written — the
request is a request against the extension.

## Checking a profile, and a checkout, without an editor

`out/validate.js` is built by `npm run compile` and needs nothing but Node: no editor, no open folder,
no model call. It analyses a checkout given its path, and no invocation waits for input or writes
inside the checkout it is given.

| Invocation | What it does | Writes | Exits |
| --- | --- | --- | --- |
| `<checkout> --inspect [--json]` | Prints the structure facts and the convention evidence a profile author needs: name suffixes and prefixes with examples, namespace segments, calls with type arguments, base types, attributes and XAML root tags. `--json` prints one object instead of sections. | nothing | 0 read, 2 not listable |
| `<checkout> --prompt` | Prints the setup prompt the **Set up Repository Profile** command would put in chat, quoting the same evidence `--inspect` prints. It writes nothing: a validation run never changes the repository it reads. | nothing | 0 |
| `<checkout> --install-resources` | Writes the four reference files the skill links to (`.github/instructions/`, `.github/skills/…/SKILL.md`, `.github/skills/…/references/`, `.github/skills/…/scripts/`) into the checkout, and removes the prompt it used to generate, for a run that wants them on disk. | the four `.github/` reference files, and the stale prompt | 0 |
| `<checkout> --check <reply> [--record-attempt]` | Parses a profile reply with the import command's parser and prints one line per problem. With `--record-attempt`, appends a hash and the problems to `results/<slug>.attempts.json`, so a first reply that carried a problem is recorded rather than quietly retried. | nothing, or the attempts record | 0 accepted, 1 refused |
| `<checkout> --compatibility` | Prints the verdict, its facts, and each structure it cannot handle with its evidence. | nothing | 0 compatible, 3 incompatible, 2 unknown |
| `<checkout> --request` | The yes answer. On an incompatible checkout, writes the request file described above and prints its path; on a compatible one it writes nothing and says so. | the request file, only when incompatible | 0, or 2 when no verdict was reached |
| `<checkout> --expected <record.json>` | Produces the expected-answer record: every declared type with its file and layer, every view-to-view-model link, every finding the rules imply, in a stable order. | the record path it is given | 0 written, 2 not run |
| `<checkout> --record <record.json> --result <result.json>` | Analyses with the checkout's profile, compares with the record item by item, runs the self-test's invariants against the checkout, and prints the counts, the five conditions, every mismatch and the verdict. When the record does not exist yet it is **written from the checkout** and the run exits 2 without a result, so a machine that has never run the harness can produce the baseline it is meant to watch; run it again to compare. | the result path it is given, plus the record when it was absent | 0 pass, 1 fail, 2 not run or baseline written |
| `--compare <first> <second>` | Compares two results on measurements, mismatches and conditions, ignoring the profile hash. | nothing | 0 `IDENTICAL`, 1 `DIFFERENT`, 2 unreadable |

Two rules keep the comparison honest. A record is produced **before** the first measured run and is
never edited after one; a mismatch is fixed by re-reading the code, never by copying a run into the
record. And the record never changes a checkout: the only files any mode writes are the record, the
result, the attempts record and the request file, and none of them is inside the checkout.

**Re-checking a recorded result** needs no checkout at all. A result carries the profile's digest, the
measurements, the mismatches and the five conditions, and no timestamp, duration or absolute path, so
two files can be compared on any machine where the feature folder exists:

```bash
node out/validate.js --compare results/<slug>.json results/<slug>.repeat.json
```

`IDENTICAL` is the determinism claim. To re-read a single result, open it: the `verdict` is `pass` only
when every one of the five conditions passed, and each failing condition lists the items it failed on
by name, so nothing has to be re-run to see what disagreed.

## Settings

| Setting | Default | Meaning |
| --- | --- | --- |
| `csharpXamlGraph.include` | `**/*.cs`, `**/*.xaml` | files to analyse |
| `csharpXamlGraph.exclude` | `**/bin/**`, `**/obj/**`, `**/node_modules/**`, `**/*.Tests/**`, `**/.github/**`, `**/.specify/**` | files to skip — the last two keep documentation and agent samples out of the analysis |
| `csharpXamlGraph.includeExternalTypes` | `true` | show framework and package types |
| `csharpXamlGraph.maxNodes` | `4000` | cap on nodes sent to the webview |
| `csharpXamlGraph.unpackedLayout` | `layered-tb` | layout used inside an unpacked shape: Layered Down, Layered Right, Force, Radial, Grid, Circle |

All five are editable from the panel tab's settings form as well as from the settings editor. A
change to the files read invalidates the analysed model, so the next graph is read from disk again;
a change to the unpacked layout only redraws, which is immediate.

## How it works

C# is parsed with a real grammar: `tree-sitter-c-sharp` compiled to WebAssembly and loaded by
`web-tree-sitter`. That gives exact declarations, base lists, constructor parameters and call sites
with line numbers, and needs no `dotnet` SDK. XAML is streamed with `htmlparser2` in XML mode, which
reports the offset of every element so each fact carries its real line. The graph is drawn with
Cytoscape.js using the dagre layout.

`npm run selftest` runs the whole pipeline over this repository and fails if anything breaks: the
known View→ViewModel links, the two cases that must stay out (template rows and named elements), the
default-scope size, module scoping across projects, that every control the script reaches for exists
in the panel markup, that unpacking a packed shape shows that shape alone in the configured layout, that
the toolbar keeps its three rows, that the hover tooltip states a type's findings, that the zoom
stack carries region zoom, a slider and a reset, that the panel tab carries every shortcut and
settings control, that every contributed command is registered by the extension, that no label two
types share reaches the canvas unqualified, that no finding cites an edge the model does not hold, that
the graph carries the profile control, and that a hand-written profile changes the one classification
it names and nothing else in the node, edge and finding counts.

**How a type is placed in a layer.** The decision order is data now, and lives in the profile:
`src/graph/profile.ts` holds the built-in rules, and `evaluateLayerRules` in
`src/graph/conventions.ts` returns the layer of the first rule that matches. The built-in order is the
one this extension has always used: an interface with a service name, `Services` or `Contracts`
namespace is a service and any other interface is a model; a `*ViewModel` suffix or a
`ViewModel_`/`VM_` prefix wins outright; a `ViewModels` namespace counts only for a **class** whose
name does not say "I am data" (a record, struct or enum in that folder, or a class ending in `Data`,
`Row`, `Card`, `Item`, `Option`, `Result`, `Display`, `Credentials`, `EventArgs`, `Outcome`, `Dto`,
`Payload`, `Entry` or `Model`, stays a model); an enum is a model; a service name or a `Services`
namespace is a service; everything else is a model. Without that data-name distinction 21 row types in
this repository were drawn as view models and read as "view models no view reaches".

A profile replaces that list, so a repository that marks its handlers with a `Handler` suffix, or
calls its view models `Screen`, is read by its own order instead — and still needs no change to this
extension's source.

## Brainstorming before you build

[`.github/skills/brainstorm/SKILL.md`](.github/skills/brainstorm/SKILL.md) is a project skill that turns
a vague request into an agreed design before any code is written. It reads the repository first, asks
one plain question at a time, plays its understanding back, lays out two or three concrete approaches
with a recommendation, and writes the design to `specs/brainstorms/YYYY-MM-DD-<topic>-design.md`. It
will not write implementation code until that note is approved; saying "just dive in" opts out and
names the assumption it proceeds on instead.

The note stays in `specs/brainstorms/`. The hand-off is `/speckit-specify design note: <path>` — the
file is pointed at, never copied, so there is one version to keep current.

Two integrations keep it inside the spec-kit pipeline:

| Piece | Where | What it does |
| --- | --- | --- |
| Companion step | `.specify/companion/nodes/brainstorm/_order.yml` | Declares `brainstorm` as a journalable step, so a run records start and finish in `.spec-context.json`. It carries no `after:` because it runs before `specify` and the rail can only place an added step after specify, plan, tasks or implement, so it is journaled but unplaced in the rail. |
| Workflow overlay | `.specify/workflows/overlays/speckit/brainstorm.yml` | Adds a gate before `specify` in the Full SDD Cycle: `brainstorm` runs the skill, `skip` leaves the run exactly as it was. |

`copilot skill list` should show `brainstorm` under Project skills, and `specify workflow info speckit`
should list `brainstorm-choice [gate]` and `brainstorm [if]` ahead of `specify`.

## Subagent model guard

[`.github/hooks/subagent-model-guard.json`](.github/hooks/subagent-model-guard.json) keeps every
subagent in this workspace on a model contributed by the `vizards.deepseek-v4-for-copilot` extension.
It registers four events, all running `subagent-model-guard.py`:

| Event | What it does |
| --- | --- |
| `sessionStart`, `subagentStart`, `userPromptSubmitted` | Adds the policy to the context, so the parent model and every subagent are told the rule. `sessionStart` is the one that reliably reaches the parent; the Copilot harness drops `userPromptSubmitted` context. |
| `preToolUse` (matcher `task\|Task\|Agent\|runSubagent\|run_subagent`) | Denies a subagent launch whose `model` is not one of the extension's models, and denies a launch that names no model at all, because the runtime would then pick a provider of its own. The denial names the model to use. |

The allowed list is read from the installed extension's `package.json`
(`contributes.configuration.properties."deepseek-copilot.modelIdOverrides".default`), so a new version
that adds a model stays allowed without editing the script; the four ids shipped today are the
fallback when the extension cannot be found. `deepseek/deepseek-flash` — DeepSeek V4.1 Flash — stays
the preferred one, and `deepseek/deepseek-v4-flash` is a different, older model.

The guard is fail-open by design: only a confirmed policy violation is denied, so a Python fault or a
missing interpreter never blocks tool use. Other tools pass through untouched.

## Tests

`npm test` runs the suite: 63 files, 1424 tests, Vitest on jsdom. `npm run coverage` adds the v8
report under `coverage/`.

Nothing in the suite is a stand-in for the extension's own code. The real tree-sitter WASM grammar
parses real C# and XAML, the real Cytoscape core draws and lays out the graph, and the panel under
test is the panel the webview serves. Three pieces of scaffolding make that possible:

| Scaffold | What it replaces | Why |
| --- | --- | --- |
| `test/support/vscode.ts` | the `vscode` module | the host API does not exist outside VS Code; the double is stateful, so commands, configuration changes and panel messages behave as they do in the editor |
| `test/setup/environment.ts` | jsdom gaps | a 2D canvas context, `ResizeObserver` and `matchMedia`; without them Cytoscape cannot measure or draw |
| `vitest.config.mts` | module resolution | aliases `vscode` to the double and supplies `__filename`, which the C# parser needs for `createRequire` |

Coverage today:

| Area | Statements | Branches | Functions |
| --- | --- | --- | --- |
| All source | 98.31 | 90.68 | 98.85 |
| `graph/` (analysis, findings, parsers, profile, inspection) | 94.83–100 | 80.62–100 | 92.64–100 |
| `webview/` (panel, page script) | 98.21–100 | 85.71–100 | 98.11–100 |
| `menu/`, `symbols/`, `debug/` | 97.77–100 | 92.5–100 | 100 |

The guard in `vitest.config.mts` holds the suite at **lines 98, statements 98, branches 90 and
functions 98** — each just under the figure above it — so a change that loses coverage fails
`npm run coverage` rather than quietly eroding the suite. Branches and functions are lower than they
were before the validation and compatibility code landed, because that code arrived with thinner
coverage than the analysis modules; the guard records where the suite is, not where it used to be.

**What is still uncovered, and why.** What remains is defensive guards that cannot fire through any
path the panel offers: `if (!cy)` in helpers that are only reachable once a canvas exists, `if
(!model)` in functions only called when a model arrives, `?? []` fallbacks for grammar fields
tree-sitter always supplies, and `if (!decl)` after a lookup that only ever returns declarations. Two
guards were provably dead and were deleted rather than tested — a whole-row binding check that ran
after empty binding roots were already skipped, and a membership filter inside a cycle check whose
caller had already filtered. The rest stay: they are cheap, and they are the difference between a
crash and a blank panel if the markup or the grammar ever changes.

## What the tests changed

Writing the suite found real defects, each fixed in the source rather than asserted around:

- A `field_declaration` keeps its type inside a `variable_declaration`, so every field's type was the
  whole declaration text — silently dropping every field-typed reference.
- A `method_declaration` carries its return type in `returns`, not `type`, so every return type was
  empty.
- `using Alias = Something;` recorded the alias as a namespace.
- Array bounds were not stripped, so `new Foo[3]` never resolved to `Foo`.
- `x is T` patterns were never collected, so pattern-matching references were missing entirely.
- A type's own attributes and generic constraints sit outside its body and were never read.
- `System.Collections.IEnumerable` was classified from its qualified name, turning an implemented
  interface into a base class.
- The per-layer and per-edge counts beside the visibility checkboxes were never filled in.
- A dead binding on a later path segment named only the failing segment (`Row.Missing`) instead of
  the path that actually failed (`Row.Middle.Missing`).
