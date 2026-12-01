import { describe, expect, it } from 'vitest';
import { FIXABLE_RULES, quickFixFor } from '../../src/graph/quickFix';
import type { ConventionViolation } from '../../src/conventions/scan';

const violation = (over: Partial<ConventionViolation> & { rule: string; detail: string; line: number }): ConventionViolation => ({
  id: `${over.rule}:src/A.cs:${over.line}`,
  category: 'naming',
  severity: 'medium',
  title: over.rule,
  file: 'src/A.cs',
  ...over,
});

describe('quickFixFor: the four deterministic corrections', () => {
  it('adds the prefix to a private field, on that line only', () => {
    const text = 'class A\n{\n    private int count = 0;\n}';
    const fix = quickFixFor(violation({ rule: 'naming.private-field-underscore', line: 3, detail: 'Private field `count` is not written `_camelCase`.' }), text);

    expect(fix?.edits).toEqual([{ line: 3, from: 'count', to: '_count' }]);
  });

  it('adds the suffix to an asynchronous method', () => {
    const text = 'class A\n{\n    async Task Load() { }\n}';
    const fix = quickFixFor(violation({ rule: 'naming.async-suffix', line: 3, detail: '`Load` awaits asynchronous work but does not end with `Async`.' }), text);

    expect(fix?.edits).toEqual([{ line: 3, from: 'Load(', to: 'LoadAsync(' }]);
  });

  it('converts a block-scoped namespace to the file-scoped form', () => {
    const text = 'using System;\n\nnamespace Sample\n{\n    class A { }\n}';
    const fix = quickFixFor(violation({ rule: 'layout.file-scoped-namespace', line: 3, detail: 'A block-scoped `namespace` declaration.' }), text);

    expect(fix?.edits[0]).toEqual({ line: 3, from: 'namespace Sample', to: 'namespace Sample;' });
    expect(fix?.edits[1]).toEqual({ line: 6, from: '}', to: '' });
  });

  it('substitutes a theme resource that the file really defines', () => {
    const text = [
      '<ResourceDictionary>',
      '  <Color x:Key="ShellAccent">#0F6CBD</Color>',
      '  <TextBlock Foreground="#0F6CBD" />',
      '</ResourceDictionary>',
    ].join('\n');
    const fix = quickFixFor(violation({ rule: 'xaml.themeresource-colours', file: 'Views/A.xaml', line: 3, detail: '`#0F6CBD` is a literal colour; the theme resource is used instead.' }), text);

    expect(fix?.edits[0].to).toBe('"{ThemeResource ShellAccent}"');
  });
});

describe('quickFixFor: what it declines to fix', () => {
  it('offers nothing for a colour the file does not define as a resource', () => {
    const text = '<TextBlock Foreground="#0F6CBD" />';
    const fix = quickFixFor(violation({ rule: 'xaml.themeresource-colours', line: 1, detail: '`#0F6CBD` is a literal colour.' }), text);

    expect(fix).toBeUndefined();
  });

  it('offers nothing for a rule outside the four', () => {
    const fix = quickFixFor(violation({ rule: 'naming.interface-prefix', line: 1, detail: '`IThing` should start with I.' }), 'class IThing { }');

    expect(fix).toBeUndefined();
  });

  it('offers nothing when the line no longer holds the identifier', () => {
    const fix = quickFixFor(violation({ rule: 'naming.private-field-underscore', line: 3, detail: 'Private field `count` is not written `_camelCase`.' }), 'class A\n{\n}\n');

    expect(fix).toBeUndefined();
  });

  it('offers nothing when the namespace is already file-scoped', () => {
    const fix = quickFixFor(violation({ rule: 'layout.file-scoped-namespace', line: 1, detail: 'x' }), 'namespace Sample;\nclass A { }');

    expect(fix).toBeUndefined();
  });

  it('names exactly the four rules it answers', () => {
    expect([...FIXABLE_RULES]).toEqual([
      'naming.private-field-underscore',
      'naming.async-suffix',
      'layout.file-scoped-namespace',
      'xaml.themeresource-colours',
    ]);
  });
});

describe('quickFixFor: the remaining refusals', () => {
  it('declines a field that already carries the prefix', () => {
    const fix = quickFixFor(violation({ rule: 'naming.private-field-underscore', line: 1, detail: '`_count` is fine.' }), 'int _count = 0;');

    expect(fix).toBeUndefined();
  });

  it('declines an asynchronous method whose call form is not on the line', () => {
    const fix = quickFixFor(violation({ rule: 'naming.async-suffix', line: 2, detail: '`Load` awaits.' }), 'class A\n{\n}');

    expect(fix).toBeUndefined();
  });

  it('declines a namespace whose closing brace has moved', () => {
    const text = 'namespace Sample\n{\n    class A { }\n';
    const fix = quickFixFor(violation({ rule: 'layout.file-scoped-namespace', line: 1, detail: 'x' }), text);

    expect(fix).toBeUndefined();
  });

  it('declines a colour the violation does not name', () => {
    const fix = quickFixFor(violation({ rule: 'xaml.themeresource-colours', line: 1, detail: 'a literal colour' }), '<X Foreground="#fff" />');

    expect(fix).toBeUndefined();
  });

  it('substitutes a resource declared with a Colour attribute', () => {
    const text = [
      '<ResourceDictionary>',
      '  <SolidColorBrush x:Key="ShellAccentBrush" Color="#0F6CBD" />',
      '  <TextBlock Foreground="#0F6CBD" />',
      '</ResourceDictionary>',
    ].join('\n');
    const fix = quickFixFor(violation({ rule: 'xaml.themeresource-colours', file: 'Views/A.xaml', line: 3, detail: '`#0F6CBD` is a literal colour.' }), text);

    expect(fix?.title).toContain('ShellAccentBrush');
  });
});
