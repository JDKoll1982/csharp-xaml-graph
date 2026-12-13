import type { ProfileEvidence } from './model';
import { PROFILE_FILE_NAME, type RepositoryProfile } from './profile';
import { PROFILE_REFERENCES, type ProfileReferences } from './profileResources';

/**
 * The two prompts the extension hands to VS Code's chat.
 *
 * Both are built from the repository's own evidence — the types, namespaces and calls the analysis
 * already saw — so a question can be answered by looking at code the developer recognises. Every
 * question comes before any proposed answer: the point of the conversation is that the developer
 * tells the extension what its conventions are, not that a model guesses and is corrected.
 *
 * Neither prompt repeats the profile format. The key contract, the reply shape and the rules for
 * answering live in reference files the extension writes into the workspace, and every prompt links
 * to them, so a format change is one edit rather than three copies that can disagree.
 */

/** At most two example names per signal, so a question stays a line rather than a list. */
const EXAMPLES = 2;

function orNone(line: string): string {
  return line.length > 0 ? line : 'none seen in this repository';
}

function quoteNames(items: { name: string; examples: string[] }[]): string {
  return orNone(items
    .map((item) => `${item.name} (${item.examples.slice(0, EXAMPLES).join(', ') || 'no example'})`)
    .join(', '));
}

function quoteSegments(items: { segment: string; types: number }[]): string {
  return orNone(items.map((item) => `${item.segment} (${item.types} ${item.types === 1 ? 'type' : 'types'})`).join(', '));
}

function quoteCalls(items: { name: string; typeArguments: number; example: string }[]): string {
  return orNone(items
    .map((item) => `${item.name} with ${item.typeArguments} `
      + `${item.typeArguments === 1 ? 'type argument' : 'type arguments'} (${item.example})`)
    .join(', '));
}

function quotePlain(items: string[]): string {
  return orNone(items.join(', '));
}

/**
 * What to say instead of a prompt when there is nothing to profile.
 *
 * A folder with no C# or XAML has no conventions to record, and writing an empty profile would leave
 * a file that looks authoritative and says nothing.
 */
export function nothingToProfile(folderName: string): string {
  return `${folderName} has no C# or XAML files in scope, so there are no conventions to record. `
    + 'Nothing was written. Add the files you want analysed, or widen csharpXamlGraph.include, and run '
    + 'the setup again.';
}

/**
 * The files both prompts point at, instead of pasting the format into the conversation.
 *
 * The format — every accepted key, the reply shape, and the rules for answering — is written into
 * the workspace by the extension, so the prompt carries only this repository's questions and the
 * evidence behind them.
 */
function referenceBlock(references: ProfileReferences): string[] {
  return [
    'Read these files before you answer. They are in this workspace and hold the format, so nothing',
    'here repeats it:',
    `- ${references.instructions}: every key the profile accepts — what it means, the shape of its`,
    '  value, whether it is required, and what the extension does when it is absent. Do not write a',
    '  key that file does not name, and do not rename or re-nest one of these.',
    `- ${references.replyShape}: the shape a reply must take.`,
    `- ${references.skill}: how to answer, including the additions-only rule an update follows.`,
  ];
}

/**
 * The setup prompt for a repository that has no profile yet.
 *
 * One question per part of the profile — what marks a service, what marks a view model, how a type
 * gets registered, what starts the application, which files matter — each quoting the evidence the
 * analysis found, followed by the reference files that hold the format and the reply shape.
 */
export function buildSetupPrompt(
  evidence: ProfileEvidence,
  folderName: string,
  references: ProfileReferences = PROFILE_REFERENCES,
): string {
  if (evidence.csharpFiles + evidence.xamlFiles === 0) {
    return nothingToProfile(folderName);
  }

  return [
    `You are writing the conventions profile for the workspace folder "${folderName}".`,
    '',
    `The file ${PROFILE_FILE_NAME} goes at the root of that folder and is committed with the code. It`,
    'records the C#/XAML conventions this repository follows, so the dependency graph places types and',
    'draws registration links by what this repository actually does rather than by a built-in guess.',
    'The Logic Workflows view reads it too: a type named under findings.entryPoints starts a sequence',
    'at its constructor.',
    '',
    ...referenceBlock(references),
    '',
    'Answer the questions below before proposing anything. Each quotes what the analysis already saw',
    'in this repository, so answer from that evidence. If a question cannot be answered from the code',
    'you can see, say so and leave that part out: an absent key keeps the built-in convention.',
    '',
    `Questions about "${folderName}" (${evidence.csharpFiles} C# files and ${evidence.xamlFiles} XAML files read)`,
    '',
    '1. What marks a service, store or other collaborator?',
    `   Type names ending in: ${quoteNames(evidence.nameSuffixes)}`,
    `   Type names starting with: ${quoteNames(evidence.namePrefixes)}`,
    '   Which of these endings and prefixes mean "a collaborator", and which mean "plain data"?',
    '',
    '2. What marks a view model, and where do view models live?',
    `   Namespaces seen: ${quoteSegments(evidence.namespaceSegments)}`,
    '   A namespace on its own is a weak signal: row models and navigation payloads often sit beside',
    '   the view models that own them. Which namespaces hold view models, and what endings mark data',
    '   that must stay a model even there?',
    '',
    '3. How is a type registered or resolved?',
    `   Calls seen: ${quoteCalls(evidence.calls)}`,
    '   Which of these calls register a type with the container, which pair a type with what it',
    '   resolves, and which read a service out of the container at run time?',
    '',
    '4. Which types start the application, and which base types add nothing to bind to?',
    `   Base types declared here: ${quotePlain(evidence.baseTypes)}`,
    `   Attributes on methods: ${quotePlain(evidence.methodAttributes)}`,
    `   Attributes on fields: ${quotePlain(evidence.fieldAttributes)}`,
    '   Name every type that begins work when the application starts: each one also starts a Logic',
    '   Workflows sequence at its constructor. Then say which base types are framework types that',
    '   declare no application members, and which attributes make the compiler generate a member a',
    '   binding may name.',
    '',
    '5. Which files should the analysis read?',
    '   State any folder that holds generated, vendored or sample code which should stay out.',
    `   XAML root elements seen: ${quotePlain(evidence.xamlRootTags.map((tag) => `${tag.tag} (${tag.files})`))}`,
    '',
    `Reply with one JSON object only, in the shape given in ${references.replyShape}, and nothing else.`,
  ].join('\n');
}

/**
 * The refresh prompt for a repository that already has a profile.
 *
 * It names the profile on disk, states which parts of the format it does not cover, and asks for
 * conventions the code has gained since. Additions only: a declaration the profile already holds is
 * kept, because a refresh that dropped one would quietly change how the graph reads the repository.
 */
export function buildRefreshPrompt(
  evidence: ProfileEvidence,
  profile: RepositoryProfile,
  folderName: string,
  references: ProfileReferences = PROFILE_REFERENCES,
): string {
  const covered: string[] = [];
  if (profile.layers?.rules?.length) {
    covered.push(`layer rules (${profile.layers.rules.length})`);
  }
  if (profile.links) {
    covered.push('link detection');
  }
  if (profile.findings) {
    covered.push('findings rules');
  }
  if (profile.files) {
    covered.push('file selection');
  }

  const uncovered: string[] = [];
  if (!profile.layers?.rules?.length) {
    uncovered.push('which name endings and namespaces place a type in a layer');
  }
  if (!profile.links) {
    uncovered.push('which calls register or resolve a type');
  }
  if (!profile.findings) {
    uncovered.push('which types start the application (each name also starts a Logic Workflows '
      + 'sequence at its constructor), which bases are transparent, and which members are '
      + 'generated');
  }
  if (!profile.files) {
    uncovered.push('which files are read');
  }

  const lines = [
    `The workspace folder "${folderName}" already has a conventions profile at ${PROFILE_FILE_NAME}.`,
    '',
    'It currently declares:',
    ...(covered.length > 0 ? covered.map((entry) => `- ${entry}`) : ['- nothing yet']),
    '',
    `Read the profile as it stands from ${PROFILE_FILE_NAME} at the root of "${folderName}" before`,
    'proposing anything. That file is what this conversation extends, so quote it rather than this',
    'message.',
  ];

  if (uncovered.length > 0) {
    lines.push(
      '',
      'It says nothing about:',
      ...uncovered.map((entry) => `- ${entry}`),
    );
  }

  lines.push(
    '',
    ...referenceBlock(references),
    '',
    'Answer from the evidence below before proposing anything:',
    `- Calls seen now: ${quoteCalls(evidence.calls)}`,
    `- Type names ending in: ${quoteNames(evidence.nameSuffixes)}`,
    `- Namespaces seen: ${quoteSegments(evidence.namespaceSegments)}`,
    `- Base types declared here: ${quotePlain(evidence.baseTypes)}`,
    '',
    'Has the repository gained a convention since this profile was written? Look for registration',
    'calls, type-name endings, namespace segments and attributes that no declaration above covers,',
    'and propose only the additions. Every declaration already in the file is kept as written, so a',
    'key you leave out stays exactly as it is.',
    '',
    `Reply with the additions as one JSON object in the shape given in ${references.replyShape}. Include`,
    'only the keys that change or are new.',
  );

  return lines.join('\n');
}
