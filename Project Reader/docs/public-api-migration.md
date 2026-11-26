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

The Stumble Guys capability version is now `stumble-guys-space.v32`. It
replaces leakage decision output with Reader-owned DEV/RT/LIVE milestone
subsets; any released Affects Version takes precedence and classifies the
issue as LIVE, while absent release-state evidence remains UNKNOWN.
