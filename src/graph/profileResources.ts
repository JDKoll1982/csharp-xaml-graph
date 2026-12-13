import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { applyFolderCase, detectFolderCase, githubFolderNames, toWorkspacePath } from '../ai/resources';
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

/** Workspace-relative path of the skill that says how to answer the questions. */
export const PROFILE_SKILL_PATH = '.github/skills/csharp-xaml-graph-profile/SKILL.md';

/** Workspace-relative path of the reply shape, a reference the skill links to. */
export const PROFILE_REPLY_SHAPE_PATH =
  '.github/skills/csharp-xaml-graph-profile/references/reply-shape.md';

/** Workspace-relative path of the skill's evidence-gathering script. */
export const PROFILE_SCRIPT_PATH =
  '.github/skills/csharp-xaml-graph-profile/scripts/Get-ProfileEvidence.ps1';

/**
 * Prompt files this extension used to generate.
 *
 * A prompt runs only in VS Code's Local harness, which is deprecated, so the reply shape is a skill
 * reference instead. An upgrade deletes a stale prompt here, but only while it still carries the
 * generated marker: a file the reader wrote belongs to the repository.
 */
export const PROFILE_OBSOLETE_PATHS = ['.github/prompts/csharp-xaml-graph-profile.prompt.md'];

/** The reference paths, handed to the prompt builder so no prompt has a path written twice. */
export interface ProfileReferences {
  instructions: string;
  replyShape: string;
  skill: string;
}

export const PROFILE_REFERENCES: ProfileReferences = {
  instructions: PROFILE_INSTRUCTIONS_PATH,
  replyShape: PROFILE_REPLY_SHAPE_PATH,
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

/** The marker a generated script carries, so a later update replaces only what it wrote. */
export const SCRIPT_MARKER =
  '# csharp-xaml-graph: generated script; edits are replaced on the next update.';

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

/** The reply shape as a skill reference: a format, not an answer, so it is not part of a question. */
export function replyShapeMarkdown(): string {
  return document(
    [
      "description: 'The shape a C#/XAML conventions profile reply must take: one JSON object, keys limited to the accepted format.'",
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

/** The skill's evidence script: what the profile questions are answered from. */
export function profileScript(): string {
  return `${SCRIPT_MARKER}
<#
.SYNOPSIS
    Prints the evidence a C#/XAML conventions profile is built from.

.DESCRIPTION
    Runs the headless CLI and reports the conventions and dependency counts per category, plus whether
    a profile already exists, so the profile questions in the conversation can be answered from real
    evidence instead of a guess. Nothing about a repository is hardcoded.

.PARAMETER RepoPath
    Repository to inspect. Defaults to the current directory.

.PARAMETER CliPath
    Path to out/query.js. Defaults to $env:CSHARP_XAML_GRAPH_CLI, then a local out/query.js, then the
    newest installed extension folder that ships one.

.EXAMPLE
    pwsh -File Get-ProfileEvidence.ps1 -RepoPath .
#>
[CmdletBinding()]
param(
    [Parameter()][string]$RepoPath = (Get-Location).Path,
    [Parameter()][string]$CliPath
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Resolve-Cli {
    param([string]$Explicit)

    if ($Explicit) {
        if (-not (Test-Path -LiteralPath $Explicit)) { throw "CLI not found: $Explicit" }
        return (Resolve-Path -LiteralPath $Explicit).Path
    }
    if ($env:CSHARP_XAML_GRAPH_CLI -and (Test-Path -LiteralPath $env:CSHARP_XAML_GRAPH_CLI)) {
        return (Resolve-Path -LiteralPath $env:CSHARP_XAML_GRAPH_CLI).Path
    }
    $local = Join-Path (Get-Location) 'out/query.js'
    if (Test-Path -LiteralPath $local) { return (Resolve-Path -LiteralPath $local).Path }

    $roots = @(
        $env:VSCODE_EXTENSIONS,
        (Join-Path $HOME '.vscode/extensions'),
        (Join-Path $HOME '.vscode-insiders/extensions'),
        (Join-Path $HOME '.vscode-server/extensions')
    ) | Where-Object { $_ -and (Test-Path -LiteralPath $_) }

    foreach ($root in $roots) {
        foreach ($folder in (Get-ChildItem -LiteralPath $root -Directory -Filter '*csharp-xaml-graph*' -ErrorAction SilentlyContinue | Sort-Object Name -Descending)) {
            $candidate = Join-Path $folder.FullName 'out/query.js'
            if (Test-Path -LiteralPath $candidate) { return $candidate }
        }
    }

    throw 'out/query.js not found. Build it with npm run compile in the extension checkout, pass -CliPath, or set CSHARP_XAML_GRAPH_CLI.'
}

if (-not (Test-Path -LiteralPath $RepoPath)) { throw "Repository not found: $RepoPath" }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'node is not on PATH.' }

$repository = (Resolve-Path -LiteralPath $RepoPath).Path
$cli = Resolve-Cli -Explicit $CliPath
$profilePath = Join-Path $repository 'csharp-xaml-graph.profile.json'

'profile:    {0}' -f $(if (Test-Path -LiteralPath $profilePath) { $profilePath } else { '(none yet)' })

$raw = & node $cli $repository --conventions
if ($LASTEXITCODE -ne 0) { throw "The CLI exited with code $LASTEXITCODE." }

# The CLI answers with one object: totalMatches, truncated, and the violations it kept.
$payload = $raw | ConvertFrom-Json
$violations = @()
if ($null -ne $payload.PSObject.Properties['violations']) { $violations = @($payload.violations) }

if ($null -ne $payload.PSObject.Properties['totalMatches']) {
    'conventions: {0} violation(s) found, {1} listed' -f $payload.totalMatches, $violations.Count
}
else {
    'conventions: {0} violation(s)' -f $violations.Count
}
if ($null -ne $payload.PSObject.Properties['truncated'] -and $payload.truncated) {
    'note: the list was truncated; raise --limit to see every violation.'
}

$violations |
    Group-Object category |
    Sort-Object Count -Descending |
    ForEach-Object { '  {0,-24} {1}' -f $_.Name, $_.Count }

''
'Answer the profile questions from the evidence quoted in the conversation. Never invent a type, call, attribute or root element it does not show.'
`;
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
      `- Reply with one JSON object only, in the shape given in \`${PROFILE_REPLY_SHAPE_PATH}\`. Leave out a key`,
      '  you are not sure about: an absent key keeps the built-in convention.',
      '- When a profile already exists, propose additions only. Every declaration already in the file is',
      '  kept as written, so a key you leave out stays exactly as it is.',
      '',
      '## Scripts',
      '',
      '`scripts/Get-ProfileEvidence.ps1` prints the conventions counts per category and whether a profile',
      'already exists. Use it when the conversation has not quoted enough evidence to answer a question.',
      '',
      '```powershell',
      'pwsh -File scripts/Get-ProfileEvidence.ps1 -RepoPath .',
      '```',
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
  /** The line that proves the extension wrote the file, so a reader's own file is never replaced. */
  marker: string;
}

/** The four files, in the order they are written. */
export function profileResourceFiles(): ProfileResourceFile[] {
  return [
    { path: PROFILE_INSTRUCTIONS_PATH, content: instructionsMarkdown(), marker: GENERATED_MARKER },
    { path: PROFILE_SKILL_PATH, content: skillMarkdown(), marker: GENERATED_MARKER },
    { path: PROFILE_REPLY_SHAPE_PATH, content: replyShapeMarkdown(), marker: GENERATED_MARKER },
    { path: PROFILE_SCRIPT_PATH, content: profileScript(), marker: SCRIPT_MARKER },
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
  /** Stale generated files to delete, so an upgrade leaves no duplicate of a shipped skill. */
  obsolete: string[];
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
  const plan: ResourcePlan = { writes: [], unchanged: [], owned: [], obsolete: [] };

  for (const file of profileResourceFiles()) {
    const existing = await read(file.path);

    if (existing !== undefined && !existing.includes(file.marker)) {
      plan.owned.push(file.path);
      continue;
    }
    if (existing === file.content) {
      plan.unchanged.push(file.path);
      continue;
    }
    plan.writes.push(file);
  }

  for (const path of PROFILE_OBSOLETE_PATHS) {
    const existing = await read(path);
    if (existing !== undefined && existing.includes(GENERATED_MARKER)) {
      plan.obsolete.push(path);
    }
  }

  return plan;
}

/** What a folder install did, including the first failure. */
export interface ResourceInstallResult extends Omit<ResourcePlan, 'writes' | 'obsolete'> {
  /** Files written or refreshed. */
  written: string[];
  /** Stale generated files deleted. */
  removed: string[];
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
  const result: ResourceInstallResult = { written: [], unchanged: [], owned: [], removed: [] };
  // A checkout that already holds `Skills` must not be given a second `skills`: on a case-sensitive
  // filesystem the two are different folders, and the skill text would point at the empty one.
  const casing = detectFolderCase(githubFolderNames(root));
  const diskPath = (rel: string): string => resourcePath(root, toWorkspacePath(rel, casing));

  for (const file of profileResourceFiles()) {
    const target = diskPath(file.path);
    const relative = toWorkspacePath(file.path, casing);
    const existing = readOrUndefined(target);

    if (existing !== undefined && !existing.includes(file.marker)) {
      result.owned.push(relative);
      continue;
    }
    // Compare against the cased text: a file that still spells a folder the way this checkout does
    // not is stale, even though its words are the same.
    const content = applyFolderCase(file.content, casing);
    if (existing === content) {
      result.unchanged.push(relative);
      continue;
    }

    try {
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, content, 'utf8');
      result.written.push(relative);
    } catch (error) {
      return { ...result, error: { path: relative, message: (error as Error).message } };
    }
  }

  for (const path of PROFILE_OBSOLETE_PATHS) {
    const target = diskPath(path);
    const existing = readOrUndefined(target);
    if (existing === undefined || !existing.includes(GENERATED_MARKER)) {
      continue;
    }
    try {
      unlinkSync(target);
      result.removed.push(path);
    } catch {
      // A stale file that cannot be removed is reported by its absence from `removed`, not fatal.
    }
  }

  return result;
}
