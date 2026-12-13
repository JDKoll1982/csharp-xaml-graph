import { describe, expect, it } from 'vitest';
import { buildRefreshPrompt, buildSetupPrompt, nothingToProfile } from '../../src/graph/profilePrompt';
import type { ProfileEvidence } from '../../src/graph/model';
import type { RepositoryProfile } from '../../src/graph/profile';
import {
  PROFILE_INSTRUCTIONS_PATH,
  PROFILE_REPLY_SHAPE_PATH,
  PROFILE_SKILL_PATH,
} from '../../src/graph/profileResources';

const evidence = (partial: Partial<ProfileEvidence> = {}): ProfileEvidence => ({
  nameSuffixes: [
    { name: 'Handler', examples: ['DunnageHandler', 'PickHandler'] },
    { name: 'Screen', examples: ['HomeScreen'] },
  ],
  namePrefixes: [{ name: 'Dao_', examples: ['Dao_Part'] }],
  namespaceSegments: [
    { segment: 'Screens', types: 12 },
    { segment: 'Handlers', types: 4 },
  ],
  calls: [
    { name: 'Wire', typeArguments: 2, example: 'App/App.cs:14' },
    { name: 'Resolve', typeArguments: 1, example: 'App/View.cs:22' },
  ],
  baseTypes: ['Page', 'ObservableObject'],
  methodAttributes: ['TellCommand'],
  fieldAttributes: ['Reveal'],
  xamlRootTags: [{ tag: 'Page', files: 9 }],
  csharpFiles: 120,
  xamlFiles: 9,
  ...partial,
});

const QUESTIONS = [
  'What marks a service',
  'What marks a view model',
  'How is a type registered or resolved',
  'Which types start the application',
  'Which files should the analysis read',
];

describe('buildSetupPrompt', () => {
  it('asks every question before naming the reply file', () => {
    const prompt = buildSetupPrompt(evidence(), 'Dunnage');
    const replyAt = prompt.indexOf('Reply with one JSON object only');

    expect(replyAt).toBeGreaterThan(0);
    for (const question of QUESTIONS) {
      const at = prompt.indexOf(question);
      expect(at).toBeGreaterThan(0);
      expect(at).toBeLessThan(replyAt);
    }
  });

  it('links the reference files instead of pasting the format into the conversation', () => {
    const prompt = buildSetupPrompt(evidence(), 'Dunnage');

    expect(prompt).toContain(PROFILE_INSTRUCTIONS_PATH);
    expect(prompt).toContain(PROFILE_REPLY_SHAPE_PATH);
    expect(prompt).toContain(PROFILE_SKILL_PATH);
    // No fenced block and no contract row: the format lives in the linked files, not here.
    expect(prompt).not.toContain('```');
    expect(prompt).not.toContain('"version": 1');
    expect(prompt).not.toContain('- layers.rules[] (');
  });

  it('honours reference paths a caller supplies instead of the installed ones', () => {
    const prompt = buildSetupPrompt(evidence(), 'Dunnage', {
      instructions: 'docs/profile-format.md',
      replyShape: 'docs/profile-reply.md',
      skill: 'docs/profile-skill.md',
    });

    expect(prompt).toContain('docs/profile-format.md');
    expect(prompt).toContain('docs/profile-reply.md');
    expect(prompt).toContain('docs/profile-skill.md');
    expect(prompt).not.toContain(PROFILE_INSTRUCTIONS_PATH);
  });

  it('says the entry types it asks for also start a logic workflow', () => {
    const prompt = buildSetupPrompt(evidence(), 'Dunnage');
    expect(prompt).toContain('4. Which types start the application');
    expect(prompt).toContain('each one also starts a Logic');
    expect(prompt).toContain('Workflows sequence at its constructor');
  });

  it('quotes the repository’s own evidence for each question', () => {
    const prompt = buildSetupPrompt(evidence(), 'Dunnage');

    // A type name for the service and view-model questions.
    expect(prompt).toContain('Handler (DunnageHandler, PickHandler)');
    expect(prompt).toContain('Screen (HomeScreen)');
    expect(prompt).toContain('Dao_ (Dao_Part)');
    // A namespace segment with how many types carry it.
    expect(prompt).toContain('Screens (12 types)');
    // A call with its type-argument count and one example site.
    expect(prompt).toContain('Wire with 2 type arguments (App/App.cs:14)');
    expect(prompt).toContain('Resolve with 1 type argument (App/View.cs:22)');
    // Base types, attributes and root elements.
    expect(prompt).toContain('Page, ObservableObject');
    expect(prompt).toContain('TellCommand');
    expect(prompt).toContain('Reveal');
    expect(prompt).toContain('Page (9)');
  });

  it('says what it read, so the answer is written against a known scope', () => {
    const prompt = buildSetupPrompt(evidence(), 'Dunnage');
    expect(prompt).toContain('"Dunnage"');
    expect(prompt).toContain('120 C# files and 9 XAML files read');
  });

  it('says so plainly when the evidence is thin, instead of quoting nothing', () => {
    const prompt = buildSetupPrompt(evidence({
      nameSuffixes: [], namePrefixes: [], namespaceSegments: [], calls: [], baseTypes: [],
      methodAttributes: [], fieldAttributes: [], xamlRootTags: [],
    }), 'Dunnage');
    expect(prompt).toContain('none seen in this repository');
    expect(prompt).not.toContain('Queries about');
  });

  it('produces the nothing-to-profile sentence for a folder with no C# or XAML', () => {
    const empty = evidence({ csharpFiles: 0, xamlFiles: 0 });
    const prompt = buildSetupPrompt(empty, 'Empty');

    expect(prompt).toBe(nothingToProfile('Empty'));
    expect(prompt).toContain('no C# or XAML files in scope');
    expect(prompt).toContain('Nothing was written');
    expect(prompt).not.toContain('What marks a service');
  });
});

describe('buildRefreshPrompt', () => {
  const fullProfile: RepositoryProfile = {
    version: 1,
    repository: 'Dunnage',
    layers: { rules: [{ layer: 'service', nameSuffixes: ['Handler'] }], default: 'model' },
    links: { genericPairCalls: ['Wire'] },
    findings: { entryPoints: ['App'] },
    files: { include: ['**/*.cs'] },
  };

  it('points at the profile on disk instead of pasting a copy of it', () => {
    const prompt = buildRefreshPrompt(evidence(), fullProfile, 'Dunnage');

    expect(prompt).toContain('csharp-xaml-graph.profile.json');
    expect(prompt).toContain('Read the profile as it stands');
    expect(prompt).not.toContain('```');
    expect(prompt).not.toContain('"genericPairCalls": ["Wire"]');
  });

  it('links the reference files instead of restating the format', () => {
    const prompt = buildRefreshPrompt(evidence(), fullProfile, 'Dunnage');
    expect(prompt).toContain(PROFILE_INSTRUCTIONS_PATH);
    expect(prompt).toContain(PROFILE_REPLY_SHAPE_PATH);
    expect(prompt).toContain(PROFILE_SKILL_PATH);
    expect(prompt).not.toContain('- layers.rules[] (');
  });

  it('asks only about the parts the profile does not cover', () => {
    const partial: RepositoryProfile = { version: 1, layers: { rules: [{ layer: 'service', nameSuffixes: ['Handler'] }] } };
    const prompt = buildRefreshPrompt(evidence(), partial, 'Dunnage');

    expect(prompt).toContain('It says nothing about:');
    expect(prompt).toContain('which calls register or resolve a type');
    expect(prompt).toContain('which files are read');
    // The layer rules are covered, so they are listed as declared rather than asked about.
    expect(prompt).toContain('layer rules (1)');
    expect(prompt).not.toContain('which name endings and namespaces place a type in a layer');
  });

  it('names the workflow consequence of an entry point in what it still has to ask', () => {
    const partial: RepositoryProfile = { version: 1, layers: { rules: [{ layer: 'service', nameSuffixes: ['Handler'] }] } };
    const prompt = buildRefreshPrompt(evidence(), partial, 'Dunnage');

    expect(prompt).toContain('which types start the application');
    expect(prompt).toContain('each name also starts a Logic Workflows');
  });

  it('lists what the profile declares and still asks for what the code has gained', () => {
    const prompt = buildRefreshPrompt(evidence(), fullProfile, 'Dunnage');
    expect(prompt).toContain('- layer rules (1)');
    expect(prompt).toContain('- link detection');
    expect(prompt).toContain('- findings rules');
    expect(prompt).toContain('- file selection');
    expect(prompt).not.toContain('It says nothing about:');
    expect(prompt).toContain('Has the repository gained a convention since this profile was written?');
    // Even a complete profile is asked about new evidence, which is what a refresh is for.
    expect(prompt).toContain('Wire with 2 type arguments (App/App.cs:14)');
  });

  it('says a profile with nothing in it declares nothing yet', () => {
    const prompt = buildRefreshPrompt(evidence(), { version: 1 }, 'Dunnage');
    expect(prompt).toContain('- nothing yet');
    expect(prompt).toContain('It says nothing about:');
  });

  it('keeps every declaration, saying that additions only are wanted', () => {
    const prompt = buildRefreshPrompt(evidence(), fullProfile, 'Dunnage');
    expect(prompt).toContain('Every declaration already in the file is kept as written');
    expect(prompt).toContain('Include');
    expect(prompt).toContain('only the keys that change or are new');
  });
});
