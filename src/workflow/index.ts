import type { CSharpFile } from '../graph/csharp/parser';
import type { XamlFile } from '../graph/xaml/parser';
import { callKey, indexCalls } from './calls';
import { discoverEntryPoints } from './entrypoints';
import { evaluateRisks } from './risks';
import { sequenceId } from './tree';
import { walkSequence } from './walk';
import type { DrawnSequence, MethodCall, MethodKey, WorkflowIndex } from './model';

/** What the normal analysis hands over to build the workflow index. */
export interface WorkflowIndexInput {
  /** The analysed file list, for the on-demand reader. */
  files: string[];
  /** Every parsed C# file, whose `methodCalls` carry the workflow's call records. */
  parsed: CSharpFile[];
  /** Every parsed XAML file, whose handler names and command bindings prove entry points. */
  xaml: XamlFile[];
  /** The type names the profile says start the application; each starts a sequence at its ctor. */
  entryTypes?: Iterable<string>;
}

/**
 * Indexes the collected calls, builds the method table for resolution, and discovers the entry
 * points. The tree is built later on demand from `entryPoints` and `files`.
 */
export function buildWorkflowIndex(input: WorkflowIndexInput): WorkflowIndex {
  const calls: MethodCall[] = [];
  for (const file of input.parsed) {
    for (const record of file.methodCalls ?? []) {
      calls.push({ ...record, file: file.path });
    }
  }

  const methods = new Map<string, MethodKey>();
  for (const file of input.parsed) {
    for (const type of file.types) {
      for (const method of type.methods) {
        const key: MethodKey = { type: type.fullName, method: method.name };
        methods.set(callKey(key.type, key.method), key);
      }
      if (type.constructors.length > 0) {
        methods.set(callKey(type.fullName, 'ctor'), { type: type.fullName, method: 'ctor' });
      }
    }
  }

  const typeFiles = new Map<string, string>();
  for (const file of input.parsed) {
    for (const type of file.types) {
      typeFiles.set(type.fullName, file.path);
    }
  }

  return {
    calls: indexCalls(calls),
    methods,
    typeFiles,
    entryPoints: discoverEntryPoints(input.parsed, input.xaml, input.entryTypes),
    files: input.files,
    analysisAt: Date.now(),
  };
}

/**
 * Opens one sequence: reads only the files the sequence touches, and returns the drawn sequence the
 * page shows.
 */
export async function openSequence(
  index: WorkflowIndex,
  id: string,
  read: (path: string) => Promise<string>,
  projectText?: string,
): Promise<DrawnSequence> {
  const entry = index.entryPoints.find(
    (candidate) => sequenceId(candidate.file, candidate.type, candidate.method) === id,
  );
  if (!entry) {
    throw new Error(`Unknown sequence: ${id}`);
  }

  // The walk reads each file once; keeping the text lets the risk rules read it without a re-read.
  const sources = new Map<string, string>();
  const drawn = await walkSequence(index, entry, id, async (file) => {
    const text = await read(file);
    sources.set(file, text);
    return text;
  });
  drawn.riskSpots = evaluateRisks(drawn.steps, sources, projectText);
  return drawn;
}
