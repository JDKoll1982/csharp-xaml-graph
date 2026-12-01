# Extension validation against MTM_Waitlist — validation

Checkout: `C:\Users\johnk\Source\repos\MTM_Waitlist` (branch `master`, clean at start and end).
Extension: `C:\Users\johnk\Source\repos\csharp-xaml-graph`. Run on 2026-12-01.

## What the checkout says now

`--inspect` on the checkout: 894 C# files, 94 XAML files, 16 projects, 1 solution, compatible.
`--expected` wrote this feature's own record from that reading (1107 types, 84 links, 0 findings).

## Why the readings moved

| Reading | Spec 001's record | Today | Cause |
| --- | --- | --- | --- |
| C# files | 815 | 894 | The repository grew. Both the profile's selection and the built-in selection read the same 894 files, so this is growth, not a selection change. |
| XAML files | 93 | 94 | One view was added. |
| Findings | 21 (8 cycles, 4 unused members, 9 unused types) | 0 | The findings were fixed in the checkout, not lost by the analysis. Verified in the checkout's own code: `ImageLocation` and `ComputerGateCheck` now have zero references anywhere (they were deleted), while `RunHistoryStore` and `SetupWorkflowService` are now wired in, and `SettingsSearchCatalog` no longer references `SettingsViewModel` (the cycle is now a one-way use). |
| Types | 1051 | 1107 | Growth, consistent with the file counts. |

The collapse to zero findings was reproduced with the profile moved aside, so it is not caused by the
profile: the built-in conventions report 0 findings on the same checkout too.

## Checks run

| Check | Command | Result |
| --- | --- | --- |
| Unit suite | `npx vitest run` | 65 files, 1431 tests, 0 failed |
| Self-test harness | `npm run selftest` | ALL CHECKS PASSED |
| Structure inspection | `node out/validate.js <checkout> --inspect` | compatible, 894 C# / 94 XAML / 16 projects / 1 solution |
| Prompt is read-only | `node out/validate.js <tmp> --prompt` | no `.github` created in the folder read |
| Resource install on request | `node out/validate.js <tmp> --install-resources` | wrote the three `.github/` reference files |
| Record matches its baseline | `--record` against this feature's record | `VERDICT: pass`, twice |
| Repeatability | `--compare` of the two results | `IDENTICAL` |

## Checks re-baselined, and why

The two unit tests that assert recorded counts now assert 894/94 with the reason beside them. The
self-test's seven findings checks asserted that this checkout exhibits particular findings; six now
assert the invariant they were really about (the summary counts every finding, every kind is counted,
the cycle count matches the cycle findings, the only-problems filter keeps exactly the flagged nodes, a
reference-only cycle is never called blocking, and the tooltip renders an issue from a node built for
the purpose). The seventh named the `SettingsViewModel` / `SettingsSearchCatalog` cycle, which the
checkout removed; it now guards the refactor instead, asserting that the catalog is still declared and
no longer forms a cycle with the view model that reads it.

No check was deleted and no analysis rule was changed to reach green.

## Profile

No change was necessary. The profile's file selection reads exactly the files the built-in selection
reads, and its additions over the built-in conventions are still supported by the evidence. The one
rule the profile drops from the built-in set is "an interface in a `Contracts` namespace is a service";
the evidence says leaving those types as `model` is correct here, because the `Contracts` types in this
repository are data contracts (`IGenericRequestDieData`, `IGenericRequestJobFillData`,
`IGenericRequestPartData`), not services.
