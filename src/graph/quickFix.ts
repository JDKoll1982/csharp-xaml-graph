/**
 * The corrections this extension can make for a violation it reported (FR-045 to FR-047).
 *
 * Only four rules have one deterministic correction. Each fix answers with the exact line and the
 * exact text it replaces, so the caller builds the edit without parsing anything again, and so a test
 * can prove the edit touches nothing else on the line.
 *
 * A rule whose correction needs evidence the document does not carry gets no fix at all: a guessed
 * replacement is worse than none.
 */
import type { ConventionViolation } from '../conventions/scan';

/** One replacement: the one-based line, the exact text to find there, and what it becomes. */
export interface QuickFixEdit {
  line: number;
  from: string;
  to: string;
}

export interface QuickFix {
  title: string;
  edits: QuickFixEdit[];
}

/** The rules this module answers, and nothing else (FR-045). */
export const FIXABLE_RULES = [
  'naming.private-field-underscore',
  'naming.async-suffix',
  'layout.file-scoped-namespace',
  'xaml.themeresource-colours',
] as const;

/** The identifier a violation's detail names in backticks, if it names one. */
function namedInDetail(detail: string): string | undefined {
  const match = /`([^`]+)`/.exec(detail);
  return match?.[1];
}

function lineAt(text: string, line: number): string | undefined {
  return text.split(/\r?\n/)[line - 1];
}

/**
 * The quick fix for one violation, or undefined when this rule has no deterministic correction or
 * the document no longer looks like the violation described.
 */
export function quickFixFor(violation: ConventionViolation, text: string): QuickFix | undefined {
  switch (violation.rule) {
    case 'naming.private-field-underscore': {
      const name = namedInDetail(violation.detail);
      if (!name || name.startsWith('_')) {
        return undefined;
      }
      const line = lineAt(text, violation.line);
      if (!line || !new RegExp(`\\b${name}\\b`).test(line)) {
        return undefined;
      }
      return {
        title: `Rename \`${name}\` to \`_${name}\``,
        edits: [{ line: violation.line, from: name, to: `_${name}` }],
      };
    }

    case 'naming.async-suffix': {
      const name = namedInDetail(violation.detail);
      if (!name || name.endsWith('Async')) {
        return undefined;
      }
      const line = lineAt(text, violation.line);
      if (!line || !line.includes(`${name}(`)) {
        return undefined;
      }
      return {
        title: `Rename \`${name}\` to \`${name}Async\``,
        edits: [{ line: violation.line, from: `${name}(`, to: `${name}Async(` }],
      };
    }

    case 'layout.file-scoped-namespace': {
      const line = lineAt(text, violation.line);
      const match = line ? /^(\s*namespace\s+[A-Za-z_][A-Za-z0-9_.]*)\s*\{?\s*$/.exec(line) : null;
      if (!line || !match) {
        return undefined;
      }
      const lines = text.split(/\r?\n/);
      // The brace that closes the namespace: the last non-blank line, and only when it is a brace.
      let close = -1;
      for (let index = lines.length - 1; index > violation.line; index -= 1) {
        if (lines[index].trim().length > 0) {
          close = index;
          break;
        }
      }
      if (close < 0 || lines[close].trim() !== '}') {
        return undefined;
      }
      return {
        title: 'Convert to a file-scoped namespace',
        edits: [
          { line: violation.line, from: line, to: `${match[1]};` },
          { line: close + 1, from: lines[close], to: '' },
        ],
      };
    }

    case 'xaml.themeresource-colours': {
      const colour = namedInDetail(violation.detail);
      const line = lineAt(text, violation.line);
      if (!colour || !line || !line.includes(colour)) {
        return undefined;
      }
      const resource = themeResourceFor(colour, text);
      if (!resource) {
        // No resource defines this colour in the file, so there is nothing to substitute.
        return undefined;
      }
      return {
        title: `Use \`{ThemeResource ${resource}}\``,
        edits: [{ line: violation.line, from: `"${colour}"`, to: `"{ThemeResource ${resource}}"` }],
      };
    }

    default:
      return undefined;
  }
}

/**
 * A resource key in this document whose value is exactly the colour, so the substitution names a real
 * resource rather than inventing one.
 */
function themeResourceFor(colour: string, text: string): string | undefined {
  const target = colour.trim().toLowerCase();

  // `<Color x:Key="Name">#HEX</Color>`, the shape a theme dictionary uses.
  for (const match of text.matchAll(/<(\w+)\b[^>]*x:Key\s*=\s*"([^"]+)"[^>]*>([^<]*)<\/\1>/g)) {
    if (match[3].trim().toLowerCase() === target) {
      return match[2];
    }
  }

  // `<SolidColorBrush x:Key="Name" Color="#HEX" />`, the attribute shape beside it.
  for (const match of text.matchAll(/<(\w+)\b[^>]*x:Key\s*=\s*"([^"]+)"[^>]*>/g)) {
    const value = /\bColor\s*=\s*"([^"]+)"/.exec(match[0]);
    if (value && value[1].trim().toLowerCase() === target) {
      return match[2];
    }
  }

  return undefined;
}
