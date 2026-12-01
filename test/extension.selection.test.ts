import { beforeEach, describe, expect, it } from 'vitest';
import { activate } from '../src/extension';
import { isSyncEnabled } from '../src/webview/panel';
import { Position, Range, Selection, Uri, fireSelectionChange, makeContext, resetVscodeState, state } from './support/vscode';

const flush = async (): Promise<void> => {
  for (let index = 0; index < 6; index += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
};

function editorFor(relative: string, line = 0): unknown {
  const uri = Uri.file(`/work/${relative}`);
  return {
    document: { uri, languageId: 'csharp', getText: () => '' },
    selections: [new Selection(new Position(line, 0), new Position(line, 0))],
    selection: new Range(new Position(line, 0), new Position(line, 0)),
  };
}

beforeEach(() => {
  resetVscodeState();
  state.folders = [{ uri: Uri.file('/work'), name: 'work', index: 0 }];
});

describe('the editor surfaces the extension registers', () => {
  it('registers one quick-fix provider for C# and XAML', () => {
    activate(makeContext() as never);

    expect(state.codeActionProviders).toHaveLength(1);
    expect(state.codeActionProviders[0].metadata).toEqual({ providedCodeActionKinds: ['quickfix'] });
  });

  it('registers a selection listener', () => {
    activate(makeContext() as never);

    expect(state.selectionListeners).toHaveLength(1);
  });
});

describe('cursor syncing', () => {
  it('is off until the page turns it on', () => {
    activate(makeContext() as never);

    expect(isSyncEnabled()).toBe(false);
  });

  it('changes nothing when the cursor moves with no panel open', async () => {
    activate(makeContext() as never);

    expect(() => fireSelectionChange(editorFor('A.cs', 4))).not.toThrow();
    await flush();
    expect(state.panels).toHaveLength(0);
  });

  it('ignores an editor outside the workspace', async () => {
    activate(makeContext() as never);

    const outside = {
      document: { uri: { scheme: 'untitled', path: '/scratch.txt' }, languageId: 'plaintext', getText: () => '' },
      selections: [new Selection(new Position(0, 0), new Position(0, 0))],
    };

    expect(() => fireSelectionChange(outside)).not.toThrow();
    expect(state.panels).toHaveLength(0);
  });
});
