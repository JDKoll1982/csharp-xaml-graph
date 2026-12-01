# Extension validation against MTM_Waitlist — tasks

## Phase 1: Setup

**Wave 1 — independent (different files):**

- [x] **T001** [P] Add `test/validate/cli.test.ts` that spawns the built `out/validate.js` against a temporary folder and asserts the run's observable output · `test/validate/cli.test.ts`
- [x] **T002** [P] Add `test/selftest/harness.test.ts` that spawns the built `out/selftest.js` with a temporary root argument and asserts the summary line and exit code · `test/selftest/harness.test.ts`

## Phase 2: Foundational

None. The four repairs touch separate files and nothing has to exist first.

## Phase 3: User Story 1 — one runnable verdict (Priority: P1)

Files: `src/validate.ts`, `src/selftest.ts`, `test/graph/profileContract.test.ts`

### Tests

- [x] **T003** [US1] Test that `--prompt` creates no `.github` directory in the folder it reads, and that `--install-resources` does create it there · `test/validate/cli.test.ts`
- [x] **T004** [US1] Test that `--record` on a folder with no profile writes a result whose profile reads `built-in conventions` and does not exit 2 · `test/validate/cli.test.ts`
- [x] **T005** [US1] Test that the self-test prints `repository-specific assertions skipped` and exits 0 when the folder given as its root is not the baseline checkout · `test/selftest/harness.test.ts`
- [x] **T006** [US1] Test that the schema-parity check reads `specs/001-extension-repo-profile/contracts/profile.schema.json` and fails when that file is absent · `test/graph/profileContract.test.ts`

**⟶ Wait for Wave 1 to finish, then:**

**Wave 1 — implementation (different files):**

- [x] **T007** [P] [US1] Remove the `installProfileResources` call from `runPrompt` and add `--install-resources` as the only mode that writes them · `src/validate.ts`
- [x] **T008** [P] [US1] Let `runRecord` measure a folder with no profile, recording `built-in conventions` in the result · `src/validate.ts`
- [x] **T009** [P] [US1] Replace the `isDefaultWorkspace` path comparison with a flag set when the sibling checkout was found · `src/selftest.ts`
- [x] **T010** [P] [US1] Point the parity test at the real schema path and fail, not return, when it is missing · `test/graph/profileContract.test.ts`

**⟶ Wait for Wave 1 to finish, then:**

**Wave 2 — the run itself:**

- [x] **T011** [US1] Run inspect, prompt, check, self-test and the unit suite against the checkout twice and confirm both runs agree · `specs/004-extension-validation-mtm-waitlist/validation.md`

**Checkpoint**: every validation surface runs, reports, and repeats identically.

## Phase 4: User Story 2 — the claims match what it finds (Priority: P1)

Files: `src/graph/findings.ts`, `src/graph/profile.ts`, `test/graph/files.test.ts`, `test/graph/inspect.test.ts`

### Tests

- [x] **T012** [US2] Test that a profile supplying its own `layers.rules` still yields the built-in interface rules for a type in a `Contracts` namespace, or that the profile carries them explicitly · `test/graph/profile.test.ts`
- [x] **T013** [US2] Re-baseline the recorded file counts from a fresh analysis, with the reason beside each new number · `test/graph/files.test.ts`, `test/graph/inspect.test.ts`

**⟶ Wait for Wave 1 to finish, then:**

**Wave 1 — diagnosis then repair (dependent, run singly):**

- [x] **T014** [US2] Reproduce the findings collapse with the built-in conventions and record which reading produced 21 findings · `specs/004-extension-validation-mtm-waitlist/research.md`

**⟶ Wait for T014, then:**

- [x] **T015** [US2] Repair the cause of the collapse in the analysis, or re-baseline only where the checkout legitimately changed, recording the reason · `src/graph/findings.ts`, `src/graph/profile.ts`
- [x] **T016** [US2] Re-run the record and confirm every condition passes apart from the deliberately re-baselined ones · `specs/004-extension-validation-mtm-waitlist/validation.md`

**Checkpoint**: the extension's claims about the checkout are true and the self-test's findings checks pass.

## Phase 5: User Story 3 — the profile records what the code does (Priority: P2)

Files: `csharp-xaml-graph.profile.json` (in the analysed repository)

### Tests

- [x] **T017** [US3] Parse the profile after every edit and confirm zero problems · `csharp-xaml-graph.profile.json`

**⟶ Wait for Wave 1 to finish, then:**

**Wave 1:**

- [x] **T018** [US3] Extend the profile only where the evidence supports it, using accepted keys only · `csharp-xaml-graph.profile.json`

**Checkpoint**: the profile parses cleanly and the reading it selects is the one the validation expects.

## Phase 6: User Story 4 — both repositories land clean (Priority: P2)

Files: none in source; the commits themselves.

**Wave 1:**

- [x] **T019** [US4] Commit the extension in sections and push · `git`
- [x] **T020** [US4] Commit the profile change in the analysed repository and push · `git`

**Checkpoint**: both branches report clean and in sync.

## Phase 7: Polish

**Wave 1 — independent (different files):**

- [x] **T021** [P] Update the README where behaviour changed: the validator's new flag and the self-test's skip rule · `README.md`
- [x] **T022** [P] Run the doctor over the spec and record what it reports · `specs/004-extension-validation-mtm-waitlist/.spec-context.json`

**⟶ Wait for Wave 1, then:**

- [x] **T023** Run the unit suite and the self-test harness against the Success Criteria, twice, and confirm zero failures · `specs/004-extension-validation-mtm-waitlist/validation.md`

## Dependencies & Execution Order

Phase 1 → Phase 3 and Phase 4 (the repairs are independent of each other, but T014 needs T008's
profile-less run) → Phase 5 → Phase 6 → Phase 7. Within Phase 3, the four repairs are one wave because
each owns a different file, and the two-run check follows them. Within Phase 4, the diagnosis gates the
repair: no expectation moves until T014 explains the collapse.
