import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderDecisions } from '../../src/webview/client/workflowDecisions';
import { renderRisks } from '../../src/webview/client/workflowRisks';
import { visibleSequence } from '../../src/workflow/decisions';
import type { DrawnSequence, DrawnStep } from '../../src/workflow/model';

const step = (id: string, label: string, riskIds: string[] = []): DrawnStep => ({
  id,
  label,
  type: 'step',
  method: label,
  file: 'src/A.cs',
  line: 10,
  boundary: false,
  unresolved: false,
  repeats: false,
  callerCount: 1,
  riskIds,
});

const drawn: DrawnSequence = {
  id: 'seq',
  entry: {
    type: 'A',
    method: 'Run',
    file: 'src/A.cs',
    line: 1,
    kind: 'Command',
    evidence: 'xaml-command',
    label: 'A.Run',
  },
  steps: [step('step-0', 'Save'), step('step-1', 'Cancel', ['workflow.placeholder'])],
  forks: [
    {
      id: 'fork-0',
      kind: 'if',
      guard: 'flag',
      file: 'src/A.cs',
      line: 20,
      arms: [
        { id: 'arm-0', label: 'flag', targetStepId: 'step-0', rejoins: true, stepIds: [] },
        { id: 'arm-1', label: 'else', targetStepId: 'step-1', rejoins: true, stepIds: [] },
      ],
    },
  ],
  truncated: false,
  riskSpots: [
    {
      ruleId: 'workflow.placeholder',
      stepId: 'step-1',
      file: 'src/A.cs',
      line: 15,
      detail: 'This step is a placeholder: it throws NotImplementedException.',
    },
  ],
};

let host: HTMLDivElement;

beforeEach(() => {
  document.body.replaceChildren();
  host = document.createElement('div');
  document.body.appendChild(host);
});

describe('renderDecisions', () => {
  it('lists a row per decision point with its guard, file and line, and what each arm leads to', () => {
    renderDecisions(host, drawn, () => undefined);

    expect(host.textContent).toContain('flag');
    expect(host.textContent).toContain('src/A.cs:20');
    expect(host.textContent).toContain('→ Save');
    expect(host.textContent).toContain('→ Cancel');
  });

  it('selects the fork a row names when the row is chosen', () => {
    const onSelectFork = vi.fn();
    renderDecisions(host, drawn, onSelectFork);

    host.querySelector<HTMLButtonElement>('button.decision')?.click();

    expect(onSelectFork).toHaveBeenCalledWith('fork-0');
  });

  it('says so plainly when there is no decision point', () => {
    renderDecisions(host, { ...drawn, forks: [] }, () => undefined);
    expect(host.textContent).toContain('No decision points');
  });
});

describe('renderRisks', () => {
  it('lists each risk spot with its rule, location and plain explanation', () => {
    renderRisks(host, drawn, () => undefined);

    expect(host.textContent).toContain('workflow.placeholder');
    expect(host.textContent).toContain('src/A.cs:15');
    expect(host.textContent).toContain('NotImplementedException');
  });

  it('selects the step a risk row names when the row is chosen', () => {
    const onSelectStep = vi.fn();
    renderRisks(host, drawn, onSelectStep);

    host.querySelector<HTMLButtonElement>('button.risk')?.click();

    expect(onSelectStep).toHaveBeenCalledWith('step-1');
  });

  it('says how many spots the current filter hides', () => {
    renderRisks(host, drawn, () => undefined, 3);

    expect(host.textContent).toContain('3 spots belong to steps the current filter hides');
  });
});

describe('the risky-only filter', () => {
  it('leaves the list and the drawing agreeing, because both read the same projection', () => {
    const filtered = visibleSequence(drawn, true);

    renderDecisions(host, filtered, () => undefined);
    const decisionsText = host.textContent ?? '';

    const risksHost = document.createElement('div');
    document.body.appendChild(risksHost);
    renderRisks(risksHost, filtered, () => undefined);

    expect(filtered.steps.map((entry) => entry.id)).toEqual(['step-1']);
    // The fork survives only because one of its arms still reaches the risky step.
    expect(decisionsText).toContain('flag');
    expect(decisionsText).not.toContain('→ Save');
    expect(risksHost.textContent).toContain('workflow.placeholder');
  });
});
