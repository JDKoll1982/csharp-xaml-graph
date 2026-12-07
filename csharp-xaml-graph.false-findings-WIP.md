# C#/XAML Dependency Graph — false findings in MTM_WIP

Validation of the extension's three features (**Dependency**, **Conventions**, **Workflow Logic**)
against the actual C#/XAML sources in this repository. Every reported finding was opened at its
reported `file:line` and compared with what the source contains. Findings that the source does
not support are recorded below. This report does not investigate *why* the extension produced
them.

## Which report this is

Three repositories in this workspace now carry a validation report, and two of them were written
before this one. The `-WIP` suffix identifies this file; the fields below identify the run.

| Field | Value |
| --- | --- |
| Report | `csharp-xaml-graph.false-findings-WIP.md` — **this file** |
| Repository validated | `C:\Users\johnk\Source\repos\MTM_WIP` (branch `006-transaction-history`) |
| Sibling reports, not this one | `csharp-xaml-graph.false-findings-RECEIVING.md` (validates `MTM_Receiving_Application`), `csharp-xaml-graph.false-findings-WAITLIST.md` (validates `MTM_Waitlist`) |
| Extension | `mtm-local.csharp-xaml-graph-0.8.2` |
| Command | `node C:\Users\johnk\.vscode\extensions\mtm-local.csharp-xaml-graph-0.8.2\out\query.js . --validate-all --out …json` |
| Snapshot | 328 files analysed (289 C#, 39 XAML), generated 2026-12-07T11:39:26Z |
| Profile in force | `csharp-xaml-graph.profile.json` at the validated repository's root |

Paths in this report are relative to the validated repository, `MTM_WIP`, not to the folder this
file sits in.

## Summary

| Feature | Reported | Checked | False findings |
| --- | --- | --- | --- |
| Dependency | 5 (4 `unused-type`, 1 `cycle`) | 5 of 5 | **0** |
| Conventions | 47 (3 `mvvm.thin-codebehind`, 34 `xaml.spacing-scale`, 10 `xaml.no-raw-fontsize`) | 47 of 47 | **0** |
| Workflow Logic | 105 entry points + 1 risk spot | 105 of 105 entry points, 1 of 1 risk spot, 10 of 30 traced sequences | **6** (4 duplicate entry-point records, 1 mis-attributed entry point, 1 false risk spot) |

Cross-checking signal: the validated repository's own auditor
(`.github/skills/winui3-scaling-audit/scripts/audit-scaling.ps1`) independently reports the same
10 hard-coded `FontSize`, 13 off-grid `Margin`/`Padding` and 21 off-grid `Spacing` sites — 44 XAML
hits, exactly the set the extension reported.

Three reporting defects sit outside the false-finding count and are recorded in their own sections:

- Profile exemptions are not surfaced — 6 reported findings are declared deliberate in the profile
  but carry no reason.
- Risk-spot counts disagree between commands — `--risks` reports 1 spot, `--validate-all` reports 0.
- Missed findings (false negatives) are listed per feature so they are not confused with false
  positives.

---

## Dependency

### False findings

**None.** All 5 findings are supported by the source.

### Verified true

| Kind | Target | Location | What the source shows |
| --- | --- | --- | --- |
| `unused-type` | `Converter_SplitToBrush` | `MTM_WIP.Module_Transactions/Converters/Converter_SplitToBrush.cs:17` | Declared at line 17. The only references in the repository are three `KeyFor(...)` assertions in `MTM_WIP.Tests/Transactions/Test_Transactions_Lifecycle.cs:107`. The converters actually bound in XAML are `Converter_Transactions_StepBrush` (`View_Page_Transactions_History.xaml:31`, `View_Window_Transactions_Lifecycle.xaml:29`), a different type. The finding's own caveat ("Test projects are excluded … check that before treating it as dead") is accurate. |
| `unused-type` | `Helper_Text_Ellipsis` | `MTM_WIP.Shared/Text/Helper_Text_Ellipsis.cs:19` | No production caller; only `MTM_WIP.Tests/Text/Test_Text_Fit.cs:14`. `000` D100 records the missing caller as deliberate. Factually correct. |
| `unused-type` | `Helper_Text_ShrinkToFit` | `MTM_WIP.Shared/Text/Helper_Text_ShrinkToFit.cs:18` | No production caller; only `MTM_WIP.Tests/Text/Test_Text_Fit.cs:61`. Same `000` D100 rationale. Factually correct. |
| `unused-type` | `Dialog_ShortcutCapture` | `MTM_WIP.Shared/Dialogs/Dialog_ShortcutCapture.xaml.cs:13` | A `ContentDialog` with `x:Class` at `Dialog_ShortcutCapture.xaml:11`. Nothing in the repository constructs it, registers it or navigates to it. The claim "not registered with the container and nothing navigates to it" is correct. |
| `cycle` | `GuardedNetworkFileSink` ↔ `Options_Logging_Destinations` ↔ `SerilogLoggingConfiguration` | `MTM_WIP.Core/Logging/GuardedNetworkFileSink.cs:45` | A real three-node reference cycle: options → config (`Options_Logging_Destinations.cs:17` reads `SerilogLoggingConfiguration.DefaultLocalPath`), config → sink (`SerilogLoggingConfiguration.cs:89` `new GuardedNetworkFileSink(...)`), sink → options (`GuardedNetworkFileSink.cs:69` `_destinations` field). |

### Wording caveats (not false findings)

- The `cycle` detail says the three types "reach each other **only through low-confidence**
  references — static access, `typeof`, or an attribute". Two of the four edges cited
  (`Options_Logging_Destinations`, and the field at `GuardedNetworkFileSink.cs:69`) are reported by
  the extension itself as `medium` confidence, and the config → sink edge is a constructor call.
  The graph structure is right; the characterisation of the edges is not.
- `Dialog_ShortcutCapture` is titled "Unused **view**" but carries kind `unused-type`. The skill's
  feature list has a separate `unused-view` kind, and no `unused-view` finding was emitted anywhere.

### Dependency — missed findings

Not assessed as a failure. `dead-binding`, `unbound-view` and `unused-member` produced no findings,
so there is nothing to validate against the source.

---

## Conventions

### False findings

**None.** All 47 violations name the attribute and value that are actually present on the reported
line, and every value is genuinely outside the repository's stated rule.

| Rule | Reported | Verified |
| --- | --- | --- |
| `mvvm.thin-codebehind` | 3 | The three files are exactly the three code-behinds in the solution with 10 or more branch statements — `MTM_WIP.Module_Shell/Views/View_Shell.xaml.cs:85` (14 branches), `MTM_WIP.Shared/Grid/Control_DataGrid.xaml.cs:252` (14), `MTM_WIP.Shared/Suggestions/Control_Suggestion.xaml.cs:53` (10). Every other code-behind has 4 or fewer. Each reported line is the first branch in the file (`if (target is null)`, `if (rows is null)`, `if (_model is not null)`). |
| `xaml.spacing-scale` | 34 | All 34 match `.github/skills/winui3-scaling-policy/SKILL.md` ("Spacing on the 4 epx grid: 4 / 8 / 12 / 16 / 24 / 32 / 40 / 48 only") and all 34 appear verbatim in the repository's own `audit-scaling.ps1` output. |
| `xaml.no-raw-fontsize` | 10 | All 10 are literal `FontSize` in markup at the reported line, and all 10 appear verbatim in `audit-scaling.ps1` output. |

The spacing and font-size hits are confined to two files:
`MTM_WIP.Module_Transactions/Views/View_Page_Transactions_History.xaml` (lines 48, 97, 102, 200,
213, 226, 346, 383, 389, 395, 401, 407, 414, 420, 426, 432, 438, 514, 518, 523, 528, 579, 583,
609, 613) and `MTM_WIP.Module_Transactions/Views/View_Window_Transactions_Lifecycle.xaml` (lines
97, 229, 246, 272, 321, 326, 334, 351, 359, 376, 384, 401, 409, 426, 434, 444, 458, 466, 483).

### Wording caveats (not false findings)

- All 10 `xaml.no-raw-fontsize` hits are `FontSize` on a `<FontIcon>` glyph
  (`View_Page_Transactions_History.xaml:97`, `:579`, `:609`;
  `View_Window_Transactions_Lifecycle.xaml:246`, `:334`, `:359`, `:384`, `:409`, `:434`, `:466`),
  not on text. The rule's remedy — "the type ramp carries it" — cannot be applied to a `FontIcon`,
  so the message points at a fix the developer cannot make. The occurrence itself is real and is
  flagged by the repository's own auditor too.

### Profile exemptions are not surfaced

`csharp-xaml-graph.profile.json` declares 6 findings that correspond exactly to reported rows, and
the profile format documentation
(`.github/instructions/csharp-xaml-graph-profile.instructions.md`) says of `findings.exemptions`:
*"Each suppressed finding is still listed, marked with the reason."*

| Exemption in profile | Reported as | Carries reason? |
| --- | --- | --- |
| `unused-type` · `MTM_WIP.Shared/Text/Helper_Text_Ellipsis.cs` | `f2_unusedtype` | No |
| `unused-type` · `MTM_WIP.Shared/Text/Helper_Text_ShrinkToFit.cs` | `f3_unusedtype` | No |
| `unused-type` · `MTM_WIP.Shared/Dialogs/Dialog_ShortcutCapture.xaml.cs` | `f4_unusedtype` | No |
| `mvvm.thin-codebehind` · `MTM_WIP.Module_Shell/Views/View_Shell.xaml.cs` | row at `View_Shell.xaml.cs:85` | No |
| `mvvm.thin-codebehind` · `MTM_WIP.Shared/Grid/Control_DataGrid.xaml.cs` | row at `Control_DataGrid.xaml.cs:252` | No |
| `mvvm.thin-codebehind` · `MTM_WIP.Shared/Suggestions/Control_Suggestion.xaml.cs` | row at `Control_Suggestion.xaml.cs:53` | No |

The rows are emitted with the same shape as an unexempted finding
(`id, kind, severity, title, detail, nodeIds, location, edgeIds`); no field carries the reason and
no field marks the row as deliberate. (The remaining `unused-type` exemption entry,
`MTM_WIP.Module_Settings/Views/View_PrintSettings.xaml.cs`, has no matching finding because the view
**is** now constructed — `Service_Settings_PrintSettingsEditor.cs:55` — so it cannot show whether
exemptions are honoured at all.)

### Conventions — missed findings

None found. The three reported rules are the only conventions the repository's stated policy
enforces, and the reported set matches `audit-scaling.ps1` exactly.

---

## Workflow Logic

### False findings

#### WF-1 … WF-4 — one handler reported as five identical entry points

| Field | Value |
| --- | --- |
| **Feature** | Workflow Logic |
| **Rule / Kind** | entry point · `UI event` / `xaml-handler` |
| **Target / Symbol** | `MTM_WIP.Module_Inventory.Views.View_Inventory_AdvancedRemove.OnRangeClick` |
| **Location** | `MTM_WIP.Module_Inventory/Views/View_Inventory_AdvancedRemove.xaml.cs:17` |
| **Extension Claimed** | Five separate entry-point records with the identical sequence id `MTM_WIP.Module_Inventory/Views/View_Inventory_AdvancedRemove.xaml.cs#MTM_WIP.Module_Inventory.Views.View_Inventory_AdvancedRemove.OnRangeClick`, identical line 17 and byte-identical payloads. |
| **Actual Codebase** | **One** handler, `private void OnRangeClick(...)` at `View_Inventory_AdvancedRemove.xaml.cs:17`, wired from five buttons in `View_Inventory_AdvancedRemove.xaml` (`Click="OnRangeClick"` at :279, :285, :291, :297, :303). Five wiring sites, one entry point. |

The total is reported as 105 entry points and only 101 distinct ids exist, so this single handler
accounts for all 4 excess records.

#### WF-5 — entry point attributed to a type that does not declare the command

| Field | Value |
| --- | --- |
| **Feature** | Workflow Logic |
| **Rule / Kind** | entry point · `Command` / `xaml-command` |
| **Target / Symbol** | `MTM_WIP.Module_Transactions.Views.View_Page_Transactions_History.ActionCommand` |
| **Location** | `MTM_WIP.Module_Transactions/Views/View_Page_Transactions_History.xaml:69` |
| **Extension Claimed** | `ActionCommand` is a command entry point of `View_Page_Transactions_History`; traced to one step that resolves to itself. |
| **Actual Codebase** | The binding at line 69 sits in the `BatchHistoryCellTemplate` `DataTemplate`, whose data context is a row, not the page. `ActionCommand` is declared on the row model — `Model_Transactions_Row.cs:19` — and is assigned by the grid (`Control_DataGrid.xaml.cs:282`, `row.ActionCommand = RowActionCommand;`). `View_Page_Transactions_History` has no `ActionCommand` member; the view model's command is `ShowBatchHistoryCommand`, which the extension already reports separately from `RowActionCommand="{Binding ShowBatchHistoryCommand}"` at `View_Page_Transactions_History.xaml:468`. |

The binding site is real; the owning type is not. The same route is counted twice — once as
`ShowBatchHistoryCommand` on the page and once as `ActionCommand` on the page.

#### WF-6 — fire-and-forget risk spot on a synchronous API

| Field | Value |
| --- | --- |
| **Feature** | Workflow Logic |
| **Rule / Kind** | `workflow.fire-and-forget` — "An async call that is never awaited" |
| **Target / Symbol** | `SerilogLoggingConfiguration.Apply` |
| **Location** | `MTM_WIP.Core/Logging/SerilogLoggingConfiguration.cs:88` |
| **Extension Claimed** | "Async runs unawaited, so its failure has nowhere to go." |
| **Actual Codebase** | Line 88 is `configuration.WriteTo.Async(` — Serilog's configuration extension that installs a background sink. `LoggerConfigurationAsyncExtensions.Async(...)` returns `LoggerConfiguration` for chaining; it is not a `Task`, there is nothing to await, and no failure is discarded. The statement feeds directly into `configuration … ;` and then `return configuration;` at line 93. The profile already records this as deliberate in its `workflow.fire-and-forget` exemption for this file. |

### Verified true

- **105 entry points:** every reported UI-event handler exists at the reported line, and all 42
  distinct reported command names correspond to a command that exists in the repository — a
  declared `ICommand` property or a `[RelayCommand]`-generated name. `App.OnLaunched`
  (`MTM_WIP/App.xaml.cs:96`) and `App.ctor` (`MTM_WIP/App.xaml.cs:46`) are correct lifecycle entry
  points. The only wrong attribution found is WF-5.
- **Traced steps and forks:** 10 of the 30 distinct UI-event sequences were traced and every step
  line and fork guard matched the source — e.g. `View_Shell.OnTabSelectionChanged` (fork at 187,
  steps at 192 and 197), `View_Inventory_Entry.OnSaveClick` (steps across
  `Helper_Inventory_Focus.cs:28`, forks at :23 and :30). No misaligned step was found in the sample.

### Workflow Logic — missed findings

These are entry points the source contains and the extension did not report. Counted separately
from the false-finding total.

**XAML-wired handlers not reported (11).** Every one of these has a matching private method in the
code-behind:

| XAML binding | Handler declared |
| --- | --- |
| `MTM_WIP/MainWindow.xaml:68` `QueryChanged="OnSearchQueryChanged"` | `MainWindow.xaml.cs:94` |
| `MTM_WIP/MainWindow.xaml:69` `ResultInvoked="OnSearchResultInvoked"` | `MainWindow.xaml.cs:99` |
| `MTM_WIP.Module_Transactions/Views/View_Page_Transactions_History.xaml:172` `QuerySubmitted="OnSearchQuerySubmitted"` | `View_Page_Transactions_History.xaml.cs:28` |
| `MTM_WIP.Module_Transactions/Views/View_Window_Transactions_Lifecycle.xaml:214` `ItemInvoked="OnTreeItemInvoked"` | `View_Window_Transactions_Lifecycle.xaml.cs:88` |
| `MTM_WIP.Shared/Grid/Control_DataGrid.xaml:51` `AutoGeneratingColumn="OnAutoGeneratingColumn"` | `Control_DataGrid.xaml.cs:384` |
| `MTM_WIP.Shared/Grid/Control_DataGrid.xaml:61` `Invoked="OnDeleteInvoked"` | `Control_DataGrid.xaml.cs:503` |
| `MTM_WIP.Shared/Suggestions/Control_Suggestion.xaml:36` `PreviewKeyDown="OnInputPreviewKeyDown"` | `Control_Suggestion.xaml.cs:154` |
| `MTM_WIP.Shared/Suggestions/Control_Suggestion.xaml:38` `QuerySubmitted="OnQuerySubmitted"` | `Control_Suggestion.xaml.cs:100` |
| `MTM_WIP.Startup/Views/View_QuickUserCreation.xaml:79` `PasswordChanged="OnPinChanged"` | `View_QuickUserCreation.xaml.cs:26` |
| `MTM_WIP.Startup/Views/View_QuickUserCreation.xaml:94` `PasswordChanged="OnVisualPasswordChanged"` | `View_QuickUserCreation.xaml.cs:29` |
| `MTM_WIP.Startup/Views/View_SignIn.xaml:68` `PasswordChanged="OnPinChanged"` | `View_SignIn.xaml.cs:27` |

The reported event set is only `Click`, `TextChanged`, `SelectionChanged`, `LostFocus` and
`ItemClick`; every other XAML event name above is dropped. `QuerySubmitted` alone is wired twice.

**Handlers registered in code not reported (view layer).** The `Lifecycle` kind found only the two
`App` entries, so subscriptions made in a constructor are invisible:

| Registration | Handler |
| --- | --- |
| `MTM_WIP.Module_Shell/Views/View_Shell.xaml.cs:68` `navigation.Navigated += OnNavigated` | `View_Shell.xaml.cs:304` |
| `MTM_WIP.Module_Shell/Views/View_Shell.xaml.cs:285` `viewModel.ExitRequested += OnExitRequested` | `View_Shell.xaml.cs:255` |
| `MTM_WIP.Module_Transactions/Views/View_Window_Transactions_Lifecycle.xaml.cs:31` `Activated += OnFirstActivated` | `View_Window_Transactions_Lifecycle.xaml.cs:79` |
| `MTM_WIP.Module_Transactions/Views/View_Window_Transactions_Lifecycle.xaml.cs:32` `Root.SizeChanged += OnRootSizeChanged` | `View_Window_Transactions_Lifecycle.xaml.cs:53` |
| `MTM_WIP.Shared/Grid/Control_DataGrid.xaml.cs:132` `Loaded += OnFirstLoaded` | `Control_DataGrid.xaml.cs:495` |
| `MTM_WIP.Shared/Suggestions/Control_Suggestion.xaml.cs:48` `DataContextChanged += OnDataContextChanged` | `Control_Suggestion.xaml.cs:51` |

A further 13 `+=` subscriptions with a qualified left-hand side exist in view models, behaviors
and services (e.g. `MTM_WIP.Core/Diagnostics/Service_CrashReporter.cs:66`
`AppDomain.CurrentDomain.UnhandledException += OnAppDomainUnhandled`), none of which is reported.

### Risk-spot counts disagree between commands

`--risks` reports `totalSpots: 1` for `MTM_WIP.Core/Logging/SerilogLoggingConfiguration.cs:88`,
while `--validate-all` reports `workflowRisks: []` — the same spot, on the same file, is present in
one command's output and absent from the snapshot the other produces. Two commands of the same
extension therefore disagree on whether the only risk spot in the repository exists.

---

## What has to change for this report to be superseded

Not part of the finding count; recorded so a later run can tell whether the defects above were
addressed.

1. `unused-type` rows the profile exempts should carry the exemption's reason, and `Dialog_ShortcutCapture`
   should be reported as `unused-view` if that kind is meant to exist.
2. Workflow entry points should be de-duplicated by sequence id, and a `<DataTemplate>`'s binding
   should not be attributed to the page that declares the template.
3. `workflow.fire-and-forget` should not fire on a fluent configuration call that returns a
   non-`Task`, and `--risks` and `--validate-all` should agree on the spot list.
4. XAML event names beyond `Click`/`TextChanged`/`SelectionChanged`/`LostFocus`/`ItemClick`, and
   `+=` subscriptions made in a constructor, should produce entry points.
