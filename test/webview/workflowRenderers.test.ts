import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DrawnFork, DrawnSequence, DrawnStep } from '../../src/workflow/model';
import { renderFlow } from '../../src/webview/client/workflowFlow';
import { renderLanes } from '../../src/webview/client/workflowSequence';
import { renderPath } from '../../src/webview/client/workflowPath';
import { renderRisks } from '../../src/webview/client/workflowRisks';
import { renderTrace } from '../../src/webview/client/workflowTrace';
import type { WorkflowModeContext, WorkflowViewState } from '../../src/webview/client/workflowState';
import { projectTrace } from '../../src/workflow/views/trace';

const projectTraceIds = (drawn: DrawnSequence, expanded: ReadonlySet<string>): string[] =>
  projectTrace(drawn, expanded).rows.map((row) => row.recordId);

const step = (id: string, over: Partial<DrawnStep> = {}): DrawnStep => ({
  id,
  label: id,
  type: 'step',
  method: id,
  file: 'Services/Store.cs',
  declaringType: 'Sample.Store',
  line: 10,
  boundary: false,
  unresolved: false,
  repeats: false,
  callerCount: 1,
  riskIds: [],
  ...over,
});

const fork = (id: string, over: Partial<DrawnFork> = {}): DrawnFork => ({
  id,
  kind: 'if',
  guard: 'flag',
  file: 'Services/Store.cs',
  line: 20,
  arms: [],
  ...over,
});

const sequence = (steps: DrawnStep[], forks: DrawnFork[] = []): DrawnSequence => ({
  id: 'seq',
  entry: {
    type: 'Sample.Store',
    method: 'Run',
    file: 'Services/Store.cs',
    line: 5,
    kind: 'UI event',
    evidence: 'xaml-handler',
    label: 'Run',
  },
  steps,
  forks,
  truncated: false,
  riskSpots: [],
});

const context = (over: Partial<WorkflowViewState> = {}): WorkflowModeContext => {
  const state: WorkflowViewState = {
    mode: 'flow',
    selectedId: null,
    search: '',
    kinds: new Set(),
    collapsed: new Set(),
    expanded: new Set(),
    ...over,
  };
  return {
    state,
    select: vi.fn(),
    reveal: vi.fn(),
    toggleGroup: vi.fn(),
    toggleHandler: vi.fn(),
  };
};

let host: HTMLDivElement;

beforeEach(() => {
  host = document.createElement('div');
  document.body.replaceChildren(host);
});

describe('the Flow rail', () => {
  it('hides itself when the sequence allows no card', () => {
    renderFlow(host, sequence([step('step-0'), step('step-1')]), context());

    expect((host.querySelector('.workflow-rail') as HTMLElement).hidden).toBe(true);
  });

  it('counts the decisions and risks a card holds', () => {
    const child = step('step-0-step-0', { riskIds: ['workflow.catch-all'] });
    const drawn = sequence(
      [step('step-0', { type: 'on', children: [child] })],
      [fork('fork-0', { parentStepId: 'step-0', arms: [{ id: 'arm-0', label: 'flag', targetStepId: child.id, rejoins: true, stepIds: [] }] })],
    );
    drawn.riskSpots = [{
      ruleId: 'workflow.catch-all', stepId: child.id, file: 'f', line: 1, detail: 'x',
    }];

    renderFlow(host, drawn, context());

    expect(host.textContent).toContain('1 decision');
    expect(host.textContent).toContain('1 risk');
  });

  it('states a single member without a plural', () => {
    const child = step('step-0-step-0', { riskIds: ['workflow.catch-all'] });
    const drawn = sequence([step('step-0', { type: 'on', children: [child] })]);
    drawn.riskSpots = [{ ruleId: 'workflow.catch-all', stepId: child.id, file: child.file, line: 11, detail: 'x' }];

    renderFlow(host, drawn, context());

    expect(host.textContent).toContain('1 step · 1 file · 0 decisions · 1 risk');
  });

  it('marks a card that holds the selection', () => {
    const drawn = sequence([step('entry'), step('step-1'), step('step-2'), step('step-3'), step('step-4')]);

    renderFlow(host, drawn, context({ selectedId: 'step-2' }));

    expect(host.querySelector('.workflow-group.is-selected')).not.toBeNull();
  });

  it('asks the page to toggle the group a card names', () => {
    const drawn = sequence([step('entry'), step('step-1'), step('step-2'), step('step-3'), step('step-4')]);
    const ctx = context();

    renderFlow(host, drawn, ctx);
    (host.querySelector('.workflow-group') as HTMLButtonElement).click();

    expect(ctx.toggleGroup).toHaveBeenCalledWith('group-step-1');
  });

  it('reads a handler card as closed until the handler step is open, and opens that step', () => {
    const child = step('step-0-step-0');
    const drawn = sequence([step('step-0', { type: 'on', children: [child] })]);
    const ctx = context();

    renderFlow(host, drawn, ctx);
    expect((host.querySelector('.workflow-group') as HTMLButtonElement).getAttribute('aria-pressed')).toBe('true');

    (host.querySelector('.workflow-group') as HTMLButtonElement).click();
    expect(ctx.toggleHandler).toHaveBeenCalledWith('step-0');

    const open = renderFlow(host, drawn, context({ expanded: new Set(['step-0']) }));
    expect((host.querySelector('.workflow-group') as HTMLButtonElement).getAttribute('aria-pressed')).toBe('false');
    expect(open.steps[0].children?.map((entry) => entry.id)).toEqual(['step-0-step-0']);
  });
});

describe('the Trace outline: a handler opens on request', () => {
  it('keeps a handler’s children out of the outline until it is opened', () => {
    const child = step('step-0-step-0');
    const drawn = sequence([step('step-0', { type: 'on', children: [child] })]);

    expect(projectTraceIds(drawn, new Set())).toEqual(['step-0']);
    expect(projectTraceIds(drawn, new Set(['step-0']))).toEqual(['step-0', 'step-0-step-0']);
  });

  it('offers a control that asks the page to open the handler', () => {
    const child = step('step-0-step-0');
    const drawn = sequence([step('step-0', { type: 'on', children: [child] })]);
    const ctx = context();

    renderTrace(host, drawn, ctx);
    (host.querySelector('.workflow-toggle') as HTMLButtonElement).click();

    expect(ctx.toggleHandler).toHaveBeenCalledWith('step-0');
  });

  it('marks each row with the kind it is', () => {
    const drawn = sequence(
      [step('step-0')],
      [fork('fork-0', { arms: [{ id: 'arm-0', label: 'flag', targetStepId: 'step-0', rejoins: true, stepIds: [] }] })],
    );

    renderTrace(host, drawn, context());

    expect(host.querySelectorAll('.workflow-kind')).toHaveLength(2);
    expect(host.textContent).toContain('⑂');
  });

  it('states that an arm which reached no step and does not rejoin ends here', () => {
    const drawn = sequence(
      [step('step-0'), step('step-1')],
      [fork('fork-0', {
        arms: [
          { id: 'arm-0', label: 'flag', targetStepId: 'step-0', rejoins: true, stepIds: [] },
          { id: 'arm-1', label: 'else', targetStepId: null, rejoins: false, stepIds: [] },
        ],
      })],
    );

    renderTrace(host, drawn, context());

    expect(host.textContent).toContain('else: leads to an unknown step, ends here');
  });

  it('opens the source of a row on a double click', () => {
    const ctx = context();
    renderTrace(host, sequence([step('step-0', { file: 'A.cs', line: 9 })]), ctx);

    host.querySelector('[data-record-id="step-0"]')?.dispatchEvent(new MouseEvent('dblclick'));

    expect(ctx.reveal).toHaveBeenCalledWith('A.cs', 9);
  });

  it('marks a row the search matched', () => {
    renderTrace(host, sequence([step('step-0', { label: 'Save' })]), context({ search: 'save' }));

    expect(host.querySelectorAll('.workflow-row.match')).toHaveLength(1);
  });
});

describe('the Trace outline', () => {
  it('says plainly when there is nothing to trace', () => {
    renderTrace(host, sequence([]), context());

    expect(host.textContent).toContain('no steps to trace');
  });

  it('titles a decision row by its location', () => {
    const drawn = sequence(
      [step('step-0')],
      [fork('fork-0', { arms: [{ id: 'arm-0', label: 'flag', targetStepId: 'step-0', rejoins: true, stepIds: [] }] })],
    );

    renderTrace(host, drawn, context());

    expect(host.querySelector('[data-record-id="fork-0"]')?.getAttribute('title')).toContain('Decision at');
  });

  it('reports a handler row and marks a matching search', () => {
    const child = step('step-0-step-0');
    const drawn = sequence([step('step-0', { type: 'on', children: [child] })]);

    renderTrace(host, drawn, context({ search: 'step-0' }));

    expect(host.querySelectorAll('.match').length).toBeGreaterThan(0);
  });
});

describe('the Decisions view', () => {
  it('says plainly when there is nothing to walk', () => {
    renderPath(host, sequence([]), context());

    expect(host.textContent).toContain('no steps to walk');
  });

  it('closes a stretch again when its row is chosen twice', () => {
    renderPath(host, sequence([step('step-0')]), context());
    const row = () => host.querySelector<HTMLButtonElement>('[data-node-id^="path-segment-"]');

    row()?.click();
    row()?.click();

    expect(host.textContent).not.toContain('step-0 · Services/Store.cs:10');
  });

  it('states one step in the singular', () => {
    renderPath(host, sequence([step('step-0')]), context());

    expect(host.textContent).toContain('1 step from');
  });

  it('marks a stretch that holds a repeat, an unresolved call or a risk', () => {
    const drawn = sequence([
      step('step-0', { repeats: true, unresolved: true, riskIds: ['workflow.catch-all'] }),
    ]);

    renderPath(host, drawn, context());

    expect(host.textContent).toContain('repeat');
    expect(host.textContent).toContain('unresolved');
    expect(host.textContent).toContain('risk');
    expect(document.querySelectorAll('.badge-repeat').length).toBeGreaterThan(0);
  });

  it('marks a stretch a search matched, and opens its source on a double click', () => {
    const drawn = sequence([step('step-0', { label: 'Save', file: 'A.cs', line: 7 })]);
    const ctx = context({ search: 'save' });

    renderPath(host, drawn, ctx);
    host.querySelector('[data-node-id^="path-segment-"]')?.dispatchEvent(new MouseEvent('dblclick'));

    expect(host.querySelectorAll('.workflow-row.match').length).toBeGreaterThan(0);
    expect(ctx.reveal).toHaveBeenCalledWith('A.cs', 7);
  });

  it('shows the recorded guard on the card and selects that fork', () => {
    const drawn = sequence(
      [step('step-0')],
      [fork('fork-0', { arms: [{ id: 'arm-0', label: 'flag', targetStepId: 'step-0', rejoins: true, stepIds: [] }] })],
    );
    const ctx = context();

    renderPath(host, drawn, ctx);
    (host.querySelector('[data-record-id="fork-0"]') as HTMLButtonElement).click();

    expect(host.textContent).toContain('flag');
    expect(ctx.select).toHaveBeenCalledWith('fork-0');
  });
});

describe('the Sequence lanes', () => {
  it('says plainly when there are no participants', () => {
    renderLanes(host, sequence([]), context());

    expect(host.textContent).toContain('no participants');
  });

  it('names a file-named lane as such in its title', () => {
    renderLanes(host, sequence([step('step-0', { declaringType: undefined })]), context());

    expect(host.querySelector('h3')?.getAttribute('title')).toContain('no declaring type');
  });

  it('marks a boundary call instead of drawing an arrow', () => {
    renderLanes(host, sequence([step('step-0', { boundary: true })]), context());

    const row = host.querySelector('[data-record-id="step-0"]');
    expect(row?.textContent).toContain('boundary');
    expect(row?.textContent).not.toContain('→');
  });

  it('asks the page to open a handler step', () => {
    const child = step('step-0-step-0');
    const drawn = sequence([step('step-0', { type: 'on', children: [child] })]);
    const ctx = context();

    renderLanes(host, drawn, ctx);
    [...host.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.startsWith('Show the 1 handler steps'))
      ?.click();

    expect(ctx.toggleHandler).toHaveBeenCalledWith('step-0');
  });

  it('draws a fragment above the step it covers, inside that lane', () => {
    const drawn = sequence(
      [step('step-0', { repeats: true })],
      [fork('fork-0', { arms: [{ id: 'arm-0', label: 'flag', targetStepId: 'step-0', rejoins: true, stepIds: [] }] })],
    );

    renderLanes(host, drawn, context());

    const lane = host.querySelector('[data-lane-id="lane-Sample.Store"]') as HTMLElement;
    expect(lane.querySelector('[data-fragment-id="fragment-repeat-step-0"]')).not.toBeNull();
  });

  it('marks a row a search matched and opens its source on a double click', () => {
    const ctx = context({ search: 'save' });
    renderLanes(host, sequence([step('step-0', { label: 'Save', file: 'A.cs', line: 4 })]), ctx);
    host.querySelector('[data-record-id="step-0"]')?.dispatchEvent(new MouseEvent('dblclick'));

    expect(host.querySelectorAll('.workflow-row.match')).toHaveLength(1);
    expect(ctx.reveal).toHaveBeenCalledWith('A.cs', 4);
  });
});

describe('the Sequence lanes', () => {
  const twoLane = (): DrawnSequence =>
    sequence([
      step('s1', { declaringType: 'Sample.Store' }),
      step('s2', { declaringType: 'Sample.Billing', file: 'Services/Billing.cs' }),
    ]);

  it('separates neighbouring lanes with a divider', () => {
    renderLanes(host, twoLane(), context({ mode: 'sequence' }));

    expect(host.querySelectorAll('.workflow-lane')).toHaveLength(2);
    expect(host.querySelectorAll('.workflow-lane-divider')).toHaveLength(1);
  });

  it('draws no divider when a single lane is enough', () => {
    renderLanes(host, sequence([step('s1')]), context({ mode: 'sequence' }));

    expect(host.querySelectorAll('.workflow-lane')).toHaveLength(1);
    expect(host.querySelectorAll('.workflow-lane-divider')).toHaveLength(0);
  });

  it('groups by file when the file basis is chosen', () => {
    renderLanes(host, twoLane(), context({ mode: 'sequence' }), 'file');

    const lanes = [...host.querySelectorAll<HTMLElement>('.workflow-lane')];
    expect(lanes.map((lane) => lane.dataset.laneId)).toEqual([
      'lane-file-Services/Store.cs',
      'lane-file-Services/Billing.cs',
    ]);
  });
});

describe('a risk spot with no step', () => {
  it('names its place and offers no record to open', () => {
    const spot = {
      ruleId: 'workflow.uncovered-throw',
      file: 'Services/Store.cs',
      line: 30,
      detail: 'The throw escapes the enclosing try.',
    };
    const view = {
      id: 'seq',
      entry: { type: 'T', method: 'M', file: 'Services/Store.cs', line: 5, kind: 'k', evidence: 'e', label: 'M' },
      steps: [
        { id: 'step-0', label: 'Save', type: 'step', method: 'Save', file: 'Services/Store.cs', line: 6, boundary: false, unresolved: false, repeats: false, callerCount: 1, riskIds: [] },
      ],
      forks: [],
      truncated: false,
      riskSpots: [spot],
    };

    renderRisks(host, view as never, () => undefined, 0);

    const row = host.querySelector('[data-record-id="Services/Store.cs:30"]');
    expect(row).not.toBeNull();
    expect(row?.textContent ?? '').toContain('workflow.uncovered-throw');
  });
});
