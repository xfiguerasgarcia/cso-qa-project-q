# SPACE release-context business-cohort contract

Project Reader returns factual selected-release issue cohorts. It does not
calculate leakage rates, numerators, denominators, thresholds, or scores.

## Release timeline

Use the generic source-backed timeline API when an application needs releases
within a date range rather than issues belonging to one selected release:

```js
await requestReleaseTimeline({
  game: "stumble-guys",
  from: "YYYY-MM-DD",
  to: "YYYY-MM-DD",
  asOf: "YYYY-MM-DD", // optional; defaults to today's date in the reporting timezone
  timezone: "Europe/Madrid", // optional
});
```

The response contains adapter-owned authoritative `releases`, each with `id`, `name`, `releaseDate`,
`status`, and evidence. Reader includes non-archived releases whose release
date is inside the requested inclusive window. Status is derived from the
requested `asOf` date: the most recent release date on or before `asOf` is
`LIVE`; earlier dated releases are `RELEASED`; later dated releases are
`NOT_RELEASED`. The release date is deliberately included in both the window
and status evidence. A source or date-evidence failure returns `UNAVAILABLE`
and explicit reasons rather than an empty successful catalog.

## Deadline completion facts

Use this generic API for completion-state counts of issues belonging to one
selected release. It currently supports Stumble Guys and Dice with Buddies:

```js
await requestReleaseDeadlineFacts({
  game: "stumble-guys", // or "dice-with-buddies"
  releaseId: "Jira-version-id",
  deadline: "RELEASE_DATE", // or "LOCKDOWN_DATE"
  includeIssueKeys: false,
});
```

`RELEASE_DATE` selects eligible selected-release issues created before the
release date; `LOCKDOWN_DATE` uses the selected release's approved lockdown
date. The deadline instant is the reporting-timezone local midnight beginning
that date (Europe/Madrid by default). Reader reconstructs the Jira status at
that instant from complete status-change history. A history event at the exact
deadline is included. Reader never substitutes current status or final
`resolutiondate` for missing historical status evidence. The default response
is aggregate-only: `totalIssueCount`, `resolvedByDeadlineCount`,
`unresolvedAtDeadlineCount`, `unavailableIssueCount`, and explicit reasons.
Diagnostic issue-key lists require `includeIssueKeys: true`.

For Dice with Buddies, selected release and deadline evidence are Reader-owned:
Jira provides the selected **Affects Version** membership and the configured
Asana Releases source provides the matching release and lockdown dates. Dice
recognizes its configured completed statuses (including `Done`, `Closed`, and
`Resolved`) from the status history. If either source cannot establish required
evidence, Reader returns `UNAVAILABLE`; it never guesses a deadline state.

```js
await requestReleaseIssueSubset({
  game: "stumble-guys",
  releaseId: "Jira-version-id",
  cohort: "PRE_RELEASE_DEFECTS" | "POST_RELEASE_DEFECTS" | "DEV_DEFECTS" | "RT_DEFECTS",
  asOf: "YYYY-MM-DD", // required only for POST_RELEASE_DEFECTS
}, jiraSource);
```

| Cohort | Reader-owned boundary | Required release evidence |
| --- | --- | --- |
| `PRE_RELEASE_DEFECTS` | `created < releaseDate` | release date |
| `POST_RELEASE_DEFECTS` | `releaseDate <= created <= asOf` | release date and `asOf` |
| `DEV_DEFECTS` | `created < lockdownDate` | release date and approved lockdown date |
| `RT_DEFECTS` | `lockdownDate <= created < releaseDate` | release date and approved lockdown date |

All cohorts require an eligible SPACE Bug, no archived or Toolbox issue, a
supplied non-`backtracking` label set, and selected **Affects Version**
membership. Reader owns the Jira request, membership, release-state
interpretation, dates, and evidence. `PRE_RELEASE_DEFECTS` and
`POST_RELEASE_DEFECTS` never request or require lockdown-date evidence.

The response has `cohort`, `availability`, `issues`, `includedIssueKeys`,
`excludedIssues`, boundary evidence, and `unavailableReasons`. DEV/RT may be
unavailable for missing lockdown evidence without affecting pre/post requests.

`requestReleaseIssues(...)` remains deprecated membership compatibility only;
it contains no leakage decision output.

### Wheel of Fortune major-release cohorts

With `wheel-of-fortune.v5`, pass the selector’s `releaseId` directly into
`requestReleaseIssueSubset`. Reader resolves its date from the same internal
Confluence Branch/Jira metadata used by `requestLatestMajorRelease`; callers
must not pass or reconstruct a release date. A selected branch does not need to
be the current LIVE production patch.

```js
import { requestLatestMajorRelease, requestReleaseIssueSubset } from "project-reader";

const selected = await requestLatestMajorRelease({ game: "wheel-of-fortune" });
if (selected.availability === "AVAILABLE") {
  const pre = await requestReleaseIssueSubset({
    game: "wheel-of-fortune",
    releaseId: selected.releaseId,
    cohort: "PRE_RELEASE_DEFECTS",
  });
  const post = await requestReleaseIssueSubset({
    game: "wheel-of-fortune",
    releaseId: selected.releaseId,
    cohort: "POST_RELEASE_DEFECTS",
    asOf: "2026-12-01", // caller’s reporting cutoff
  });
  // Check availability on each result before using includedIssueKeys or issues.
}
```

Available WOF cohort responses include `release.id`, `release.name`,
`release.releaseDate`, `release.liveDate`, `release.platformDates`, and
`release.evidence`. `release.releaseDate` equals the selector’s `liveDate` for
matching source evidence. Conflicting platform dates use the later completed
date; duplicate rows preserve distinct platform dates in evidence.

Membership remains the exact selected Jira **Affects Version ID**; patches are
not automatically included in a major release’s cohorts. PRE uses
`created < releaseDate`; POST uses `releaseDate <= created <= asOf`.
Missing/invalid dates, an absent or ambiguous exact ID mapping, or source
failure returns `UNAVAILABLE`. DEV/RT remain unavailable without an approved
lockdown date. These APIs return factual issue subsets; the consumer owns any
Escaped Defect Rate calculation and must check availability first.

### Stumble Guys major-release selection and identification

`requestLatestMajorRelease({ game: "stumble-guys" })` uses the same public
request and response shape as WOF. The `stumble-guys-space.v35` adapter uses
Jira SPACE version names, released state and releaseDate. Exactly two numeric
components are major, with no fixed width (`1.105`, `1.00`, `0.101`, `0.100`,
`0.99`); three numeric components are classified `PATCH` (`0.105.5`). Other
names are `UNKNOWN`. The latest eligible completed major is selected by numeric
version order. Unreleased, archived, missing-date and invalid-date versions do
not qualify. Ambiguous selected ID/date evidence returns `UNAVAILABLE`.

`requestReleases({ game: "stumble-guys", context: "LIVE" })` exposes
`releaseType` and `isMajorRelease` on release records. The same fields appear
in cohort `release` metadata alongside `releaseDate` and its `liveDate` alias.
Classification is independent of eligibility; an unreleased major in a DEV
catalogue is not a completed release. No patch-family aggregation is implied.

Pass the selector’s `releaseId` into `requestReleaseIssueSubset` for
PRE_RELEASE_DEFECTS or POST_RELEASE_DEFECTS; supply `asOf` for POST. Existing
SPACE issue eligibility, exact Affects Version membership, historical modes,
and lockdown requirements remain in effect. There is no separate date lookup
or consumer-provided date. The selector needs only Jira version retrieval;
Confluence and lockdown evidence are not required for this reading.

See `contracts/latest-major-release-response.v1.schema.json` for the shared
response schema and its `releaseClassification` definition.

### WOF release-deadline facts

In `wheel-of-fortune.v5`, use the generic public `requestReleaseDeadlineFacts`
with `game: "wheel-of-fortune"`, an exact `releaseId`, and
`deadline: "RELEASE_DATE"`. It reuses the selected-release resolver and
PRE_RELEASE_DEFECTS cohort, then reconstructs status at local midnight at the
start of the Confluence completed live date. `Closed` is resolved; other
historically evidenced statuses, including `Verify`, are unresolved. A reopening
before the boundary counts as unresolved; a reopening after it does not change
the boundary state. Status transitions exactly at the boundary are applied.

The creation-date cohort uses the same reporting timezone as the history
boundary (`Europe/Madrid` by default, configurable via `timezone`). Exact Affects
Version membership excludes patch-only issues. Reader supplies the release and
deadline dates; caller-provided date overrides are rejected as unavailable.

The response contains `totalIssueCount`, `resolvedByDeadlineCount`,
`unresolvedAtDeadlineCount`, `unavailableIssueCount`, release metadata, deadline
instant/timezone and evidence. Successful totals partition into the three state
counts. `includeIssueKeys: true` adds issue keys and status decisions;
otherwise no per-issue decision list is returned. Changelog retrieval is
paginated by the configured source and bounded by `changelogConcurrency`
(default 8, range 1–50); `changelogPageSize` defaults to 100. Requests can set
`pageSize` for issue retrieval.

An empty, successfully retrieved cohort is AVAILABLE with zero counts. Missing,
invalid or inaccessible histories count as unavailable: some missing histories
produce PARTIALLY_AVAILABLE; all missing histories produce UNAVAILABLE. Source
failures return UNAVAILABLE. Current status/final resolutiondate never substitute
for history. Consumers must handle incomplete evidence and zero denominators
before calculating a KPI. LOCKDOWN_DATE remains explicitly unavailable without
approved lockdown metadata. See
`contracts/wof-release-deadline-facts-request.v1.schema.json`.

### Reader-owned workstream selection

For SG v34, release subset and deadline requests accept optional workstreamIds.
The selected release stays game-wide. Reader applies its approved issue Affects
Version workstream policy after exact release membership and normal cohort
eligibility, before factual aggregation. The same policy filters both pre/post
cohorts and deadline facts. Missing/ambiguous associations remain explicit;
filtered unknowns produce partial/unavailable results. Deadline cache keys
include the canonical selection and taxonomy version. See
[workstream contract](workstreams.md) for taxonomy, evidence and availability.

### Dice major-release identity and dates

`requestLatestMajorRelease({ game: "dice-with-buddies" })` is available in
`dice-with-buddies.v6`. Dice identifies MAJOR by `^\d+\.\d+\.0$`; other
three-part numeric names are PATCH (minor), and unsupported shapes are UNKNOWN.
No fixed width is required for the first two components. Catalogue, cohort and
deadline release metadata expose releaseType and isMajorRelease.

Reader selects the highest numeric eligible major with a valid Asana rollout
date on or before today in Europe/Madrid. The configured Asana Client/Full
rollout milestone remains authoritative, independent of Asana list ordering,
parent task date ranges, and Jira version release flags/dates. Exact selected
Jira version ID matching is required; a minor’s ID is never substituted.

Major selection and cohorts share one internal Asana/Jira resolver. Repeated
identical rows are deduplicated. Conflicting selected rollout dates or ambiguous
Jira IDs return UNAVAILABLE; conflicting lockdown dates remain unavailable for
lockdown-specific requests. Missing/future dated majors do not qualify for the
current completed-major selector. Archived Jira versions are excluded.

The result ID feeds requestReleaseIssueSubset for pre/post release cohorts and
requestReleaseDeadlineFacts for release/lockdown milestones. These responses
retain the exact selected release’s liveDate, releaseDate and source evidence.
Normal issue eligibility, Affects Version membership and historical status
policies remain in effect; no major-family aggregation is added. The generic
requestLatestRelease keeps its existing behavior and may return a minor.
