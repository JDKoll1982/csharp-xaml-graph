# Extension validation against MTM_Waitlist — research

## Decision 1: `--prompt` prints the reference paths and writes nothing

**Decision**: `--prompt` stops calling `installProfileResources`. It prints the prompt, whose links
already name the workspace-relative paths, and adds a `--install-resources` flag that writes those
files only when a caller asks for it.

**Rationale**: the constitution's first principle makes analysis of a workspace read-only, and names
the validator's own artifacts as something written *outside* the checkout. A run of `--prompt` was
creating `.github/instructions/`, `.github/prompts/` and `.github/skills/` inside MTM_Waitlist, which
dirtied the repository under validation and contradicted the validator's own header comment. The
editor command still installs the files, because a person asked for that prompt; a headless run
nobody asked to write should not.

**Alternatives considered**: keep writing into the checkout and document it (rejected: violates a
non-negotiable principle); write the files into the extension instead (rejected: the links would then
point at paths the assistant cannot open, so the prompt would be worse than one with no links).

## Decision 2: the self-test skips on whether it found the baseline, not on a path comparison

**Decision**: replace `isDefaultWorkspace` with a `hasBaseline` flag set when the sibling checkout was
found, and filter repository-specific checks on that flag.

**Rationale**: when `../MTM_Waitlist` is absent, `defaultWorkspaceRoot` falls back to the extension
root and the current comparison treats that fallback as "this is the baseline checkout", so every
check that describes MTM_Waitlist runs against the extension folder and fails. That is the opposite of
FR-005 and of the harness's own comment. Basing the decision on the actual discovery keeps one meaning
for one flag.

**Alternatives considered**: keep the comparison and print a warning (rejected: the checks still fail,
so the run is red on a machine that should be green); tag each checkout-specific check with an
explicit root name (rejected: more surface for the same answer).

## Decision 3: the profile-schema parity test points at the schema that exists

**Decision**: point `test/graph/profileContract.test.ts` at
`specs/001-extension-repo-profile/contracts/profile.schema.json`, and fail rather than return when it
is missing.

**Rationale**: the test read `specs/023-extension-repo-profile/...`, a folder number this repository
never had. The `existsSync` guard then returned silently, so the only check comparing the in-code
contract against the published schema had been passing without reading anything. That is exactly the
quietly weakened check the spec's second user story forbids, and it is the reason a dangling revision
number survived unnoticed.

**Alternatives considered**: delete the test (rejected: it is the only guard between the table and the
schema); make the path a glob over `specs/*/contracts/profile.schema.json` (rejected: a glob hides the
same class of drift, a stale folder number should be loud).

## Decision 4: `--record` accepts a checkout with no profile and says so

**Decision**: allow `recordFor` to run with no profile, record `profile: built-in conventions`, and
keep the exit-code contract.

**Rationale**: every other mode already falls back to the built-in conventions, and the constitution's
third principle says a workspace without a profile is analysed by them. `--record` alone refusing made
the fallback untestable and blocked this very investigation: with MTM_Waitlist's profile temporarily
moved aside, the run stopped at `profile: ... could not be read` instead of measuring the built-in
reading.

**Alternatives considered**: require a profile and add a separate `--record-builtin` (rejected: a
second mode for the same behaviour, and the flag contract is meant to stay stable).

## Decision 5: findings that vanished are investigated before any expectation moves

**Decision**: treat the drop from 21 findings to 0 as a defect to explain, not as a baseline to
re-record. The re-baseline task is blocked until the cause is known.

**Rationale**: a fresh `--record` against the existing expected record reports 1107 types, 84 links
and **0** findings where the record holds 1051 types, 78 links and 21 findings across cycles,
unused-members and unused-types. Three independent finding kinds going to zero at once is not ordinary
repository drift. Two explanations remain and the fix differs completely: the profile added to the
checkout this week changed what the analysis reads or how it classifies, or the findings pass itself
regressed. Evidence already in hand favours the first: the profile supplies its own `layers.rules`,
which replace the built-in rules wholesale, and the run already shows interface types in `*.Contracts`
classified `model` where the record expects `service`.

**Alternatives considered**: re-baseline to zero findings (rejected: it would enshrine a broken
analysis as the expectation, and the self-test's own findings checks would still fail); investigate
the checkout for a mass refactor (rejected as the primary hypothesis: the counts moved by 56 types,
which cannot explain 21 targeted findings disappearing).

## Open question carried into implement

The exact cause of the findings collapse is not yet established; the first implement task is to
reproduce it with the built-in conventions (which Decision 4 unblocks) and compare the two readings of
the same checkout. The answer sets whether the profile or the findings pass is repaired.
