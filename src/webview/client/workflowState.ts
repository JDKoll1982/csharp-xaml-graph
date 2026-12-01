/**
 * The page's reading state: which mode is showing, which record is selected, the search text, the
 * kind filter and the two open/closed sets the modes share.
 *
 * One page reads one sequence at a time, so the state lives at module scope. Nothing here touches
 * the DOM: the shell renders from this state, the renderers report a selection back into it, and
 * every surface reads the same `selectedId` so a switch between modes keeps the reader's place
 * (FR-002, FR-022).
 */
import { allKinds, type StepKind } from '../../workflow/decisions';
import type { ViewMode } from '../../workflow/model';

export interface WorkflowViewState {
  /** The mode on screen; survives a new sequence (FR-001). */
  readonly mode: ViewMode;
  /** One record id shared by every surface, or null when nothing is selected (FR-022). */
  readonly selectedId: string | null;
  /** The search text, applied to every mode (FR-024). */
  readonly search: string;
  /** The existing kind filter, so every mode filters through the same vocabulary. */
  readonly kinds: ReadonlySet<StepKind>;
  /** The Flow group ids the reader collapsed (FR-004). */
  readonly collapsed: ReadonlySet<string>;
  /** The `on` step ids whose handler children are open (FR-010). */
  readonly expanded: ReadonlySet<string>;
}

export type WorkflowStateListener = (state: WorkflowViewState) => void;

/**
 * What a mode renderer is handed: the shared state, and the three things it may cause.
 *
 * A renderer never reaches into another surface. It reports a selection, asks for a source reveal,
 * or opens a group, and the page decides what that means everywhere else (FR-022).
 */
export interface WorkflowModeContext {
  readonly state: WorkflowViewState;
  readonly select: (id: string | null) => void;
  readonly reveal: (file: string, line: number) => void;
  readonly toggleGroup: (groupId: string) => void;
  readonly toggleHandler: (stepId: string) => void;
}

const listeners: WorkflowStateListener[] = [];

let state: WorkflowViewState = {
  mode: 'flow',
  selectedId: null,
  search: '',
  kinds: allKinds(),
  collapsed: new Set<string>(),
  expanded: new Set<string>(),
};

/** The state as it stands. Read it; never mutate the sets it hands out. */
export function getWorkflowState(): WorkflowViewState {
  return state;
}

/** Registers a listener and returns the function that removes it again. */
export function subscribeWorkflowState(listener: WorkflowStateListener): () => void {
  listeners.push(listener);
  return () => {
    const index = listeners.indexOf(listener);
    if (index >= 0) {
      listeners.splice(index, 1);
    }
  };
}

/** Re-renders every surface without changing anything, for a projection that just changed. */
export function notifyWorkflowState(): void {
  const current = state;
  for (const listener of [...listeners]) {
    listener(current);
  }
}

function commit(next: Partial<WorkflowViewState>): void {
  state = { ...state, ...next };
  notifyWorkflowState();
}

function withMember(set: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(set);
  if (next.has(id)) {
    next.delete(id);
  } else {
    next.add(id);
  }
  return next;
}

/** Switches the mode, leaving the selection, the search and the kind filter untouched (FR-002). */
export function setWorkflowMode(mode: ViewMode): void {
  if (mode !== state.mode) {
    commit({ mode });
  }
}

/**
 * Selects one record by the id every surface shares.
 *
 * The id is never checked against a projection here: a selection the current mode cannot show is
 * still the reader's selection, and the surfaces report it as hidden rather than dropping it
 * (FR-022).
 */
export function selectWorkflowRecord(id: string | null): void {
  if (id !== state.selectedId) {
    commit({ selectedId: id });
  }
}

export function setWorkflowSearch(search: string): void {
  if (search !== state.search) {
    commit({ search });
  }
}

export function setWorkflowKinds(kinds: ReadonlySet<StepKind>): void {
  commit({ kinds: new Set(kinds) });
}

/** Opens or closes one Flow group card (FR-004). */
export function toggleWorkflowCollapsed(groupId: string): void {
  commit({ collapsed: withMember(state.collapsed, groupId) });
}

export function setWorkflowCollapsed(groupIds: Iterable<string>): void {
  commit({ collapsed: new Set(groupIds) });
}

/** Opens or closes one `on` step's handler children (FR-010). */
export function toggleWorkflowExpanded(stepId: string): void {
  commit({ expanded: withMember(state.expanded, stepId) });
}

export function setWorkflowExpanded(stepIds: Iterable<string>): void {
  commit({ expanded: new Set(stepIds) });
}

/** `Show all steps`: every group open again, with no filter or selection change (FR-008). */
export function expandAllWorkflowGroups(): void {
  if (state.collapsed.size > 0) {
    commit({ collapsed: new Set<string>() });
  }
}

/**
 * A new sequence arrives: the ids the previous one supplied would point at nothing, so the
 * selection and both open/closed sets are dropped. The mode, the search and the kind filter
 * survive, because they describe how the reader reads rather than what they read (FR-002).
 */
export function resetWorkflowForSequence(): void {
  commit({ selectedId: null, collapsed: new Set<string>(), expanded: new Set<string>() });
}

/**
 * True when something is selected that the projection on screen does not contain. The surfaces say
 * so instead of clearing the selection (FR-022).
 */
export function isWorkflowSelectionHidden(visibleIds: ReadonlySet<string>): boolean {
  return state.selectedId !== null && !visibleIds.has(state.selectedId);
}
