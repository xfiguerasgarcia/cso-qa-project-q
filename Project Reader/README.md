# Project Reader

Tripeaks (`tripeaks.v2`) now supports TP Bug eligibility and priority interpretation.
See the [Tripeaks contract and integration examples](docs/tripeaks-adapter.md)
for confirmed rules and pending DEV/LIVE and spreadsheet release evidence.

## Historical Stumble Guys release state

Reader can preserve raw SPACE Jira-version observations in its own durable,
append-only ledger. This enables a strict answer to “was this issue DEV or LIVE
on that date?” without substituting today’s Jira state.

Seed the ledger once with trusted raw observations, then capture it daily:

```js
import {
  importHistoricalVersionStateRecords,
  captureHistoricalVersionStateSnapshot,
  getHistoricalVersionStateCoverage,
} from "project-reader";

await importHistoricalVersionStateRecords({ game: "stumble-guys", records });
await captureHistoricalVersionStateSnapshot({ game: "stumble-guys" });
await getHistoricalVersionStateCoverage({ game: "stumble-guys", from: "2026-11-01", to: "2026-11-10" });
```

The scheduled command is `npm run snapshot:historical-version-state`. Schedule
it once daily after local midnight in `Europe/Madrid`. The default ledger file
is `data/stumble-guys-historical-version-states.ndjson`; it is intentionally
ignored by Git. Set `PROJECT_READER_STATE_STORE_DIR` to place durable Reader
state on a backed-up volume. Existing
`PROJECT_READER_STUMBLE_GUYS_HISTORICAL_VERSION_STATES_JSON` data is still read
for migration compatibility, but the ledger is the primary store.

Exact mode requires a record dated exactly on the requested reporting date.
`last-known` is opt-in and records the observation date used. Neither mode uses
current Jira metadata, a later snapshot, counts, or dashboard output as
historical evidence.

Project Reader is the Translation Layer between game-specific sources of truth (initially Jira) and Project Q. It returns standardized issue-level information; Project Q owns KPIs, trends, health ratings, and dashboards.

For normal application use, Reader resolves its configured source internally.
Consumers call generic APIs with game and factual request parameters only; the
optional injected source remains for tests and approved embedding.

## Current scope

- Initial implementation: Stumble Guys Bugs in `SPACE` (Spacetime) only.
- `Affects versions` and Jira’s verified release state determine DEV/LIVE/UNKNOWN. Any released Affects Version makes an issue LIVE; it is DEV only when every supplied version is unreleased. `Bug found during` is retained as evidence but not used to infer player impact.
- Jira Priority maps `P0`/`P1` to `CRITICAL` and `P2`/`P3`/`Sub0` to `NON_CRITICAL`; missing or unknown values remain `UNKNOWN`.
- For eligible `LIVE` Bugs, labels `cs`, `cs-cm`, `cs-sm`, and `cscm` (trimmed and case-normalized) map to `PLAYER_FACING`. Labels missing from the source remain `UNKNOWN`; no feature mapping is inferred.
- Historical environment requests accept source-injected raw SPACE version-state observations. Exact mode uses only records from the requested snapshot date; `last-known` is an explicit alternative and returns its observation provenance.
- The release-level API translates release catalog eligibility, current/historical provenance, issue membership, and business cohorts: pre-release, post-release, DEV, and RT defects. Each normalized issue also carries Reader-owned cycle time (`resolutiondate − created`), independent of DEV/LIVE classification; Reader can produce a factual DEV or LIVE average only from available per-issue measurements. Reporting dates default to `Europe/Madrid` and preserve local-calendar/UTC boundary provenance. It does not calculate leakage rates, thresholds, health scores, or ratings.
- `requestIssueFacts(...)` provides source-backed, daily or period factual issue aggregates for a requested DEV or LIVE context: open, created, resolved, priority, criticality, aging, Game Area, player-facing, and resolution outcomes. It validates Reader-issued Game Area IDs and preserves unavailable evidence; it does not calculate KPIs or health states.
- `requestIssueFacts(...)` also accepts `context: "ALL"` for an environment-agnostic selection of every eligible SPACE Bug. It does not require or use Affects Version environment classification.
- `requestLifecycleFacts(...)` provides source-backed completed/reopened event counts and factual time-to-reopen totals for a requested DEV or LIVE context. Reader owns bounded issue retrieval, changelog pagination, workflow translation, and event selection; it does not calculate reopening rates or average time-to-reopen.
- `requestCycleTimeFacts(...)` provides source-backed final-resolution cycle-time totals by day/period, normalized priority, and Reader-defined criticality. With `context: "ALL"`, it includes all eligible issues without requiring environment classification; it does not calculate averages, thresholds, or health states.
- [Capability reference](docs/capabilities.md): the complete list of current Reader readings, APIs, evidence needs, and consumer boundaries.
- [Reporting time boundaries](docs/reporting-time-boundaries.md): timezone-aware report dates, Jira request semantics, provenance, and historical limits.
- [Public API migration](docs/public-api-migration.md): game-agnostic API surface and the consumer replacement map.
- See [the Phase 4 validation report](docs/phase-4-validation.md) for verified configuration, sample evidence, JQL, and open questions.

## Contract and scope

The versioned v1.0 contract is [contracts/normalized-issue.v1.schema.json](contracts/normalized-issue.v1.schema.json). Each issue includes Jira identity/reference, game, original and normalized status/priority/criticality, environment, timestamps, a cycle-time measurement, and interpretation evidence. Reader's optional average-cycle-time response is a factual mean over its available issue-level readings; it contains no KPI thresholds, scoring, or ratings.

The validated scope is SPACE Bug only. `UNKNOWN` remains the safe default when an affected version or its release state is absent.

The v1 contract now also exposes Reader-owned `eligibility`, `resolutionOutcome`, `classifications`, `releaseContext`, and `lifecycle.cycleTime`. `classifications.playerFacing` preserves `originalLabels`, returns `PLAYER_FACING`, `NOT_PLAYER_FACING`, or `UNKNOWN`, lists `matchedLabels`, and preserves evidence. All public APIs are game-agnostic: callers select an adapter with `game`, while game-specific Jira fields and policy stay inside Reader. `requestIssueHistory(...)` defaults to the current Reader DEV/LIVE/UNKNOWN classification across its chart dates; any released Affects Version takes precedence and is LIVE. It can explicitly opt into true daily historical classification. Use `translateIssue`, `translateIssueLifecycleEvents`, `getGameRequestDefinition`, and `getGameCapabilityVersion` rather than game-named exports. `getSupportedGames()` lists registered adapters. The current Stumble Guys adapter identifier is `stumble-guys-space.v35`.

## Project Q interface

Normal source-owned use supplies no Jira callback or source object:

```js
await requestIssueFacts({ game: "stumble-guys", context: "ALL", from: "2026-11-01", to: "2026-11-05", granularity: "day", metrics: ["created", "resolved"] });
```

Reader-local deployment configuration requires the shared deployment variables
`JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN`, and optionally
`JIRA_SOURCE_TIMEOUT_MS`. These values are never returned. Stumble Guys
lockdown and historical-version metadata remain Reader-specific configuration.
Use [.env.example](.env.example) as the safe configuration template; place
real values in the process environment or an uncommitted local configuration
file, then restart the process that hosts Reader.

Dice with Buddies (`dice-with-buddies.v6`) publishes the generic factual and
release APIs with Reader-issued priority and Feature/Game Area IDs. Its source
uses shared `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN` and `ASANA_TOKEN`.
Optional `ASANA_BASE_URL` overrides the standard Asana endpoint;
`CONFLUENCE_BASE_URL` selects the shared Confluence tenant. Reader fetches Asana
Releases project `1209554880845130` and Confluence glossary page `484180997`
itself. The Client/Full rollout subtask date is the release milestone; parent
task date ranges and Jira version dates are not substitutes. Reader retains
explicit unavailable evidence when sources cannot be read.

`scrabble-go`, `scrabble-2`, and `wheel-of-fortune` reuse the same shared
deployment credentials: `JIRA_BASE_URL`, `JIRA_EMAIL`, and
`JIRA_API_TOKEN`; `CONFLUENCE_BASE_URL` is used for their shared Confluence
tenant. Their Jira project scope, fields, release interpretation, and
Confluence page are still private to their respective Reader adapters.
Scrabble adapters request `customfield_11095` (`Scrabble Version`) and parse
Confluence Releases Data database `1994620992`; WOF parses Confluence Builds page
`669255125`. No source credentials are returned to a consumer.

To retrieve the current latest release without inspecting the catalog, call
`requestLatestRelease({ game: "stumble-guys" })`. Reader selects the eligible
live release with the most recent valid release date.

To retrieve Wheel of Fortune’s latest completed major release, import from the
package entry point (including local `file:` installations):

```js
import { requestLatestMajorRelease, dispatchRequest } from "project-reader";

await requestLatestMajorRelease({ game: "wheel-of-fortune" });
// Equivalent generic dispatch:
await dispatchRequest({
  operation: "requestLatestMajorRelease",
  parameters: { game: "wheel-of-fortune" },
});
```

This returns `{ availability, game, version, liveDate, releaseId, platformDates,
evidence, unavailableReasons }`. Only a Confluence Branch matching `^\d+\.\d+$`
qualifies. Reader deduplicates branches and orders versions numerically, uses iOS
Live Date / Android 100% rollout evidence regardless of current status, preserves
platform dates, and uses the later date when they disagree. The release ID must
map exactly to the selected major Jira version. Missing dates, an absent or
ambiguous ID mapping, or source failure returns explicit `UNAVAILABLE` with null
result fields. Stumble Guys also supports this operation using Jira-owned dates
and release state. Dice also supports it using Asana rollout milestones and
three-part versions ending in `.0`; other games currently return `UNAVAILABLE`. Unknown games throw
`RangeError`; missing game and extra parameters (including `asOf`, `majorOnly`,
and source data) throw `TypeError`. No fallback to `requestLatestRelease` occurs.
The current operation accepts only `{ game }` and uses Reader’s configured source.

`getSupportedOperations()` lists the generic release dispatcher operations.
The request envelope is documented in `contracts/request.v1.schema.json`, with
strict major-release parameters in
`contracts/latest-major-release-request.v1.schema.json`.
The capability is `latest-major-release`, implemented by `wheel-of-fortune.v5`.
As validated on December 1, 2026: major `4.15`, live date `2026-11-12`, release ID
`47394`; generic latest release remains patch `4.15.2` (ID `48563`).

For pre/post-release defects, pass the returned `releaseId` directly into
`requestReleaseIssueSubset({ game: "wheel-of-fortune", releaseId, cohort,
asOf })`. Reader resolves the same selected Branch/date, even while a patch is
currently LIVE. Available responses include `release.releaseDate`, `liveDate`,
platform dates and evidence. Membership remains the exact selected Affects
Version ID; patches are not automatically included. See the
[WOF cohort integration example](docs/release-context-contract.md#wheel-of-fortune-major-release-cohorts).

For Stumble Guys, use the same public operation:

```js
import { requestLatestMajorRelease, requestReleases } from "project-reader";

const latestMajor = await requestLatestMajorRelease({ game: "stumble-guys" });
const catalog = await requestReleases({ game: "stumble-guys", context: "LIVE" });
const majorReleases = catalog.releases.filter((release) => release.isMajorRelease === true);
```

Stumble Guys `stumble-guys-space.v35` defines a major as exactly two numeric
components (`0.104`, `1.105`, `1.00`, `0.99`); three-part names such as `0.105.5`
are patches/minor releases. No fixed component width is required. Reader chooses
the highest numeric eligible released major with a valid Jira release date,
excluding archived and unreleased versions. `liveDate` comes from Jira
`releaseDate`; separate platform dates are null. The response retains the same
shape as WOF, with `evidence.source: "JIRA"` and `projectKey: "SPACE"`.
Catalogue and cohort release metadata expose `releaseType` (`MAJOR`, `PATCH`,
`UNKNOWN`) and `isMajorRelease` (`true`, `false`, `null`). Classification describes
the version name; eligibility and release state still determine whether it is
selectable. The returned ID works directly with existing Stumble Guys pre/post
cohorts, whose `release.releaseDate` and `release.liveDate` match the selector.
Patch IDs are not included automatically. `requestLatestRelease()` can still
return a patch. The dispatcher and strict `{ game }` request shape are unchanged.
The response and classification schema is
`contracts/latest-major-release-response.v1.schema.json`.

To retrieve dated releases within a window, call `requestReleaseTimeline`:

```js
await requestReleaseTimeline({
  game: "stumble-guys",
  from: "2026-10-01",
  to: "2026-12-31",
  asOf: "2026-11-05", // optional; defaults to today in Reader's reporting timezone
});
```

Each adapter supplies its own authoritative dated release catalogue. The common
timeline returns `id`, `name`, `releaseDate`, optional `lockdownDate`, and a
date-derived status: `LIVE` for the latest release dated on or before `asOf`,
`RELEASED` for earlier releases, and `NOT_RELEASED` for later releases.
Stumble Guys uses Jira version dates; Dice uses matched Asana rollout dates;
ScrabbleGO/Scrabble 2.0 use product-scoped Confluence Releases Data rows; and
Wheel of Fortune uses dated LIVE builds from Confluence. Jira remains the
stable version-ID/membership source for external milestones, but does not
override their authoritative dates.

To obtain factual completion counts for a selected release at its launch or
lockdown milestone, call `requestReleaseDeadlineFacts({ game, releaseId,
deadline })`. Reader returns total selected-release issues created before the
deadline plus resolved, unresolved, and unavailable counts. It reconstructs
the deadline state from Jira status history; it does not infer it from current
status or final resolution date.

WOF `wheel-of-fortune.v5` now supports the same release-deadline operation:

```js
import { requestLatestMajorRelease, requestReleaseDeadlineFacts } from "project-reader";

const selected = await requestLatestMajorRelease({ game: "wheel-of-fortune" });
if (selected.availability === "AVAILABLE") {
  const facts = await requestReleaseDeadlineFacts({
    game: "wheel-of-fortune",
    releaseId: selected.releaseId,
    deadline: "RELEASE_DATE",
  });
  // Use totalIssueCount and unresolvedAtDeadlineCount only when
  // facts.availability is AVAILABLE; handle partial/unavailable history explicitly.
}
```

This selects eligible exact-release pre-release bugs and reconstructs their
status at local midnight at the start of the release date (`Europe/Madrid` by
default). WOF `Closed` is completed; `Verify` and other non-Closed statuses are
unresolved. Current status and final resolutiondate do not replace history.
The response includes `totalIssueCount`, `resolvedByDeadlineCount`,
`unresolvedAtDeadlineCount`, and `unavailableIssueCount`. Optional
`includeIssueKeys: true` adds keys and per-issue status evidence. Missing history
returns `PARTIALLY_AVAILABLE` or `UNAVAILABLE`, not an assumed zero. Empty,
successfully read cohorts return AVAILABLE with zero counts.

The consumer can calculate unresolved-at-release / total pre-release issues
only with complete evidence and a nonzero denominator; Reader returns counts.
LOCKDOWN_DATE remains explicitly unavailable without approved lockdown evidence.
The dispatcher supports `operation: "requestReleaseDeadlineFacts"` with the
same parameters. The WOF request schema is
`contracts/wof-release-deadline-facts-request.v1.schema.json`.

`getConfiguredSourceStatus({ game: "stumble-guys" })` reports only safe
configured-source readiness metadata. It never returns credential values or
authorization data.

```js
const response = requestInterpretedIssues({
  game: "stumble-guys",
  context: "LIVE", // DEV or LIVE
  includeResolved: false,
  sourceIssues: rawJiraIssues // temporary injected retrieval boundary
});
```

The response is `{ contractVersion, request, issues, unclassifiedIssues }`. `issues` includes only the requested environment. `UNKNOWN` items appear separately in `unclassifiedIssues`; they are never silently assigned to DEV or LIVE.

`requestIssueHistory({ game, context, from, to, granularity: "day", pageSize }, source)` owns a bounded dashboard candidate query: issues must be created before the exclusive window end and be unresolved or resolved on/after the inclusive window start. It defaults to 500 issues per source page; Project Q does not append JQL.

For a source-backed cycle-time summary, Project Q should call `requestAverageCycleTime({ game: "stumble-guys", context, from, to, timezone }, source)`. Reader returns the exact Reader-owned request definition internally and applies optional timezone-aware, exclusive-end `resolutiondate` bounds itself; Project Q provides only read-only transport and does not construct Jira JQL or interpret timestamps. Its Jira integration account must use the same reporting timezone (`Europe/Madrid` by default). The capability identifier is available via `getGameCapabilityVersion("stumble-guys")`.

For release selectors and business cohorts, use `requestReleases({ game: "stumble-guys", ... })` and `requestReleaseIssueSubset({ game: "stumble-guys", releaseId, cohort, asOf, ... }, source)`. The source needs `fetchIssues` and `fetchVersions`; `fetchLockdownDates` is required only for DEV/RT cohorts. Reader owns the request definition and cohort rules. `requestReleaseIssues(...)` is deprecated compatibility-only membership output. For source-backed issue reads use `requestIssues({ game: "stumble-guys", ... }, source)`, and for a raw record use `translateIssue({ game: "stumble-guys", issue, options })`. Details are in [the release-context contract](docs/release-context-contract.md). Project Q must use these results only in its `reader` source mode and leave its complete legacy path intact.

Tests can continue to inject `sourceIssues`. For a live read-only source, use `createJiraSource({ searchPage })` with `requestIssues(...)`; it provides pagination and bounded retries for rate limits/server errors without storing credentials. The caller supplies the authorized transport. Add a game with a dedicated evidence-backed adapter under `src/games/`, then register it in `src/game-registry.js`. Add fields compatibly within v1, or introduce a new explicit schema version for breaking changes.

## Illustrative issue

```js
{
  schemaVersion: "1.0",
  game: "stumble-guys",
  source: { system: "jira", issueKey: "SPACE-123", reference: "https://scopely.atlassian.net/browse/SPACE-123" },
  status: { original: "In Progress", normalized: "OPEN" },
  priority: { original: "P1", criticality: "CRITICAL" },
  environment: "LIVE",
  classification: { environment: "LIVE", status: "translated" },
  timestamps: { createdAt: "...", updatedAt: "...", resolvedAt: null },
  translation: {
    ruleId: "stumble-guys.space-affected-version.v3" | null,
    evidence: [{ sourceField, observedValue, interpretation }],
    notes: [String]
  }
}
```

## Run tests

Requires Node.js 18+; no packages need installing.

```sh
npm test
```

## Next evidence to collect

1. Confirm whether `Undefined` should receive an explicit criticality mapping; it currently remains `UNKNOWN`.
2. Confirm whether Fix Version should constrain any future KPI-specific query.
3. No verified SPACE feature mapping exists; feature classification remains explicit `UNKNOWN`/`UNSUPPORTED` until evidence is supplied.

## Reader-owned workstreams

Stumble Guys `stumble-guys-space.v35` now supports
`requestWorkstreams({ game: "stumble-guys" })` and optional `workstreamIds`
on `requestIssueFacts`, `requestCycleTimeFacts`, `requestReleaseIssueSubset`
and `requestReleaseDeadlineFacts`. M1 includes every numeric 0.xxx version and its patches (including 0.105.5);
M2 is >= 1.0 and excludes every 0.xxx version. Reader uses its approved Affects
Version association; consumers supply IDs only. Workstreams do not filter
release selection. Missing/ambiguous associations stay explicit and filtered
facts become partial/unavailable instead of silently returning zero.

See [workstream usage, evidence, and safeguards](docs/workstreams.md).

## Dice major releases

```js
import { requestLatestMajorRelease } from "project-reader";

const release = await requestLatestMajorRelease({ game: "dice-with-buddies" });
```

Dice `dice-with-buddies.v6` treats exactly three numeric components ending in
`.0` as major (`9.12.0`, `9.11.0`). Three-part versions with a nonzero final
component are minor releases, exposed as `releaseType: "PATCH"` (`9.12.10`,
`9.10.6`). `requestReleases` and cohort/deadline release metadata expose
`releaseType` and `isMajorRelease`; consumers need no Dice version parser.

The selector orders majors numerically, requires an Asana Client/Full rollout
date on or before today and an exact non-archived Jira version ID, and returns
the same public shape as SG/WOF: availability, game, version, liveDate,
releaseId, platformDates, evidence and unavailableReasons. Separate platform
dates are null for Dice. The returned ID/date can be passed directly into
existing pre/post cohorts and release/lockdown deadline APIs. Release selection
is independent of the latest minor and Asana list order. Only `{ game }` is
accepted; no fallback to requestLatestRelease or a patch ID occurs.

[Dice integration and validation](docs/dice-major-release-validation.md).
