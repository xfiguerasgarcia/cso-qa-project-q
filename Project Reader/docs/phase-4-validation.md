# Stumble Guys validation: SPACE

Validation applies only to Jira project `SPACE` and issue type `Bug`.

## Verified source fields

| Reader purpose | Jira field |
| --- | --- |
| Scope | Project, Issue Type, Status, Components |
| Release membership | Affects versions (`versions`) and Fix versions (`fixVersions`) |
| Milestones | Jira release date plus approved lockdown-date observations |
| Historical release state | Source-injected version-state records keyed by version ID |
| Priority | Priority (`P0`, `P1`, `P2`, `P3`, `Sub0`) |
| Discovery evidence | Bug found during (`customfield_16528`) |
| Environment evidence | Environment(multi-select) (`customfield_10657`) |

## Current release-context validation

Capability `stumble-guys-space.v14` returns selected-release business cohorts:
pre-release, post-release, DEV, and RT.
cohorts: DEV before lockdown, RT from lockdown through the day before release,
and LIVE from release through the requested `asOf` date. Reader requires
approved lockdown-date evidence, a release date, selected Affects Version
membership, and (for historical requests) exact or explicit last-known release
state provenance.

`Bug found during` and Environment(multi-select) are preserved as normalized
issue evidence. They do not select a milestone cohort.

The source-backed API owns the Jira request definition. Its source transport
supplies authorized issue reads, version metadata, and approved lockdown-date
records; it stores no credentials in Reader.

The source-backed issue-history API requests its own candidate issue scope.
Its default `CURRENT` classification keeps each issue's current Reader
DEV/LIVE/UNKNOWN assignment across the requested chart dates and does not
request historical version-state data. `HISTORICAL` classification is explicit;
it requests exact daily version-state evidence and makes a missing point
unavailable rather than zero-filled.

## Outstanding evidence

- Whether Jira `Undefined` should receive an explicit priority-criticality
  mapping; it remains `UNKNOWN`.
- Whether a future game requires a different approved definition of a lockdown
  milestone. No mapping is inferred across games.
