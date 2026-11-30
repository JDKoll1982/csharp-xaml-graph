# Conventions: before and after

This extension checks code against a fixed list of conventions. Until now that list came from four
internal repositories. It now comes from **Microsoft's own published guidance**.

The reason is traceability. A convention is only useful if a reader can look it up. "Somebody on the
team wrote it down" is a preference; "Microsoft says so, on this page, in these words" is a rule. The
scan now carries the Microsoft page and the exact sentence each rule was written from, so every row
can be checked.

Nothing about the code being scanned had to change for this. What changed is **which rules exist** and
**where they come from**.

---

## 1. The change in one table

| | Before | After |
| --- | --- | --- |
| **Where rules came from** | Four internal repositories: MTM_Waitlist, MTM_WIP, WinUI3LearningLab, MTM_Receiving_Application | Microsoft: Microsoft Learn, plus `dotnet/runtime` for the runtime team's coding style |
| **When a rule counted** | At least two of the four repositories documented it | Microsoft states it on a first-party page |
| **Tie-break** | MTM_Waitlist won where two repositories disagreed | No tie-break needed; a practice Microsoft does not state is not a rule |
| **What a rule cites** | A repository, a file inside it, and a line number | The page title, its URL, and the exact quoted sentence |
| **What the badge says** | "4 repos" / "3 repos" / "2 repos" | The publisher, e.g. "Microsoft Learn" |
| **Report provenance** | Agreement level, deciding repository, repository list | Source URLs per rule |
| **How many rules** | 26 | 23 (7 removed, 4 added) |
| **SQL files** | Read for two database rules | No longer read; no Microsoft rule needs them |

---

## 2. Conventions that stay, with a new source

Every rule below is still checked. For all but one, the detector and severity are unchanged and only
the citation moved; the test-name rule also changed shape, which is noted at the end of the table.

| Convention (plain English) | What it looks for | Microsoft source now cited |
| --- | --- | --- |
| An interface name starts with `I` | `interface OrderStore` should be `IOrderStore` | C# identifier naming rules and conventions |
| A type name is PascalCase | `orderStore` should be `OrderStore` | C# identifier naming rules and conventions; Capitalization Conventions |
| A private field starts with `_` | `private int total` should be `_total` | C# identifier naming rules and conventions; dotnet/runtime coding style |
| A private static field starts with `s_` | `private static int _count` should be `s_count` | C# identifier naming rules and conventions |
| A constant is PascalCase | `private const int maxItems` should be `MaxItems` | C# identifier naming rules and conventions |
| A task-returning async method ends with `Async` | `await Load()` should be `LoadAsync()` | Asynchronous programming scenarios; Task-based asynchronous pattern |
| Names spell words out | `usr`, `cfg`, `msg`, `auth`, `sess`, `rpt`, `ws` are treated as abbreviations | C# identifier naming rules and conventions |
| A test name says what it tests | At least three underscore-separated parts: method, scenario, expected behaviour | Unit testing best practices for .NET |
| WinUI 3 code never uses `Windows.UI.Xaml` | A reference to the old UWP namespace | Xamarin.Forms UWP project migration (namespace changes) |
| Colours come from theme resources | A literal `#RRGGBB` or `Colors.X` used as a brush | XAML theme resources |
| Text and glyph sizes come from the type ramp | A numeric `FontSize` in a page | Typography |
| Spacing is on the 4 epx scale | A margin, padding or gap that is not 0, 4, 8, 12, 16, 24, 32, 40 or 48 | Alignment, margin, and padding for layout |
| `NavigationView.PaneDisplayMode` stays `Auto` | A pane pinned to `Left`, `Top`, `LeftCompact` or `LeftMinimal` | NavigationView |
| A page's code-behind holds lifecycle code only | A branch, loop, `try`/`catch` or data call in a `.xaml.cs` | Model-View-ViewModel (MVVM) |
| A class using `[ObservableProperty]` or `[RelayCommand]` is `partial` | A generated-members class that is not `partial` | ObservableProperty attribute |
| Services are registered where the host is composed | `services.AddSingleton(...)` outside a dependency-injection file | Tutorial: Use dependency injection in .NET |
| No credentials or connection strings in source | A password, key or connection string written into code | Safe storage of app secrets in development |
| Package versions are central | A `PackageReference` with `Version` beside `Directory.Packages.props` | Central Package Management |
| Nullable reference types are enabled | A project that does not set `<Nullable>enable</Nullable>` | Nullable reference types |

One of these changed its **meaning**, not just its source: the test-name rule. Before, it demanded a
four-part name starting with a category from a fixed list (`Category_File_Method_TestName`). That was
one team's house style. It now follows Microsoft's three parts — the method, the scenario and the
expected behaviour — so `LoadsOrders_WhenEmpty_ReturnsNothing` passes and `Runs` does not.

---

## 3. Conventions that were removed

These are gone because Microsoft does not publish them — or publishes the opposite. The code they
would have flagged is no longer reported.

| Convention (plain English) | Why it was removed |
| --- | --- |
| `x:Name` values are PascalCase | Microsoft documents that `x:Name` creates a field, but states no casing rule for it |
| One public type per file, named after the file | Not in Microsoft's C# conventions or the runtime coding style |
| Every `x:Class` view has a `.xaml.cs` beside it | A build behaviour of XAML, not a published convention |
| Never call `ConfigureAwait` on `ContentDialog.ShowAsync()` | No Microsoft page states it; the nearest page, `Task.ConfigureAwait`, recommends `ConfigureAwait(false)` for library code |
| No SQL text in C# | Microsoft says never build SQL from user input and recommends parameterized queries and stored procedures; it does not ban SQL text in C# (EF migrations and raw SQL are documented) |
| Table names are lowercase snake_case and plural | Microsoft's EF Core maps a `DbSet` property name to a table of the same name, so `PascalCase` plural is the documented default — the old rule said the opposite |
| Every schema script ships a rollback beside it | Microsoft's migrations keep the undo in the same migration (`Down`), and Microsoft says implement `Down` only when the old values can be reconstructed |

---

## 4. Conventions that are new

These four are Microsoft rules the old catalogue did not check at all.

| New convention (plain English) | What it catches | Why Microsoft says it |
| --- | --- | --- |
| Acronyms longer than two letters are written as words | `HTTPServer` (should be `HttpServer`), `XMLParser`; `IOStream` is fine because the acronym is two letters | Capitalization Conventions: capitalise the first character of each word, including acronyms over two letters |
| Namespaces are file-scoped | `namespace Shop { ... }` instead of `namespace Shop;` | Common C# code conventions: most files declare one namespace, so use the file-scoped form |
| `using` directives sit outside the namespace | `namespace Shop { using System.Text; ... }` | Common C# code conventions: a `using` inside a namespace is context-sensitive and complicates name resolution |
| `async void` is used only for event handlers | `async void FireAndForget()`; `async void OnSave(object sender, RoutedEventArgs e)` is allowed | Asynchronous programming scenarios and the `async` keyword reference: callers cannot await or catch what `async void` throws |

---

## 5. What a reader sees now

- **Conventions tab.** Each rule shows the publisher — "Microsoft Learn" — where it used to show how
  many internal repositories agreed. Under the statement, the rule lists the Microsoft pages it comes
  from: the page title links out, the publisher is named, and the exact quoted sentence is shown.
- **Exports.** The Markdown and CSV convention reports have a **Source** column with the Microsoft
  URLs, in place of the old Agreement and Decisive columns. The JSON report carries the same source
  strings.
- **Counts.** The catalogue is 23 rules, so the "rules broken" tile reads out of 23. Seven rules no
  longer exist, four are new, and one (test naming) is stricter in shape but no longer tied to a
  local vocabulary.

Nothing in this change alters how a detector reads a line. It changes what the detector is allowed to
claim: only what the platform owner writes down.
