# Extension validation against MTM_Waitlist — specification

## User Scenarios & Testing

### User Story 1 - One runnable verdict for the whole extension (Priority: P1)

A maintainer points the extension at the MTM_Waitlist checkout and runs every validation surface the
extension offers — the headless validator's inspect, prompt and check modes, the self-test harness, and
the unit suite — and gets back one verdict that says, for each check, either that it passed or exactly
which claim about the repository failed.

**Why this priority**: without an honest verdict there is nothing to fix and no way to know the
extension is working as intended.

**Independent Test**: run the validation twice on the same checkout and read the verdict; every check
is either green or names a concrete failure with the value expected and the value found.

**Acceptance Scenarios**:

1. **Given** the MTM_Waitlist checkout with its current profile, **When** the full validation runs,
   **Then** each check reports pass or fail with the expected and actual values and the run exits
   non-zero only when something failed.
2. **Given** the same checkout unchanged, **When** the validation runs a second time, **Then** the
   result is identical to the first run, check for check.
3. **Given** a machine without the MTM_Waitlist checkout, **When** the unit suite runs, **Then** the
   checks that describe that specific repository are skipped rather than failed.

### User Story 2 - The extension's claims match what it finds (Priority: P1)

Where the validation finds a check that fails, the cause is fixed in the extension so the claim becomes
true, or, when the claim encodes a fact about the repository that has legitimately changed, the claim is
updated and the reason is recorded with it.

**Why this priority**: a check that is quietly weakened is worse than a failing one; the point of the
work is that the extension's output is trustworthy.

**Independent Test**: for each failure, a diff exists that changes the extension or the stated
expectation, and the full validation passes afterwards.

**Acceptance Scenarios**:

1. **Given** a check that fails because the extension misreads the repository, **When** the fix lands,
   **Then** the check passes and no other check regresses.
2. **Given** a check that fails because the repository grew past a recorded count, **When** the
   expectation is updated, **Then** the new value comes from a real analysis of the checkout and the
   reason is written down beside it.

### User Story 3 - The repository profile records what the code does (Priority: P2)

MTM_Waitlist's profile is extended where the evidence shows a convention it does not record — a naming
suffix, a namespace that holds view models, a registration call, an entry type — and only where the
evidence supports it.

**Why this priority**: the profile decides how the analysis reads that repository; a stale profile makes
every check above it less meaningful.

**Independent Test**: the profile parses with no problems, and the analysis it selects produces the
counts and findings the validation expects.

**Acceptance Scenarios**:

1. **Given** the repository's own evidence (names, namespaces, calls, attributes), **When** the profile
   is extended, **Then** every added key is one the published format accepts and is supported by a
   named example.
2. **Given** the extended profile, **When** the profile parser reads it, **Then** it reports no
   problems.

### User Story 4 - Both repositories land clean (Priority: P2)

The work is committed in both repositories, split into sections a reviewer can read one at a time, and
both branches are left clean and in sync with their remotes.

**Why this priority**: uncommitted or unsplit work is not finished work, and a dirty branch hides the
next change.

**Independent Test**: `git status` in each repository reports no changes and no unpushed commits.

**Acceptance Scenarios**:

1. **Given** the finished work, **When** the commits are made, **Then** each commit covers one concern
   and its message says what changed and why.
2. **Given** the pushed branches, **When** status is checked, **Then** both report clean and in sync.

## Edge Cases

- The MTM_Waitlist checkout is absent: the checks that describe it are skipped, not failed.
- The profile is absent or unreadable: the analysis falls back to the built-in conventions and says so;
  validation reports the fallback rather than a crash.
- A check writes files: it writes inside a temporary folder, never into the repository under test.
- The repository genuinely changed (a removed class, a grown file count): the expectation is updated
  from a fresh analysis, never guessed.
- A validation surface hangs: it is bounded by a timeout and reported as a failure, not left running.

## Requirements

### Functional Requirements

- **FR-001**: The validation MUST run every surface the extension offers against the checkout: the
  headless validator's inspect, prompt and check modes, the self-test harness, and the unit suite.
- **FR-002**: Every failing check MUST be reported with the claim it makes, the value expected and the
  value found.
- **FR-003**: A failure MUST be fixed at its cause in the extension, or, when the claim encodes a
  repository fact that legitimately changed, the expectation MUST be updated from a fresh analysis with
  the reason recorded.
- **FR-004**: The validation MUST be repeatable: two consecutive runs on an unchanged checkout MUST
  produce identical results.
- **FR-005**: Checks that describe the MTM_Waitlist checkout specifically MUST skip, not fail, when that
  checkout is absent.
- **FR-006**: Profile additions MUST use only keys the published profile format accepts.
- **FR-007**: Every profile addition MUST be supported by evidence from the repository, and the profile
  MUST parse with no problems afterwards.
- **FR-008**: The work MUST be committed in both repositories in sections, each covering one concern.
- **FR-009**: Both branches MUST be clean and in sync with their remotes when the run ends.
- **FR-010**: No test or script added by this change MAY depend on a path specific to one machine.

### Key Entities

- **Validation check**: one claim about the checkout, its expected value, and its actual value.
- **Profile** *(existing)*: `csharp-xaml-graph.profile.json` in the checkout, read by the analysis.

## Success Criteria

### Measurable Outcomes

- **SC-001**: Two consecutive full validation runs produce the same result for every check.
- **SC-002**: The unit suite reports zero failures against the checkout.
- **SC-003**: The self-test harness reports zero failing checks.
- **SC-004**: The checkout's profile parses with zero problems.
- **SC-005**: `git status` reports a clean tree and no unpushed commits in both repositories.

## Non-goals

- Adding analysis features or changing what the extension measures.
- Redesigning any panel.
- Changing MTM_Waitlist's application code; only its profile may change there.

## Change-level rules

- No new dependency.
- The validator's published command-line flags keep their current spelling and meaning.
- A check is never deleted to make a run green.

## Verification plan

1. Run the full validation twice; compare the two results.
2. Parse the checkout's profile and confirm zero problems.
3. Run the unit suite and the self-test harness; both must report no failures.
4. Check `git status` and the remote comparison in both repositories.

## Assumptions

- "All points of this extension" means every contributed command, every validator mode and every
  self-test check, not just the panels.
- The two known unit-suite failures that encode a recorded baseline file count, and the self-test checks
  that describe the checkout's findings, are in scope to fix or re-baseline with a stated reason.
- MTM_Waitlist is pushed to its current branch, `master`.
