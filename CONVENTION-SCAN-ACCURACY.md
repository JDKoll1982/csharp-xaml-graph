# Convention scan — accuracy findings on a real 576-row report

**Recorded:** 2026-11-27 | **Scanned workspace:** `MTM_Waitlist` | **Report audited:** `convention-violations.csv`, 576 rows
**Verdict:** of the 11 rules that fired, **5 produced 112 rows that are wrong** and 5 were verified accurate row by
row. Three detectors also under-report, because each cannot see something its own statement claims to cover.

> **Historical.** This audit measured the catalogue as it stood when it was built from four internal
> repositories. The catalogue has since been re-sourced to Microsoft's own published guidance, and the
> rules Microsoft does not state were removed. See
> [CONVENTIONS-BEFORE-AFTER.md](./CONVENTIONS-BEFORE-AFTER.md) for what changed rule by rule.

The scan ran over 842 C# files and 92 XAML files. Every row was re-read against its source line. Nothing here is a
complaint about the code being non-compliant — it is about rows that do not describe what the rule says.

---

## 1. What was verified as accurate

Checked row by row against the file and line the report cites; no discrepancies.

| Rule | Rows | What was checked |
| --- | --- | --- |
| `layout.one-public-type-per-file` | 82 | Re-derived the top-level public declarations in all 82 files and compared the exact type list to the claim. 82 of 82 match, including the multi-type model files and the single-type name mismatch. |
| `naming.static-field-s` | 36 | Every cited line is a `private static` field and named as the message quotes it. 36 of 36. |
| `data.no-inline-sql` | 17 | Every cited line holds real statement text in a C# string, including the interpolated ones and the `SELECT … FROM TABLES` metadata queries. 17 of 17. |
| `xaml.pane-display-auto` | 2 | Both are `PaneDisplayMode="Left"` in markup, which the rule names as the trap. |
| `naming.async-suffix` | 1 | `private static async Task TryFlushLogStore()` — genuinely async, genuinely unsuffixed. |

---

## 2. Rows that are wrong

### A. `xaml.themeresource-colours` — 14 rows, 13 of them are brush *definitions*, not colour uses

The rule's statement is "A colour is a `{ThemeResource}` brush; a literal `#RRGGBB` or `Colors.X` is a defect."
That describes a **use** site. Thirteen of the fourteen rows are the **definition** site — a keyed
`SolidColorBrush` whose whole purpose is to hold the literal:

| File | Line | What the line is |
| --- | --- | --- |
| `Module_Core/Views/ShellPage.xaml` | 31 | `<SolidColorBrush x:Key="HeaderStepCurrentBrush" Color="#FFF7630C" />` |
| `Module_Shared/Controls/ClickToEnlargeImageView.xaml` | 13 | `<SolidColorBrush x:Key="EnlargedViewBackdropBrush" Color="#99000000" />` |
| `Styles/TooltipDeveloper.xaml` | 5–12 | eight keyed brushes (`TooltipDeveloper*Brush`) |
| `Styles/TooltipStandard.xaml` | 5–7 | three keyed brushes (`TooltipStandard*Brush`) |

Only `Module_Waitlist/Controls/WaitlistLineCardView.xaml:108` (`Background="#FF000000"` on a `Border`) is a use.

**Why it is wrong:** the scanner already carries exactly this carve-out for the neighbouring rule, with the reason
written in the code — `// A resource dictionary is where a raw size is allowed to live: it is the type ramp itself.`
A dictionary is equally where a brush is allowed to live. Reporting the definition means the rule can never be
satisfied: every theme brush this repository defines will be reported.

**Fix:** skip a literal that is the `Color` of a `SolidColorBrush` with an `x:Key`, and skip colour literals in a file
whose root tag is `ResourceDictionary`. Keep flagging literals used as `Background`, `Foreground`, `Fill`, `Stroke`,
`BorderBrush`.

### B. `xaml.no-raw-fontsize` — 95 rows, 16 of them are not raw sizes

The rule is titled "No raw `FontSize` in markup" and its statement is that text takes its size from a type-ramp
style. Three distinct groups do not fit that:

| Group | Rows | Example | Why it is not a raw size |
| --- | --- | --- | --- |
| Resource- or binding-backed | 3 | `FontSize="{StaticResource ShellNavItemFontSize}"` (`ShellPage.xaml:316`, `:321`), `FontSize="{Binding FontSize, ElementName=Root}"` (`RotatingTextView.xaml:34`) | The rule is titled "no raw `FontSize`" and the value is not raw: it is a resource or a binding, which is the mechanism the rule is asking for. The detail text does not distinguish the two cases. |
| Glyph icons | 13 | `<FontIcon FontSize="12" Glyph="&#xE70D;" />` | A `FontIcon` size is the size of a glyph, not of text. The rule's own words are about text and the type ramp. |

That leaves 79 rows where a raw number is set on a text element — those follow the rule as written.

**Fix:** skip the attribute when its value starts with `{`. Decide the `FontIcon` case explicitly: either exempt
glyph icons, or reword the rule to cover any `FontSize` and say so.

### C. `sql.table-naming` — 76 rows, and the detector tests a different rule than the one it quotes

The cited source is this repository's own rule:
`.github/instructions/database-schema-rules.instructions.md:21` — "Tables are plural and follow structured module
prefixes: `{category}_{table}_{action_or_purpose}`".

That pattern puts the plural on the **table** segment and a purpose noun at the end. The detector does this instead:

```ts
const plural = table.endsWith('s');
```

So it demands the **last word** end in `s`, which contradicts the pattern the rule is taken from. Every row below
satisfies the documented pattern — the plural sits in the middle and the final word is the purpose:

| Table | Documented shape | Why the report is wrong |
| --- | --- | --- |
| `core_buildings_catalog` | core + **buildings** + catalog | plural is `buildings`; there is one catalogue |
| `auth_roles_catalog`, `setup_work_centers_catalog`, `core_computers_registry` | … + catalog/registry | same shape: plural entity, singular purpose |
| `waitlist_requests_queue`, `waitlist_requests_audit` | waitlist + **requests** + queue/audit | plural is `requests` |
| `config_settings_history`, `config_images_locations_history`, `setup_job_history` | … + history | `history` is a mass noun; the plural is `settings`, `locations`, `jobs` |
| `auth_user_management_audit`, `config_dunnage_types_visibility`, `setup_part_sequence_custom_data` | … + audit/visibility/data | `data` and `audit` are mass nouns; `types` is the plural |
| `visual_*_result`, `visual_*_result_stage` (24 names) | visual + shape + result/stage | each stores the rows of one read shape; the shape is the name |
| `seed_username_case_backup` | seed + … + backup | a seed's own working table |
| `waitlist_requests_queue` | … | as above |

**Also:** every table is reported at least twice — once from its own `create.sql`, once from the roll-up file that
concatenates it (`Database/Tables/AllTables.sql` has 52 `CREATE TABLE` statements for 39 table folders;
`Database/Mock/AllTables.sql` has 24 for 24). Two of the 76 rows come from `Database/Bootstrap/update_table_descriptions.sql`,
where the `CREATE TABLE` sits inside a string literal used by an idempotent bootstrap procedure — a third copy of the
same table.

**Fix:** decide plurality on the table segment rather than the whole name, or accept a documented allow-list of
purpose segments (`catalog`, `registry`, `history`, `audit`, `queue`, `visibility`, `data`, `result`, `stage`,
`backup`). De-duplicate by table name, and name the aggregate files as bundles so a row reports the table once.

### D. `sql.rollback-sibling` — 6 rows, 4 of them are the roll-up bundles

| File | What it actually is |
| --- | --- |
| `Database/Tables/AllTables.sql` | the bundle: 52 `CREATE TABLE` statements for 39 folders |
| `Database/Views/AllViews.sql` | the bundle |
| `Database/StoredProcedures/AllSPs.sql` | the bundle — a documented churn hotspot in `AGENTS.md:52` |
| `Database/Seeds/AllSeeds.sql` | the bundle |
| `Database/MTMReceivingApp/StoredProcedures/sp_Dunnage_Parts_Insert.sql` | an artifact in a folder that holds two of them |
| `Database/MTMReceivingApp/StoredProcedures/sp_Dunnage_Types_Insert.sql` | the second file in that same folder |

The bundles pair with nothing by design. And the two receiving rows say "No rollback sits beside
`Database/MTMReceivingApp/StoredProcedures`" — the same sentence twice, about a folder, while the `file` column
points at a specific file. A reader cannot tell which artifact is missing its rollback.

**Fix:** treat `All*.sql` as bundles and skip them; report a missing rollback against the artifact path, not the
folder, and once per folder rather than once per file.

---

## 3. Rules that under-report — their detector cannot see what the statement claims

### E. `mvvm.thin-codebehind` names `try`/`catch` and never detects it

The statement is "A `.xaml.cs` file holds lifecycle boilerplate; a branch, a loop, a `try` or a database call is a
defect." The detector is:

```ts
const BUSINESS = /^[\s{}]*(?:if|foreach|while|switch|try|for)\s*\(|^\s*lock\s*\(|…/;
```

A C# `try` block is `try {` — there is no parenthesis, so `try\s*\(` can never match it, and `catch (` matches
nothing either. Two code-behind files hold try/catch and are absent from the report:
`Module_Waitlist/Views/PartStockDialog.xaml.cs` and `MTM_Database_Deployment/App.xaml.cs`.

**Fix:** match `^\s*try\s*\{?` and `^\s*catch\b`.

### F. `mvvm.thin-codebehind` reports the application shell as if it were a view

Three of the 55 rows are `App.xaml.cs`, `MainWindow.xaml.cs` and `MTM_Waitlist.Mock.Service/App.xaml.cs`. Those are
the composition root and the shell window, not a page behind markup. This repository documents what they do —
`App.xaml.cs` builds the DI host, the window applies launch-stage and title-bar state — and the branch at
`App.xaml.cs:49` is service resolution:

```csharp
if ((App.Current as App)!.Host.Services.GetService(typeof(T)) is not T service)
```

**Fix:** state whether `App.xaml.cs` and `MainWindow.xaml.cs` are in scope. If the rule is "views only", exclude
`App.xaml.cs` and any `.xaml.cs` whose class derives from `Application` or `Window`.

### G. `xaml.spacing-scale` reports one attribute per line and silently drops the rest

The line scan takes the **first** spacing attribute it finds with `RegExp.exec`, so a line carrying two off-scale
values reports one. 19 of the 192 rows sit on such a line:

| File:line | Attributes on the line | Reported |
| --- | --- | --- |
| `Module_Core/Views/ShellPage.xaml:529` | `Margin="0,0,60,0"`, `RowSpacing="6"` | only the margin |
| `Module_Setup/Views/SetupPartSelectionPage.xaml:57` | `Padding="0,6,0,6"`, `Spacing="6"` | only the padding |
| `Module_Setup/Views/SetupReviewPage.xaml:106` | `Margin="0,0,0,14"`, `Spacing="10"` | only the margin |

The 192 therefore is not the real count, and fixing one value on such a line will not clear the row that remains.

**Fix:** iterate every match, not the first.

---

## 4. Smaller inaccuracies worth a line each

- **`xaml.spacing-scale` accepts a value it should not.** `spacingOffScale` returns "on the scale" when
  `Math.round(Math.abs(size))` is on it, so `4.4` is accepted as 4 and `7.6` as 8. Either round and say so, or reject
  non-integers.
- **`sql.table-naming` can miss a real plural fault.** Because it tests only the trailing `s`, a genuinely singular
  table whose last word happens to end in `s` (`status`, `address`, `process`, `analysis`) passes. That is the mirror
  image of section C and the reason a word list, not a letter, is the fix.
- **`mvvm.thin-codebehind` counts a line that merely mentions a data-access type name.** The `if`/`foreach`/`try`
  alternatives are anchored to the start of the line, so a string literal is safe for those; the
  `SqlCommand|MySqlConnection|ExecuteReader|…` alternative is unanchored, so a trailing comment that names one of them
  is counted as logic, as is a string holding the name. Verified against the regex:

  | Line | Counted? |
  | --- | --- |
  | `Go(); // ExecuteReader is fine here` | yes |
  | `var q = "ExecuteReader";` | yes |
  | `var s = "if (a) then";` | no |

  No row in this report depends on it today, but the "N statements of logic" count in each message is derived from the
  same scan, so the number is not a count of statements.

---

## 5. Result

| Rule | Rows | Accurate | Wrong | Note |
| --- | ---: | ---: | ---: | --- |
| `layout.one-public-type-per-file` | 82 | 82 | 0 | — |
| `naming.static-field-s` | 36 | 36 | 0 | — |
| `data.no-inline-sql` | 17 | 17 | 0 | — |
| `xaml.pane-display-auto` | 2 | 2 | 0 | — |
| `naming.async-suffix` | 1 | 1 | 0 | — |
| `xaml.no-raw-fontsize` | 95 | 79 | 16 | 3 resource-backed, 13 glyph icons |
| `xaml.themeresource-colours` | 14 | 1 | 13 | brush definitions, not colour uses |
| `sql.table-naming` | 76 | 0 | 76 | the plural test contradicts the rule's own source |
| `sql.rollback-sibling` | 6 | 2 | 4 | 4 are roll-up bundles; the 2 true rows name a folder, not a file |
| `mvvm.thin-codebehind` | 55 | 52 | 3 | shell/App files counted as views |
| `xaml.spacing-scale` | 192 | 192 | 0 | 19 rows omit a second off-scale value on the same line |
| **Total** | **576** | **464** | **112** | |

Two rules account for 89 of the 112 wrong rows — the colour rule and the table-name rule — and both are wrong for the
same reason: the detector tests a literal pattern where the rule states a meaning.

**Status.** All seven items are **applied** in `src/conventions/scan.ts`, with the catalogue statements rewritten
to match what each detector now decides. Re-measured on the same checkout, the report went from **576 rows across
11 rules to 498 across 10**, and every rule the document called wrong is now clean or correct:

| Rule | Before | After | What changed |
| --- | ---: | ---: | --- |
| `xaml.themeresource-colours` | 14 | **1** | 13 brush definitions exempt; the one real use (`WaitlistLineCardView.xaml:108`) stays |
| `sql.table-naming` | 76 | **0** | plurality read on the table segment; all 76 follow the documented shape |
| `sql.rollback-sibling` | 6 | **1** | 4 bundles exempt; the receiving folder reported once, naming its artifact |
| `xaml.no-raw-fontsize` | 95 | **92** | the 3 resource- and binding-backed values exempt |
| `mvvm.thin-codebehind` | 55 | **50** | 4 shell files out of scope (−4), `PartStockDialog` caught by `try` (+1), 2 files whose only "logic" was a name in a string (−2) |
| `xaml.spacing-scale` | 192 | **216** | every attribute on a line now reported: +13 lines whose *first* spacing value was on the scale now surface the off-scale one after it, and +11 rows on lines that already had one |
| the five verified rules | 138 | 138 | unchanged |

**E and F were fixed as the document's own wording asked** — `try`/`catch` is now matched, and the shell is
explicitly out of scope. Section 4's three smaller items are fixed too: a fractional spacing value is off the
scale, the data-access names are matched against the line with its strings and comments removed, and a name in a
string is no longer counted as a statement. (This checkout has no fractional spacing value, so that one changes
the rule without changing this report.)

**Two further defects were found while fixing these, and are also fixed:**

1. **`Text="#FF4682B4"` was reported as a literal colour.** A colour-picker demo displays a hex code as text; a
   rule about brushes has nothing to say about it. The colour rules now require an attribute that carries a
   colour (`Background`, `Fill`, `Stroke`, `Color` on a gradient stop, …), so a hex string being shown is not a
   use. That removed one row in `WinUI3LearningLab`.
2. **A second finding on one line was silently dropped.** The collector keys a violation by rule, file and line,
   so the spacing fix alone would have reported only the first attribute — the very fault item G describes,
   moved one level down. A violation now carries an optional discriminator, and both attributes are reported.

**One number in the document does not reconcile, and is left as written:** item G counts 19 rows that "omit a
second off-scale value", while the per-rule table shows `xaml.spacing-scale` as 192 correct of 192. Both are
readable as true — the 192 rows are all real, and the missing findings are *additional* rows rather than wrong
ones — but the two statements read as a contradiction, and the measured effect here is 13 lines rather than 19.
That is why the rule appears in both lists, and why its total rose rather than fell.

---

## 6. Follow-up — the first pass's own statements, re-read

Reading the applied detectors against this document's own wording found five places where the Status
section's claim was still ahead of the code. All five are fixed in `src/conventions/scan.ts`; none
changes the rule a reader is asked to follow, only whether a row describes it.

| The claim | What the code still did | What it does now |
| --- | --- | --- |
| "the colour rules now require an attribute that carries a colour" | the `Colors.X` branch had no attribute test, so `Text="Colors.Red"` was reported | both `#RRGGBB` and `Colors.X` are read from a colour-bearing attribute |
| "a violation now carries an optional discriminator, and both attributes are reported" | only spacing iterated its matches; `FontSize` and colour used `exec` once | every colour attribute and every `FontSize` on a line is reported |
| "skip a literal that is the `Color` of a `SolidColorBrush` with an `x:Key`" | only when `x:Key` and `Color` shared a line | the definition's lines are found from the element, in either order |
| "match `^\s*try\s*\{?`" | the pattern required the line to end at `try`, so `try { Go(); }` was missed | `try` matches with its body on the same line |
| "strings and comments removed" | only `//` comments and strings were removed; a block comment naming `ExecuteReader` counted | block comments are removed across lines, and verbatim strings are read correctly |

The audited checkout was not available for a re-measure, so this section records reach rather than new
totals. The changes add rows only where one line holds two colour or `FontSize` attributes, and remove
rows only where a brush definition spans lines, a block comment named a data type, or a `try` shared
its line — none of which the earlier pass claimed to have left.
