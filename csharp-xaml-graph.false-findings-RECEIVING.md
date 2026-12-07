# C#/XAML Dependency Graph — False Findings Report (MTM_Receiving_Application)

Last Updated: 2026-12-07

Validation of the extension's three features (Dependency, Conventions, Workflow Logic) against
the actual `MTM_Receiving_Application` working tree. Root-cause investigation of the extension
was deliberately not carried out; this report records **where** a claim does not match the code.

- Repository: `C:\Users\johnk\Source\repos\MTM_Receiving_Application`
- Extension: `mtm-local.csharp-xaml-graph-0.8.2`
- Snapshot: `1430` files analysed (`1274` `.cs`, `156` `.xaml`), generated `2026-12-07T11:23:26Z`
- Scope: this is the Receiving report. `MTM_Waitlist` and `MTM_WIP` produced their own
  false-findings reports, so the `-RECEIVING` suffix keeps the three apart. The same bytes are
  kept in the extension repo root and at this workspace root.

## Scope and Commands

| Purpose | Command |
| --- | --- |
| All three features in one payload | `node out/query.js . --validate-all` |
| Dependency findings (full list) | `node out/query.js . --findings --limit 500` |
| Convention violations (full list) | `node out/query.js . --conventions --limit 500` |
| Workflow entry points (capped at 300) | `node out/query.js . --workflows --start-kind UI` / `Command` / `Lifecycle` |
| Workflow trace | `node out/query.js . --sequence <id>` |
| Risk spots | `node out/query.js . --risks` |

Extension summary for this run: 1430 files analysed (1274 `.cs`, 156 `.xaml`),
210 dependency findings, 219 convention violations, 707 workflow entry points,
2 risk spots.

## Summary

| Feature | Findings checked | False findings | Notes |
| --- | --- | --- | --- |
| Dependency | 210 of 210 | 200 | 199 of 206 `unused-type` rows are xUnit test classes; 1 more is a MediatR handler resolved by assembly scan |
| Conventions | 219 of 219 | 217 | Every rule that fired produced at least one false row; 2 further rows are documented accepted deviations |
| Workflow Logic | 707 entry points + 2 risk spots | 8 | 4 entry points are not commands; 2 risk spots are deliberate best-effort catches; 2 sampled traces contain non-call steps or omit real calls |

Each false row below was checked against the referenced file and line in the repository.
No attempt was made to explain why the extension behaved this way.

## Dependency

### Category 1 — `unused-type` on xUnit test classes (199 rows)

199 of the 206 `unused-type` findings point at classes inside
`MTM_Receiving_Application.Tests`. All 199 were checked: 198 carry `[Fact]`/`[Theory]`
attributes and 1 is a `[ModuleInitializer]`. None is dead code, and the extension's own
detail text contradicts itself — it says "Test projects are excluded from the analysis"
while the run analysed 1274 C# files, which is exactly the 1038 application files plus
236 test files.

| Field | Value |
| --- | --- |
| Feature | Dependency |
| Rule / Kind | `unused-type` |
| Target / Symbol | e.g. `MTM_Receiving_Application.Tests.Unit.Conventions.ConventionGuardTests`, `...Tests.Unit.Module_Receiving.Data.Dao_ReceivingLoadTests`, `...Tests.LiveChartsTestInitializer` |
| Location | e.g. `MTM_Receiving_Application.Tests/Unit/Conventions/ConventionGuardTests.cs:18`, `MTM_Receiving_Application.Tests/LiveChartsTestInitializer.cs:12` |
| Extension Claimed | "…is never referenced. Nothing in the analysed files refers to it, by type name or by edge." |
| Actual Codebase | xUnit discovers test classes by reflection; there is intentionally no reference to them. `LiveChartsTestInitializer` runs through `[ModuleInitializer]` at assembly load. |

Representative rows (all 199 share the same shape):

| File:line | Class |
| --- | --- |
| `MTM_Receiving_Application.Tests/Unit/Module_Core/Behaviors/Behavior_TextBoxCharacterCasingTests.cs:7` | `Behavior_TextBoxCharacterCasingTests` |
| `MTM_Receiving_Application.Tests/Unit/Conventions/ConventionGuardTests.cs:18` | `ConventionGuardTests` |
| `MTM_Receiving_Application.Tests/Integration/Database/DunnageSeedIdempotencyIntegrationTests.cs:23` | `DunnageSeedIdempotencyIntegrationTests` |
| `MTM_Receiving_Application.Tests/Unit/Module_Volvo/Handlers/ClearLabelDataCommandHandlerTests.cs:12` | `ClearLabelDataCommandHandlerTests` |
| `MTM_Receiving_Application.Tests/LiveChartsTestInitializer.cs:12` | `LiveChartsTestInitializer` (`[ModuleInitializer]`) |

Distribution of the 199 rows (each row verified to be a test class):

| Test folder | Rows |
| --- | --- |
| `Unit/Module_Receiving` | 52 |
| `Unit/Module_Dunnage` | 26 |
| `Unit/Module_ShipRec_Tools` | 23 |
| `Unit/Module_Core` | 14 |
| `Integration/Database` | 10 |
| Other `Unit/*` and `Integration/*` folders | 74 |

### Category 2 — `unused-type` on a MediatR handler (1 row)

| Field | Value |
| --- | --- |
| Feature | Dependency |
| Rule / Kind | `unused-type` |
| Target / Symbol | `MTM_Receiving_Application.Module_Volvo.Handlers.Commands.RemovePartFromShipmentCommandHandler` |
| Location | `Module_Volvo/Handlers/Commands/RemovePartFromShipmentCommandHandler.cs:13` |
| Extension Claimed | "…is never referenced. Nothing in the analysed files refers to it, by type name or by edge." |
| Actual Codebase | `Infrastructure/DependencyInjection/CqrsInfrastructureExtensions.cs:26` calls `cfg.RegisterServicesFromAssembly(Assembly.GetExecutingAssembly())`, so MediatR binds the handler to `IRequestHandler<RemovePartFromShipmentCommand, Model_Dao_Result>`. `ViewModel_Volvo_ShipmentEntry.cs:664` creates `new RemovePartFromShipmentCommand` and sends it through `IMediator`. The handler type name never needs to appear as a reference. |

### Verified as true (not reported as false)

- `cycle` f1 — `Model_Tool_DunnageBook_Entry.Group` and
  `Model_Tool_DunnageBook_TypeGroup.Entries` do reference each other
  (`Module_ShipRec_Tools/Models/Model_Tool_DunnageBook_Entry.cs:22`,
  `Module_ShipRec_Tools/Models/Model_Tool_DunnageBook_TypeGroup.cs:24`).
- `cycle` f2 — `Model_ReconciliationProofContext.ToGroup()` builds a
  `Model_ReconciliationGroup`, `Model_ReconciliationGroup.Findings` holds
  `Model_ReconciliationFinding`, and `Model_ReconciliationFinding.ProofContext` points back
  (`Module_Reconciliation/Models/Model_ReconciliationFinding.cs:129`).
- `unused-member` f210 — `GetCommonDateTextValue`
  (`Module_Reporting/Models/Model_ReportingPreviewModuleCard.cs:827`) has no caller anywhere
  in the repository.
- `unused-type` — the remaining 6 application rows have no reference in any `.cs`, `.xaml`
  or `.json` file: `Model_Application_Variables`, `Model_AppSettings`,
  `Model_InforVisualConnection`, `Model_ReportSummaryRow`, `Enum_LabelType`, `Enum_LotColor`.
- `cycle` f3 (104-type tangle) — not reproducible as a *false* finding. A reference search
  from the listed nodes confirms real mutual references around `App`, `MainWindow`,
  `Dialog_FuzzySearchPicker` and `Helper_UI_ContentDialogTheme` (for example
  `Helper_UI_ContentDialogTheme.cs:23` reads `App.MainWindow`). It is reported as low
  severity and describes the tangle accurately, so it is left out of the false list.

## Conventions

### `async.no-async-void` — 16 of 16 false

Every flagged method is an event handler or a delegate target, which is the one shape the
rule title allows ("`async void` is for event handlers only"). The repository rule is
narrower still: *a view model method is never `async void`*
(`docs/development/Application-Conventions.md`, rule 8, guard
`ViewModelMethods_ShouldNotBeAsyncVoid_OutsideAnEventHandler`). None of the 16 is a view
model method.

| Field | Value |
| --- | --- |
| Feature | Conventions |
| Rule / Kind | `async.no-async-void` |
| Location | 16 rows, listed below |
| Extension Claimed | "`X` is `async void`; only an event handler takes that shape." |
| Actual Codebase | Each method is wired as an event handler by XAML or by `+=` |

| Location | Handler wiring |
| --- | --- |
| `MainWindow.Search.cs:154` `NavView_SelectionChanged` | `MainWindow.xaml:219` `SelectionChanged="NavView_SelectionChanged"` |
| `Module_Core/Services/Versioning/Service_SoftwareVersionMonitor.cs:92` `OnMonitoringTimerTick` | `_monitoringTimer.Tick += OnMonitoringTimerTick` (line 71) |
| `Module_Dunnage/Views/View_Dunnage_ChangeTypeDialog.xaml.cs:296` `OnPrimaryButtonClick` | `ContentDialog` primary-button handler |
| `Module_Dunnage/Views/View_Dunnage_Dialog_NonPOEntry.xaml.cs:113` `OnConfirmClick` | `ContentDialog` primary-button handler |
| `Module_Receiving/Dialogs/Dialog_Receiving_BatchEdit.xaml.cs:64` `OnOpened` | `ContentDialog` opened handler |
| `Module_Receiving/Dialogs/Dialog_Receiving_BatchEdit.xaml.cs:69` `OnPrimaryButtonClick` | `ContentDialog` primary-button handler |
| `Module_Receiving/Dialogs/Dialog_Receiving_BatchReport.xaml.cs:36` `OnDialogOpened` | `ContentDialog` opened handler |
| `Module_Receiving/Dialogs/Dialog_Receiving_BatchReport.xaml.cs:98` `OnPrintClick` | `ContentDialog` button handler |
| `Module_Receiving/Dialogs/Dialog_Receiving_BatchReport.xaml.cs:126` `OnSaveAsPdfClick` | `ContentDialog` button handler |
| `Module_Receiving/Views/View_Receiving_Dialog_NonPOEntry.xaml.cs:107` `OnConfirmClick` | `ContentDialog` primary-button handler |
| `Module_Receiving/Views/View_Receiving_EditMode.xaml.cs:268` `OnBatchEditDialogRequested` | `ViewModel.BatchEditDialogRequested += …` (line 55) |
| `Module_Receiving/Views/View_Receiving_EditMode.xaml.cs:282` `OnBatchReportRequested` | `ViewModel.BatchReportRequested += …` (line 56) |
| `Module_Reprint/Views/View_Reprint_ModulePage.xaml.cs:53` `OnReprintCompleted` | `ViewModel.ReprintCompleted += OnReprintCompleted` (line 32) |
| `Module_Shared/Views/View_Shared_SharedTerminalLoginDialog.xaml.cs:43` `OnPrimaryButtonClick` | `ContentDialog` primary-button handler |
| `Module_ShipRec_Tools/Dialogs/Dialog_DunnageBookPreview.xaml.cs:34` `OnDialogOpened` | `ContentDialog` opened handler |
| `Module_Volvo/Views/View_Volvo_EmailPreviewDialog.xaml.cs:47` `OnDialogOpened` | `ContentDialog` opened handler |

### `naming.async-suffix` — 70 of 70 false

| Field | Value |
| --- | --- |
| Feature | Conventions |
| Rule / Kind | `naming.async-suffix` |
| Target / Symbol | 32 `IRequestHandler<T>.Handle` methods and 38 test methods/helpers |
| Location | `Module_*/*Handler*.cs` and `MTM_Receiving_Application.Tests/**` |
| Extension Claimed | "`X` awaits asynchronous work but does not end with `Async`." |
| Actual Codebase | The repository documents two exemptions the rule ignores. Rule 7 in `docs/development/Application-Conventions.md` states the exemption for MediatR's `IRequestHandler<T>.Handle`; test method names follow `Method_ShouldResult_WhenCondition` and are not in the rule's scope (`Services`, `Data`, `Helpers`, `ViewModels`). |

- 32 rows are `Handle` implementations: `Module_Core/Behaviors/AuditBehavior.cs:25`,
  `Module_Core/Behaviors/LoggingBehavior.cs:25`,
  `Module_Core/Behaviors/ValidationBehavior.cs:26`,
  `Module_Settings.Core/Services/{GetSettingQueryHandler.cs:58, ResetSettingCommandHandler.cs:46, SetSettingCommandHandler.cs:50}`,
  and 27 handlers under `Module_Volvo/Handlers/Commands/` and `Module_Volvo/Handlers/Queries/`.
  Renaming `Handle` breaks the MediatR interface.
- 38 rows are test methods (e.g. `Dao_ReceivingLoadReprintTests.cs:68`,
  `DunnageStoredProcedureTests.cs:62-258`, `SettingsCoreStoredProcedureTests.cs:52-189`)
  and two private test helpers: `Service_ReconciliationQuantityProofTests.cs:123` (`Verify`)
  and `ViewModel_ReconciliationMainReviewTests.cs:235` (`Loaded`). Test names in this
  repository are required to be `Method_ShouldResult_WhenCondition`; the convention guard
  tests themselves carry names without an `Async` suffix.

### `mvvm.thin-codebehind` — 94 of 94 false

| Field | Value |
| --- | --- |
| Feature | Conventions |
| Rule / Kind | `mvvm.thin-codebehind` |
| Target / Symbol | 94 `.xaml.cs` files across 15 modules |
| Location | e.g. `Module_Dunnage/Views/View_Dunnage_QuickAddPartDialog.xaml.cs:102` |
| Extension Claimed | "N statements of logic in the code-behind, first at line L." |
| Actual Codebase | The flagged statements are view-layer work: control-tree construction, named-control reads, layout measurement, and direct `ViewModel` calls. The repository policy is that *business logic* stays out of code-behind, and these rows contain none. |

Evidence:

- 29 rows count 2 statements or fewer. `Module_Core/Dialogs/View_Shared_ImageLightbox.xaml.cs:32`
  flags a null/`File.Exists` guard that sets `LightboxImage.Source`;
  `Module_Dunnage/Views/View_Dunnage_Control_CurrentPartSummary.xaml.cs:135` flags a
  `DependencyPropertyChanged` callback that assigns a bool;
  `Module_Dunnage/Views/View_Dunnage_TypeSelectionView.xaml.cs:49` flags a `Math.Floor`
  guard that sizes a `UniformGrid`.
- 18 further rows count 3–5 statements.
- The 12 rows above 20 statements are dialog builders that construct controls and measure
  them: `Module_Scanner/Views/View_Scanner_Workbench.xaml.cs:76` (78),
  `Module_Dunnage/Views/View_Dunnage_EditPartDialog.xaml.cs:106` (77),
  `Module_Dunnage/Views/View_Dunnage_QuickAddPartDialog.xaml.cs:102` (72).
  Their bodies call `ViewModel.*` methods and never touch a DAO or a stored procedure.
- No flagged file contains a `Dao_*`, `Helper_Database_*`, `MySqlConnection` or
  `SqlCommand` call; the only `Model_Dao_Result` mentions are result-type signatures for
  print/export helpers (`Dialog_DunnageBookPreview.xaml.cs:55`,
  `View_Tool_DeliverySchedule.xaml.cs:58`).

`docs/development/Application-Conventions.md` already records this rule under
"Known false findings" with the same rationale.

### `naming.acronym-casing` — 18 of 18 false

| Field | Value |
| --- | --- |
| Feature | Conventions |
| Rule / Kind | `naming.acronym-casing` |
| Target / Symbol | 14 `MySQL` type names, 4 Win32 interop structs, 2 test class names |
| Location | `Module_Receiving/Contracts/IService_MySQL_*.cs`, `Module_Receiving/Services/Service_MySQL_*.cs`, `Module_Dunnage/{Contracts,Services}/…MySQL…`, `Module_Scanner/Services/Service_ScannerInputEngine.cs:262-304` |
| Extension Claimed | "`X` writes `SQL`/`INPUT` in full capitals; an acronym is capitalised as a word." |
| Actual Codebase | `MySQL` is the product name and mirrors the MySQL identifiers the services wrap. `INPUT`, `KEYBDINPUT`, `MOUSEINPUT` and `HARDWAREINPUT` are the native Win32 structure names declared next to `[StructLayout]` and `[DllImport]`; they are intentionally 1:1 with the Windows headers. |

Rows: 6 `IService_MySQL_*`, 6 `Service_MySQL_*` (Module_Receiving), 1 each for
`Module_Dunnage` (contract + service), 2 test classes, and 4 interop structs at
`Service_ScannerInputEngine.cs:262, 282, 292, 303`.

### `data.no-credentials` — 12 of 12 false

| Field | Value |
| --- | --- |
| Feature | Conventions |
| Rule / Kind | `data.no-credentials` |
| Target / Symbol | 11 test fixtures and 1 connection-string builder |
| Location | `Module_Core/Models/InforVisual/Model_InforVisualConnection.cs:22` and 11 test files |
| Extension Claimed | "A connection string is written into source." |
| Actual Codebase | No secret is committed. The 11 test rows build dummy connection strings (`Uid=test;Pwd=test`, `Password=p`) to construct DAOs or a `ServiceCollection`. `Model_InforVisualConnection.GetConnectionString()` interpolates `UserId`/`Password` properties whose defaults are `string.Empty`. |

Test rows: `WorkbenchInputLockoutTests.cs:27`,
`Helper_Database_ServerFallbackTests.cs:256`, `Service_OutsideServiceTests.cs:229`,
`Service_ReconciliationDayReaderTests.cs:22`, `Service_ReconciliationWriteServiceTests.cs:23`,
`Service_ScannerContractsTests.cs:21`, `Service_ScannerExecutionDialogWatcherTests.cs:23`,
`Service_ScannerExecutionInventoryWindowTests.cs:21`,
`SearchDestinationCatalogTests.cs:242` and `:244`, `Service_DatabaseTargetManagerTests.cs:19`.

### `di.centralised-registration` — 1 of 1 false

| Field | Value |
| --- | --- |
| Feature | Conventions |
| Rule / Kind | `di.centralised-registration` |
| Target / Symbol | `SearchDestinationCatalogTests.RegisteredServiceTypes()` |
| Location | `MTM_Receiving_Application.Tests/Unit/Module_Settings.Core/Services/SearchDestinationCatalogTests.cs:250` |
| Extension Claimed | "A service registration sits in …; registrations live in the dependency-injection files." |
| Actual Codebase | The line is `services.AddSingleton<IConfiguration>(configuration);` inside a test helper that builds a throw-away `ServiceCollection` so it can assert which service types `AddCoreServices`/`AddCqrsInfrastructure`/`AddModuleServices` register. It is not the application composition root. |

### `xaml.spacing-scale` — 6 of 6 false

| Field | Value |
| --- | --- |
| Feature | Conventions |
| Rule / Kind | `xaml.spacing-scale` |
| Target / Symbol | `Margin="0,0,260,0"` ×3, `Margin="0,0,220,0"` ×2, `Margin="0,0,80,0"` ×1 |
| Location | `Module_Dunnage/Views/View_Dunnage_EditModeColumnChooserDialog.xaml:27`, `Module_Dunnage/Views/View_Dunnage_EditPartDialog.xaml:34`, `Module_Dunnage/Views/View_Dunnage_QuickAddPartDialog.xaml:34`, `Module_Dunnage/Views/View_Dunnage_QuickAddTypeDialog.xaml:40`, `Module_Receiving/Dialogs/Dialog_Receiving_EditModeColumnChooser.xaml:26`, `Module_Reprint/Dialogs/Dialog_Reprint_ColumnChooser.xaml:26` |
| Extension Claimed | "`Margin="0,0,260,0"` uses 260, which is off the 4 epx scale." |
| Actual Codebase | 80, 220 and 260 are all multiples of 4, so the stated reason is wrong on its own terms. The repository guard `PageMarkup_ShouldUseTheFourEpixelScale_ForEverySpacingValue` also exempts any value at or above the `GeometryFloor = 80` pane-gutter allowance, and these six values are recorded as accepted deviations in `docs/development/Application-Conventions.md`. |

### `xaml.pane-display-auto` — 2 rows: accepted deviations, not false

| Field | Value |
| --- | --- |
| Feature | Conventions |
| Rule / Kind | `xaml.pane-display-auto` |
| Location | `MainWindow.xaml:218`, `Module_Settings.Core/Views/View_Settings_CoreWindow.xaml:43` |
| Extension Claimed | "`PaneDisplayMode="Left"` pins the pane; the mode is `Auto`." |
| Actual Codebase | The attribute really is `Left`, so the observation is correct, but the values are recorded accepted deviations (shell mode chips, mirrored settings window) in `docs/development/Application-Conventions.md`. Reported here only because the rule cannot read the deviation record. |

## Workflow Logic

### Entry points named `Command` (4 of 707 false)

| Field | Value |
| --- | --- |
| Feature | Workflow Logic |
| Rule / Kind | entry point / `startKind: Command` |
| Target / Symbol | `MTM_Receiving_Application.MainWindow` — label `Command` |
| Location | `MainWindow.xaml:852`, `MainWindow.xaml:878`, `MainWindow.xaml:906`, `MainWindow.xaml:950` |
| Extension Claimed | Four command entry points on `MainWindow`, each labelled `Command`, with no method. |
| Actual Codebase | Each line is `Command="{x:Bind ShellActionBar.<Slot>.Command, Mode=OneWay}"`. `Command` is the last segment of a property path on `ShellActionBar`; there is no `MainWindow.Command` member and no command to start a workflow from. These are the only four `x:Bind … .Command` attributes in the repository. |

Verification of the rest of the workflow inventory: all 300 UI-event entries were matched to
a handler name in the corresponding XAML (299 direct files plus
`NavView_SelectionChanged`, which is wired in `MainWindow.xaml:219` while the method lives
in the `MainWindow.Search.cs` partial), all 8 lifecycle entries resolve to real
constructors, `OnLaunched` overrides and `OnClosed` handlers, and the 100 command entries
returned by the CLI all name members that exist in XAML.

### `workflow.swallowed-catch` risk spots (2 of 2 false)

| Field | Value |
| --- | --- |
| Feature | Workflow Logic |
| Rule / Kind | `workflow.swallowed-catch` |
| Target / Symbol | `Service_AuthenticationCredentialProtection` (secret persistence) |
| Location | `Module_Core/Services/Authentication/Service_AuthenticationCredentialProtection.cs:242` and `:243` |
| Extension Claimed | "This catch handles nothing, so the failure disappears here." (high severity) |
| Actual Codebase | `catch (IOException) { }` and `catch (UnauthorizedAccessException) { }` close a best-effort persistence block that is introduced by an explicit comment: persistence is optional because the process-scope secret is already cached and refusing the write must not abort the caller (lines 229–230). Narrow typed catches over a documented fallback path. |

### Traced sequences that do not match the code (2 sampled traces)

| Field | Value |
| --- | --- |
| Feature | Workflow Logic |
| Rule / Kind | `--sequence` steps / forks |
| Target / Symbol | `MainWindow.NavView_Loaded`, `MainWindow.NavView_SelectionChanged`, `MainWindow.UserLogOutMenuItem_Click` |
| Location | `MainWindow.xaml.cs:873`, `MainWindow.Search.cs:154`, `MainWindow.xaml.cs:1851` |
| Extension Claimed | A traced call graph of the entry point. |
| Actual Codebase | See the three defects below. |

1. **Expression fragments reported as steps.** `NavView_Loaded` step-2 is
   `_currentSettingsPageType ?? ContentFrame.Content?.GetType` at `MainWindow.xaml.cs:1155`
   and step-3 is the multi-line boolean
   `activePageType != null && activePageType != hubViewType && …` at line 1157. Both are a
   local-variable initializer and an assignment, not calls. The same fragment shape appears
   as steps `item.Tag?.ToString` (`MainWindow.xaml.cs:936`),
   `content?.GetType` (`:1579`) and `viewModelProperty?.GetValue` (`:1651`).
2. **Framework and language constructs reported as steps.** The
   `UserLogOutMenuItem_Click` trace lists `nameof` (steps 19, 88, 89, 90, 110), `GetType`,
   `Thickness`, `SolidColorBrush`, `FromArgb`, `FirstOrDefault`, `Clear`, `Add`, `Empty`,
   `ThrowIfNull`, `IsNullOrEmpty`, `Clamp` and `Equals` as workflow steps. These are BCL
   members and keywords, not application workflow.
3. **Real calls omitted.** The `NavView_SelectionChanged` trace reports
   `stepCount=1`, `boundary=true`, `forkCount=0`, as if the handler body were empty. The body
   calls `ExitSettingsModeAsync`, `EnterSettingsModeAsync`, `SetNavigationSelectionByTag`,
   `GetCurrentRouteTag`, `GetCurrentSettingsTag`, `NavigateToSettingsTag` and
   `NavigateWithDI` (`MainWindow.Search.cs:159-205`). Related artefact: the
   `UserLogOutMenuItem_Click` trace repeats the pair
   `InvalidOperationException` (`App.xaml.cs:371`) / `GetService` (`App.xaml.cs:374`)
   four times (steps 28–36) with `repeats=false` on every step.

## Notes

- `--validate-all` returns its `workflowRisks` as two `MainWindow` label-button sequences
  with `truncated: true` and an empty `riskSpots` array, while `--risks` returns two
  `workflow.swallowed-catch` spots elsewhere. The `workflowRisks` entries make no claim
  about the code, so they are not counted as false findings, only noted.
- `docs/development/Application-Conventions.md` already lists several of these rules under
  "Known false findings"; the counts there were stale relative to this run
  (`async.no-async-void` 10 → 16, `mvvm.thin-codebehind` 65 → 94,
  `naming.async-suffix` 67 → 70, `data.no-credentials` 90 → 12). The table has been updated
  to the counts in this report.
