import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PROFILE_FILE_NAME } from './profile';
import { renderContract } from './profileContract';

/**
 * The reference files the profile prompts link to instead of pasting their content.
 *
 * The prompts ask the repository's own questions and quote the evidence they were built from; the
 * format they must obey — every accepted key, and the shape of a reply — lives in these files. They
 * are workspace-relative because that is the only place chat can open them, and they are written by
 * the extension so a repository gets them without the reader copying anything.
 */

/** Workspace-relative path of the instructions file that states the whole profile format. */
export const PROFILE_INSTRUCTIONS_PATH = '.github/instructions/csharp-xaml-graph-profile.instructions.md';

/** Workspace-relative path of the prompt file that holds the reply shape. */
export const PROFILE_PROMPT_PATH = '.github/prompts/csharp-xaml-graph-profile.prompt.md';

/** Workspace-relative path of the skill that says how to answer the questions. */
export const PROFILE_SKILL_PATH = '.github/skills/csharp-xaml-graph-profile/SKILL.md';

/** The three paths, handed to the prompt builder so no prompt has a path written twice. */
export interface ProfileReferences {
  instructions: string;
  prompt: string;
  skill: string;
}

export const PROFILE_REFERENCES: ProfileReferences = {
  instructions: PROFILE_INSTRUCTIONS_PATH,
  prompt: PROFILE_PROMPT_PATH,
  skill: PROFILE_SKILL_PATH,
};

/**
 * The first line after the frontmatter of every generated file.
 *
 * It is what lets a later update replace a file the extension wrote without touching one the reader
 * edited: a file without this line belongs to the repository.
 */
export const GENERATED_MARKER =
  '<!-- csharp-xaml-graph: generated reference file; edits are replaced on the next update. -->';

/** The shape a reply must take. It is a format, not an answer, so it is not part of a question. */
export const PROFILE_REPLY_SHAPE = JSON.stringify({
  version: 1,
  repository: '<the folder name>',
  layers: {
    rules: [
      { layer: 'service', nameSuffixes: ['Handler'], namespaceSegments: ['Services'] },
      { layer: 'viewmodel', nameSuffixes: ['Screen'] },
    ],
    default: 'model',
  },
  links: {
    genericPairCalls: ['Configure'],
    typeofPairCalls: ['RegisterRoute'],
    dependencyPropertyCall: ['Register', 'RegisterAttached'],
    addCallPattern: '^Add[A-Z]',
    serviceLocator: ['GetService'],
    dataContextCasts: ['is', 'as'],
  },
  findings: {
    entryPoints: ['App', 'Program'],
    transparentBases: ['Page', 'UserControl'],
    generatedMembers: [{ attribute: 'RelayCommand', on: 'method', form: 'commandSuffix' }],
  },
  files: { include: ['**/*.cs', '**/*.xaml'], exclude: ['**/obj/**'] },
}, null, 2);

/** Frontmatter, then the marker, then the body: a generated file always has this shape. */
function document(frontmatter: string[], body: string[]): string {
  return ['---', ...frontmatter, '---', GENERATED_MARKER, '', ...body, ''].join('\n');
}

/** The instructions file: every key the profile accepts, rendered from the contract table. */
export function instructionsMarkdown(): string {
  return document(
    [
      `description: 'Every key a C#/XAML conventions profile (${PROFILE_FILE_NAME}) accepts, with its shape, requiredness and fallback.'`,
      `applyTo: '**/${PROFILE_FILE_NAME}'`,
    ],
    [
      '# The conventions profile format',
      '',
      'Every key the profile accepts is described below: what it means, the shape of its value,',
      'whether it is required, and what the extension does when it is absent. Do not write a key this',
      'file does not name, and do not rename or re-nest one of these.',
      '',
      renderContract(),
    ],
  );
}

/** The prompt file: the shape a reply must take, and nothing about this repository. */
export function promptMarkdown(): string {
  return document(
    [
      'description: \'The shape a C#/XAML conventions profile reply must take: one JSON object, keys limited to the accepted format\'',
      'mode: agent',
    ],
    [
      '# The reply shape',
      '',
      'Reply with one JSON object only, in this shape. Leave out every key you are not sure about: an',
      'absent key keeps the built-in convention.',
      '',
      '```json',
      PROFILE_REPLY_SHAPE,
      '```',
    ],
  );
}

/** The skill: how to answer the questions, shared by the create and the update conversation. */
export function skillMarkdown(): string {
  return document(
    [
      'name: csharp-xaml-graph-profile',
      "description: 'Records or extends the C#/XAML conventions profile (csharp-xaml-graph.profile.json) from a repository''s own evidence. Use when asked to set up or update the profile for the C#/XAML Dependency Graph extension.'",
    ],
    [
      '# C#/XAML conventions profile',
      '',
      `The profile is ${PROFILE_FILE_NAME} at the root of the workspace folder. It is committed with the code.`,
      '',
      '## How to answer',
      '',
      '- Answer the questions asked in the conversation from the evidence quoted there. Never invent a',
      '  type, call, attribute or root element the evidence does not show.',
      `- Read \`${PROFILE_INSTRUCTIONS_PATH}\` for every key the profile accepts. Do not write a key that`,
      '  file does not name, and do not rename or re-nest one of these.',
      `- Reply with one JSON object only, in the shape given in \`${PROFILE_PROMPT_PATH}\`. Leave out a key`,
      '  you are not sure about: an absent key keeps the built-in convention.',
      '- When a profile already exists, propose additions only. Every declaration already in the file is',
      '  kept as written, so a key you leave out stays exactly as it is.',
      '',
      '## What reads the profile',
      '',
      '- `layers` places types in the dependency graph, `links` recognises how a type is registered,',
      '  resolved or bound, and `files` decides what is read.',
      '- `findings.entryPoints` names the types that start the application. The Logic Workflows view',
      '  also starts a sequence at the constructor of each type named there, so a type that begins work',
      '  when the application starts belongs in that list even when the graph already reads it.',
      '- `findings.transparentBases` names base types that declare no application members, and',
      '  `findings.generatedMembers` names attributes that make the compiler generate a bindable member.',
    ],
  );
}

/** One generated file: where it goes, relative to the workspace root, and what it holds. */
export interface ProfileResourceFile {
  path: string;
  content: string;
}

/** The three files, in the order they are written. */
export function profileResourceFiles(): ProfileResourceFile[] {
  return [
    { path: PROFILE_INSTRUCTIONS_PATH, content: instructionsMarkdown() },
    { path: PROFILE_PROMPT_PATH, content: promptMarkdown() },
    { path: PROFILE_SKILL_PATH, content: skillMarkdown() },
  ];
}

/** What an install did, so a caller can say what was left alone and why. */
export interface ResourcePlan {
  /** Files that must be written to hold the current content. */
  writes: ProfileResourceFile[];
  /** Files already holding exactly this content. */
  unchanged: string[];
  /** Files the reader owns, because they carry no generated marker: never touched. */
  owned: string[];
}

/** Reads one file's text, or undefined when it is absent. Async so the editor's filesystem can answer. */
export type ResourceReader = (path: string) => string | undefined | Promise<string | undefined>;

/**
 * Decides what to write, given whatever is already there.
 *
 * The decision is separate from the writing so the editor's filesystem and a plain folder reach the
 * same answer: a missing file is created, a generated file is refreshed, and a file without the
 * marker belongs to the repository and is left alone.
 */
export async function planProfileResources(read: ResourceReader): Promise<ResourcePlan> {
  const plan: ResourcePlan = { writes: [], unchanged: [], owned: [] };

  for (const file of profileResourceFiles()) {
    const existing = await read(file.path);

    if (existing !== undefined && !existing.includes(GENERATED_MARKER)) {
      plan.owned.push(file.path);
      continue;
    }
    if (existing === file.content) {
      plan.unchanged.push(file.path);
      continue;
    }
    plan.writes.push(file);
  }

  return plan;
}

/** What a folder install did, including the first failure. */
export interface ResourceInstallResult extends Omit<ResourcePlan, 'writes'> {
  /** Files written or refreshed. */
  written: string[];
  /** The first file that could not be written, with the reason. */
  error?: { path: string; message: string };
}

function readOrUndefined(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return undefined;
  }
}

/** Turns a workspace-relative path into a platform path below `root`. */
function resourcePath(root: string, path: string): string {
  return join(root, ...path.split('/'));
}

/**
 * Writes the three reference files beside the repository's code, for a caller with a plain folder.
 *
 * A read-only folder is reported rather than thrown, and the prompts still name the paths: a reader
 * whose folder refuses them is told which file was refused.
 */
export function installProfileResources(root: string): ResourceInstallResult {
  const result: ResourceInstallResult = { written: [], unchanged: [], owned: [] };

  for (const file of profileResourceFiles()) {
    const target = resourcePath(root, file.path);
    const existing = readOrUndefined(target);

    if (existing !== undefined && !existing.includes(GENERATED_MARKER)) {
      result.owned.push(file.path);
      continue;
    }
    if (existing === file.content) {
      result.unchanged.push(file.path);
      continue;
    }

    try {
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, file.content, 'utf8');
      result.written.push(file.path);
    } catch (error) {
      return { ...result, error: { path: file.path, message: (error as Error).message } };
    }
  }

  return result;
}
