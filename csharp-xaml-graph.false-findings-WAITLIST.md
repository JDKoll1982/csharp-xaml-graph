# C#/XAML Dependency Graph — False Findings Report (MTM_Waitlist)

Validation of the extension's three features (Dependency, Conventions, Workflow Logic) against
the actual `MTM_Waitlist` working tree. Root-cause investigation of the extension was deliberately
not carried out; this report records **where** a claim does not match the code.

This file is the `MTM_Waitlist` report. The `-WAITLIST` suffix keeps it apart from the reports
produced for other repositories, which otherwise land on the same file name in this folder.

- Repository: `C:\Users\johnk\Source\repos\MTM_Waitlist`
- Extension: `mtm-local.csharp-xaml-graph-0.8.2`
- Run reused and re-confirmed on 2026-12-07: `--summary`, `--findings` and `--risks` were repeated
  and returned the same counts and the same two dependency findings
- Commands used: `node out/query.js <repo> --validate-all`, then `--findings`, `--conventions`,
  `--workflows` (per start kind), `--sequence <id>` on three flows, and `--risks`
- Snapshot: `989` files analysed (`895` C#, `94` XAML), generated `2026-12-07T11:23:01Z`

## Summary

| Feature | Emitted | Checked against source | False findings |
| --- | --- | --- | --- |
| Dependency | 2 (`unused-type` only; `cycle`, `dead-binding`, `unbound-view`, `unused-member` empty) | 2 / 2 | **1** |
| Conventions | 0 violations, `rulesTriggered: 0` | 20 of the 22 convention rules re-tested | **1 rule** (`naming.constant-pascal` reports nothing while the code breaks it) |
| Workflow Logic | 363 entry points, 0 risk spots | 267 / 363 entry points, 3 traced flows, all 7 risk rules | **1 false trace step**, **4 duplicate entry points** |

Entry-point coverage note: the 267 checked are every entry point the CLI would return — 100 UI
event, 100 Command, 66 Lifecycle, 1 Background. The remaining 96 could not be retrieved because
`--workflows` returns at most 100 rows and does not say it truncated (see "Where the extension
failed", item 6).

---

## Dependency

Two findings were emitted, both `unused-type`.

### 1. `unused-type` — `MTM_Database_Deployment.Converters.Show` — FALSE

- **Feature**: Dependency
- **Rule / Kind**: `unused-type` (finding id `f2_unusedtype`, severity medium)
- **Target / Symbol**: `MTM_Database_Deployment.Converters.Show`
- **Location**: `MTM_Database_Deployment/Converters/VisibilityHelper.cs:10`
- **Extension Claimed**: "Unused view: Show … It is not registered with the container and
  nothing navigates to it. A view is normally reached by navigation, so check its registration."
- **Actual Codebase**: `Show` is used 21 times, as an `x:Bind` function inside the deployment
  window's markup. `MTM_Database_Deployment/MainWindow.xaml:6` declares
  `xmlns:ui="using:MTM_Database_Deployment.Converters"`, and every use is the same shape —
  for example line 152:
  `Visibility="{x:Bind ui:Show.If(ViewModel.IsStep1), Mode=OneWay}"`. The remaining twenty call
  sites are lines 215, 242, 301, 367, 370, 424, 428, 437, 454, 464, 470, 482, 531, 540, 584, 597,
  603, 613, 623 and 639 of the same file.
- **Two separate errors in one finding.** (a) The class is referenced, so the "unused" verdict is
  wrong — and because `x:Bind` function calls are resolved by the XAML compiler, they never appear
  as a type-name reference the graph can see. (b) It is not a view at all: `Show` is a
  `public static class` holding one static method (`If(bool)`), a binding helper. The "Unused
  **view**" wording, and the container/navigation advice that follows it, both come from the
  profile rule in `csharp-xaml-graph.profile.json` that maps the `Converters` namespace segment to
  layer `view`.

### 2. `unused-type` — `MTM_Waitlist.GenericRequest.Models.GenericRequestPartSystemNames` — TRUE

- **Feature**: Dependency
- **Rule / Kind**: `unused-type` (finding id `f1_unusedtype`, severity medium)
- **Target / Symbol**: `MTM_Waitlist.GenericRequest.Models.GenericRequestPartSystemNames`
- **Location**: `MTM_Waitlist.GenericRequest/Models/GenericRequestPartSystemNames.cs:6`
- **Extension Claimed**: "never referenced. Nothing in the analysed files refers to it, by type
  name or by edge."
- **Actual Codebase**: Confirmed. A repository-wide search for the type name returns only its own
  declaration plus one mention in `specs/026-dependency-modernization-apply/change-record.md`
  (a prose table describing the file split). Its single public method, `CardNameOf`, is likewise
  never called. Its sibling, `GenericRequestProductStateNames`, *is* used
  (`GenericRequestPartViewModel.cs:79`, `:81`, `:365`, `:366`, `:761`), which confirms the search
  method would have found a live use.

### Kinds that made no claim

`cycle`, `dead-binding`, `unbound-view` and `unused-member` were empty in the snapshot. Nothing
was emitted, so nothing in those kinds can be false. Two spot checks were made to confirm the
zeros are plausible rather than a silent failure:

- All 54 XAML files with a `<Page>` root were checked; every page class is mentioned more than
  once across the non-test sources, so no page is obviously unregistered (`unbound-view: 0`).
- `x:Bind` expressions are compile-checked, so `dead-binding: 0` needs no independent proof.

---

## Conventions

The scan emitted **0 violations** with `rulesTriggered: 0`. A zero is not itself a finding, but it
is a claim, so the rule set was re-tested directly against the source. The rule identifiers and
their measures were read from the installed bundle (`out/query.js`) so that each check used the
extension's own definition of the rule.

Twenty of the 22 convention rules were re-tested. Nineteen agree with the zero. One does not.

### 1. `naming.constant-pascal` — zero result is wrong

- **Feature**: Conventions
- **Rule / Kind**: `naming.constant-pascal` (category `naming`, severity medium)
- **Measure as the extension defines it**: "a const field whose name is not PascalCase"
- **Target / Symbols**: `TitleBarHelper.WAINACTIVE`, `TitleBarHelper.WAACTIVE`,
  `TitleBarHelper.WMACTIVATE`
- **Location**: `MTM_Waitlist.Core/Helpers/TitleBarHelper.cs:18`, `:19`, `:20`
- **Extension Claimed**: no violation anywhere in the repository.
- **Actual Codebase**: three class-scope constant fields, declared all-caps:

```csharp
internal class TitleBarHelper
{
    private const int WAINACTIVE = 0x00;
    private const int WAACTIVE = 0x01;
    private const int WMACTIVATE = 0x0006;
```

  None of the three is PascalCase, so all three match the rule's own measure. The file is
  production code (not `.github/`, not `obj/`, not the test project), so none of the profile's
  exclusions apply.

Seven further camelCase constants exist in local scope —
`MTM_Waitlist.Core/Services/ReportPrintService.cs:164` (`margin`),
`MTM_Waitlist.Settings/Models/ImageStorageOptions.cs:203`–`:205`
(`kilobyte`, `megabyte`, `gigabyte`), and `fallback` at
`MTM_Waitlist.Settings/Models/RequestItemConfiguration.cs:111`,
`MTM_Waitlist.Settings/Services/RequestItemConfigurationService.cs:107` and `:123`. These are
local constants rather than fields, which the measure's wording ("const **field**") can be read to
exclude; they are recorded as supporting evidence, not as separate false findings.

### Rules re-tested and confirmed correct

Each was tested against the whole non-test source with the rule's own measure. All returned
nothing, matching the extension's zero:

| Rule | What was checked | Result |
| --- | --- | --- |
| `async.no-async-void` | every `async void` in the source | all 54 take `(object? sender, …EventArgs e)`; none is a non-handler |
| `data.no-credentials` | literal `Server=` / `User ID=` / `Password=` in `.cs` and `.json` | 0 matches |
| `layout.file-scoped-namespace` | block-scoped `namespace X {` | 0 in the analysed scope (the one hit is under `.github/`, which the profile excludes) |
| `mvvm.observable-partial` | files using `[ObservableProperty]` without `partial class` | 0 |
| `mvvm.thin-codebehind` | the 54 `<Page>` code-behinds, for `if`/loop/`try`/`catch`/data call | 0 pages carry any of them |
| `naming.acronym-casing` | type names with a run of 3+ capitals | 0 |
| `naming.async-suffix` | `async` methods returning a task without an `Async` suffix | 0. (`LaunchStepRunner.StartWork` returns a `Task` without `await`ing, so it is outside the measure.) |
| `naming.banned-abbreviation` | type and member names containing `cfg`/`usr`/`msg`/`auth`/`sess`/`rpt`/`ws` | 0 in type or member names; the only `msg` is a P/Invoke parameter |
| `naming.interface-prefix` | `interface` declarations not starting `I` | 0 across 999 type declarations |
| `naming.private-field-underscore` | private instance fields not `_camelCase` | 0 (matches were expression-bodied properties, not fields) |
| `naming.static-field-s` | private static fields not `s_…` | 0 (same) |
| `naming.type-pascal` | type names not PascalCase | 0 (the `ViewModel_`/`Model_`/`Enum_` prefixed names are the repository's own convention) |
| `project.central-package-versions` | `PackageReference` carrying a `Version` attribute | 0 across 17 projects |
| `project.nullable-enabled` | `<Nullable>` in every `.csproj` | `enable` in all 17 |
| `xaml.no-raw-fontsize` | `FontSize="<number>"` | 12 values, all in `Styles/*.xaml` resource dictionaries, which the measure exempts |
| `xaml.no-windows-ui-xaml` | `Windows.UI.Xaml` in `.xaml`/`.cs` | 0 |
| `xaml.pane-display-auto` | `PaneDisplayMode` in markup | 0 occurrences of the attribute at all |
| `xaml.spacing-scale` | off-scale `Spacing`/`Margin`/`Padding` | 0 |
| `xaml.themeresource-colours` | literal `#rrggbb` in markup | 13, all `SolidColorBrush` definitions, which the measure exempts ("defined for the theme") |

Two rules were not re-tested: `layout.usings-outside-namespace` is vacuous here because the whole
analysed scope uses file-scoped namespaces, and `naming.test-method` cannot be reached because the
profile excludes `MTM_Waitlist.Tests/`.

### Ambiguity worth recording (not counted as a false finding)

`xaml.spacing-scale` is stated as "Every margin, padding, spacing and **size** is 0 or one of 4, 8,
12, 16, 24, 32, 40, 48" but measured as "a **spacing value** off the scale". The repository holds
177 numeric `Width`/`Height` values that are not on that scale (for example
`Module_Core/Views/ShellPage.xaml:33` `Width="120"`, `:35` `Height="28"`). Whether those should be
reported depends on which half of the rule's own description is authoritative, so they are noted
rather than claimed as false findings.

---

## Workflow Logic

363 entry points and 0 risk spots were reported.

### Entry points are accurate

Every entry point the CLI would return was checked against the file it names:

| Kind | Returned | Checked | Coordinate mismatches | Handler missing from its XAML |
| --- | --- | --- | --- | --- |
| UI event (`xaml-handler`) | 127 (100 returned) | 100 | 0 | 0 |
| Command (`xaml-command`) | 169 (100 returned) | 100 | 0 — label present at the stated `.xaml:line` | — |
| Lifecycle (`lifecycle-override`, `app-constructor`) | 66 | 66 | 0 | — |
| Background (`hosted-service`) | 1 | 1 | 0 | — |

The single Background entry, `StoreLogWriter.StartAsync` at
`MTM_Waitlist.Logging/StoreLogWriter.cs:123`, matches the only `IHostedService` implementation in
the repository (`:39`) and its only `AddHostedService`-equivalent registration
(`MTM_Waitlist.Logging/Services/DependencyInjection/ModuleDependencyInjectionExtensions.cs:43`).

### 1. Duplicate entry points — FALSE

- **Feature**: Workflow Logic
- **Rule / Kind**: entry-point enumeration (`--workflows`)
- **Target / Symbol**: 4 duplicated sequence ids in the 100-row UI-event sample
- **Location / evidence**:
  - `Module_Settings/Views/ComputerEditDialog.xaml.cs#…ComputerEditDialog.Field_OnTextChanged` ×2
  - `Module_Setup/Views/SetupWorkCenterPage.xaml.cs#…SetupWorkCenterPage.WorkCenterCard_DoubleTapped` ×2
  - `Module_Setup/Views/SetupWorkCenterPage.xaml.cs#…SetupWorkCenterPage.WorkCenterCard_ItemClick` ×2
  - `Module_Setup/Views/SetupWorkOrderSearchDialog.xaml.cs#…SetupWorkOrderSearchDialog.OnFilterKeyDown` ×3
- **Extension Claimed**: each row is a separate workflow entry point.
- **Actual Codebase**: the rows are byte-identical — same `id`, `label`, `type`, `method`, `file`,
  `line`, `startKind` and `evidence`. Each duplicate arises because one handler is attached to more
  than one control in the markup:
  `OnFilterKeyDown` at `SetupWorkOrderSearchDialog.xaml:44`, `:54`, `:64`;
  `WorkCenterCard_ItemClick` at `SetupWorkCenterPage.xaml:278`, `:313`;
  `Field_OnTextChanged` at `ComputerEditDialog.xaml:17`, `:24`.
  The extension emits one row per **attachment** but labels each one as a workflow, so the list
  contains the same workflow two or three times and `totalEntryPoints: 363` overstates distinct
  entry points.

### 2. A traced step points into a project the entry point cannot reach — FALSE

- **Feature**: Workflow Logic
- **Rule / Kind**: traced step in sequence
  `MTM_Waitlist.Mock.Service/Views/ServiceSettingsPage.xaml.cs#…ServiceSettingsPage.OnRestoreClick`
- **Target / Symbol**: `step-84`, `Remove`, declaring type
  `MTM_Waitlist.Module_Waitlist.Services.LocalWaitlistMessageSeenStore`
- **Location**: `MTM_Waitlist.Waitlist.View/Services/LocalWaitlistMessageSeenStore.cs:120`
- **Extension Claimed**: the restore flow reaches this `Remove` call.
- **Actual Codebase**: four mismatches.
  1. **Unreachable project.** `MTM_Waitlist.Mock.Service.csproj` references only
     `MTM_Waitlist.Mock`, `MTM_Waitlist.Core` and `MTM_Waitlist.Shared`. Those three reference only
     `MTM_Waitlist.Core`, so there is no transitive path to `MTM_Waitlist.Waitlist.View`. 183 of the
     184 traced steps stay inside `MTM_Waitlist.Mock.Service` (159) and `MTM_Waitlist.Core` (24);
     this is the one that leaves.
  2. **Wrong line.** The step is inserted between `step-81`/`step-82`/`step-83`
     (`MTM_Waitlist.Mock.Service/Services/BackupEngine.cs:176` and `:186`) and `step-85`
     (`MTM_Waitlist.Mock.Service/Services/RestoreService.cs:404`).
  3. **Nothing at the origin calls it.** `BackupEngine.cs:186` is
     `var candidate = Path.Combine(directory.Trim(), "mysqldump.exe");`. Its calls are
     `Trim` (`step-83`, correctly attributed) and `Path.Combine`; there is no `Remove` call on that
     line or in that method.
  4. **The `Remove` it landed on is unrelated.** `LocalWaitlistMessageSeenStore.cs:120` is
     `map.Remove(key);` — pruning an in-memory message map — inside the same-named method that a
     string or dictionary `Remove` elsewhere would have matched.

### Risk spots — 0 confirmed

`--risks` reports `filesScanned: 895`, `totalSpots: 0`, and every traced sequence carries
`riskSpots: []`. All seven workflow rules were tested with their own measures:

| Rule | Measure (from the bundle) | Re-test result |
| --- | --- | --- |
| `workflow.async-void` | `async void` that is not a framework override and does not take `(object sender, args)` | 0 — every `async void` is a `(object? sender, …EventArgs)` handler |
| `workflow.catch-all` | a catch with no type whose body has no statement, with no outcome outside it | 0 |
| `workflow.fire-and-forget` | an expression statement whose call targets a name ending in `Async` | 0 — every apparent case is an expression-bodied member (`=> FooAsync()`), and the bare `Task.Run`/`.AcceptAsync` cases are excluded by the measure |
| `workflow.placeholder` | `NotImplementedException`, or a `TODO` that is a body's only content | 0 — no `NotImplementedException`, no `TODO` |
| `workflow.swallowed-catch` | a catch with no statement where the failure has no outcome outside it | 0 — the repository's only empty catch is `MTM_Waitlist.Waitlist.View/Services/WaitlistRequestService.cs:264` (`catch (Exception) { /* fall through */ }`), and `return false;` follows the `try`, so the measure excludes it |
| `workflow.uncovered-throw` | a throw no enclosing catch names | no throw appears in any of the three traced sequences |
| `workflow.unenforced-convention` | a credential-shaped path, or a project with nullable disabled | 0 — all 17 projects enable nullable; no literal credentials |

### Traced-flow accuracy (true positives, recorded so the counts reconcile)

`Module_Setup/Views/SetupWorkCenterPage.xaml.cs#…OnContinueClick` traced to two steps and two
forks, all exact: `step-0` at `SetupWorkCenterPage.xaml.cs:47`, `step-1` at
`MTM_Waitlist.Setup/ViewModels/SetupWorkCenterViewModel.cs:242`, `fork-0` guard
`SelectedWorkCenter is { } workCenter && await RefuseGenericSetupAsync(…)` at
`SetupWorkCenterViewModel.cs:234`, `fork-1` guard `ContinueCommand.CanExecute(null)` at `:240`.
`MTM_Waitlist.GenericRequest/Views/GenericRequestPartPage.xaml.cs#…OnSequenceClicked` traced 42
steps and 14 forks entirely inside `MTM_Waitlist.GenericRequest` (18) and `MTM_Waitlist.Core` (24),
all of them inside that project's reference closure.

---

## Where the extension failed

1. `MTM_Database_Deployment/Converters/VisibilityHelper.cs:10` — a static `x:Bind` helper reached
   21 times through `ui:Show.If(…)` in `MTM_Database_Deployment/MainWindow.xaml` is reported as an
   unused view, and the profile's `Converters → view` layer rule is what produces the word "view"
   and the container/navigation advice.
2. `MTM_Waitlist.Core/Helpers/TitleBarHelper.cs:18`–`:20` — three all-caps `private const` fields
   are not reported by `naming.constant-pascal`, whose own measure is "a const field whose name is
   not PascalCase", and the Conventions feature therefore reports a clean `rulesTriggered: 0`.
3. `MTM_Waitlist.Waitlist.View/Services/LocalWaitlistMessageSeenStore.cs:120` — a `Remove` call in
   an unrelated project is spliced into the `ServiceSettingsPage.OnRestoreClick` trace between two
   `BackupEngine` steps, from an origin line (`BackupEngine.cs:186`) that calls no `Remove`.
4. `Module_Settings/Views/ComputerEditDialog.xaml.cs#…Field_OnTextChanged`,
   `Module_Setup/Views/SetupWorkCenterPage.xaml.cs#…WorkCenterCard_ItemClick`/`…DoubleTapped`, and
   `Module_Setup/Views/SetupWorkOrderSearchDialog.xaml.cs#…OnFilterKeyDown` — one handler attached
   to several controls is emitted as several identical workflow entry points.
5. `--workflows` returns 100 of `totalMatches: 363` with no `truncated` field, unlike
   `--conventions`, which does report one; the remaining 96 entry points cannot be retrieved
   through the CLI, so a full-list claim cannot be checked.
6. `xaml.spacing-scale` states the scale covers "margin, padding, spacing and **size**" but measures
   only a "spacing value", which leaves 177 numeric `Width`/`Height` values in an undecided state.
