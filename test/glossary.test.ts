import { describe, expect, it } from 'vitest';
import {
  CLEANUP_RULES,
  GLOSSARY_CLEANUP_FILE,
  GLOSSARY_CONVENTIONS_FILE,
  GLOSSARY_MARKER,
  GLOSSARY_RISKS_FILE,
  cleanupGlossary,
  conventionsGlossary,
  glossaryFiles,
  planGlossary,
  risksGlossary,
} from '../src/glossary';
import { CONVENTION_RULES } from '../src/conventions/catalog';
import { FINDING_LABEL, type FindingKind } from '../src/graph/model';
import { RISK_RULES } from '../src/workflow/riskCatalog';

describe('the AI glossary', () => {
  it('is three Markdown files at the workspace root, each marked as generated', () => {
    const files = glossaryFiles();
    expect(files.map((file) => file.name)).toEqual([
      GLOSSARY_CONVENTIONS_FILE,
      GLOSSARY_RISKS_FILE,
      GLOSSARY_CLEANUP_FILE,
    ]);
    for (const file of files) {
      expect(file.name.endsWith('.md')).toBe(true);
      expect(file.name).not.toContain('/');
      expect(file.content.startsWith(GLOSSARY_MARKER)).toBe(true);
      expect(file.content.length).toBeGreaterThan(500);
    }
  });

  it('describes every convention rule the extension can report', () => {
    const document = conventionsGlossary();
    for (const rule of CONVENTION_RULES) {
      expect(document, rule.id).toContain(`### \`${rule.id}\` — ${rule.title}`);
      expect(document, rule.id).toContain(rule.statement);
      expect(document, rule.id).toContain(rule.measure);
      for (const source of rule.sources) {
        expect(document, `${rule.id} ${source.url}`).toContain(source.url);
      }
    }
  });

  it('describes every risk rule, with the construct each one points at', () => {
    const document = risksGlossary();
    for (const rule of RISK_RULES) {
      expect(document, rule.id).toContain(`### \`${rule.id}\` — ${rule.title}`);
      expect(document, rule.id).toContain(`\`${rule.severity}\``);
      expect(document, rule.id).toContain(rule.measure);
      expect(document, rule.id).toContain(rule.location);
      for (const source of rule.sources) {
        expect(document, `${rule.id} ${source.url}`).toContain(source.url);
      }
    }
  });

  it('describes every cleanup finding kind the graph can report', () => {
    const document = cleanupGlossary();
    const kinds = Object.keys(FINDING_LABEL) as FindingKind[];
    expect(CLEANUP_RULES.map((rule) => rule.id).sort()).toEqual([...kinds].sort());
    for (const kind of kinds) {
      expect(document, kind).toContain(`### \`${kind}\` — `);
    }
  });

  it('plans a write for each file, an unchanged file, and leaves an edited one alone', async () => {
    const empty = await planGlossary(() => undefined);
    expect(empty.writes.map((file) => file.name)).toEqual(glossaryFiles().map((file) => file.name));
    expect(empty.unchanged).toEqual([]);
    expect(empty.owned).toEqual([]);

    const written = new Map(glossaryFiles().map((file) => [file.name, file.content]));
    const fresh = await planGlossary((name) => written.get(name));
    expect(fresh.writes).toEqual([]);
    expect(fresh.unchanged).toHaveLength(3);

    const edited = await planGlossary((name) => (name === GLOSSARY_RISKS_FILE ? '# my notes\n' : undefined));
    expect(edited.owned).toEqual([GLOSSARY_RISKS_FILE]);
    expect(edited.writes.map((file) => file.name)).toEqual([GLOSSARY_CONVENTIONS_FILE, GLOSSARY_CLEANUP_FILE]);
  });
});
