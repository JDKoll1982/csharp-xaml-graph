# Extension validation against MTM_Waitlist — plan

## Summary

Validate every surface of the extension against the sibling `MTM_Waitlist` checkout, fix what the
validation proves wrong, and leave both repositories committed and clean. The work is mostly repair
rather than new capability: the readers found four defects where the extension's own claims and its
behaviour disagree, and two stale expectations that describe a checkout which has moved on.

The four defects are: `--prompt` writes reference files into the checkout it is meant to only read,
which the constitution forbids outright; the self-test's fallback inverts its skip rule and runs
repository-specific checks against the wrong folder; the profile-schema parity test silently passes
because it points at a spec folder that does not exist; and `--record` refuses a checkout with no
profile even though the record builder already supports one. The two stale expectations are the
recorded file counts (815 C# files where the checkout now has more) and the self-test findings
assertions that describe a cycle the checkout no longer has.

## Project Structure

```
src/validate.ts                     --prompt stops writing; --record accepts no profile; bounded self-test
src/selftest.ts                     skip rule driven by whether the baseline was found, not by path equality
src/graph/validation.ts             (read only) condition model the verdict is built from
src/graph/profile.ts                (read only) parser the profile assertions go through
test/graph/files.test.ts            re-baselined counts with the reason beside them
test/graph/inspect.test.ts          re-baselined counts and project/solution totals
test/graph/profileContract.test.ts  schema path corrected so the parity check cannot pass vacuously
specs/004-extension-validation-mtm-waitlist/research.md    decisions and the evidence behind each fix
```

**Structure Decision**: no new module. Each defect is repaired where its caller already passes
through, which is the smallest change that holds.

## Call paths

```calls validation run: --prompt and the new --install-resources
  runPrompt() @ src/validate.ts:528
-   installProfileResources() @ src/validate.ts:531
+   runInstallResources() @ src/validate.ts:531
```

```calls validation run: --record with no profile
  runRecord() @ src/validate.ts:730
~   profileFile @ src/validate.ts:734
```

```calls self-test root selection
  hasBaseline @ src/selftest.ts:49
~   isDefaultWorkspace @ src/selftest.ts:58
~   reported filter @ src/selftest.ts:2013
```

## Constitution Check

| Principle | Assessment |
| --- | --- |
| I. The Analysed Repository Is Read, Never Written (NON-NEGOTIABLE) | **PASS after repair.** Today `--prompt` violates it by writing `.github/` reference files into the checkout. This plan removes that write, which is the reason the change exists. |
| II. Evidence Over Inference | **PASS.** Every re-baselined number comes from a fresh analysis of the checkout, and the reason is recorded beside it. No expectation is chosen to make a run green. |
| III. Behaviour-Preserving Defaults | **PASS.** A checkout with no profile keeps working through the built-in conventions, and now does so in `--record` too. |
| IV. Verification Gates Before "Done" | **PASS.** The gate is two consecutive identical validation runs, zero failing unit tests, zero failing self-test checks, and a clean tree in both repositories. |
| V. Self-Contained and Local | **PASS.** No new dependency; the validator and harness stay Node-only and offline. |
| VI. Plain Language, and Documentation in the Same Change | **PASS.** README changes land with the behaviour they describe. |

No violations remain once the plan is applied, so there is no Complexity Tracking table.

## Phase 0 research

See [research.md](./research.md). Four decisions, each with the alternative that was rejected.

## Risks

- Re-baselining could hide a real regression. Guard: each new number is cross-checked against
  `--inspect` output for the same checkout, and the self-test findings failures are investigated in
  the checkout's own code before any expectation moves.
- The self-test skip change could silence checks on the intended checkout. Guard: the run prints
  which root it validated and how many checks it skipped.
