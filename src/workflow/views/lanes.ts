/**
 * The Sequence view's projection: one lane per declaring type the walk actually named, messages in
 * walk order, and the fragments the model supports.
 *
 * A participant is only ever a type a call site named. When it named none, the step joins a lane
 * labelled with its file, which is honest about what is known rather than guessing an owner. An
 * unresolved or boundary call never gains a destination lane (FR-018, FR-019).
 */
import type { DrawnSequence, DrawnStep, Lane, LaneBasis, LaneMessage, LaneOptions, SequenceFragment } from '../model';
import { stepById } from './shared';

export interface LaneProjection {
  lanes: Lane[];
  messages: LaneMessage[];
  fragments: SequenceFragment[];
}

/** The lane a step joins under the chosen basis (FR-009). */
function laneIdOf(step: DrawnStep, basis: LaneBasis, layerOf: ReadonlyMap<string, string>): string {
  if (basis === 'file') {
    return `lane-file-${step.file}`;
  }
  if (basis === 'layer') {
    return `lane-layer-${layerOf.get(step.declaringType ?? '') ?? 'unstated'}`;
  }
  return step.declaringType ? `lane-${step.declaringType}` : `lane-file-${step.file}`;
}

/** The label and full label a step's lane carries under the chosen basis (FR-009). */
function laneLabels(
  step: DrawnStep,
  basis: LaneBasis,
  layerOf: ReadonlyMap<string, string>,
): { label: string; fullLabel: string; verified: boolean } {
  if (basis === 'file') {
    return { label: fileTail(step.file), fullLabel: step.file, verified: false };
  }
  if (basis === 'layer') {
    const layer = layerOf.get(step.declaringType ?? '');
    return {
      label: layer ?? 'Unstated layer',
      fullLabel: layer ?? 'Unstated layer',
      verified: Boolean(layer),
    };
  }
  return {
    label: step.declaringType ? shortName(step.declaringType) : fileTail(step.file),
    fullLabel: step.declaringType ?? step.file,
    verified: Boolean(step.declaringType),
  };
}

function shortName(type: string): string {
  const cut = type.lastIndexOf('.');
  return cut > 0 ? type.slice(cut + 1) : type;
}

/**
 * Projects the sequence into lanes.
 *
 * A message points at the next record the walk drew, because that is the only callee the drawn model
 * still carries; when that record is unknown, or either end names no participant, the message keeps
 * its unresolved or boundary state and no destination (FR-019).
 */
export function projectSequence(sequence: DrawnSequence, options: LaneOptions = {}): LaneProjection {
  const basis = options.basis ?? 'declaring-type';
  const layerOf = options.layerOf ?? new Map<string, string>();
  const lanes = new Map<string, Lane>();
  const messages: LaneMessage[] = [];

  const laneFor = (step: DrawnStep): Lane => {
    const id = laneIdOf(step, basis, layerOf);
    const existing = lanes.get(id);
    if (existing) {
      existing.stepIds.push(step.id);
      return existing;
    }
    const labels = laneLabels(step, basis, layerOf);
    const created: Lane = {
      id,
      label: labels.label,
      fullLabel: labels.fullLabel,
      verified: labels.verified,
      stepIds: [step.id],
    };
    lanes.set(id, created);
    return created;
  };

  const laneOfStep = new Map<string, string>();
  for (const step of sequence.steps) {
    laneOfStep.set(step.id, laneFor(step).id);
  }

  sequence.steps.forEach((step) => {
    const from = laneOfStep.get(step.id) as string;
    const callee = step.calleeStepId ? stepById(sequence, step.calleeStepId) : undefined;
    // The declaring-type basis draws no arrow from a file-named lane. The file and layer bases always
    // know both lanes, so their connections stay visible after re-grouping (FR-012).
    const to = !callee || step.unresolved || step.boundary
      ? undefined
      : basis === 'declaring-type'
        ? (step.declaringType && callee.declaringType ? laneOfStep.get(callee.id) : undefined)
        : laneOfStep.get(callee.id);

    messages.push({
      stepId: step.id,
      from,
      ...(to ? { to } : {}),
      unresolved: step.unresolved,
      boundary: step.boundary,
    });
  });

  const fragments: SequenceFragment[] = [];
  for (const fork of sequence.forks) {
    fragments.push({
      id: `fragment-${fork.id}`,
      kind: fork.kind,
      label: fork.guard,
      stepIds: fork.arms
        .map((arm) => arm.targetStepId)
        .filter((id): id is string => Boolean(id)),
    });
  }
  for (const step of sequence.steps) {
    if (step.repeats) {
      fragments.push({
        id: `fragment-repeat-${step.id}`,
        kind: 'repeat',
        label: `${step.label} repeats`,
        stepIds: [step.id],
      });
    }
  }

  return { lanes: [...lanes.values()], messages, fragments };
}

function fileTail(file: string): string {
  const cut = Math.max(file.lastIndexOf('/'), file.lastIndexOf('\\'));
  return cut >= 0 ? file.slice(cut + 1) : file;
}
