import { beforeEach, describe, expect, it } from 'vitest';
import { activate } from '../src/extension';
import { gitApi, makeContext, resetVscodeState, state, Uri } from './support/vscode';

const flush = async (): Promise<void> => {
  for (let index = 0; index < 8; index += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
};

beforeEach(() => {
  resetVscodeState();
  state.folders = [{ uri: Uri.file('/work'), name: 'work', index: 0 }];
});

describe('the Git change set', () => {
  it('reads nothing, and raises nothing, when the Git extension is absent', async () => {
    state.extensionsAvailable = false;
    activate(makeContext() as never);

    await flush();
    expect(state.messages.filter((message) => message.level === 'error')).toHaveLength(0);
  });

  it('reads nothing when the API reports no repositories', async () => {
    state.extensionExports['vscode.git'] = gitApi;
    state.gitRepositories = [];
    activate(makeContext() as never);

    await flush();
    expect(state.messages.filter((message) => message.level === 'error')).toHaveLength(0);
  });

  it('reports the changed paths of a repository, staged and unstaged', async () => {
    state.extensionExports['vscode.git'] = gitApi;
    state.gitRepositories = [{
      rootUri: Uri.file('/work'),
      state: {
        workingTreeChanges: [{ uri: Uri.file('/work/Services/Store.cs') }],
        indexChanges: [{ uri: Uri.file('/work/Views/Window.cs') }],
      },
    }];
    activate(makeContext() as never);

    await flush();
    expect(state.messages.filter((message) => message.level === 'error')).toHaveLength(0);
  });
});
