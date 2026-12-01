import { visibleSequence } from '../../workflow/decisions';
import type { DrawnSequence, DrawnStep, WorkflowTree } from '../../workflow/model';
import { mountCanvas, type WorkflowCanvas } from './workflowCanvas';
import { renderDecisions } from './workflowDecisions';
import { renderRisks } from './workflowRisks';
import { renderTree } from './workflowTree';

declare function acquireVsCodeApi(): { postMessage(message: unknown): void };
const vscode = acquireVsCodeApi();

interface StateMessage {
  type: 'state';
  tree: WorkflowTree;
  folder: string;
  builtAt: number;
}

interface SequenceMessage {
  type: 'sequence';
  sequence: DrawnSequence;
}

interface ErrorMessage {
  type: 'error';
  message: string;
}

type HostMessage = StateMessage | SequenceMessage | ErrorMessage;

function element<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

// The side panel holds two lists: decisions above, risks below.
const side = element<HTMLDivElement>('side');
side.replaceChildren();
const decisionsHost = document.createElement('section');
decisionsHost.id = 'decisions';
const risksHost = document.createElement('section');
risksHost.id = 'risks';
side.append(decisionsHost, risksHost);

const expanded = new Set<string>();

const canvas: WorkflowCanvas = mountCanvas(
  element<HTMLDivElement>('cy'),
  (step: DrawnStep) => {
    // An `on` step whose handler is workspace code opens in place; any other step opens the source.
    if (step.type === 'on' && step.children && step.children.length > 0) {
      if (expanded.has(step.id)) {
        expanded.delete(step.id);
      } else {
        expanded.add(step.id);
      }
      if (currentSequence) {
        render(visibleSequence(currentSequence, riskyOnly));
      }
      return;
    }
    vscode.postMessage({ type: 'reveal', file: step.file, line: step.line });
  },
);

let currentSequence: DrawnSequence | undefined;
let riskyOnly = false;

function showStatus(folder: string, builtAt: number): void {
  const when = builtAt ? ` at ${new Date(builtAt).toLocaleTimeString()}` : '';
  element<HTMLDivElement>('status').textContent = `Analysed ${folder}${when}`;
}

function showBanner(sequence: DrawnSequence): void {
  const banner = element<HTMLDivElement>('banner');
  if (sequence.truncated) {
    banner.hidden = false;
    banner.textContent = sequence.truncatedAt
      ? `This sequence was cut short at ${sequence.truncatedAt}.`
      : 'This sequence was cut short.';
  } else {
    banner.hidden = true;
    banner.textContent = '';
  }
}

function render(view: DrawnSequence): void {
  canvas.draw(view, expanded);
  renderDecisions(decisionsHost, view, (forkId) => {
    canvas.selectFork(forkId);
  });
  renderRisks(risksHost, view, (stepId) => {
    canvas.selectStep(stepId);
  });
  showBanner(view);
}

function drawSequence(sequence: DrawnSequence): void {
  currentSequence = sequence;
  expanded.clear();
  render(visibleSequence(sequence, riskyOnly));
}

function applyRiskyOnly(): void {
  if (currentSequence) {
    render(visibleSequence(currentSequence, riskyOnly));
  }
}

element<HTMLButtonElement>('refresh').addEventListener('click', () => {
  vscode.postMessage({ type: 'reanalyze' });
});

element<HTMLInputElement>('risky-only').addEventListener('change', (event) => {
  riskyOnly = (event.target as HTMLInputElement).checked;
  applyRiskyOnly();
});

window.addEventListener('message', (event: MessageEvent) => {
  const message = event.data as HostMessage;
  if (!message || typeof message.type !== 'string') {
    return;
  }

  switch (message.type) {
    case 'state':
      renderTree(element<HTMLDivElement>('tree'), message.tree, (id) => {
        vscode.postMessage({ type: 'select', id });
      });
      showStatus(message.folder, message.builtAt);
      break;

    case 'sequence':
      drawSequence(message.sequence);
      break;

    case 'error':
      element<HTMLDivElement>('status').textContent = `Failed: ${message.message}`;
      break;

    default:
      break;
  }
});

vscode.postMessage({ type: 'ready' });
