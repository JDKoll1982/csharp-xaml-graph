# Profile and extension fixes found auditing a real workspace

**Recorded:** 2026-11-27 | **Extension:** `csharp-xaml-graph` 0.7.0 | **Audited workspace:** `MTM_Waitlist`, whose
profile (`csharp-xaml-graph.profile.json`, 21 rules) is quoted throughout
**Findings the workspace reports:** **0** — cycles, dead bindings, unbound views, unused types and unused members
are all zero, with its profile applied and with built-in conventions.

The cleanup report is clean, so no *finding text* is wrong. What this document records is where the extension's
output was still inaccurate or incomplete on a repository of 1,067 types, split into two lists: the four
classifications a profile rule corrects, and the two things the profile format cannot express and the extension
must fix.

Everything below came from driving the extension's own automation rather than by reading the panel:
`node out/validate.js . --inspect`, `--check`, `--prompt`, and its exported analysis (`analyse`, `analyzeWorkspace`,
`readProfile`, `compileConventions`) called against the workspace. Repro steps are given per item.

---

## 1. How the evidence was gathered

```powershell
npm run build                       # writes out/validate.js and out/extension.js
node out/validate.js <workspace> --inspect    # convention evidence: suffixes, prefixes, namespaces, calls, attributes
node out/validate.js <workspace> --check <reply>   # validates a proposed profile against the closed format
node out/validate.js <workspace> --prompt          # the profile-authoring prompt and its evidence block
```

The audit ran against the installed 0.7.0 build, whose `out/validate.js` is the same file `npm run build` writes.
There is no CLI flag that reports findings, so the model was obtained by calling the exported functions directly
with the grammar path set:

```js
const { analyse, readProfile, setGrammar } = require("<patched validate.js>").__internals;
setGrammar("<extension>/media/tree-sitter-c_sharp.wasm");
const model = await analyse(process.cwd(), readProfile(process.cwd()).profile);   // profile APPLIED
```

**One trap worth recording:** `analyse(root, profile)` takes the profile as a *parameter*. Calling
`analyse(root)` with no second argument silently runs the **built-in** conventions, which put every record in a
`Services` namespace into the service layer and produced 53 phantom "service records" during this audit. Any
script that calls `analyse` must pass the profile explicitly, or its numbers describe the built-ins rather than
the workspace under audit.

---

## 2. Profile fixes — four types placed in the wrong layer

Each item below is a type whose declaration contradicts the layer the profile gives it. None of them changes a
finding today; the effect is the panel's colouring, the per-layer tallies, and the wording of an unused-type hint
if one ever appears. `unboundViews` only ever considers nodes that carry an XAML file, so a wrongly-layered class
cannot manufacture an unbound-view finding.

### P1 — `DialogSizing` and `MessageKindSpec` are `model`, not `view`

- **Where:** `MTM_Waitlist.Module_Shared.Dialogs` — `DialogSizing.cs`, `MessageKindSpec.cs`.
- **Why they are wrong:** the `Dialogs` segment rule is `{ "layer": "view", "kinds": ["class"], "namespaceSegments": ["Views", "Controls", "Dialogs"], "unlessNameSuffixes": ["Selector", "Host"] }`. It matches on the namespace alone, so any class declared under `Dialogs/` becomes a view. `DialogSizing` is the fallback sizing scale and `MessageKindSpec` is "the fixed behaviour of one MessageKind … they live here as data", by its own documentation.
- **Fix:** add one rule **before** the view rule:
  ```json
  { "layer": "model", "kinds": ["class"], "namespaceSegments": ["Dialogs"], "nameSuffixes": ["Sizing", "Spec"] }
  ```
- **Risk:** low. The rule states both the namespace and the endings, so it cannot reach a `*Page` or `*View`. `MessageDialogContent` in the same namespace stays a view, which is correct — it is declared `: Grid`.
- **Why the rule is scoped to `Dialogs` rather than to the `Sizing` ending:** `CardGridSizing` is the same kind of constants class but sits in `MTM_Waitlist.Module_Shared.Services`, where the folder says service and the profile agrees. A repo-wide `Sizing` rule would flip it for no gain, so the narrower rule is the honest one.

### P2 — `SettingsSectionNavigator` is `service`, not `view`

- **Where:** `MTM_Waitlist.Module_Settings.Views` — `SettingsSectionNavigator.cs`, `internal static class`.
- **Why it is wrong:** the `Views` segment rule makes it a view, but it is a static helper that opens collapsed sections and scrolls one into view. It owns no XAML and is never navigated to.
- **Fix:** add one rule **before** the view rule:
  ```json
  { "layer": "service", "kinds": ["class"], "namespaceSegments": ["Views"], "nameSuffixes": ["Navigator"] }
  ```
- **Risk:** low, and scoped to `Views`. Worth confirming no future `*Navigator` is meant to render.

### P3 — `Show` is `service`, not `model`

- **Where:** `MTM_Database_Deployment.Converters` — `VisibilityHelper.cs`, `public static class Show`.
- **Why it is wrong:** it is a value converter that happens not to carry the `Converter` ending, so the suffix rule misses it and it falls to the default `model`. The other fifteen converters under a `Converters` namespace are all `service` through that suffix rule.
- **Fix:** add one rule after the suffix rules:
  ```json
  { "layer": "service", "namespaceSegments": ["Converters"] }
  ```
- **Risk:** low. It catches every type in a `Converters` namespace, which is what the namespace means; the only non-converter there today is `Show` itself.

### P4 — considered and rejected

Recorded so the next audit does not re-open them:

| Type | Current layer | Why it stays |
| --- | --- | --- |
| `MessageDialogContent : Grid` | view | It is a UI element with no XAML file. Correct. |
| `WaitlistActionReflowPanel : Panel` | view | A panel is a control. Correct. |
| `NavigationViewHeaderBehavior` | view | An attached behavior that changes what a person sees. Correct enough. |
| `ISignInOutcome` | model | Caught by the `Outcome` interface rule. It is a result contract, so model is defensible. |
| `IGenericRequest{Part,Die,JobFill,Step}Data` | model | Named `*Data` by convention and treated as read shapes everywhere else in this repository. |
| `BackupPolicy` (record), `BackupStore` (enum) | model | The `record/struct/enum` rule correctly outranks the `Policy`/`Store` endings. |
| `CardGridSizing` | service | A constants class, but in a `Services` namespace, which is what the folder means. |
| `GenericRequestNavigator` | service | Ends in `Navigator` like `SettingsSectionNavigator`, but already correct through the `Services` namespace rule. |

---

## 3. Extension fixes — what the profile format cannot express

### E1 — `links.dependencyPropertyCall` accepts one name, but this repository registers two kinds of property

- **Format:** `links.dependencyPropertyCall` is a single string (`readString`, not `readStringArray` at
  `out/validate.js:1362`), and the matcher compares the call name for equality (`call.method === conventions.dependencyPropertyCall`, line 5430). A list cannot be given.
- **The gap:** this repository calls `DependencyProperty.Register` **31** times and
  `DependencyProperty.RegisterAttached` **13** times. Only one of the two can be recognised, so the 13 attached
  properties draw no `getservice`/binding edge.
- **Impact today:** none detectable — every cleanup check is already zero, and `Get<T>` bindings use
  `GenericRequestPageServices.Get<T>()`, which the existing `serviceLocator` list covers. The risk is a future
  view or control whose only wiring is an attached property being reported unused or unbound.
- **Fix in the extension:** accept `dependencyPropertyCall` as either a string or a list of names, matching the
  shape `genericPairCalls` and `typeofPairCalls` already have. Until then, keep `Register`, because it is the
  larger set and the one whose value types are view models.

### E2 — the CLI cannot write a first regression record, only compare against one

- **Format:** `--record <record.json> --result <result.json>` reads the expected record and exits 2 with
  `"record: … could not be read"` when it does not exist. `--expected <record.json>` has the same requirement.
- **The gap:** the record/compare harness that `--compare` consumes can only be produced from the panel. A CI job
  or a script cannot bootstrap the baseline it is supposed to watch, so the regression check the extension ships
  cannot be run headless from nothing.
- **Fix in the extension:** let `--record` write the record when the file is absent, keeping today's
  compare-and-report behaviour when it is present.

### E3 — noted, not a defect

- **`--prompt` never reads the profile.** `runPrompt` calls `analyse(root)` with no profile argument. Verified by
  renaming the profile aside and re-running: the prompt is **byte-identical**, because every field it quotes
  (suffixes, prefixes, namespaces, calls, base types, attributes) is derived from the code, not from the
  conventions. No action needed; the hazard is latent only.
- **The closed format refuses unknown keys properly.** `--check` on a reply carrying `layers.cyclePolicy` and a
  top-level `bogus` reported both by path and answered `result: refused`. That is the behaviour a profile edit
  depends on, and it works.
- **`links.serviceLocator` containing `Get` is not too broad here.** Every `.Get<T>()` in the repository is
  `GenericRequestPageServices.Get<T>()`, a real locator. No spurious edges.

---

## 4. Result

Applying P1–P3 would take that workspace's profile from 21 rules to 24 and move exactly four types:

| Type | From | To |
| --- | --- | --- |
| `DialogSizing` | view | model |
| `MessageKindSpec` | view | model |
| `SettingsSectionNavigator` | view | service |
| `Show` | model | service |

E1 and E2 are the two items that need a change here, in the extension: E1 has no impact on that workspace today
but will mislead on the next one, and E2 blocks running the regression harness headlessly at all.

**Status.** The three profile rules are recorded, not applied; they belong to the audited workspace, not to this
repository. E1 and E2 are open against this extension.
