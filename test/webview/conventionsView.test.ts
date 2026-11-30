import { describe, expect, it } from 'vitest';
import {
  conventionBadgeCount,
  conventionNodeCounts,
  conventionRuleRows,
  renderConventions,
  summariseConventions,
} from '../../src/webview/client/conventionsView';
import type { ConventionViolation } from '../../src/conventions/scan';
import { graphModel } from '../support/model';

/** Builds a violation from the fields a test is about. */
function violation(partial: Partial<ConventionViolation> & { rule: string }): ConventionViolation {
  return {
    id: `${partial.rule}:${partial.file ?? 'a.cs'}:${partial.line ?? 1}`,
    category: 'naming',
    severity: 'medium',
    title: 'A rule',
    detail: 'Something was found.',
    file: 'a.cs',
    line: 1,
    ...partial,
  } as ConventionViolation;
}

const model = (violations: ConventionViolation[]) => graphModel({ conventionViolations: violations });

describe('conventions: the numbers behind the chart', () => {
  it('counts the total, the files, the rules and each severity', () => {
    const summary = summariseConventions([
      violation({ rule: 'naming.interface-prefix', file: 'a.cs', line: 1 }),
      violation({ rule: 'naming.interface-prefix', file: 'b.cs', line: 2 }),
      violation({ rule: 'xaml.no-raw-fontsize', file: 'b.cs', line: 9 }),
    ]);

    expect(summary.total).toBe(3);
    expect(summary.files).toBe(2);
    expect(summary.rules).toBe(2);
    expect(summary.rulesInCatalogue).toBeGreaterThan(2);
    // The severity comes from the catalogue, never from whatever the violation happened to carry.
    expect(summary.severity).toEqual({ high: 3, medium: 0, low: 0 });
  });

  it('draws a bar per category, scaled against the tallest, coloured by the worst severity', () => {
    const summary = summariseConventions([
      violation({ rule: 'naming.interface-prefix' }),
      violation({ rule: 'naming.type-pascal' }),
      violation({ rule: 'naming.constant-pascal' }),
      violation({ rule: 'xaml.no-raw-fontsize' }),
    ]);

    const naming = summary.categories.find((entry) => entry.category === 'naming');
    const xaml = summary.categories.find((entry) => entry.category === 'xaml');
    const data = summary.categories.find((entry) => entry.category === 'data');

    expect(naming).toMatchObject({ count: 3, share: 1, severity: 'high' });
    expect(xaml).toMatchObject({ count: 1, share: 1 / 3, severity: 'high' });
    expect(data).toMatchObject({ count: 0, share: 0, severity: null });
    // Every category is drawn, so an empty one is a bar at zero rather than a missing row.
    expect(summary.categories).toHaveLength(8);
  });

  it('keeps a rule it does not know out of the totals instead of counting it as a name', () => {
    const summary = summariseConventions([
      violation({ rule: 'naming.interface-prefix' }),
      violation({ rule: 'naming.retired-rule' }),
    ]);

    expect(summary.total).toBe(1);
    expect(summary.unknown).toBe(1);
  });

  it('orders the rules by severity, then by how often they were broken', () => {
    const rows = conventionRuleRows([
      violation({ rule: 'naming.banned-abbreviation' }),
      violation({ rule: 'naming.interface-prefix' }),
      violation({ rule: 'naming.banned-abbreviation' }),
      violation({ rule: 'xaml.spacing-scale' }),
    ]);

    // Severity decides first — `spacing-scale` is medium and `banned-abbreviation` is low — and only
    // within a severity does the count order them.
    expect(rows.map((row) => `${row.rule.id}:${row.count}`)).toEqual([
      'naming.interface-prefix:1',
      'xaml.spacing-scale:1',
      'naming.banned-abbreviation:2',
    ]);
  });

  it('groups the violations under the rule they broke, in file order', () => {
    const rows = conventionRuleRows([
      violation({ rule: 'naming.interface-prefix', file: 'z.cs', line: 3 }),
      violation({ rule: 'naming.interface-prefix', file: 'a.cs', line: 8 }),
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0].violations.map((entry) => `${entry.file}:${entry.line}`)).toEqual(['a.cs:8', 'z.cs:3']);
  });
});

describe('conventions: what the canvas marks', () => {
  it('counts per type, and ignores a violation that points at no type', () => {
    const counts = conventionNodeCounts(model([
      violation({ rule: 'naming.interface-prefix', nodeId: 'A' }),
      violation({ rule: 'naming.type-pascal', nodeId: 'A' }),
      violation({ rule: 'naming.type-pascal', nodeId: 'B' }),
      violation({ rule: 'xaml.no-raw-fontsize' }),
    ]));

    expect([...counts]).toEqual([['A', 2], ['B', 1]]);
  });

  it('badges null as zero, so the tab reads right before an analysis', () => {
    expect(conventionBadgeCount(null)).toBe(0);
    expect(conventionBadgeCount(undefined)).toBe(0);
    expect(conventionBadgeCount(model([violation({ rule: 'naming.interface-prefix' })]))).toBe(1);
  });
});

describe('conventions: the pane', () => {
  it('asks for an analysis before one has run', () => {
    expect(renderConventions(null)).toContain('Run the analysis');
  });

  it('says so plainly when every rule is satisfied', () => {
    const html = renderConventions(model([]));

    expect(html).toContain('No convention violations');
    expect(html).not.toContain('conv-bar-row');
  });

  it('draws the tiles, the bars and the rules behind them', () => {
    const html = renderConventions(model([
      violation({ rule: 'naming.interface-prefix', file: 'src/A.cs', line: 4, detail: 'Interface `A` does not begin with `I`.' }),
      violation({ rule: 'naming.interface-prefix', file: 'src/B.cs', line: 7 }),
    ]));

    expect(html).toContain('conv-tile-value');
    expect(html).toContain('data-category="naming"');
    expect(html).toContain('Interface names begin with I');
    // The width is the count over the tallest bar, so the single populated category is full width.
    expect(html).toContain('style="width:100%"');
    expect(html).toContain('conv-rule-count">2<');
    expect(html).toContain('data-file="src/A.cs"');
    expect(html).toContain('data-line="4"');
  });

  it('narrows to one category and offers the way back', () => {
    const violations = [
      violation({ rule: 'naming.interface-prefix' }),
      violation({ rule: 'xaml.no-raw-fontsize' }),
    ];

    const naming = renderConventions(model(violations), 'naming');
    expect(naming).toContain('Interface names begin with I');
    expect(naming).not.toContain('No raw <code>FontSize</code>');
    expect(naming).toContain('conv-clear');

    const all = renderConventions(model(violations));
    expect(all).not.toContain('conv-clear');
  });

  it('cites the Microsoft document a rule comes from', () => {
    const html = renderConventions(model([violation({ rule: 'naming.interface-prefix' })]));

    expect(html).toContain('Microsoft Learn');
    expect(html).toContain('conv-sources');
    expect(html).toContain('https://learn.microsoft.com/dotnet/csharp/fundamentals/coding-style/identifier-names');
    expect(html).toContain('Interface names start with a capital');
  });

  it('escapes what the code put in the message', () => {
    const html = renderConventions(model([
      violation({ rule: 'naming.interface-prefix', file: 'a.cs', detail: 'Type <T> & "quoted"' }),
    ]));

    expect(html).toContain('&lt;T&gt; &amp; &quot;quoted&quot;');
    expect(html).not.toContain('<T>');
  });
});
