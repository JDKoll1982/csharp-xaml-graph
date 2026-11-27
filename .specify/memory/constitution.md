<!--
Sync Impact Report
==================
Version change: (unratified scaffold) → 1.0.0
Bump rationale: MAJOR. The file held only the untouched template with every placeholder
unreplaced, so no ratified constitution existed to remain compatible with. This is the initial
adoption of the project's governing document.

Modified principles
- Template slot 1 → I. The Analysed Repository Is Read, Never Written (NON-NEGOTIABLE)
- Template slot 2 → II. Evidence Over Inference
- Template slot 3 → III. Behaviour-Preserving Defaults
- Template slot 4 → IV. Verification Gates Before "Done"
- Template slot 5 → V. Self-Contained and Local
- (new sixth principle) → VI. Plain Language, and Documentation in the Same Change

Added sections
- Core Principles (populated from placeholders)
- Additional Constraints
- Development Workflow & Quality Gates
- Governance (populated from placeholder)

Removed sections
- None. Every template section is retained and populated.

Superseded source material
- The plan documents under specs/ inherited a seven-principle Constitution Check from the host
  application repository this extension was moved out of. Four of those principles apply here and
  are carried forward in substance: Read-Only Analysis (now I), Evidence-Based Verification Gates
  (now IV), Readable End-User-Facing Delivery (now VI), and the security and local-integration
  rules (now V). Two do not describe this repository and are not carried forward, because the
  extension ships no XAML of its own and performs no database work: "Stored-Procedure-First" and
  "WinUI 3 Platform Conformance". "MCP-First, Grounded Decisions" is generalised into principle II
  and the Additional Constraints rule that external editor facts are cited to a file and line.

Deferred items
- TODO(RATIFICATION_DATE): ratification is recorded as 2026-11-27, the date of this first adoption.
  If the project was governed by an earlier document outside this repository, amend this date and
  bump the version accordingly.

Follow-up
- Plans written before this adoption cite principle names from the host repository. New and amended
  plans MUST cite the principles below by their current names and numbers.
-->

# C#/XAML Dependency Graph Constitution

## Core Principles

### I. The Analysed Repository Is Read, Never Written (NON-NEGOTIABLE)

The extension exists to describe code someone else owns, so analysis of a workspace folder is a
read-only act. No analysed file, project file or working tree may be created, changed or deleted by
a graph, an inspection, a compatibility verdict or a validation run.

Writes are permitted only where a person asked for exactly that write:

- **Profiles.** A repository profile is written only into the workspace folder the person opened,
  and only by the commands whose purpose is to create or merge one.
- **Exports.** A graph export is written only to the path the person chooses in the save dialog.
- **Requests.** `update_prompts/<repository>/request.md` is written only into the extension's own
  repository, only after the person answered yes to the offer, and one folder per repository so a
  repeated answer leaves one current request rather than a stack.
- **Validation artifacts.** An expected record, a result, an attempts record and a request file are
  written only outside the checkout under validation.

Three rules follow and are not negotiable. An expected-answer record is produced **before** the first
measured run and is never edited after one. A mismatch is fixed by re-reading the checkout's code,
never by copying a run into the record and never by correcting the checkout to match a run. A verdict
of "cannot analyse this repository" names the structures it found and creates nothing before the
question is answered.

Rationale: a tool that can silently modify what it measures cannot be trusted about what it measured.

### II. Evidence Over Inference

Every edge the graph draws names the mechanism that produced it and the exact `file:line` of its
evidence. Every finding cites the edges that prove it, and a finding whose evidence cannot be carried
into the current view is left out rather than exported unprovable.

Where the analysis cannot prove a link it MUST leave the link unresolved and say so. The deliberate
non-links are part of the contract, not an accident: a `DataTemplate` binding addresses a row rather
than a page, a root matching an `x:Name` addresses a control, and classic `{Binding}` resolves against
a run-time `DataContext` this extension does not model. Confidence is stated in words ("read straight
from the source", "inferred from a reference", "a weak hint — worth checking") rather than implied.

A documented limit is reported as a limit. A zero dead-binding count on a WPF or MAUI repository means
the check does not apply, not that the repository is clean, and the documentation MUST say so.

Rationale: a smaller graph that can be defended is worth more than a larger one that has to be
believed. A guess presented as a fact costs a reader a wrong refactor.

### III. Behaviour-Preserving Defaults

Configuration is an override, never a precondition. A workspace with no profile is analysed by the
built-in conventions and MUST produce the graph the recorded baseline describes: the same nodes, the
same edges, the same findings. Any change to those figures is a deliberate, proven change or a defect.

The following rules hold for every mechanism that lets a repository change its own reading:

- The built-in value remains the fallback, so a half-configured repository is still a working one.
- An absent setting keeps the built-in behaviour; a present list **replaces** the built-in list rather
  than extending it, and the precedence between a repository profile and an explicit editor setting is
  written down and ordered.
- Rule order is data and is evaluated as written, first match deciding, so precedence is something a
  reader can see.
- A change to what the analysis produces is proven against the recorded baseline in the same change
  that makes it, and the reason for any moved number is stated rather than absorbed.

Rationale: the graph is used to judge unfamiliar code. A tool whose reading of a repository drifts
without notice teaches its user to distrust it.

### IV. Verification Gates Before "Done"

A change is complete only when the project's own gates pass, not when the author believes it does:

| Gate | Command | What a pass means |
| --- | --- | --- |
| Types | `npm run typecheck` | `tsc --noEmit` for source and `tsconfig.test.json` for tests, both silent |
| Tests | `npm test` | the Vitest suite under jsdom passes, using the real grammar and the real graph library |
| Coverage guard | `npm run coverage` | every threshold in `vitest.config.mts` still holds |
| Self-test | `npm run selftest` | the known-broken-loudly facts still hold on this repository |
| Validation | `npm run validate` | a checkout's result compares to its expected record, item by item |

Additional rules:

- The self-test exists so a regression fails out loud. A self-test expectation is updated only when
  the fact it asserts genuinely changed, with the reason stated.
- A coverage threshold reflects where the suite stands today, not where it once stood. Lowering one
  is allowed, is done in the open, and carries the reason beside it in the configuration file.
- Determinism is measured, not claimed: a repeated run over the same checkout compares `IDENTICAL`,
  and a recorded result carries no timestamp, duration or absolute path so two files remain comparable.
- A failed gate is reported with its output. "It should work" is not a verification result, and a
  command that was never run was never verified.
- Excluding a file from coverage requires the reason to be written in the configuration, as the
  command entry points already are.

### V. Self-Contained and Local

The extension reads C# and XAML and nothing else, and it needs nothing outside its own folder to do
it: no `.csproj` in the analysed workspace, no `dotnet` runtime, and no reference to that workspace's
build. C# arrives through a real grammar compiled to WebAssembly; XAML is streamed as XML text.

- **Nothing leaves the machine.** The extension calls no inference endpoint. Chat hand-offs place a
  prepared prompt in the editor's input box and never send it; where the editor offers no such
  surface, the prompt goes to the clipboard with an instruction.
- **Dependencies stay minimal and justified.** The analysis ships the grammar and its loader and no
  other runtime dependency. Reading or checking a profile MUST NOT require a new committed dependency.
- **The editor floor is real.** `engines.vscode` MUST NOT sit below the `@types/vscode` version the
  code compiles against, and an upgrade is proven by the analysis numbers rather than by a version
  number.
- **Nothing sensitive is portable.** No secret, credential or machine-specific path appears in a
  profile, a record, a result, a verdict, a request or any other committed artifact. A prompt carries
  type and namespace names only; a verdict and a request carry counts and repository-relative paths.

### VI. Plain Language, and Documentation in the Same Change

The extension speaks to a developer who wants to know about their code, not about this extension's
internals. Every message is a plain sentence in the reader's terms: a verdict names the structures it
cannot handle rather than a code, a broken profile names the key's path inside the file
(`layers.rules[2].kinds`) and says what was expected, and a warning never removes the graph.

Documentation is part of the change, not a later task. When behaviour or a contract changes, the
README, the panel tab's command table and the spec artifacts that state the contract are updated in
the same change. A limit discovered while building is written down as a limit, in the place a reader
will meet it.

A tooltip, a legend, an empty state and a status line are product surface: they are held to the same
standard of plain statement as an error message.

## Additional Constraints

**Technology stack.** A VS Code extension written in TypeScript under `"strict": true`, bundled by
esbuild into `out/`, tested with Vitest under jsdom. C# is parsed with `tree-sitter-c-sharp` through
`web-tree-sitter`; XAML with `htmlparser2` in XML mode so every fact carries its real line; the graph
is drawn with Cytoscape.js and laid out with dagre. No framework may be adopted that would make the
extension need a build of the code it analyses.

**Repository layout.** Source lives in `src/` with the extension host wiring and the panel in
`src/webview` and `src/menu`, the analysis in `src/graph`, and the headless entry points
`src/selftest.ts` and `src/validate.ts` beside them. Tests mirror `src/` under `test/`, with the editor
API replaced by a stateful double in `test/support/vscode.ts`.

**The editor boundary.** Modules that decide the graph — classification, findings, profile, contract,
compatibility, validation — MUST remain runnable without the editor: they import nothing from
`vscode`. Reading files, walking folders and talking to the editor belong to the host side
(`src/extension.ts`, `src/structure.ts`, `src/debug/collect.ts`, `src/symbols/resolve.ts`). This is
what lets the same analysis serve the graph, the self-test and the headless validator.

**Repository profiles.** A profile is plain JSON, named `csharp-xaml-graph.profile.json`, placed at
the workspace folder root, committed with the code and reviewed like code. Every section and key is
optional; an unreadable section is skipped and named while the rest still applies; an unrecognised key
is reported and ignored; a file selection matching nothing says so rather than drawing an empty canvas.
The profile's accepted keys are authored once, so the parser and the prompt that describes it cannot
drift apart.

**External editor facts are cited.** A claim about the VS Code surface, a command id or an API
behaviour rests on a file and line in a cited source, recorded in the feature's `research.md`. Where
the default documentation source does not cover the surface, the deviation is stated rather than
worked around silently.

**Pinned strings.** Contract-bearing names are spelled exactly wherever they appear, with the same
case and separators: the folder `update_prompts/`, the placeholder `{requestingRepo}`, and the literal
`/speckit-companion-specify`.

## Development Workflow & Quality Gates

**Spec-first delivery.** A change of any substance moves through specify → plan → tasks → implement,
and the artifacts live under `specs/NNN-short-name/`: `spec.md` (what and why, with prioritized user
stories and measurable success criteria), `research.md` (verified facts and the decisions they force),
`plan.md` (design, call paths, and the Constitution Check), `tasks.md` (dependency-ordered work), plus
`data-model.md`, `validation.md` and a recorded baseline where the change needs them. Code follows the
artifacts; an artifact is amended rather than quietly contradicted.

**Baseline before change.** Where a change can move what the analysis reports, the pre-change node,
edge and finding counts are recorded before the first edit and compared afterwards. An unplanned move
in those numbers stops the change.

**Gate order.** The smallest gate that covers the change runs first and the full set runs before the
change is called complete. A documentation-only change needs no gate unless the documentation is
itself tested.

**Constitution Check.** Every plan carries a table of these principles with a verdict and a cited
basis. A FAIL requires a justified deviation recorded in the plan's Complexity Tracking section; an
unjustified deviation blocks implementation. The check is re-run when the design changes, not only
when the plan is first written.

**Review.** A reviewer verifies three things before approving: that the gates were actually run and
their output reported, that no analysed repository gained a write it did not ask for, and that the
documentation which states the contract moved with the code.

## Governance

This constitution supersedes conflicting practices, conventions and prior instructions for this
repository. Where a plan, a task list or a habit disagrees with it, this document decides.

**Amendment procedure.**

1. Propose the amendment in plain terms: which principle or section changes, why, and what it costs
   a reader or a maintainer if left unchanged.
2. Classify the change and set the version accordingly (below).
3. Apply it to this file, replacing placeholders with concrete text and leaving no unexplained
   bracketed token.
4. Record a Sync Impact Report at the top of this file: version change, principles modified, renamed,
   added or removed, and any deferred item.
5. Re-run the Constitution Check for any plan still in progress, and amend the artifacts that cite a
   changed principle by name.

**Versioning policy.** Semantic versioning governs this document.

- **MAJOR** — a principle is removed or redefined in a way that makes earlier compliance
  non-compliance.
- **MINOR** — a principle or section is added, or guidance is materially expanded.
- **PATCH** — clarification, wording, or a typo fix with no change of meaning.

**Compliance review.** Compliance is reviewed at plan time and again at review time. A principle
marked NON-NEGOTIABLE admits no deviation; the others admit a deviation only when the plan states what
it buys and why the simpler compliant option was rejected. Complexity that no principle requires is
debt and MUST be justified or removed.

**Runtime guidance.** The developer-facing guidance for this repository is its `README.md`, which
documents what is extracted, how the graph is read, the profile format, every command and setting, and
the limits that are deliberate. The archived contract for a given change lives with that change's spec
artifacts.

**Version**: 1.0.0 | **Ratified**: 2026-11-27 | **Last Amended**: 2026-11-27
