import { beforeEach, describe, expect, it } from 'vitest';
import { activate } from '../src/extension';
import { Position, Range, Uri, makeContext, resetVscodeState, state } from './support/vscode';

const flush = async (): Promise<void> => {
  for (let index = 0; index < 10; index += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
};

const SOURCE = `namespace Src
{
    public class Holder
    {
        private int count = 0;

        public int Read() => count;
    }
}`;

function workspace(): void {
  const folder = '/work';
  state.folders = [{ uri: Uri.file(folder), name: 'work', index: 0 }];
  const paths = ['Src/Holder.cs', 'Src/Holder.csproj'];
  state.fileContents[`${folder}/Src/Holder.cs`] = SOURCE;
  state.fileContents[`${folder}/Src/Holder.csproj`] = '<Project Sdk="Microsoft.NET.Sdk"></Project>';
  state.findFilesResult = paths.map((path) => Uri.file(`${folder}/${path}`));
}

function documentFor(text: string, line: number): unknown {
  return {
    uri: Uri.file('/work/Src/Holder.cs'),
    getText: () => text,
    lineAt: (index: number) => ({ text: text.split(/\r?\n/)[index] ?? '' }),
  };
}

interface Provider {
  provideCodeActions(document: unknown, range: unknown): { title: string; edit?: { replacements: unknown[] } }[];
}

const provider = (): Provider => state.codeActionProviders[0].provider as Provider;

beforeEach(() => {
  resetVscodeState();
  workspace();
});

describe('the quick-fix provider', () => {
  it('offers a fix for a private field that is not prefixed, on its own line', async () => {
    activate(makeContext(process.cwd()) as never);
    await state.commandHandlers['csharpXamlGraph.show']();
    await flush();

    const actions = provider().provideCodeActions(documentFor(SOURCE, 5), new Range(new Position(4, 8), new Position(4, 8)));

    const fix = actions.find((action) => action.title.includes('_count'));
    expect(fix).toBeDefined();
    expect(fix?.edit?.replacements).toHaveLength(1);
  });

  it('offers nothing on a line with no violation', async () => {
    activate(makeContext(process.cwd()) as never);
    await state.commandHandlers['csharpXamlGraph.show']();
    await flush();

    const actions = provider().provideCodeActions(documentFor(SOURCE, 2), new Range(new Position(1, 0), new Position(1, 0)));

    expect(actions).toEqual([]);
  });

  it('offers nothing when the document no longer looks like the violation', async () => {
    activate(makeContext(process.cwd()) as never);
    await state.commandHandlers['csharpXamlGraph.show']();
    await flush();

    // Same file and line, but the field has already been renamed.
    const renamed = SOURCE.replace('count = 0', '_count = 0');
    const actions = provider().provideCodeActions(documentFor(renamed, 5), new Range(new Position(4, 8), new Position(4, 8)));

    expect(actions).toEqual([]);
  });

  it('offers nothing before any analysis has run', () => {
    activate(makeContext(process.cwd()) as never);

    const actions = provider().provideCodeActions(documentFor(SOURCE, 5), new Range(new Position(4, 8), new Position(4, 8)));

    expect(actions).toEqual([]);
  });
});
