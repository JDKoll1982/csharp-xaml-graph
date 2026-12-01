# Data Model — Logic Workflows Visualization Modes

The feature does not add a new analysis. It reshapes two fields the walk already holds and adds view data computed from one `DrawnSequence`.

## Existing entities the views read

| Entity | Where it lives | What the views use from it |
| --- | --- | --- |
| `DrawnSequence` | `src/workflow/model.ts:248` | `id`, `entry`, `steps`, `forks`, `truncated`, `truncatedAt`, `riskSpots` |
| `DrawnStep` | `src/workflow/model.ts:168` | `id`, `label`, `type`, `method`, `file`, `line`, `boundary`, `unresolved`, `repeats`, `callerCount`, `riskIds`, `children` |
| `DrawnFork` | `src/workflow/model.ts:198` | `id`, `guard`, `file`, `line`, `arms`, `parentStepId` |
| `DrawnForkArm` | `src/workflow/model.ts:191` | `id`, `label`, `targetStepId` (nullable), `rejoins` |
| `RiskSpot` | `src/workflow/model.ts` | `ruleId`, `subject`, `stepId`, `file`, `line`, `detail` |

## Reshaped entities

### DrawnStep (existing, one field added)

| Field | Type | Rule |
| --- | --- | --- |
| `declaringType?` | `string` | Copied from `MethodCall.ownerType` at the moment the step is created. Absent when the call site supplied no owner. Never derived from `label`, `method` or `file`. For an `on` step it is the declaring type of the handler's method, or absent. |
| `calleeStepId?` | `string` | The first step the walk drew inside the callee's body, set right after that body is walked. Absent when the call resolved to nothing or its body drew no step. This is what the Sequence view points an arrow at, so no view infers a callee from walk adjacency. |

Validation: a step whose `declaringType` is absent is still valid; every view must render it and label the participant from `file` instead. No view may synthesise a type name.

State transitions: none. The field is set once and never rewritten, including when a previously drawn sub-path is merged and `callerCount` is incremented.

### DrawnFork (existing, one field added)

| Field | Type | Rule |
| --- | --- | --- |
| `kind` | `'if' \| 'switch' \| 'try'` | Copied from the parsed `Fork.kind`, or `'try'` when the walk already pushes a try through `visitFork`. |

Validation: `kind` is required, so every fork states what it is. A fork with `kind: 'try'` carries the arms the parser produced, including the synthesised final arm, unchanged.

## New view data

All of these are computed, never stored on the sequence, and never exported.

### FlowGroup

| Field | Type | Rule |
| --- | --- | --- |
| `id` | `string` | `group-<firstMemberId>` |
| `reason` | `'handler' \| 'repeat' \| 'ownership'` | Why the group is allowed to collapse |
| `label` | `string` | What the group is, in the reader's words |
| `stepIds` | `string[]` | Every member step, in walk order |
| `forkIds` | `string[]` | Every member fork, in walk order |
| `stepCount`, `fileCount`, `decisionCount`, `riskCount` | `number` | Counts over the members only |

Validation: a group needs at least one member. `reason: 'ownership'` requires at least four consecutive members that share `file` and `declaringType`, none of them the entry step, and no fork inside the run. `reason: 'handler'` requires the `on` step's `children`. `reason: 'repeat'` requires `repeats` or `callerCount`. Nothing else may become a group.

### TraceRow

| Field | Type | Rule |
| --- | --- | --- |
| `id` | `string` | `row-<recordId>`, so the row always names its source record |
| `recordId` | `string` | A `DrawnStep.id` or `DrawnFork.id` |
| `kind` | `'step' \| 'on' \| 'fork'` | Matches the record |
| `index` | `number` | 1-based walk position; a fork takes the position of the step it precedes and does not renumber later steps |
| `label` | `string` | The record's own label |
| `file`, `line` | `string`, `number` | Exact source location |
| `badges` | `('boundary' \| 'unresolved' \| 'repeat' \| 'risk' \| 'handler')[]` | Only the states the record actually carries |
| `depth` | `number` | 0 for the sequence body, 1 for handler children |
| `children` | `TraceRow[]` | Handler children, empty when the record is not an `on` step |

Validation: the concatenation of every row at depth 0, in order, reproduces `sequence.steps` exactly.

### PathNode

| Field | Type | Rule |
| --- | --- | --- |
| `id` | `string` | `path-<recordId>` |
| `kind` | `'decision' \| 'segment'` | A decision maps to one `DrawnFork`; a segment maps to a contiguous run of steps |
| `guard?` | `string` | The fork's guard, verbatim |
| `file`, `line` | `string`, `number` | Exact source location of the fork, or of the first step of a segment |
| `stepIds` | `string[]` | For a segment, every original step in order; for a decision, the step that opens it |
| `arms` | `PathArm[]` | For a decision, one entry per recorded arm and no more |

### PathArm

| Field | Type | Rule |
| --- | --- | --- |
| `id` | `string` | The record's `DrawnForkArm.id` |
| `label` | `string` | The recorded label, verbatim |
| `targetId` | `string \| null` | The recorded target step, or null when the arm produced no step |
| `rejoins` | `boolean` | Exactly the recorded flag |
| `terminal` | `boolean` | True only when the model ends the arm without a rejoin; never inferred |

Validation: a null `targetId` renders as an unknown connection. No arm may point at an invented step.

### Lane and LaneMessage

| Field | Type | Rule |
| --- | --- | --- |
| `Lane.id` | `string` | `lane-<declaringType>`, or `lane-file-<path>` for the fallback participant |
| `Lane.label` | `string` | The short name |
| `Lane.fullLabel` | `string` | The full type name, or the file path for a fallback lane |
| `Lane.verified` | `boolean` | True only when a real `declaringType` produced the lane |
| `Lane.stepIds` | `string[]` | Members in walk order |
| `LaneMessage.stepId` | `string` | The step the message belongs to |
| `LaneMessage.from`, `LaneMessage.to` | `string` | Lane ids; both present only when the step and its recorded callee both carry a lane |
| `LaneMessage.unresolved`, `LaneMessage.boundary` | `boolean` | Carried from the step |

Validation: an unresolved or boundary step never gains a `to` lane. Lane order follows first appearance in the walk.

### SequenceFragment

| Field | Type | Rule |
| --- | --- | --- |
| `id` | `string` | `fragment-<forkId>` or `fragment-repeat-<stepId>` |
| `kind` | `'if' \| 'switch' \| 'try' \| 'repeat'` | From `DrawnFork.kind`, or `repeat` for a step with `repeats` |
| `label` | `string` | The guard text, or the repeat wording |
| `stepIds` | `string[]` | The steps the fragment covers |

Validation: a loop is only ever a `repeat` fragment, never a decision. No fragment claims an extent the model does not record.

## ViewState

| Field | Type | Rule |
| --- | --- | --- |
| `mode` | `'flow' \| 'trace' \| 'decisions' \| 'sequence'` | Defaults to `flow`; survives a sequence change |
| `selectedId` | `string \| null` | One record id shared by every surface |
| `search` | `string` | Applied to every mode |
| `kinds` | `Set<StepKind>` | The existing kind filter |
| `collapsed` | `Set<string>` | Flow group ids |
| `expanded` | `Set<string>` | `on` step ids whose handler children are open |

Validation and transitions:

- A new sequence clears `selectedId`, `collapsed` and `expanded`. The mode, the search and the kind filter survive.
- Selecting an id that the current projection does not contain leaves `selectedId` set and reports it as hidden, rather than silently clearing it.
- Setting `mode` re-renders without changing `selectedId`, `search` or `kinds`.
