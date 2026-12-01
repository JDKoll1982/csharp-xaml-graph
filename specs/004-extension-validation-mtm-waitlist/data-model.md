# Extension validation against MTM_Waitlist — data model

No new entity is introduced. This change repairs behaviour around four shapes that already exist, so
this document records them the way the validation uses them, and marks what changes.

## Expected record (existing)

The answer the validation measures against, produced by `--expected` **before** the first measured run
and never edited afterwards. Holds the repository slug, the source, and the three measured sets: types
with their layer, links with their kind, and findings with their kind. Predictable across machines: no
absolute paths, no timestamps, sorted by code point.

Changes in this feature: none. Two of its recorded values are re-produced from a fresh analysis
because the checkout grew, and the reason is written beside the new value.

## Validation result (existing)

One measured run: the repository, the profile it used (digest plus any problems), measurements (node,
edge and finding counts, and counts by layer, edge kind and finding kind), five conditions with their
mismatches, and a verdict.

Changes in this feature: the `profile` field is now written for a checkout with no profile too, as
`built-in conventions`, instead of the run stopping before a result exists.

## Validation check (existing)

One self-test assertion: a name that states the claim, whether it passed, the actual value as detail,
and whether it is repository-agnostic. Repository-specific checks are the ones written about
MTM_Waitlist.

Changes in this feature: a check is skipped when the baseline checkout was not found, decided by
whether discovery succeeded rather than by comparing the resolved root against a default.

## Profile (existing)

`csharp-xaml-graph.profile.json` in the analysed repository: closed key set, every key optional but
`version`. Supplying `layers.rules` replaces the built-in layer rules wholesale, which is the property
this feature has to account for when it explains why the reading of the checkout changed.

Changes in this feature: extended only if the evidence calls for it, and only with keys the published
format accepts. No key is invented.

## Relationships

A result compares against one expected record and carries the digest of the profile in force. A
self-test run yields many checks. Nothing here is persisted by the extension; all four shapes live in
the validation artifacts under `specs/001-extension-repo-profile/` or in a temporary folder.
