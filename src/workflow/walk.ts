import { callKey, isFrameworkStep, namesLibraryType } from './calls';
import { parseFileDetail } from './detail';
import {
  maxFiles,
  maxRepeatDepth,
  maxSteps,
  type Arm,
  type BodyNode,
  type DrawnFork,
  type DrawnForkArm,
  type DrawnForkKind,
  type DrawnSequence,
  type DrawnStep,
  type EntryPoint,
  type MethodDetail,
  type MethodKey,
  type Step,
  type WorkflowIndex,
} from './model';

/** What one walk has drawn so far. Everything lives here, so two walks never share state. */
interface Walk {
  index: WorkflowIndex;
  entry: EntryPoint;
  id: string;
  read: (path: string) => Promise<string>;
  details: Map<string, MethodDetail>;
  parsedFiles: Set<string>;
  /** Methods already drawn in this sequence, keyed by `type::method`, mapped to their first step. */
  drawn: Map<string, string>;
  /** The methods on the current path, so recursion is cut rather than expanded. */
  path: MethodKey[];
  steps: DrawnStep[];
  forks: DrawnFork[];
  truncated: boolean;
  truncatedAt?: string;
  stop: boolean;
}

function link(call: Step['call'], index: WorkflowIndex, byName: Map<string, MethodKey[]>) {
  const candidates = byName.get(call.name) ?? [];
  const sameType = candidates.filter((key) => key.type === call.ownerType);
  if (sameType.length === 1) {
    return { target: sameType[0], ambiguous: false };
  }
  // A receiver naming a base class library type is not our method: `File.Exists` is the library's
  // even when a workspace method shares the name (FR-072).
  if (namesLibraryType(call.receiver)) {
    return { target: null, ambiguous: false };
  }
  // A unique name is not proof by itself. `map.Remove(key)` on a local does not reach the one
  // workspace method called `Remove`, wherever that method lives. The receiver's declared type is the
  // evidence: `_service.Save()` follows `Save` on the type `_service` is declared as, and nothing else.
  const receiver = call.receiver.trim().replace(/^this\./, '');
  const declaredType = receiver === 'this'
    ? call.ownerType
    : receiver !== '' && !receiver.includes('.')
      ? index.memberTypes.get(callKey(call.ownerType, receiver))
      : undefined;
  if (declaredType) {
    const typed = candidates.filter((key) =>
      key.type === declaredType || key.type.split('.').pop() === declaredType);
    return typed.length === 1
      ? { target: typed[0], ambiguous: false }
      : { target: null, ambiguous: typed.length > 1 };
  }

  // A receiver written as a type — `ViewModel.Save()`, `SomeType.Build()` — is evidence enough to
  // follow a unique candidate. A value receiver whose type is unknown, like a local, is not.
  const lastSegment = receiver.split('.').pop() ?? '';
  const typeLike = lastSegment !== '' && /^[A-Z]/.test(lastSegment);
  const namesCandidate = candidates.length === 1
    && (lastSegment === candidates[0].type.split('.').pop() || lastSegment === candidates[0].type);
  if (candidates.length === 1 && (receiver === '' || typeLike || namesCandidate)) {
    return { target: candidates[0], ambiguous: false };
  }
  // Two types declare this name: the walk never picks one of them.
  return { target: null, ambiguous: candidates.length > 1 };
}

function depthOf(walk: Walk, key: MethodKey): number {
  return walk.path.filter((frame) => frame.type === key.type && frame.method === key.method).length;
}

/** Marks the first step an arm produced, so the panel can select the fork's arm. */
function firstStepBetween(walk: Walk, from: number): string | null {
  for (let index = from; index < walk.steps.length; index += 1) {
    return walk.steps[index].id;
  }
  return null;
}

async function readDetail(walk: Walk, key: MethodKey): Promise<MethodDetail | undefined> {
  const known = walk.details.get(callKey(key.type, key.method));
  if (known) {
    return known;
  }

  const files = walk.index.typeFiles.get(key.type);
  if (!files || files.length === 0) {
    return undefined;
  }
  for (const candidate of files) {
    if (walk.details.has(callKey(key.type, key.method))) {
      return walk.details.get(callKey(key.type, key.method));
    }
    // A partial type spreads its members over several files; every one has to be read before the
    // method can be called missing. Each file is parsed at most once per walk.
    if (walk.parsedFiles.has(candidate)) {
      continue;
    }
    if (walk.parsedFiles.size >= maxFiles) {
      walk.truncated = true;
      walk.truncatedAt = walk.truncatedAt ?? `${key.type}.${key.method}`;
      return undefined;
    }

    walk.parsedFiles.add(candidate);
    let source: string;
    try {
      source = await walk.read(candidate);
    } catch {
      continue;
    }

    const detail = parseFileDetail(candidate, source);
    for (const method of detail) {
      walk.details.set(callKey(method.key.type, method.key.method), method);
    }
  }
  return walk.details.get(callKey(key.type, key.method));
}

async function visitSequence(
  walk: Walk,
  key: MethodKey,
  nodes: BodyNode[],
  byName: Map<string, MethodKey[]>,
): Promise<void> {
  walk.path.push(key);
  try {
    await visitNodes(walk, nodes, byName);
  } finally {
    walk.path.pop();
  }
}

/**
 * Draws a subscription handler's own steps apart from the spine, so the page can show them only when
 * the reader expands the `on` step (FR-012). The nested walk keeps its own `drawn` map and its ids are
 * namespaced by the `on` step, so a handler can neither mark a spine method as drawn nor collide with
 * one on the canvas.
 */
async function drawHandler(
  walk: Walk,
  key: MethodKey,
  nodes: BodyNode[],
  byName: Map<string, MethodKey[]>,
  parentStepId: string,
): Promise<DrawnStep[]> {
  const nested: Walk = {
    ...walk,
    steps: [],
    forks: [],
    drawn: new Map(walk.drawn),
    path: [...walk.path, key],
    stop: false,
  };
  await visitNodes(nested, nodes, byName);

  const renamed = new Map<string, string>();
  for (const step of nested.steps) {
    renamed.set(step.id, `${parentStepId}-${step.id}`);
  }
  for (const step of nested.steps) {
    step.id = renamed.get(step.id) as string;
  }

  for (const fork of nested.forks) {
    walk.forks.push({
      ...fork,
      id: `${parentStepId}-${fork.id}`,
      parentStepId,
      arms: fork.arms.map((arm) => ({
        ...arm,
        id: `${parentStepId}-${arm.id}`,
        targetStepId: arm.targetStepId ? renamed.get(arm.targetStepId) ?? null : null,
      })),
    });
  }
  if (nested.truncated) {
    walk.truncated = true;
    walk.truncatedAt = walk.truncatedAt ?? nested.truncatedAt;
  }
  return nested.steps;
}

async function visitStep(
  walk: Walk,
  node: Step,
  byName: Map<string, MethodKey[]>,
): Promise<void> {
  if (walk.stop) {
    return;
  }
  if (walk.steps.length >= maxSteps) {
    walk.truncated = true;
    walk.truncatedAt = walk.truncatedAt ?? node.call.name;
    walk.stop = true;
    return;
  }

  const { target, ambiguous } = link(node.call, walk.index, byName);
  // A framework member or type with no workspace target is not a step of this workflow.
  if (!target && !ambiguous && isFrameworkStep(node.call)) {
    return;
  }
  const targetKey = target ? callKey(target.type, target.method) : '';
  const depth = target ? depthOf(walk, target) : 0;

  // A method already on this path is recursion: draw the repeat and stop, never expand forever.
  if (target && depth >= maxRepeatDepth) {
    walk.steps.push({
      id: `step-${walk.steps.length}`,
      label: node.call.name,
      type: 'step',
      method: node.call.name,
      declaringType: node.call.ownerType,
      file: node.call.file,
      line: node.call.line,
      boundary: false,
      unresolved: false,
      repeats: true,
      callerCount: 1,
      riskIds: [],
    });
    return;
  }

  // A sub-path drawn earlier in this sequence is drawn once, carrying how many callers reach it.
  if (target && depth === 0 && walk.drawn.has(targetKey)) {
    const first = walk.steps.find((candidate) => candidate.id === walk.drawn.get(targetKey));
    if (first) {
      first.callerCount += 1;
    }
    return;
  }

  const step: DrawnStep = {
    id: `step-${walk.steps.length}`,
    label: node.call.name,
    type: 'step',
    method: node.call.name,
    declaringType: node.call.ownerType,
    file: node.call.file,
    line: node.call.line,
    boundary: !target && !ambiguous,
    unresolved: ambiguous,
    repeats: false,
    callerCount: 1,
    riskIds: [],
  };
  walk.steps.push(step);

  if (!target) {
    return;
  }

  const detail = await readDetail(walk, target);
  if (!detail) {
    // The type resolved, but its file could not be read: an honest dead end, not a guessed edge.
    return;
  }

  if (depth === 0) {
    walk.drawn.set(targetKey, step.id);
  }
  const from = walk.steps.length;
  await visitSequence(walk, target, detail.body, byName);
  // The callee the call actually reached, so a view never has to guess it from walk adjacency.
  step.calleeStepId = firstStepBetween(walk, from) ?? undefined;
}

function drawnArm(walk: Walk, arm: Arm, guardLine: number, file: string, index: number): DrawnForkArm {
  return {
    id: `arm-${walk.forks.length}-${index}`,
    label: arm.label || `line ${guardLine}`,
    targetStepId: null,
    rejoins: arm.rejoins,
    stepIds: [],
  };
}

async function visitFork(
  walk: Walk,
  kind: DrawnForkKind,
  guard: string,
  line: number,
  file: string,
  arms: Arm[],
  byName: Map<string, MethodKey[]>,
): Promise<void> {
  const fork: DrawnFork = {
    id: `fork-${walk.forks.length}`,
    kind,
    guard: guard || `line ${line}`,
    file,
    line,
    arms: arms.map((arm, index) => drawnArm(walk, arm, line, file, index)),
  };
  walk.forks.push(fork);

  const additions: string[][] = [];

  for (let index = 0; index < arms.length; index += 1) {
    const from = walk.steps.length;
    await visitNodes(walk, arms[index].nodes, byName);
    additions.push(walk.steps.slice(from).map((step) => step.id));
    fork.arms[index].targetStepId = firstStepBetween(walk, from);
  }

  // Exclusive to one arm: what it added and no sibling did, so folding never hides a shared step (FR-023).
  for (let index = 0; index < additions.length; index += 1) {
    const shared = new Set(additions.filter((_, at) => at !== index).flat());
    fork.arms[index].stepIds = additions[index].filter((id) => !shared.has(id));
  }
}

async function visitNodes(
  walk: Walk,
  nodes: BodyNode[],
  byName: Map<string, MethodKey[]>,
): Promise<void> {
  for (const node of nodes) {
    if (walk.stop) {
      return;
    }

    if ('call' in node) {
      await visitStep(walk, node, byName);
      continue;
    }

    if ('guard' in node && 'arms' in node) {
      await visitFork(walk, node.kind, node.guard, node.line, fileOf(walk, node), node.arms, byName);
      continue;
    }

    if ('catches' in node) {
      await visitNodes(walk, node.body, byName);
      const arms: Arm[] = [...node.catches];
      if (node.finallyBody) {
        arms.push({ label: 'finally', nodes: node.finallyBody, rejoins: true });
      }
      await visitFork(walk, 'try', 'try', node.line, fileOf(walk, node), arms, byName);
      continue;
    }

    if ('kind' in node && 'body' in node && 'line' in node && !('call' in node)) {
      const from = walk.steps.length;
      await visitNodes(walk, node.body, byName);
      const first = firstStepBetween(walk, from);
      const step = first ? walk.steps.find((candidate) => candidate.id === first) : undefined;
      if (step) {
        step.repeats = true;
      }
      continue;
    }

    if ('event' in node) {
      if (walk.steps.length >= maxSteps) {
        walk.truncated = true;
        walk.truncatedAt = walk.truncatedAt ?? node.event;
        walk.stop = true;
        return;
      }

      const handler = byName.get(node.handler) ?? [];
      const chosen = handler.find((key) => key.type === walk.entry.type) ?? (handler.length === 1 ? handler[0] : undefined);
      const onStep: DrawnStep = {
        id: `step-${walk.steps.length}`,
        label: `${node.event} → ${node.handler}`,
        type: 'on',
        method: node.handler,
        declaringType: chosen?.type,
        file: fileOf(walk, node),
        line: node.line,
        // A handler outside the workspace ends the arm; a workspace handler is drawn when expanded.
        boundary: !chosen,
        unresolved: false,
        repeats: false,
        callerCount: 1,
        riskIds: [],
      };
      walk.steps.push(onStep);

      if (chosen) {
        const taken = callKey(chosen.type, chosen.method);
        // A handler already on this path, or already drawn, is a repeat: never expand it forever.
        if (walk.drawn.has(taken) || depthOf(walk, chosen) >= maxRepeatDepth) {
          onStep.repeats = true;
        } else {
          walk.drawn.set(taken, onStep.id);
          const detail = await readDetail(walk, chosen);
          if (detail) {
            onStep.children = await drawHandler(walk, chosen, detail.body, byName, onStep.id);
          }
        }
      }
    }
  }
}

/** The file a node belongs to: every node in a body shares its method's file. */
function fileOf(walk: Walk, node: BodyNode): string {
  if ('call' in node) {
    return node.call.file;
  }
  return walk.path.length > 0
    ? walk.index.typeFiles.get(walk.path[walk.path.length - 1].type)?.[0] ?? walk.entry.file
    : walk.entry.file;
}

function byMethodName(index: WorkflowIndex): Map<string, MethodKey[]> {
  const byName = new Map<string, MethodKey[]>();
  for (const key of index.methods.values()) {
    const list = byName.get(key.method);
    if (list) {
      list.push(key);
    } else {
      byName.set(key.method, [key]);
    }
  }
  return byName;
}

/**
 * Draws one sequence from its entry point to the end of the workspace: every call followed, every
 * fork drawn with its arms labelled, recursion cut, shared sub-paths drawn once, and a cap that says
 * on screen where it stopped.
 */
export async function walkSequence(
  index: WorkflowIndex,
  entry: EntryPoint,
  id: string,
  read: (path: string) => Promise<string>,
): Promise<DrawnSequence> {
  const walk: Walk = {
    index,
    entry,
    id,
    read,
    details: new Map(),
    parsedFiles: new Set(),
    drawn: new Map(),
    path: [],
    steps: [],
    forks: [],
    truncated: false,
    stop: false,
  };

  const root: MethodKey = { type: entry.type, method: entry.method };
  const detail = await readDetail(walk, root);
  const byName = byMethodName(index);

  if (detail) {
    walk.drawn.set(callKey(root.type, root.method), 'root');
    await visitSequence(walk, root, detail.body, byName);
  }

  // A sequence with no resolvable workspace call is still a sequence: the entry method is its step,
  // ending at the workspace boundary.
  if (walk.steps.length === 0) {
    walk.steps.push({
      id: 'step-0',
      label: entry.label,
      type: 'step',
      method: entry.method,
      file: entry.file,
      line: entry.line,
      boundary: true,
      unresolved: false,
      repeats: false,
      callerCount: 1,
      riskIds: [],
    });
  }

  return {
    id,
    entry,
    steps: walk.steps,
    forks: walk.forks,
    truncated: walk.truncated,
    truncatedAt: walk.truncatedAt,
    riskSpots: [],
  };
}
