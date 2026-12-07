# Data Model: Logic Workflows

## Existing entities this feature reads but does not reshape

**Workspace model** *(existing)*: the `GraphModel` returned by `analyzeWorkspace`. Unchanged, field for field. The workflow pass reads only its file list and the XAML facts the analysis already holds, and writes nothing to it.

**Convention rule** *(existing)*: `ConventionRule { id, title, category, severity, statement, sources, measure }` in `src/conventions/catalog.ts`. Reused as the shape a risk rule copies; not extended and not written to.

## New entities

### MethodCall

One call made from a method body. The unit the walk follows.

| Field | Type | Rule |
| --- | --- | --- |
| `ownerType` | string | the fully qualified type text, normalized (`FR-006`) |
| `ownerMethod` | string | the method's name, or `ctor` for a constructor |
| `ownerLine` | number | 1-based line of the method declaration |
| `receiver` | string | the receiver expression as written; empty for a bare call |
| `name` | string | the called member's name |
| `line` | number | 1-based line of the call |
| `file` | string | workspace-relative path |
| `site` | `call` \| `create` \| `subscribe` \| `invoke` | `subscribe` is `+=` on an event (`FR-012`); `invoke` is a delegate invocation |

Validation: a `MethodCall` never carries a resolved target at collection time. Resolution happens in the walk, and an unresolvable call becomes `unresolved` rather than a guessed edge (`FR-015`).

### MethodKey

`{ type: string; method: string }`, the identity a call resolves to. A key resolves inside its own type first, then among types in scope by name. Two candidates with different types that both match leave the call unresolved rather than picking one (spec edge case).

### EntryPoint

A place the repository's own evidence proves the application calls.

| Field | Type | Rule |
| --- | --- | --- |
| `type` | string | declaring type |
| `method` | string | method or `ctor` |
| `file` | string | workspace-relative path |
| `line` | number | 1-based |
| `kind` | `Command` \| `UI event` \| `Lifecycle` \| `Background` | exactly one, spelled as the spec pins it (`FR-003`) |
| `evidence` | `xaml-handler` \| `xaml-command` \| `code-subscription` \| `lifecycle-override` \| `app-constructor` \| `hosted-service` | what proved it (`FR-005`) |
| `label` | string | the name shown in the tree, e.g. `SaveCommand` or `MainWindow.OnSave` |

Invariant: `evidence` and `kind` agree — `xaml-handler` and `code-subscription` yield `UI event`, `xaml-command` yields `Command`, `lifecycle-override` and `app-constructor` yield `Lifecycle`, `hosted-service` yields `Background`. One handler attached to several controls is one entry point, so the list is de-duplicated by sequence id.

### Sequence

`{ id, entry: EntryPoint, folder: string, startKind, stepCount }`. The tree lists these; the canvas draws one. `id` is stable across a refresh for the same entry point so a selection survives a refresh when the sequence still exists.

### WorkflowTree

`FolderGroup[]`, each `{ folder, total, kinds: KindGroup[] }`, each `KindGroup { kind, count, sequences: Sequence[] }`.

Validation: `total` equals the sum of its `kinds` counts; `count` equals its `sequences.length` (`FR-004`, SC-002). A folder with no entry point is absent, not empty (`FR-002`, US1 scenario 3). Kind groups are ordered `Command`, `UI event`, `Lifecycle`, `Background`.

### WorkflowIndex

The cached product of the normal analysis, built once beside the graph model.

| Field | Type | Rule |
| --- | --- | --- |
| `calls` | `Map<string, MethodCall[]>` | keyed by `type::method` |
| `methods` | `Map<string, MethodKey>` | every declared method, for resolution |
| `entryPoints` | `EntryPoint[]` | from XAML facts and C# declarations |
| `files` | `string[]` | the analysed file list, for the on-demand reader |
| `analysisAt` | number | when it was built, for the refresh prompt (`FR-031`) |

### SequenceDetail

What one file's parse adds when a sequence is opened: `MethodDetail[]`.

`MethodDetail { key: MethodKey; file; line; body: BodyNode[] }`.

**BodyNode** is one of:

- `Step { call: MethodCall }` — an ordinary call.
- `Fork { kind: 'if' | 'switch'; line; guard: string; arms: Arm[] }`.
- `Try { line; body: BodyNode[]; catches: Arm[]; finallyBody?: BodyNode[] }`.
- `Loop { line; kind: 'for' | 'foreach' | 'while' | 'do'; body: BodyNode[] }` — a repeat marker, never a fork (`FR-013`).
- `Subscribe { line; event: string; handler: string }` (`FR-012`).

**Arm** `{ label: string; nodes: BodyNode[]; rejoins: boolean }`. `label` is never empty (`SC-011`): the `if` condition, the `case` value or `default`, the exception type with its `when` filter, or the event name.

### DrawnStep / DrawnFork

The drawing's own shape, produced by the walk from `SequenceDetail`.

`DrawnStep { id; label; type; method; file; line; boundary: boolean; unresolved: boolean; repeats: boolean; callerCount: number; riskIds: string[] }`

`DrawnFork { id; guard; file; line; arms: { id; label; targetStepId | null; rejoins }[] }`

Rules from the requirements: `boundary` marks a call that leaves the workspace (`FR-014`); `unresolved` marks a call the walk could not resolve (`FR-015`); `callerCount` is greater than 1 only where a sub-path is drawn once (`FR-016`); `repeats` is set where recursion was cut (`FR-017`).

### DrawnSequence

`{ id; entry; steps: DrawnStep[]; forks: DrawnFork[]; truncated: boolean; truncatedAt?: string; riskSpots: RiskSpot[] }`.

`truncated` is true only when the walk stopped at a cap, and `truncatedAt` names the step that stopped it (`FR-018`).

### RiskRule

Copies `ConventionRule`'s shape, plus `subject` for the one rule that reports a published convention id.

| Field | Type | Rule |
| --- | --- | --- |
| `id` | string | `workflow.swallowed-catch`, `workflow.catch-all`, `workflow.fire-and-forget`, `workflow.async-void`, `workflow.uncovered-throw`, `workflow.placeholder`, `workflow.unenforced-convention` |
| `title` | string | a plain sentence |
| `category` | string | one of the existing convention categories; `project` for nullable, `data` for credentials, `mvvm` for thick code-behind |
| `statement` | string | what the rule measures |
| `sources` | `{ publisher, title, url, quote }[]` | at least one, like every catalogue rule |
| `measure` | string | the pattern it fires on |
| `subject` | string \| undefined | for `workflow.unenforced-convention`, one of `project.nullable-enabled`, `data.no-credentials`, `mvvm.thin-codebehind` (`FR-025`) |

Validation: exactly seven rules; ids unique; `subject` present only on the unenforced-conventions rule; no rule fires on a pattern present on most steps (`FR-026`).

### RiskSpot

`{ ruleId; subject?; stepId; file; line; detail }`. `detail` is one plain sentence naming what was found, not a code. One spot per (rule, step) — a step with two swallowed catches yields one spot naming both lines.

### Caps

`maxSteps = 300`, `maxFiles = 200`, `maxRepeatDepth = 3`. Named once in `src/workflow/walk.ts` and stated on screen in the wording the plan pins.

## Relationships

```text
WorkflowIndex 1 ── * EntryPoint
EntryPoint    1 ── 1 Sequence (summary)
Sequence      1 ── 1 DrawnSequence        (built on open)
DrawnSequence 1 ── * DrawnStep
DrawnSequence 1 ── * DrawnFork  ── * arm
DrawnStep     1 ── * RiskSpot   ── 1 RiskRule
MethodCall    * ── 1 MethodKey  (resolution, possibly unresolved)
SequenceDetail * ── 1 MethodKey (read on demand, per file)
```

## State transitions

The page's states are the ones the plan's States block names: `Browsing → Loading → Drawn | Truncated | Failed`, and any of those back to `Loading` on another selection. Because `DrawnSequence` carries `truncated` as a flag, `Truncated` is a presentation state over the same value, so a refresh that returns fewer steps lands in `Drawn` without a separate path.
