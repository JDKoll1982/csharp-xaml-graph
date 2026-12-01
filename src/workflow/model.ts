/**
 * Workflow analysis types.
 *
 * This file is the headless contract for the Logic Workflows view: it imports nothing from
 * `vscode`, exports only the shapes the workflow pass produces and consumes, and names the three
 * caps every walk obeys.
 */

/** How a sequence begins, spelled and capitalised exactly as the spec pins them (FR-003). */
export type StartKind = 'Command' | 'UI event' | 'Lifecycle' | 'Background';

/** What proved an entry point is called (FR-005). */
export type EntryEvidence =
  | 'xaml-handler'
  | 'xaml-command'
  | 'lifecycle-override'
  | 'app-constructor'
  | 'hosted-service';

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
  /** Which file declares each type, so the walk can read the file a resolved call lives in. */
  typeFiles: Map<string, string>;
  entryPoints: EntryPoint[];
  /** The analysed file list, for the on-demand reader. */
  files: string[];
  /** When the index was built, for the refresh prompt. */
  analysisAt: number;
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
}

export interface DrawnFork {
  id: string;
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
  stepId: string;
  file: string;
  line: number;
  /** One plain sentence naming what was found. */
  detail: string;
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

/** The caps every walk obeys, stated on screen in the wording the plan pins. */
export const maxSteps = 300;
export const maxFiles = 200;
export const maxRepeatDepth = 3;
