/**
 * Workflow analysis types.
 *
 * This file is the headless contract for the Logic Workflows view: it imports nothing from
 * `vscode`, exports only the shapes the workflow pass produces and consumes, and names the three
 * caps every walk obeys.
 */

import type { Exemption } from '../graph/profile';

/** How a sequence begins, spelled and capitalised exactly as the spec pins them (FR-003). */
export type StartKind = 'Command' | 'UI event' | 'Lifecycle' | 'Background';

/** What proved an entry point is called (FR-005). */
export type EntryEvidence =
  | 'xaml-handler'
  | 'xaml-command'
  | 'lifecycle-override'
  | 'app-constructor'
  | 'hosted-service'
  /** A handler attached by code, `Tick += OnTick`, rather than by markup. */
  | 'code-subscription';

/** The kind of call site a MethodCall records. */
export type MethodCallSite = 'call' | 'create' | 'subscribe' | 'invoke';

/**
 * One call made from a method body: the unit the walk follows. It never carries a resolved target
 * at collection time; resolution happens in the walk (FR-015).
 */
export interface MethodCall {
  /** The fully qualified type text, normalized. */
  ownerType: string;
  /** The method's name, or `ctor` for a constructor. */
  ownerMethod: string;
  /** 1-based line of the method declaration. */
  ownerLine: number;
  /** The receiver expression as written; empty for a bare call. */
  receiver: string;
  /** The called member's name. */
  name: string;
  /** 1-based line of the call. */
  line: number;
  /** Workspace-relative path. */
  file: string;
  site: MethodCallSite;
}

/** The identity a call resolves to. */
export interface MethodKey {
  type: string;
  method: string;
}

/** A place the repository's own evidence proves the application calls. */
export interface EntryPoint {
  /** Declaring type. */
  type: string;
  /** Method, or `ctor` for a constructor. */
  method: string;
  /** Workspace-relative path. */
  file: string;
  /** 1-based line. */
  line: number;
  kind: StartKind;
  evidence: EntryEvidence;
  /** The name shown in the tree. */
  label: string;
}

/** A sequence summary: the tree lists these; the canvas draws one. */
export interface Sequence {
  /** Stable across a refresh for the same entry point. */
  id: string;
  entry: EntryPoint;
  folder: string;
  startKind: StartKind;
  stepCount: number;
}

export interface KindGroup {
  kind: StartKind;
  count: number;
  sequences: Sequence[];
}

export interface FolderGroup {
  folder: string;
  total: number;
  kinds: KindGroup[];
}

/** Folder -> start kind -> sequence, with counts. */
export type WorkflowTree = FolderGroup[];

/** The cached product of the normal analysis, built once beside the graph model. */
export interface WorkflowIndex {
  /** Calls keyed by `type::method`. */
  calls: Map<string, MethodCall[]>;
  /** Every declared method, for resolution. */
  methods: Map<string, MethodKey>;
  /** Which files declare each type — a partial type's members are spread over several. */
  typeFiles: Map<string, string[]>;
  /**
   * The declared type of each field and property, keyed `type::member`, so a call on a field
   * receiver (`_service.Save()`) can be followed to the type that field holds.
   */
  memberTypes: Map<string, string>;
  entryPoints: EntryPoint[];
  /** The analysed file list, for the on-demand reader. */
  files: string[];
  /** When the index was built, for the refresh prompt. */
  analysisAt: number;
  /** Documented exceptions, so a risk spot the repository accepts carries its reason (FR-076). */
  exemptions?: Exemption[];
}

export interface MethodDetail {
  key: MethodKey;
  file: string;
  line: number;
  body: BodyNode[];
}

/** What one file's parse adds when a sequence is opened. */
export type SequenceDetail = MethodDetail[];

/** An ordinary call. */
export interface Step {
  call: MethodCall;
}

export type ForkKind = 'if' | 'switch';

/** A decision the walk draws as a labelled fork. */
export interface Fork {
  kind: ForkKind;
  line: number;
  /** The condition, case value or default that chooses the arms. */
  guard: string;
  arms: Arm[];
}

export interface Try {
  line: number;
  body: BodyNode[];
  catches: Arm[];
  finallyBody?: BodyNode[];
}

export type LoopKind = 'for' | 'foreach' | 'while' | 'do';

/** A repeat marker, never a fork (FR-013). */
export interface Loop {
  line: number;
  kind: LoopKind;
  body: BodyNode[];
}

/** An event subscription, drawn as an `on` step (FR-012). */
export interface Subscribe {
  line: number;
  event: string;
  handler: string;
}

export type BodyNode = Step | Fork | Try | Loop | Subscribe;

/** One branch of a decision point. `label` is never empty (SC-011). */
export interface Arm {
  label: string;
  nodes: BodyNode[];
  rejoins: boolean;
}

export type DrawnStepType = 'step' | 'on';

/** A step on the drawing, produced by the walk from SequenceDetail. */
export interface DrawnStep {
  id: string;
  label: string;
  type: DrawnStepType;
  method: string;
  /** The declaring type the call site named, absent when it named none (FR-018). */
  declaringType?: string;
  /** The first step the walk drew inside the callee's body, absent when nothing was drawn (FR-019). */
  calleeStepId?: string;
  file: string;
  line: number;
  /** A call that leaves the workspace (FR-014). */
  boundary: boolean;
  /** A call the walk could not resolve (FR-015). */
  unresolved: boolean;
  /** Recursion was cut here (FR-017). */
  repeats: boolean;
  /** Greater than 1 only where a sub-path is drawn once (FR-016). */
  callerCount: number;
  riskIds: string[];
  /**
   * For an `on` step whose handler is workspace code: the handler's steps, drawn only when the
   * reader expands this step (FR-012).
   */
  children?: DrawnStep[];
}

export interface DrawnForkArm {
  id: string;
  label: string;
  targetStepId: string | null;
  rejoins: boolean;
  /**
   * The steps only this arm reaches, recorded while it walks (FR-019). Folding hides exactly these,
   * so a step another arm also reaches is never hidden (FR-023).
   */
  stepIds: readonly string[];
}

/** What a recorded fork is: the two decisions the walk draws, plus the try it pushes through the same shape (FR-020). */
export type DrawnForkKind = 'if' | 'switch' | 'try';

export interface DrawnFork {
  id: string;
  /** Copied from the parsed fork, so a view never has to infer it (FR-020). */
  kind: DrawnForkKind;
  guard: string;
  file: string;
  line: number;
  arms: DrawnForkArm[];
  /** Set when the fork lives inside an `on` step's handler, so it is drawn only when expanded. */
  parentStepId?: string;
}

export type RiskRuleId =
  | 'workflow.swallowed-catch'
  | 'workflow.catch-all'
  | 'workflow.fire-and-forget'
  | 'workflow.async-void'
  | 'workflow.uncovered-throw'
  | 'workflow.placeholder'
  | 'workflow.unenforced-convention';

/** One of the seven risk checks, shaped like the existing convention rules. */
export interface RiskRule {
  id: RiskRuleId;
  /** A plain sentence. */
  title: string;
  /** An existing convention category; `project`, `data` or `mvvm` for unenforced conventions. */
  category: string;
  /** How much a finding matters, as the convention catalogue states it. */
  severity: 'high' | 'medium' | 'low';
  /** What the rule measures. */
  statement: string;
  sources: { publisher: string; title: string; url: string; quote: string }[];
  /** The pattern it fires on. */
  measure: string;
  /** The construct a finding points at, e.g. `the catch clause`. */
  location: string;
  /** For `workflow.unenforced-convention`, the published convention id (FR-025). */
  subject?: string;
}

/** A step flagged by one of the risk rules. */
export interface RiskSpot {
  ruleId: RiskRuleId;
  subject?: string;
  /** The drawn step that owns the finding, absent when no drawn method contains its line (FR-070). */
  stepId?: string;
  file: string;
  line: number;
  /** One plain sentence naming what was found. */
  detail: string;
  /** True when a documented exception covers this spot; it stays in the list with its reason. */
  suppressed?: boolean;
  /** The reason the repository recorded, copied onto the spot so the report carries it. */
  suppressionReason?: string;
}

export interface DrawnSequence {
  id: string;
  entry: EntryPoint;
  steps: DrawnStep[];
  forks: DrawnFork[];
  truncated: boolean;
  /** The step that stopped the walk (FR-018). */
  truncatedAt?: string;
  riskSpots: RiskSpot[];
}

/* ---------------------------------------------------------------- view data */

/*
 * What the four reading modes show. Every type below is a computed projection of one
 * `DrawnSequence`: nothing here is stored on the sequence, and nothing here is exported with it, so
 * the sequence, the risk rules and the export payload keep exactly the shape they had (FR-027,
 * FR-028).
 */

/** The four ways to read one sequence, in selector order (FR-001). */
export type ViewMode = 'flow' | 'trace' | 'decisions' | 'sequence';

/** Why a Flow card is allowed to stand for its members (FR-003). */
export type FlowGroupReason = 'handler' | 'repeat' | 'ownership';

/** One collapsed card in the Flow view: the members it stands for and their counts (FR-004). */
export interface FlowGroup {
  /** `group-<firstMemberId>`, so the card names the record it starts at (FR-021). */
  id: string;
  reason: FlowGroupReason;
  /** What the group is, in the reader's words. */
  label: string;
  /** Every member step, in walk order (FR-021). */
  stepIds: string[];
  /** Every member fork, in walk order (FR-021). */
  forkIds: string[];
  stepCount: number;
  fileCount: number;
  decisionCount: number;
  riskCount: number;
}

/** A state a trace row may carry, limited to the flags the record actually has (FR-006, FR-009). */
export type TraceBadge = 'boundary' | 'unresolved' | 'repeat' | 'risk' | 'handler';

/** One numbered row of the Trace outline, naming the record it reproduces (FR-009, FR-010). */
export interface TraceRow {
  /** `row-<recordId>`, so the row always names its source record. */
  id: string;
  /** A `DrawnStep.id` or `DrawnFork.id`. */
  recordId: string;
  kind: 'step' | 'on' | 'fork';
  /** 1-based walk position; a fork takes the position of the step it precedes. */
  index: number;
  label: string;
  file: string;
  line: number;
  badges: TraceBadge[];
  /** 0 for the sequence body, 1 for handler children. */
  depth: number;
  /** Handler children, empty when the record is not an `on` step. */
  children: TraceRow[];
}

/** One arm of a decision as the Decisions view draws it, stating only recorded facts (FR-016). */
export interface PathArm {
  /** The record's `DrawnForkArm.id`. */
  id: string;
  label: string;
  /** The recorded target step, or null when the arm produced no step. */
  targetId: string | null;
  rejoins: boolean;
  /** True only when the model ends the arm without a rejoin; never inferred. */
  terminal: boolean;
}

/** A decision or a linear segment in the branch-first Decisions view (FR-014, FR-015). */
export interface PathNode {
  /** `path-<recordId>`. */
  id: string;
  /** A decision maps to one `DrawnFork`; a segment maps to a contiguous run of steps. */
  kind: 'decision' | 'segment';
  guard?: string;
  file: string;
  line: number;
  /** For a segment, every original step in order; for a decision, the step that opens it (FR-021). */
  stepIds: string[];
  /** For a decision, one entry per recorded arm and no more. */
  arms: PathArm[];
}

/** One participant of the Sequence view: a verified declaring type, or the file fallback (FR-018). */
export interface Lane {
  /** `lane-<declaringType>`, or `lane-file-<path>` for the fallback participant. */
  id: string;
  /** The short name the lane header shows. */
  label: string;
  /** The full type name, or the file path for a fallback lane. */
  fullLabel: string;
  /** True only when a real `declaringType` produced the lane. */
  verified: boolean;
  /** Members in walk order (FR-021). */
  stepIds: string[];
}

/** What the Sequence reading mode groups lanes by (FR-009). */
export type LaneBasis = 'declaring-type' | 'file' | 'layer';

/** How to project lanes. Absent, the projection reads exactly as it did before (FR-009). */
export interface LaneOptions {
  /** Defaults to `declaring-type`. */
  basis?: LaneBasis;
  /**
   * Declaring type to architectural layer, supplied by the host for the layer basis. The headless
   * layer cannot classify a type itself, so the map arrives as data.
   */
  layerOf?: ReadonlyMap<string, string>;
}

/** One call drawn between two lanes, with a destination only when both ends are known (FR-019). */
export interface LaneMessage {
  stepId: string;
  /** The lane the step sits in. */
  from: string;
  /** The lane its resolved target sits in, absent when either end is unknown. */
  to?: string;
  unresolved: boolean;
  boundary: boolean;
}

/** A labelled fragment a Sequence view may draw: a branch, an exception path, or a repeat (FR-020). */
export interface SequenceFragment {
  /** `fragment-<forkId>` or `fragment-repeat-<stepId>`. */
  id: string;
  kind: 'if' | 'switch' | 'try' | 'repeat';
  /** The guard text, or the repeat wording. */
  label: string;
  /** The steps the fragment covers (FR-021). */
  stepIds: string[];
}

/** The caps every walk obeys, stated on screen in the wording the plan pins. */
export const maxSteps = 300;
export const maxFiles = 200;
export const maxRepeatDepth = 3;
