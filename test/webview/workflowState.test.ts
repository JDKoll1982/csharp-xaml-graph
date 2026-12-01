import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  expandAllWorkflowGroups,
  getWorkflowState,
  isWorkflowSelectionHidden,
  notifyWorkflowState,
  resetWorkflowForSequence,
  selectWorkflowRecord,
  setWorkflowCollapsed,
  setWorkflowExpanded,
  setWorkflowKinds,
  setWorkflowMode,
  setWorkflowSearch,
  subscribeWorkflowState,
  toggleWorkflowCollapsed,
  toggleWorkflowExpanded,
} from '../../src/webview/client/workflowState';

beforeEach(() => {
  resetWorkflowForSequence();
  setWorkflowCollapsed([]);
  setWorkflowExpanded([]);
  setWorkflowSearch('');
  setWorkflowMode('flow');
  setWorkflowKinds(new Set(['risk']));
});

describe('the reading state', () => {
  it('switches mode without touching the selection', () => {
    selectWorkflowRecord('step-1');
    setWorkflowMode('trace');

    expect(getWorkflowState().mode).toBe('trace');
    expect(getWorkflowState().selectedId).toBe('step-1');
  });

  it('keeps the mode, the search and the kinds when a new sequence arrives', () => {
    setWorkflowMode('decisions');
    setWorkflowSearch('Save');
    selectWorkflowRecord('step-1');

    resetWorkflowForSequence();

    expect(getWorkflowState().mode).toBe('decisions');
    expect(getWorkflowState().search).toBe('Save');
    expect(getWorkflowState().kinds.has('risk')).toBe(true);
    expect(getWorkflowState().selectedId).toBeNull();
  });

  it('opens and closes one group without disturbing another', () => {
    toggleWorkflowCollapsed('group-a');
    toggleWorkflowCollapsed('group-b');
    toggleWorkflowCollapsed('group-a');

    expect([...getWorkflowState().collapsed]).toEqual(['group-b']);
  });

  it('opens and closes one handler step', () => {
    toggleWorkflowExpanded('step-0');
    expect([...getWorkflowState().expanded]).toEqual(['step-0']);

    toggleWorkflowExpanded('step-0');
    expect([...getWorkflowState().expanded]).toEqual([]);
  });

  it('opens every group again on Show all steps', () => {
    setWorkflowCollapsed(['group-a', 'group-b']);

    expandAllWorkflowGroups();

    expect(getWorkflowState().collapsed.size).toBe(0);
  });

  it('reports a selection the projection does not contain as hidden', () => {
    selectWorkflowRecord('step-1');

    expect(isWorkflowSelectionHidden(new Set(['step-0']))).toBe(true);
    expect(isWorkflowSelectionHidden(new Set(['step-1']))).toBe(false);
  });

  it('tells every listener about a change and stops when it is unsubscribed', () => {
    const listener = vi.fn();
    const stop = subscribeWorkflowState(listener);

    setWorkflowSearch('Save');
    stop();
    setWorkflowSearch('Load');

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('re-renders on request without changing anything', () => {
    const listener = vi.fn();
    const stop = subscribeWorkflowState(listener);

    notifyWorkflowState();
    stop();

    expect(listener).toHaveBeenCalledTimes(1);
  });
});
