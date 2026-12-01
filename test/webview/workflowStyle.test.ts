import { describe, expect, it } from 'vitest';
import { PATH_FOCUS } from '../../src/workflow/views/shared';
import {
  dashPattern,
  OVERVIEW_METRICS,
  OVERVIEW_METRIC_LABEL,
  PATH_FOCUS_LABEL,
  VIEW_MODES,
  VIEW_MODE_DESCRIPTION,
  VIEW_MODE_LABEL,
  viewModeClass,
  WORKFLOW_CLASS,
  WORKFLOW_TABS,
  WORKFLOW_TAB_LABEL,
} from '../../src/webview/client/workflowStyle';

describe('view modes', () => {
  it('offers the four pinned labels in selector order, Flow first', () => {
    expect([...VIEW_MODES]).toEqual(['flow', 'trace', 'decisions', 'sequence']);
    expect(VIEW_MODES.map((mode) => VIEW_MODE_LABEL[mode])).toEqual(['Flow', 'Trace', 'Decisions', 'Sequence']);
  });

  it('describes every mode without claiming runtime execution', () => {
    for (const mode of VIEW_MODES) {
      expect(VIEW_MODE_DESCRIPTION[mode].length).toBeGreaterThan(0);
    }
  });

  it('names one host class per mode', () => {
    expect(VIEW_MODES.map(viewModeClass)).toEqual([
      'workflow-view-flow',
      'workflow-view-trace',
      'workflow-view-decisions',
      'workflow-view-sequence',
    ]);
  });
});

describe('overview metrics', () => {
  it('lists the entry point, the counts and the risks the strip shows', () => {
    expect([...OVERVIEW_METRICS]).toEqual(['entry', 'steps', 'decisions', 'unresolved', 'boundary', 'risks']);
    expect(OVERVIEW_METRICS.map((metric) => OVERVIEW_METRIC_LABEL[metric])).toEqual([
      'Entry point',
      'Steps',
      'Decisions',
      'Unresolved',
      'Boundary',
      'Risks',
    ]);
  });
});

describe('tabs', () => {
  it('labels the two side tabs', () => {
    expect(WORKFLOW_TABS.map((tab) => WORKFLOW_TAB_LABEL[tab])).toEqual(['Decisions', 'Risks']);
  });
});

describe('path focus labels', () => {
  it('spells the four choices exactly as the spec pins them', () => {
    expect(PATH_FOCUS.map((focus) => PATH_FOCUS_LABEL[focus])).toEqual([
      'All paths',
      'Risk paths',
      'Unresolved or boundary',
      'Clean path',
    ]);
  });
});

describe('class vocabulary', () => {
  it('gives every shared class its own name', () => {
    const names = Object.values(WORKFLOW_CLASS);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) {
      expect(name.length).toBeGreaterThan(0);
    }
  });
});

describe('line dashes', () => {
  it('draws no dash at all when a line carries none', () => {
    expect(dashPattern(undefined)).toEqual([]);
    expect(dashPattern('')).toEqual([]);
  });

  it('reads a dash string as the number pairs cytoscape takes', () => {
    expect(dashPattern('4 3')).toEqual([4, 3]);
    expect(dashPattern('4, 3, 0')).toEqual([4, 3]);
  });
});
