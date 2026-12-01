import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PROFILE_CONTRACT, type ProfileField } from '../../src/graph/profileContract';
import {
  GENERATED_MARKER,
  installProfileResources,
  instructionsMarkdown,
  PROFILE_INSTRUCTIONS_PATH,
  PROFILE_PROMPT_PATH,
  PROFILE_REPLY_SHAPE,
  PROFILE_SKILL_PATH,
  profileResourceFiles,
  promptMarkdown,
  skillMarkdown,
} from '../../src/graph/profileResources';

const rows = (fields: ProfileField[] = PROFILE_CONTRACT): ProfileField[] =>
  fields.flatMap((field) => [field, ...rows(field.fields ?? [])]);

const ALL = rows();

/** Every dotted key path a JSON document uses, with `[]` where a list of objects intervenes. */
function pathsOf(value: unknown, prefix = ''): string[] {
  if (Array.isArray(value)) {
    const first = value[0];
    if (first === undefined || typeof first !== 'object' || first === null) {
      return [];
    }
    return pathsOf(first, `${prefix}[]`);
  }
  if (typeof value !== 'object' || value === null) {
    return [];
  }
  return Object.entries(value).flatMap(([key, child]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return [path, ...pathsOf(child, path)];
  });
}

describe('the instructions file', () => {
  it('states every row of the contract, with its meaning and what happens when it is absent', () => {
    const text = instructionsMarkdown();
    for (const row of ALL) {
      expect(text, row.path).toContain(`- ${row.path} (`);
      expect(text, row.path).toContain(row.meaning);
      expect(text, row.path).toContain(`If absent: ${row.absent}`);
    }
  });

  it('states the requiredness and the value shape of every row', () => {
    const text = instructionsMarkdown();
    for (const row of ALL) {
      expect(text, row.path).toContain(`(${row.shape}, ${row.required ? 'required' : 'optional'})`);
    }
  });

  it('applies itself to the profile file, so the rules load beside the file they judge', () => {
    const text = instructionsMarkdown();
    expect(text).toContain("applyTo: '**/csharp-xaml-graph.profile.json'");
  });
});

describe('the prompt file', () => {
  it('carries the reply shape and every key it uses is one the contract describes', () => {
    const text = promptMarkdown();
    expect(text).toContain('```json');

    const fenced = /```json\s*\r?\n([\s\S]*?)```/.exec(text);
    expect(fenced).not.toBeNull();
    expect(fenced![1].trim()).toBe(PROFILE_REPLY_SHAPE);

    const described = new Set(ALL.map((row) => row.path));
    expect(pathsOf(JSON.parse(fenced![1])).filter((path) => !described.has(path))).toEqual([]);
  });

  it('says what to leave out, so an unsure key is omitted rather than guessed', () => {
    expect(promptMarkdown()).toContain('Leave out every key you are not sure about');
  });
});

describe('the skill file', () => {
  it('names itself after its own directory, in the lowercase form the spec requires', () => {
    const text = skillMarkdown();
    expect(text).toContain('name: csharp-xaml-graph-profile');
    expect(PROFILE_SKILL_PATH).toBe('.github/skills/csharp-xaml-graph-profile/SKILL.md');
  });

  it('says the entry points also start a logic workflow, and that updates add only', () => {
    const text = skillMarkdown();
    expect(text).toContain('findings.entryPoints');
    expect(text).toContain('Logic Workflows');
    expect(text).toContain('additions only');
  });

  it('links the two files that carry the format and the reply shape', () => {
    const text = skillMarkdown();
    expect(text).toContain(PROFILE_INSTRUCTIONS_PATH);
    expect(text).toContain(PROFILE_PROMPT_PATH);
  });
});

describe('every generated file', () => {
  it('starts with frontmatter, then the marker a later update replaces it by', () => {
    for (const file of profileResourceFiles()) {
      const lines = file.content.split('\n');
      expect(lines[0], file.path).toBe('---');
      const close = lines.indexOf('---', 1);
      expect(close, file.path).toBeGreaterThan(1);
      expect(lines[close + 1], file.path).toBe(GENERATED_MARKER);
    }
  });
});

describe('installProfileResources', () => {
  let root: string | undefined;

  afterEach(() => {
    if (root) {
      rmSync(root, { recursive: true, force: true });
      root = undefined;
    }
  });

  const folder = (): string => {
    root = mkdtempSync(join(tmpdir(), 'profile-resources-'));
    return root;
  };

  it('writes the three files where the prompts link them', () => {
    const where = folder();
    const result = installProfileResources(where);

    expect(result.error).toBeUndefined();
    expect(result.written).toEqual([PROFILE_INSTRUCTIONS_PATH, PROFILE_PROMPT_PATH, PROFILE_SKILL_PATH]);
    expect(readFileSync(join(where, ...PROFILE_INSTRUCTIONS_PATH.split('/')), 'utf8')).toBe(instructionsMarkdown());
    expect(readFileSync(join(where, ...PROFILE_PROMPT_PATH.split('/')), 'utf8')).toBe(promptMarkdown());
    expect(readFileSync(join(where, ...PROFILE_SKILL_PATH.split('/')), 'utf8')).toBe(skillMarkdown());
  });

  it('reports an unchanged file rather than rewriting it', () => {
    const where = folder();
    installProfileResources(where);
    const again = installProfileResources(where);

    expect(again.written).toEqual([]);
    expect(again.unchanged).toEqual([PROFILE_INSTRUCTIONS_PATH, PROFILE_PROMPT_PATH, PROFILE_SKILL_PATH]);
  });

  it('leaves a file the reader wrote alone, because it carries no marker', () => {
    const where = folder();
    const own = join(where, ...PROFILE_PROMPT_PATH.split('/'));
    installProfileResources(where);
    writeFileSync(own, '# our own wording\n', 'utf8');

    const result = installProfileResources(where);

    expect(result.owned).toEqual([PROFILE_PROMPT_PATH]);
    expect(result.written).toEqual([]);
    expect(readFileSync(own, 'utf8')).toBe('# our own wording\n');
  });

  it('refreshes a generated file whose content is stale', () => {
    const where = folder();
    installProfileResources(where);
    const stale = join(where, ...PROFILE_SKILL_PATH.split('/'));
    writeFileSync(stale, `---\nname: csharp-xaml-graph-profile\n---\n${GENERATED_MARKER}\n\nold\n`, 'utf8');

    const result = installProfileResources(where);

    expect(result.written).toEqual([PROFILE_SKILL_PATH]);
    expect(readFileSync(stale, 'utf8')).toBe(skillMarkdown());
  });

  it('reports a folder it cannot write instead of throwing', () => {
    const where = folder();
    // `.github` is a file, so the first mkdir cannot create the directory the files live in.
    writeFileSync(join(where, '.github'), 'not a directory', 'utf8');

    const result = installProfileResources(where);

    expect(result.error?.path).toBe(PROFILE_INSTRUCTIONS_PATH);
    expect(result.error?.message.length).toBeGreaterThan(0);
  });
});
