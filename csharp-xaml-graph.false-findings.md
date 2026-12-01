# C#/XAML Dependency Graph — False Findings Report

Validation of the extension's three features (Dependency, Conventions, Workflow Logic) against
the actual `MTM_Waitlist` source, performed for the extension's own correction. Root-cause
investigation of the extension was deliberately not carried out; this report records **where**
each claim does not match the code.

- Repository: `C:\Users\jkoll\source\repos\MTM_Waitlist`
- Extension: `mtm-local.csharp-xaml-graph-0.8.2`
- Command used: `node out/query.js <repo> --validate-all --out snapshot.json`, then
  `--findings --kind <kind>` for each dependency kind and `--sequence <id>` for each traced flow
- Snapshot: `988` files analysed (`894` C#, `94` XAML), generated 2026-12-01
- Generated: 2026-12-01

## Summary

| Feature | Emitted | Checked against source | False findings |
| --- | --- | --- | --- |
| Dependency | 0 (all 5 kinds empty) | 0 | 0 |
| Conventions | 2 | 2 | **2** |
| Workflow Logic | 3 sequences / 8 risk spots | 3 / 8 | **3 risk spots in 2 sequences** |

Confirmed true positives (recorded here so the counts reconcile): 5 `workflow.swallowed-catch`
risk spots. Their coordinates match the code exactly; each is an intentionally best-effort
`Try…` helper. No Dependency claim exists, so nothing in that feature can be false.

---

## Dependency

Zero findings were emitted for every kind (`cycle`, `dead-binding`, `unbound-view`,
`unused-type`, `unused-member`); each kind was also queried on its own and returned
`{"totalMatches": 0, "findings": []}`. The summary reports `findingsByKind: {}`, `totalFindings: 0`
over `94` view nodes, `102` view-model nodes and `76` `binds` edges.

**False findings: none — the feature made no claim.**

Coverage note (not a false finding): a zero result across 894 C# files was spot-checked. An
independent single-pass scan found `344` type names that appear only at their declaration, but
inspecting the first candidates (`FrameExtensions`, `CoreModuleDependencyInjectionExtensions`,
`TextEllipsis`) showed each is a carrier for extension methods or registrations that are used by
member name, never by class name. That is not evidence the rule missed something, and no finding
was produced to dispute.

---

## Conventions

Both violations emitted are false findings.

### 1. `mvvm.thin-codebehind` — false

- **Feature**: Conventions
- **Rule / Kind**: `mvvm.thin-codebehind` (category `mvvm`, severity `high`)
- **Target / Symbol**: `ConnectionSetupPage.OnContinueClick`
- **Location**: `Module_Startup/Views/ConnectionSetupPage.xaml.cs:81`
- **Extension Claimed**: "Code-behind is UI lifecycle only — 1 statement of logic in the
  code-behind, first at line 81."
- **Actual Codebase**: The flagged line is
  `if (!await ViewModel.ProveAndSaveAsync(CancellationToken.None))` inside
  `private async void OnContinueClick`. The page holds no page logic of its own: the rules sit in
  `ConnectionSetupViewModel`, and the handler only awaits the view model and then carries the
  launch on through `LaunchResume.FromAsync(_pipeline, LocalSettingsStepId)` (line 88) — the
  documented `ILaunchStageSurface` contract for a launch-stage page. The rest of the file is
  constructor guard clauses (42–46), two `PasswordBox` forwarders into the view model (62–66),
  Escape/Close handlers (68–74) and a `RequestCloseAsync` that ends the launch with a stated
  reason.
- **Supporting evidence**: the sibling stage page in the same folder,
  `Module_Startup/Views/SignInPage.xaml.cs`, carries visibly more code-behind — `DrawStages()`
  switching panel visibility from view-model flags (143–165) and event wiring in `OnUnloaded`
  (190–199); the file is 201 lines / 62 semicolons against this page's 93 / 25 — and is **not**
  flagged. The flagged statement is a call into the view model, which is exactly the
  delegation the repository asks for, so reporting it as code-behind logic is wrong.

### 2. `data.no-credentials` — false

- **Feature**: Conventions
- **Rule / Kind**: `data.no-credentials` (category `data`, severity `high`)
- **Target / Symbol**: `ConnectionProfile.RecordsConnectionString`
- **Location**: `MTM_Waitlist.Startup/Models/ConnectionProfile.cs:90`
- **Extension Claimed**: "No credentials or connection strings in source — a connection string is
  written into source."
- **Actual Codebase**: Lines 88–91 build the string at run time from the profile's own fields
  (the two statements follow).

The reported lines, verbatim:

```csharp
var password = string.IsNullOrEmpty(MySqlPassword) ? string.Empty : $"Password={MySqlPassword};";
return $"Server={MySqlServer.Trim()};Port={MySqlPort};Database={RecordsDatabase};"
    + $"User ID={MySqlUser.Trim()};{password}AllowPublicKeyRetrieval=True;";
```

No literal host, port, database, user or password appears — every value is a property of the
profile, filled in by the person on the setup page, and the password segment is omitted when
the field is blank. Nothing here is a credential written into source. A search for literal
`"Server=…;` / `Password=<value>` connection strings across every `.cs` file returned no
matches, so the rule has no true positive anywhere in this repository.

---

## Workflow Logic

Three sequences were traced. Eight risk spots were raised; three are false.

### 1. `workflow.uncovered-throw` — false

- **Feature**: Workflow Logic
- **Rule / Kind**: `workflow.uncovered-throw`
- **Target / Symbol**: sequence
  `MTM_Waitlist.Mock.Service/Views/ServiceSettingsPage.xaml.cs#…ServiceSettingsPage.OnRestoreClick`,
  risk spot `step-81`
- **Location**: `MTM_Waitlist.Settings/Services/ImageLocationService.cs:118`
- **Extension Claimed**: "This throws `InvalidOperationException`, which no catch on the enclosing
  try names."
- **Actual Codebase**: Four separate mismatches.
  1. **Unreachable file.** `MTM_Waitlist.Mock.Service.csproj` references only
     `MTM_Waitlist.Mock`, `MTM_Waitlist.Core` and `MTM_Waitlist.Shared`. Neither
     `ImageLocationService` nor `MTM_Waitlist.Settings` is mentioned anywhere in the service's
     sources, so a restore started from `ServiceSettingsPage` cannot reach this file.
  2. **Wrong line.** The trace's own steps for this file are `:775 ShareRootOf` (`step-81`) and
     `:783 Exists` (`step-88`–`90`), inside the nested `SharedFileProbe.Exists(string path)`
     (lines 771–785). Line 118 belongs to `InitializeAsync`, which is not on the trace.
  3. **Wrong shape.** Line 118 is a `throw` **inside** `catch (Exception ex)` (114–120), after the
     error is logged — a wrapped rethrow. A throw in a catch handler cannot be covered by the
     enclosing `try`'s handlers, so "no catch names it" is not a defect.
  4. **Why the trace went there.** `step-80` is `BackupEngine.cs:173` — `return File.Exists(configured) ? configured : null;` —
     and `step-81` becomes `ImageLocationService.cs:775`. The BCL call `File.Exists` was resolved
     to the same-named local method `SharedFileProbe.Exists(string path)`, in a different project.
     The walk then continues into `MTM_Waitlist.Settings/Services/PictureShareReachability.cs`
     (`step-82`, `84`–`87`) and `MTM_Waitlist.Waitlist.View/Services/LocalWaitlistMessageSeenStore.cs:120`
     (`step-83`, `Remove`) — two more projects the service does not reference.

### 2. `workflow.unenforced-convention` — false (reported twice, same subject)

- **Feature**: Workflow Logic
- **Rule / Kind**: `workflow.unenforced-convention` (subject `mvvm.thin-codebehind`)
- **Target / Symbol**: sequences
  `…ServiceShellWindow.xaml.cs#…ServiceShellWindow.OnTitleBarSearchBoxTextChanged` and
  `…ServiceShellWindow.xaml.cs#…ServiceShellWindow.OnNavigationSelectionChanged`, both `step-0`
- **Location**: `MTM_Waitlist.Mock.Service/Views/ServiceShellWindow.xaml.cs:25`
- **Extension Claimed**: "`ServiceShellWindow` code-behind holds 35 statements; the repository's
  convention keeps page logic in a view model."
- **Actual Codebase**: `ServiceShellWindow` is a `Window`, not a page, and it has no view model
  because it has no page logic to move. Its 217 lines are the service's window plumbing:
  localized title/tooltip/automation names (41–59), title-bar construction with
  `ExtendsContentIntoTitleBar` and the `SetIcon` fallback (104–129), search-box text and
  suggestion handlers that forward to the active surface (131–186), `Frame` navigation between
  the settings and status pages (188–204), and hide-instead-of-close on shutdown (206–216). This
  repository's own architecture rule puts window-level lifecycle and title-bar hooks in
  code-behind; the app's own `MainWindow.xaml.cs` is 232 lines / 55 semicolons and is not
  reported.
- **Internal inconsistency**: the same rule answered the opposite way in the Conventions feature —
  it flagged 1 statement in `ConnectionSetupPage` while not flagging this 63-semicolon window, and
  then flagged the window from the Workflow feature instead. One rule, two features, contradictory
  conclusions for a 63× difference in size.

### 3. Risk-spot `stepId` values do not match the traced steps

Not a false coordinate, but a reporting defect that will mislead anyone following the report:

| Risk spot claims | Trace's actual step at that id |
| --- | --- |
| `step-96` → `RestoreService.cs:427` | `step-96` is `RestoreService.cs:421 Combine` |
| `step-71` → `BackupArtifactStore.cs:228` | `step-71` is `BackupArtifactStore.cs:99 ToList` |
| `step-92` → `BackupEngine.cs:518` | `step-92` is `BackupEngine.cs:186 Combine` |

The `file:line` coordinates themselves are correct; only the step identifiers disagree with the
sequence the extension emitted alongside them.

### Confirmed true positives (workflow)

Five `workflow.swallowed-catch` spots, each matching an empty catch at the stated line:
`RestoreService.cs:427` (`ArgumentException`, tool-path probe), `:534` (`IOException`, script
cleanup), `:709` (`InvalidOperationException`, best-effort kill), `BackupArtifactStore.cs:228`
(`UnauthorizedAccessException`, prune), `BackupEngine.cs:518` (`IOException`, partial-file
cleanup). Each sits in a deliberately best-effort `Try…` helper that returns nothing and whose
failure is documented as tolerable, so the rule is accurate but low value here.

---

## Where the extension failed

1. `MTM_Waitlist.Startup/Models/ConnectionProfile.cs:90` — an interpolated string built from model
   properties is treated as a hard-coded connection string.
2. `Module_Startup/Views/ConnectionSetupPage.xaml.cs:81` — an awaited view-model call is treated as
   code-behind logic, while the heavier `SignInPage.xaml.cs` code-behind in the same folder is not.
3. `MTM_Waitlist.Mock.Service/Views/ServiceShellWindow.xaml.cs:25` — a `Window`'s shell/lifecycle
   code-behind is judged against a page/view-model rule, and the same rule gives the opposite
   answer in the Conventions feature.
4. `MTM_Waitlist.Settings/Services/ImageLocationService.cs:118` — a risk is attributed to a project
   `MTM_Waitlist.Mock.Service` does not reference, at a line the trace never visited, on a `throw`
   that sits inside its own catch handler.
5. Trace hops across unrelated projects via same-named methods: `BackupEngine.cs:173`
   `File.Exists(…)` → `ImageLocationService.SharedFileProbe.Exists` → `PictureShareReachability`
   → `LocalWaitlistMessageSeenStore`.
6. Risk-spot `stepId` values (`step-71`, `step-92`, `step-96`) disagree with the step ids in the
   same sequence's `steps` list.
