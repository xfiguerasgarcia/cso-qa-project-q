# Project Reader capabilities

Tripeaks `tripeaks.v2` adds issue eligibility, priority criticality and priority
dimensions. All other Tripeaks capabilities remain unsupported; see the
[Tripeaks contract](tripeaks-adapter.md) for pending team and spreadsheet evidence.

Project Reader translates authorized source evidence into normalized,
issue-level facts. It does not calculate project KPIs, rates, thresholds,
health states, dashboards, or scores.

Current coverage includes Stumble Guys `SPACE` Bugs through the
`stumble-guys` adapter, Dice with Buddies `DICEPROJ`, ScrabbleGO and Scrabble
2.0 through separate `SCR` product adapters, and Wheel of Fortune `WOF`.
The Stumble Guys capability version is `stumble-guys-space.v35`; Dice is
`dice-with-buddies.v6`; ScrabbleGO, Scrabble 2.0, and WOF are respectively
`scrabble-go.v3`, `scrabble-2.v3`, and `wheel-of-fortune.v5`.

## Machine-readable capability manifests

The versioned [capability manifest](../contracts/capability-manifests.v1.json)
is the authoritative, game-agnostic contract vocabulary. Use
`getGameCapabilityManifest({ game })` to retrieve a resolved contract for one
game, or `getCapabilityManifestCatalog()` for the shared vocabulary. Each
capability declares one of `AVAILABLE`, `PARTIAL`, or `UNSUPPORTED`, its safe
source description, evidence requirement, limitations where applicable, owner,
and test-evidence reference. Runtime source outages remain API availability
results; they never silently change the declared capability status.

## Readings available now

All source-backed APIs resolve Reader's configured source when their optional
second `source` argument is omitted. Normal consumers send only `game` and the
public factual request. Source injection is retained only for tests and
approved embedding. Stumble Guys local deployment requires Reader-private Jira
base URL, account, and API-token configuration; those values are never returned
in factual results or evidence.

`getConfiguredSourceStatus({ game })` returns only safe readiness metadata:
`game`, `configured`, `sourceType`, and names of missing configuration. It
never returns configuration values, credentials, or authorization headers.

| Consumer question | Public API | Reader result |
| --- | --- | --- |
| What does one source issue mean? | `translateIssue({ game, issue, options })` | Normalized status, priority, criticality, environment, classifications, release context, lifecycle, and evidence |
| Which eligible issues are DEV or LIVE? | `requestIssues({ game, context, ... }, source)` | Strict context-matched issues and separate `UNKNOWN` issues, with a Reader-owned Jira request definition |
| What were the daily qualified issues for one context? | `requestIssueHistory({ game, context, from, to, granularity, metrics, timezone, classificationPerspective }, source)` | Daily `open`, `created`, and final-`resolved` facts for the requested context only, with priority/criticality counts and release markers. Default classification is current; historical classification is explicit. |
| What factual issue aggregates apply to one context and window? | `requestIssueFacts({ game, context, from, to, granularity, metrics, ageBuckets, gameAreaIds, classificationPerspective, includeIssueKeys }, source)` | Daily or period factual counts for open, created, resolved, priority, criticality, aging, Game Area, player-facing status, and resolution outcome. No KPI, rate, score, or health state is returned. |
| What lifecycle events occurred for one context? | `requestLifecycleFacts({ game, context, from, to, granularity, metrics, classificationPerspective, includeIssueKeys }, source)` | Daily or period completed and reopened event counts, plus factual total hours from each reopen to its latest preceding completion. No reopened rate or average is returned. |
| What final-resolution cycle time was observed? | `requestCycleTimeFacts({ game, context, from, to, granularity, classificationPerspective, includeIssueKeys }, source)` | Daily or period factual cycle-time totals overall, by normalized priority, and for Reader-defined critical issues. No average, threshold, score, or health state is returned. |
| Which releases are usable? | `requestReleases({ game, context, ... })` | Release/archive state, dates, lockdown evidence, historical provenance, eligibility |
| What is the latest completed major version? | `requestLatestMajorRelease({ game })` | Stumble Guys: highest released, non-archived two-part Jira version with a valid date. WOF: highest numeric Confluence major Branch with live dates and an exact Jira ID. Dice: highest numeric three-part version ending in .0 with a completed Asana rollout milestone and exact Jira ID. Capability `latest-major-release`; other games unavailable. |
| What is the latest released version? | `requestLatestRelease({ game })` | The latest eligible live release with a valid Reader-owned release date and provenance |
| Which releases fall in a time window? | `requestReleaseTimeline({ game, from, to, asOf, timezone })` | Adapter-owned authoritative dated releases with a Reader-derived `RELEASED`, `LIVE`, or `NOT_RELEASED` status and source evidence |
| How many selected-release issues were completed by launch or lockdown? | `requestReleaseDeadlineFacts({ game, releaseId, deadline, includeIssueKeys }, source)` | Aggregate total, resolved-by-deadline, unresolved-at-deadline, and unavailable counts based on Reader-owned release membership and Jira status history |
| Which release issues belong to a business cohort? | `requestReleaseIssueSubset({ game, releaseId, cohort, asOf, ... }, source)` | Pre-release, post-release, DEV, or RT cohort; exclusions, release, and historical provenance |
| How long did a resolved issue take? | `lifecycle.cycleTime` or `requestAverageCycleTime({ game, context, ... }, source)` | Calendar elapsed time from Jira `created` to final `resolutiondate`, or explicit unavailable evidence |
| What did lifecycle status changes show? | `translateIssueLifecycleEvents({ game, issue, from, to })` | Completion/reopening events or missing-evidence status |

## Dice with Buddies

Reader's Dice adapter uses Jira `DICEPROJ` Bugs, Asana Releases project
`1209554880845130`, and Confluence glossary page `484180997`. It selects the
latest Asana release on or before the effective date that matches a Jira
version, with a Jira released-version fallback. Its post-filtered `LIVE`
predicate is `(no Fix Version or a Fix Version after selected) AND (no Affects
Version or an Affects Version at/before selected)`; the eligible complement is
`DEV`. `Blocker` and `Critical` are critical. Feature classification is the
first matching glossary label; player-facing is unsupported. Missing release
context is explicit `UNKNOWN`/`UNAVAILABLE`, never a guessed environment.
Dice exposes source-backed `requestIssueHistory`, `requestIssueFacts`,
`requestLifecycleFacts`, `requestCycleTimeFacts`, `requestReleases`,
`requestReleaseIssueSubset`, `requestReleaseDeadlineFacts`, and
`requestGameAreas`. `requestReleaseDeadlineFacts` uses Reader-owned Dice
release/lockdown evidence and complete Jira status history to return only
factual completion counts at the selected deadline. `requestPriorityDimensions`
publishes stable IDs `BLOCKER`, `CRITICAL`, `MAJOR`, `MINOR`, `TRIVIAL`, `NONE`,
and `UNKNOWN`; Dice facts use those IDs rather than raw Jira names. Dice issue
facts include aging and priority×age factual matrices, resolution outcomes, and
Feature/Game Area aggregates. Feature IDs are Reader-issued (for example,
`DICE_FEATURE_COMBAT`) and come from the Confluence glossary. Player-facing is
explicitly `UNSUPPORTED`: Reader does not infer it. The shared factual layer
owns bounded Jira retrieval, context selection, calendar-time event placement,
and final-resolution cycle time; game adapters retain their own translator and
external release context. Dice historical classification is unavailable until
dated historical Dice release-context observations are configured; `CURRENT`
is the default and supported perspective.

Dice release timelines use the Asana Releases rollout date matched to the Jira
version. Jira version dates identify the version but do not override the Asana
milestone.

## ScrabbleGO and Scrabble 2.0

`scrabble-go` and `scrabble-2` are separate adapters even though both read Jira
project `SCR`. Reader requests `customfield_11095` (`Scrabble Version`) and
accepts, respectively, `Scrabble 1.0`/`Scrabble 1.x` or `Scrabble 2.0`.
Each adapter separately parses its product row in the Confluence Releases Data
database `1994620992`, then matches its Jira Release link (or `Release <version>` fallback) to the Jira version
catalogue. `P0 / Critical`, `Blocker`, and `P1 / Important` are critical.
For historical DEV/LIVE requests, Reader selects the last product release whose
actual Android Rollout Start is on or before the requested date and reconstructs
the issue's Affects Version and Scrabble Version from Jira changelog evidence.
Their release timelines use product-scoped database rows; Android Rollout Start
is the authoritative LIVE date, while CF Actual (or CF Estimated before release)
is the lockdown date.

## Wheel of Fortune

`wheel-of-fortune` parses Confluence Builds page `669255125` and validates the
numerically highest production build against the WOF Jira version catalogue.
Versions at or below that build are LIVE; higher versions are DEV; missing or
unmapped Affects Version is UNKNOWN and excluded from both contexts. `Blocker`
and `Critical` are critical. Historical classification remains explicitly
current-build context until dated build evidence is available.
Its release timeline uses every dated LIVE build in that Confluence table,
matched to the Jira version catalogue; the earliest LIVE platform date is the
authoritative release date.

## Reader-owned rules

- SPACE Bug scope; archived and Toolbox issues are ineligible.
- Affects Version release state determines `DEV`, `LIVE`, or `UNKNOWN`: any
  released Affects Version makes the issue `LIVE`; it is `DEV` only when every
  supplied version is unreleased. Missing release-state evidence remains
  `UNKNOWN`.
- P0/P1 are critical; P2/P3/Sub0 are non-critical; unrecognized priorities are unknown.
- A selected release supports business cohorts: pre-release before release,
  post-release from release through `asOf`, DEV before lockdown, and RT from
  lockdown until release.
- `backtracking` is excluded after label normalization. Missing labels are not
  silently assumed absent.
- `Bug found during` and Environment values remain source evidence; they do not
  select a milestone cohort.
- Exact historical release interpretation uses only an observation from the
  requested date; `last-known` is explicit and preserves provenance.
- Issue Facts uses the same Reader-owned candidate query, eligibility, and
  strict DEV/LIVE/UNKNOWN selection as issue history. `UNKNOWN` is excluded
  with an explicit reason.
- Game Area IDs are Reader-issued. Stumble Guys’ primary source value is kept
  private inside the adapter; consumers filter only by IDs returned from
  `requestGameAreas({ game }, source)`. Unassigned issues remain visible in an
  unfiltered response.

## Issue Facts contract

`requestIssueFacts` is aggregate-only by default. Set `includeIssueKeys: true`
only for diagnostic traceability. `metrics` may contain `open`, `created`,
`resolved`, `priority`, `criticality`, `aging`, `gameArea`, `playerFacing`, and
`resolutionOutcome`.

For `granularity: "day"`, each point is an end-of-day open snapshot plus that
day's created and final-resolution events. For `granularity: "period"`, the
open facts are the final-day snapshot; created and resolved facts are totals of
the requested daily events. Aging buckets are evaluated against each point's
local reporting date. A supplied Game Area filter is validated against the
current Reader catalog; unknown or cross-game IDs return `UNAVAILABLE` rather
than being ignored.

When `aging` is requested, Reader also returns a zero-filled factual matrix at
`open.priorityAgeBucketCounts`, covering all selected eligible open issues, and
at `playerFacing.priorityAgeBucketCounts`, covering only issues classified as
`PLAYER_FACING`. Matrix rows are the adapter's normalized priority keys and
columns are the caller-provided age-bucket IDs. `NOT_PLAYER_FACING` and
`UNKNOWN` remain represented by their surrounding player-facing counts, never
by the player-facing matrix.

Availability is `AVAILABLE`, `PARTIALLY_AVAILABLE`, or `UNAVAILABLE`. Missing
source evidence is preserved as an explicit reason; Reader never substitutes a
zero count for an unavailable fact. Player-facing labels that were not supplied
remain `UNKNOWN`; resolution outcomes are counted only for final-resolution
events.

For `context: "ALL"`, Issue Facts selects every Reader-eligible issue without
requiring, filtering, or partitioning on environment classification. This is
the environment-agnostic DB Health scope: issues without Affects Version remain
eligible for factual created and resolved counts. DEV and LIVE continue to use
strict environment classification.

## Lifecycle Facts contract

`requestLifecycleFacts` accepts `completed`, `reopened`, and `timeToReopen`
metrics. Reader builds one bounded candidate issue request for the window and
then obtains each candidate's Jira changelog through the authorised source.
For Stumble Guys, a status transition to `Closed` is `COMPLETED`; a transition
from `Closed` to a different status is `REOPENED`. Time to reopen is the
elapsed time from a reopen to its latest preceding completion on that issue.

The source created by `createJiraSource` must provide
`fetchIssueChangelog({ game, issueKey, pageSize, nextPageToken })`, returning
`{ histories, nextPageToken, isLast }`. Reader owns pagination, retry behavior,
bounded concurrency, and de-duplication. Missing changelog transport produces
`UNAVAILABLE`; per-issue changelog failures produce `PARTIALLY_AVAILABLE` and
are never interpreted as zero lifecycle events.

## Cycle Time Facts contract

`requestCycleTimeFacts` uses the Reader-owned measurement `final Jira
resolutiondate − Jira created`, with calendar elapsed hours. Reader builds one
resolution-date-bounded Jira query for the requested reporting-timezone window,
then returns `overall` and zero-filled `byPriority` totals with
`measuredIssueCount`, `unavailableIssueCount`, and `totalHours`.

Daily points are assigned by the local date of final `resolutiondate`; period
results sum those daily facts. Missing or reversed `created` timestamps are
reported in the corresponding final-resolution day. An invalid or unavailable
final-resolution timestamp cannot safely be assigned to a day, so Reader
preserves it in `unassignedUnavailableIssueCount` and `unavailableIssues`; it
is included in the period's unavailable totals. `requestAverageCycleTime(...)`
remains available only as a compatibility API.

Each Cycle Time Facts point additionally exposes `critical`, using the
adapter's Reader-owned criticality mapping. It has `availability`,
`measuredIssueCount`, `unavailableIssueCount`, and `totalHours`; Project KPI
can calculate a Time to Fix average by dividing `totalHours` by
`measuredIssueCount`. No average is calculated or returned by Reader. For the
environment-agnostic `ALL` context, Cycle Time Facts selects every eligible
issue, including those without usable Affects Version evidence.

## Historical version-state ledger (Stumble Guys)

`captureHistoricalVersionStateSnapshot({ game: "stumble-guys" })` reads the
configured Reader Jira source and records every SPACE version’s raw release
state in a Reader-owned append-only ledger. It is intended to run once daily
after midnight in `Europe/Madrid` through
`npm run snapshot:historical-version-state`.

`importHistoricalVersionStateRecords({ game: "stumble-guys", records })`
imports previously captured raw observations. It accepts only valid records
with a snapshot date, stable version ID or fallback name, and boolean released
state. It must not be used for counts, JQL outcomes, or dashboard data.

`getHistoricalVersionStateCoverage({ game: "stumble-guys", from, to })`
returns safe coverage facts: stored record counts, snapshot dates, missing
dates, and availability. By default Reader stores the ledger at
`data/stumble-guys-historical-version-states.ndjson`; set
`PROJECT_READER_STATE_STORE_DIR` for a durable deployment location.

This capability is `AVAILABLE`: the ledger is seeded and Reader owns ongoing
capture. Exact historical requests still require an observation on the exact
requested date; a date with no observation returns an explicit unavailable
result, never an inferred classification. The explicit `last-known` mode may
use an earlier observation and exposes that date in its provenance.

## Consumer boundary

Project Q supplies authorized read-only Jira transport and, where required,
historical version states and approved lockdown-date records. For current
issue history, the source provides only `fetchIssues`, `fetchVersions`, and
`fetchLockdownDates`. `fetchHistoricalVersionStates` is required only when
`classificationPerspective: "HISTORICAL"` is explicitly requested. Reader requests each itself. It receives
Reader-selected issue cohorts and owns every downstream KPI calculation.

For issue history, Reader restricts Jira transport to issues created before the
exclusive window end and either unresolved or resolved on/after the inclusive
window start. Its default page size is 500 and may be set from 1 to 1000 in
the Reader request; consumers never append Jira clauses.

See [the release-context contract](release-context-contract.md) and [the public
API migration guide](public-api-migration.md) for integration details.

WOF `wheel-of-fortune.v5` shares exact Branch/Jira metadata between the major
selector and pre/post-release cohorts. Cohorts accept any dated, unambiguously
mapped release ID, including a major release older than the current production
patch, and return its completed live date, platform dates, and evidence.
Membership is exact Affects Version ID; DEV/RT still require unavailable
lockdown evidence.

Stumble Guys `stumble-guys-space.v35` also publishes `latest-major-release`.
Major names have exactly two numeric components, including `1.00`; three-part
names are `PATCH`. The release catalogue and cohort release metadata expose
`releaseType` and `isMajorRelease` so consumers need no game-specific parsing.
The selector uses Jira SPACE release state and releaseDate; unreleased or
archived versions do not qualify. Its release ID can be passed directly to
pre/post-release cohorts with exact selected Affects Version membership.

WOF `wheel-of-fortune.v5` publishes `release-deadline-facts` as PARTIAL:
RELEASE_DATE is supported, while LOCKDOWN_DATE lacks approved evidence.
`requestReleaseDeadlineFacts({ game: "wheel-of-fortune", releaseId,
deadline: "RELEASE_DATE" })` returns exact pre-release cohort totals and
resolved/unresolved/unavailable launch-state counts. It uses complete Jira
status history and WOF’s Closed completion rule, with an explicit local-midnight
boundary. Current status, resolutiondate and patch dates do not substitute for
missing evidence. The public release dispatcher also supports this operation.

The WOF deadline capability includes `supportedDeadlines: ["RELEASE_DATE"]`
and `deadlineAvailability: { RELEASE_DATE: "AVAILABLE", LOCKDOWN_DATE:
"UNSUPPORTED" }`. Its PARTIAL status does not mean release-date launch facts
are unimplemented; it documents the missing lockdown mode.

Stumble Guys `stumble-guys-space.v35` publishes `workstreams` (taxonomy
`stumble-guys.workstreams.v2`). Discover with `requestWorkstreams({ game })`;
pass workstreamIds to issue facts, cycle-time facts, release issue subsets and
release deadline facts. Reader owns Affects Version interpretation, M1/M2
classification, validation, filtering and aggregation. Every public result from
these four APIs includes workstreamFilter evidence. Other games do not infer a
taxonomy. See [workstream contract](workstreams.md).

Dice `dice-with-buddies.v6` publishes `latest-major-release` through the same
public operation and dispatcher. Major versions have exactly three numeric
components ending in `.0`; nonzero final components are minor/patch releases.
The Asana Client/Full rollout milestone and exact Jira identity are shared by
major selection and release cohorts. Source ambiguity returns UNAVAILABLE;
Jira release flags, Jira dates and task-list order do not determine latest
major. Generic latest release can still return a minor. See
[Dice integration and validation](dice-major-release-validation.md).
