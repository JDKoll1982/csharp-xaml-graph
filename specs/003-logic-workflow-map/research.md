# Research: Logic Workflows

## D1. Where method-level call information comes from

**Decision**: the C# parser gains an opt-in second walk that records `(owner type, owner method, receiver text, called name, line, site kind)` into a new optional `CSharpFile.methodCalls`. It runs only when `parseCSharpFile` is given `collectMethodCalls`, and no existing field changes.

**Rationale**: `collectCalls` at [parser.ts](../../src/graph/csharp/parser.ts:350) records only generic or `typeof`-bearing member accesses, onto `TypeDecl.calls`, with no enclosing method. The workflow walk needs plain calls per method. The parser already walks every method body, so a second pass over the same tree costs one extra traversal and no second parse. Existing parser tests assert `TypeDecl.calls` exactly; leaving that field alone is what keeps them passing unmodified, and `mergeDeclarations` never sees the new field.

**Alternatives considered**
- *Reuse `TypeDecl.calls`*: it drops non-generic calls and has no method owner, so most sequences would be a single step.
- *Second full parse of every file on open*: 1,522 files re-parsed to learn call names, which is the full-analysis cost FR-029 forbids.
- *Change `CallSite` to carry an owner*: alters an existing asserted shape and risks moving graph output.

## D2. What is collected eagerly and what is read on demand

**Decision**: method call names and site kinds are collected in the normal parse. Guards, arms, switch cases, catch types and loop markers are read on demand, from only the files the selected sequence touches.

**Rationale**: the tree and the walk need only names and ownership; the drawing needs structure, and structure is only worth reading for one sequence at a time. This keeps a normal graph run paying almost nothing (FR-028) while a sequence open stays within one second (SC-006).

**Alternatives considered**
- *Everything up front*: inflates every parse for users who never open the view.
- *Everything on demand*: opening a sequence would re-parse the whole workspace to find entry points.

## D3. Entry-point evidence without touching the XAML parser

**Decision**: UI-event entry points come from the existing `XamlFile.handlerNames` and `className` ([parser.ts](../../src/graph/xaml/parser.ts:50)), and command entry points from bindings whose path ends in `Command`. Lifecycle and constructor entry points come from the C# declarations already parsed. The XAML parser is not changed.

**Rationale**: the evidence required by FR-005 is already extracted: `handlerNames` holds attribute values that name a code-behind member, `className` names that code-behind type, and `bindings` carries the expression for a bound command. Building on them costs one pass over data the analysis already has.

**Alternatives considered**
- *A second XAML scan in `src/workflow/`*: duplicates a parse and can drift from the first.
- *Extending `XamlFile` with event names and lines*: changes a type the existing tests assert, for data already present.

## D4. Where the workflow index lives

**Decision**: the index is built by `src/workflow/index.ts` and cached by `src/extension.ts` beside the graph model, invalidated by the same `ANALYSIS_KEYS` and the same profile watcher ([extension.ts](../../src/extension.ts:348)). It is not a field on `GraphModel`.

**Rationale**: `GraphModel` is the export format and the debug snapshot; adding a field to it would move what the analysis reports for a feature that must not (FR-027). Caching beside it keeps one invalidation rule for both views.

**Alternatives considered**
- *A field on `GraphModel`*: leaks into exports and the debug panel, and violates principle III's "same nodes, edges and findings".
- *No cache*: the tree would be rebuilt on every refresh.

## D5. A second panel class, not a mode of the first

**Decision**: `src/webview/workflowPanel.ts` is its own singleton with view type `csharpXamlGraphWorkflow` and title `Logic Workflows`, created the way [panel.ts](../../src/webview/panel.ts:88) creates the graph panel and scoped to `out` the same way. `renderHtml`'s nonce helper is shared; the page skeleton, stylesheet and client bundle are its own.

**Rationale**: `GraphPanel` is bound to `GraphModel` and a hard singleton; parameterising it would put the new view inside a 3,382-line client tuned for a type graph. Principle III's warning about a view that drifts applies most to that client.

**Alternatives considered**
- *A Sequences tab in the existing panel*: no shared state and a large blast radius on the view that already works.

## D6. Risk rules are their own catalogue in the convention rule's shape

**Decision**: `src/workflow/risks.ts` declares a `RiskRule` with `id`, `title`, `category`, `statement`, `sources`, `measure` — the `ConventionRule` shape ([catalog.ts](../../src/conventions/catalog.ts)) — plus a `location` supplied by the finding, not the rule. Rule ids are namespaced `workflow.*`, and the unenforced-conventions rule reports one of the three published convention ids as its subject rather than inventing a fourth.

**Rationale**: FR-024 asks both families to read as one; FR-025 pins the three identifiers. The convention rules carry no location field today — `ConventionViolation` supplies `file` and `line` — so a rule-owned location would be a second, divergent convention.

**Alternatives considered**
- *Add the seven rules to `CONVENTION_RULES`*: that catalogue is scanned from text at file granularity and rendered as convention violations; the workflow rules judge whole sequences and must not appear in the graph's Conventions tab.
- *Bolt on the three path-level checks inside `scan.ts`*: mixes step-level judgement into a file-level scan.

## D7. Canvas and layout

**Decision**: Cytoscape with the existing dagre layout in a top-down direction, one node per step, labelled edges for arms, and a repeat marker drawn on the step. The tree, the side panel and the filters are plain DOM in the new client, not canvas nodes.

**Rationale**: Cytoscape and dagre are already bundled and already used by the graph client, so this adds no dependency. A layered top-down direction is what makes a spine with forks legible.

**Alternatives considered**
- *Hand-drawn SVG*: more control over fork shapes, but it reimplements panning, zooming and selection that the existing dependency already provides.

## D8. The caps, and how truncation is worded

**Decision**: a sequence is drawn to at most 300 steps and at most 200 distinct files; a sub-path seen more than once is drawn once with its caller count; recursion stops at the third repeat of the same method on one path. Truncation is stated as "showing the first N steps" with the step that stopped the walk named.

**Rationale**: the profile validation set reaches 1,522 files and path expansion is combinatorial. 300 steps keeps a 60-step sequence well inside the cap while bounding a pathological walk; 200 files bounds the re-read. Both are named in the page so a reader is never shown a silent cut (FR-018).

**Alternatives considered**
- *No cap*: cannot be shipped against a 1,500-file repository.
- *A cap on paths rather than steps*: the reader cares about steps, and a step count is what can be stated honestly on screen.

## D9. Reading files on open

**Decision**: `src/workflow/index.ts` takes an injected `readSource(path)` and is editor-free; `extension.ts` supplies one backed by `vscode.workspace.fs.readFile` over the already-collected file list.

**Rationale**: the constitution requires the modules that decide what is drawn to run without the editor, which is also what lets the workflow tests use in-memory sources like the graph tests do.

**Alternatives considered**
- *Reading inside `src/workflow/`*: would import `vscode` and make the pass untestable headlessly.
