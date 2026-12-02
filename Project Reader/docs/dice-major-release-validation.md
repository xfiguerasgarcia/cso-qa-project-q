# Dice major-release API — December 1, 2026

Adapter: `dice-with-buddies.v6`. Capability: `latest-major-release`.
Public request/response contract: `1.0`.

## Public call

```js
import { requestLatestMajorRelease, dispatchRequest } from "project-reader";

const major = await requestLatestMajorRelease({ game: "dice-with-buddies" });

// Equivalent generic dispatcher call:
const same = await dispatchRequest({
  operation: "requestLatestMajorRelease",
  parameters: { game: "dice-with-buddies" },
});
```

The root package export, strict request validation and dispatcher are the same
as Stumble Guys and WOF. Only game is accepted. Extra parameters such as asOf,
majorOnly, context or workstreamIds throw TypeError. Runtime missing/ambiguous
source evidence returns the standard UNAVAILABLE result, with null version,
releaseId and liveDate. There is no fallback to requestLatestRelease.

## Classification

Exactly three numeric components ending in literal `.0` identify a major:

| Version | releaseType | isMajorRelease |
| --- | --- | --- |
| 9.12.0 | MAJOR | true |
| 9.11.0 | MAJOR | true |
| 9.12.10 | PATCH | false |
| 9.10.6 | PATCH | false |
| develop / 9.12 / unsupported shapes | UNKNOWN | null |

PATCH is the existing generic metadata label for a Dice minor release. The
first two components have no fixed width. The classifier trims surrounding
whitespace and does not extract a partial version from unsupported Jira names.
The configured Asana transport already extracts the version from RELEASE task
names, including names with descriptions or previous-version annotations.

Catalogue records from requestReleases and cohort/deadline release metadata
expose releaseType and isMajorRelease. Classification describes the name and
is independent of catalog context. Generic LIVE/DEV catalog behavior remains
unchanged: use the dedicated major selector to select the latest major even
when the current selected production release is a minor.

## Selection, date and identity

The major selector uses the configured Asana Releases project
1209554880845130 and an exact Jira DICEPROJ version match. Reader:

1. Groups and deduplicates Asana rows by trimmed version name.
2. Requires valid Asana Client/Full rollout milestone dates. This is the
   existing Dice date convention: a rollout dated on or before today in
   Europe/Madrid qualifies for current major selection. Parent task date ranges,
   screenshot dates, Jira version dates and Jira release flags are not substitutes.
3. Excludes archived versions and future/missing/invalid dated majors.
4. Selects the highest numeric qualifying major; Asana list order, latest patch,
   and release-date order do not override numeric version ordering.
5. Requires one unambiguous exact Jira ID and one unambiguous rollout date for
   the selected version. A missing/ambiguous selected ID or conflicting rollout
   dates returns UNAVAILABLE rather than borrowing a minor ID or silently
   substituting an older major.

The response has the same fields as SG/WOF: availability, game, version,
liveDate, releaseId, platformDates, evidence and unavailableReasons, plus
contractVersion. Dice platform dates are null because Reader uses one Asana
rollout milestone. Evidence includes source ASANA, project ID, task IDs, rollout
and lockdown dates, and the exact Jira ID/name mapping.

## Cohort and deadline integration

```js
import { requestReleaseIssueSubset, requestReleaseDeadlineFacts } from "project-reader";

if (major.availability === "AVAILABLE") {
  const pre = await requestReleaseIssueSubset({
    game: "dice-with-buddies", releaseId: major.releaseId,
    cohort: "PRE_RELEASE_DEFECTS",
  });
  const post = await requestReleaseIssueSubset({
    game: "dice-with-buddies", releaseId: major.releaseId,
    cohort: "POST_RELEASE_DEFECTS", asOf: "2026-12-01",
  });
  const launch = await requestReleaseDeadlineFacts({
    game: "dice-with-buddies", releaseId: major.releaseId,
    deadline: "RELEASE_DATE",
  });
  // Check each availability before using issues or aggregate counts.
}
```

These operations share the same Asana/Jira metadata resolver. The selected
major keeps its own liveDate/releaseDate, lockdown date, classification and
source evidence even while a minor is the generic latest release. Exact
selected Affects Version membership, normal Dice issue eligibility, and Dice
historical workflow rules remain in effect. Patch-family aggregation is not
added. Conflicting lockdown dates remain unavailable for lockdown-specific
requests without preventing an otherwise unambiguous release-date reading.

## Tests

Full suite: **135 passed, 0 failed**. Thirteen new tests cover the supplied
version examples, numeric ordering, list/date-order independence, whitespace,
duplicate rows, archived/future/missing/invalid date exclusion, exact ID/date
ambiguity, source failures, wrong provenance, minor/major independence, strict
parameters, configured calls, dispatcher access, response schema patterns,
external local consumer imports, and direct cohort/release/lockdown-fact handoff.
Existing SG, WOF, workstream and Dice fixtures pass.

## Live read-only validation

Public package and dispatcher calls were validated against the configured live
Asana/Jira sources. No source records were modified. Live data has advanced
beyond the screenshot examples:

| Reading | Result |
| --- | --- |
| Latest major | AVAILABLE: 9.13.0 |
| Jira release ID | 47337 |
| Asana rollout / liveDate | 2026-11-16 |
| Asana release task | 1216354405059870 |
| Asana lockdown date | 2026-10-27 |
| Public dispatcher | Same version, ID and date |
| Generic latest release | AVAILABLE: 9.13.5 / 47391 / 2026-11-23 / PATCH |
| PRE_RELEASE_DEFECTS | AVAILABLE: 40 included, same major/date |
| POST_RELEASE_DEFECTS through 2026-12-01 | AVAILABLE: 0 included, same major/date |
| RELEASE_DATE deadline facts | AVAILABLE: 40 total, 18 resolved, 22 unresolved, 0 unavailable |

Deadline facts used Europe/Madrid, with local-midnight boundary
2026-11-15T23:00:00.000Z. Counts are Reader facts, not a KPI calculated by Reader.

## Files changed

- `src/games/dice-with-buddies-releases.js`: classifier, shared metadata resolver,
  numeric major selector, catalogue/cohort metadata.
- `src/games/dice-with-buddies-capabilities.js`: v6 and capability declaration.
- `src/game-registry.js`: Dice handler registration for the existing public operation.
- `src/games/dice-with-buddies-release-deadline-facts.js`: classification/evidence
  preservation and current capability version.
- `contracts/capability-manifests.v1.json`: published Dice capability and v6.
- `contracts/latest-major-release-request.v1.schema.json`: Dice support description.
- `contracts/latest-major-release-response.v1.schema.json`: game-specific major
  version patterns and source/classification descriptions.
- `test/dice-major-release.test.js`: new fixtures and public integration coverage.
- `README.md`: public Dice usage and current deployment configuration.
- `docs/capabilities.md`: capability reference and v6.
- `docs/public-api-migration.md`: integration guidance.
- `docs/release-context-contract.md`: classification and selected-date semantics.
- `docs/dice-major-release-validation.md`: this record.

## Limits

Current-only selector; no asOf parameter. Requires configured Asana and Jira
read access and an exact Jira mapping. Asana release context retains the
existing 15-minute cache. The source milestone is Client/Full rollout due_on;
Reader does not infer platform timestamps or completion from the screenshot
or parent task checkbox. Existing normal release/context and historical
workflow policies remain in effect. Dice workstream filtering is not introduced.
