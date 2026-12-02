# Public API migration: game adapters

Project Reader now exposes a single game-agnostic public interface. Every
game-dependent call takes a `game` value and resolves the corresponding
Reader-owned adapter. Current supported values are returned by
`getSupportedGames()`; today that is `"stumble-guys"` only.

This is an intentional public API change. The former game-named exports are no
longer exported from `src/index.js`. Stumble Guys-specific files, Jira field
IDs, mappings, policies, and release logic remain internal implementation of
the Stumble Guys adapter. They are not a consumer integration surface.

## Replacement map

| Removed public export | Replacement |
| --- | --- |
| `requestStumbleGuysIssues(args, source)` | `requestIssues({ game: "stumble-guys", ...args }, source)` |
| `translateStumbleGuysIssue(rawIssue, options)` | `translateIssue({ game: "stumble-guys", issue: rawIssue, options })` |
| `requestStumbleGuysReleases(args)` | `requestReleases({ game: "stumble-guys", ...args })` |
| `requestStumbleGuysReleaseIssues(args)` | `requestReleaseIssues({ game: "stumble-guys", ...args })` (deprecated membership compatibility) |
| `getStumbleGuysRequestDefinition(args)` | `getGameRequestDefinition({ game: "stumble-guys", ...args })` |
| `STUMBLE_GUYS_SPACE_CAPABILITY_VERSION` | `getGameCapabilityVersion("stumble-guys")` |
| `translateLifecycleEvents(issue, window)` | `translateIssueLifecycleEvents({ game: "stumble-guys", issue, ...window })` |
| `translateResolutionOutcome(issue)` | `translateIssueResolutionOutcome({ game: "stumble-guys", issue })` |
| `translateCycleTime(issue)` | `translateIssueCycleTime({ game: "stumble-guys", issue })` |

Cycle time remains `requestAverageCycleTime({ game, context, ... }, source)`
and `summarizeAverageCycleTime({ game, context, issues, ... })`; its former
Stumble Guys wrapper is also removed.

For release milestone cohorts, use
`requestReleaseIssueSubset({ game: "stumble-guys", releaseId, cohort, asOf, ... }, source)`.
It replaces the former release leakage decision output.

## Integration rules

- Import only from `Project Reader/src/index.js`; do not import an adapter,
  configuration file, or game-specific module.
- Supply `game: "stumble-guys"` on every game-dependent request.
- Ask Reader for `getGameRequestDefinition(...)`; consumers must not rebuild
  Reader Jira JQL, fields, mappings, release state, or milestone policy.
- A future game is added by registering an evidence-backed adapter inside
  Reader. Its consumer call shape stays the same; only its `game` value
  changes.

The Stumble Guys capability version is now `stumble-guys-space.v35`. It
replaces leakage decision output with Reader-owned DEV/RT/LIVE milestone
subsets; any released Affects Version takes precedence and classifies the
issue as LIVE, while absent release-state evidence remains UNKNOWN.

## Public release operations

Installed or locally linked consumers can now import from `project-reader`.
`src/index.js` remains the direct public entry point. Use
`getSupportedOperations()` to enumerate generic release dispatcher operations.
`dispatchRequest({ operation: "requestLatestMajorRelease", parameters: {
game: "wheel-of-fortune" } })` is equivalent to the directly imported
`requestLatestMajorRelease({ game: "wheel-of-fortune" })`.

The `latest-major-release` capability is available in `wheel-of-fortune.v5`
and `stumble-guys-space.v35`.
It selects only numeric two-part Confluence Branch values with completed live-date
evidence and exact Jira version ID mapping. It accepts no extra parameters.
The latest major and latest current LIVE patch are separate readings; consumers
must choose the explicit operation they need. The versioned request schemas are
`contracts/request.v1.schema.json` and
`contracts/latest-major-release-request.v1.schema.json`.

As of `wheel-of-fortune.v5`, the ID returned by `requestLatestMajorRelease` can
be passed directly into `requestReleaseIssueSubset` for pre/post-release
cohorts. The cohort response includes the selected release’s date and platform
evidence; callers do not supply dates. Exact Affects Version membership remains
unchanged and does not expand to patch families.

For Stumble Guys, call `requestLatestMajorRelease({ game: "stumble-guys" })`
or use the same dispatcher envelope with `parameters.game: "stumble-guys"`.
The operation uses Jira SPACE released/non-archived versions, two numeric
components and a valid Jira releaseDate. Names such as `1.00` are major; names
such as `0.105.5` are patches. Public release catalogue/cohort records include
`releaseType` and `isMajorRelease`; consumers should use these Reader readings
instead of implementing their own name rules. The result ID feeds the existing
pre/post cohort API directly, with no supplied release date.

WOF `wheel-of-fortune.v5` adds `requestReleaseDeadlineFacts({ game:
"wheel-of-fortune", releaseId, deadline: "RELEASE_DATE" })`. The same function
is already exported from the package entry point; no adapter import is needed.
It is also accessible via `dispatchRequest({ operation:
"requestReleaseDeadlineFacts", parameters: { game: "wheel-of-fortune",
releaseId, deadline: "RELEASE_DATE" } })` and listed by
`getSupportedOperations()`. The release ID can come directly from the major
selector. Check availability before calculating any unresolved-at-launch KPI.
The capability is PARTIAL because LOCKDOWN_DATE remains unsupported without
approved evidence; RELEASE_DATE itself is implemented and usable.

`stumble-guys-space.v35` adds the generic public `requestWorkstreams({ game })`.
The same workstreamIds array can be forwarded unchanged into requestIssueFacts,
requestCycleTimeFacts, requestReleaseIssueSubset and requestReleaseDeadlineFacts.
No source fields or workstream rules belong in consumers. The dispatcher now
lists discovery and all four factual operations, and the versioned schemas
reference `workstreams.v1.schema.json`. Missing/ambiguous associations may make
filtered readings partial/unavailable. Omit the parameter to preserve inclusive
behavior. See [workstream integration](workstreams.md).

Dice `dice-with-buddies.v6` adds the same
`requestLatestMajorRelease({ game: "dice-with-buddies" })` call and dispatcher
envelope used by SG and WOF. The root public export already supports it.
Three-part versions ending in .0 are major; versions with a nonzero final
component are exposed as PATCH (minor release). The return shape is unchanged;
evidence.source is ASANA and liveDate is the exact selected version’s Asana
Client/Full rollout date. Pass its releaseId into existing cohort and deadline
functions. The request still accepts only game. The response schema now has
game-specific version patterns, preserving two-part SG/WOF majors and adding
three-part Dice majors. See [Dice guidance](dice-major-release-validation.md).
