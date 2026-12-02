# Project KPI

Project KPI owns KPI arithmetic, reporting windows, ratings, dashboards, and response caching. [Project Reader](../Project%20Reader/src/index.js) owns source access, issue eligibility, criticality, release classification, cohorts, and factual interpretation.

## Core reporting policy

| KPI | Standard sample | Calculation |
| --- | --- | --- |
| DB Health | All eligible bugs in the rolling three calendar months ending on the request date | Resolved count ÷ created count × 100 |
| Time to Fix | Reader-defined critical bugs resolved in the same three-month window | Total created-to-final-resolution hours ÷ measurable critical issue count |
| Escaped Defect Rate | Latest three eligible major releases, or one/two if fewer exist | Calculate each release's post-release critical defects ÷ all eligible pre- and post-release defects × 100, then take the arithmetic mean |
| Live Bugs per Release | Latest three eligible major releases, or one/two if fewer exist | Calculate each release's unresolved-at-release defects ÷ eligible pre-release defects × 100, then take the arithmetic mean |

Time windows use calendar months, not 90 days. The start date is the request date minus three months, clamped to the final day of the target month where needed. Reader includes both boundary dates in its reporting timezone. For example, December 1 uses September 1 through December 1; May 31 uses February 28 (29 in a leap year) through May 31. Time to Fix selects by final resolution date; a bug's creation can predate the window. DB Health has no criticality filter. Both core time-based KPIs use Reader's environment-agnostic `ALL` context, including eligible bugs with unknown environment.

Release KPIs consume `requestReleases({ game, context: "LIVE" })`. Reader must supply eligible releases with `isMajorRelease: true/false`, a stable `id`, and valid `releaseDate` for majors. KPI orders completed majors by descending release date (ID breaks date ties), excludes release dates after `asOf`, and takes up to three. KPI never parses versions or infers major status. Current Reader eligibility is used; `asOf` bounds dates and post-release observation, and does not reconstruct historical release state.

Each release has equal weight regardless of its defect count. The final average uses unrounded per-release ratios and is rounded to two decimals. Responses and dashboards retain each release's result and counts for review. If Reader establishes that only one or two major releases exist, KPI calculates the mean over that actual count and flags the smaller sample. The result remains `AVAILABLE`, with `releaseCount`, `expectedReleaseCount: 3`, and a structured `limitations` entry (`INSUFFICIENT_RELEASE_HISTORY`) containing a readable warning. Dashboards show the warning alongside the numeric value (for example, `30% average (limited sample: 2/3 releases)`). A complete three-release sample has an empty `limitations` array. No eligible major releases, missing major classification that could affect the sample, or an unavailable/partial individual result still prevents a numeric release average. Unavailable releases are never dropped to manufacture a smaller sample. Zero denominators remain unavailable; a measurable zero numerator remains a valid zero.

Reader currently exposes catalog major classification for Stumble Guys. Its other game catalogs must expose the same metadata before a release-based calculation can be available. A latest-major-only API does not establish the available release history; KPI consumes Reader’s catalog. These Reader changes remain outside this project's scope.

## Use

```js
import { createProjectKpi } from "./src/index.js";

const kpi = createProjectKpi();
const dbHealth = await kpi.getDbHealth({ game: "stumble-guys" });
const timeToFix = await kpi.getTimeToFix({ game: "stumble-guys" });
const escapedDefectRate = await kpi.getEscapedDefectRate({ game: "stumble-guys" });
const liveBugs = await kpi.getLiveBugsPerRelease({ game: "stumble-guys" });
```

All four methods default `asOf` to the request date in Europe/Madrid, the current Reader reporting timezone. Supply `asOf: "2026-12-01"` for a reproducible observation date. Time-based methods derive `from` and `to` automatically. Legacy arbitrary ranges and DEV/LIVE contexts now throw an explanatory error; matching explicit ranges and `context: "ALL"` remain accepted. `classificationPerspective` remains `CURRENT`.

Each uncached DB Health request makes one daily aggregate Reader call for `created` and `resolved`, without issue keys. Time to Fix makes one period aggregate cycle-time call and uses only Reader's `critical` totals. Release KPIs request cohorts/deadline facts for each selected release. The former `readerRequestLatestRelease` injection is replaced by `readerRequestReleases`. Cache keys include game, metric, and effective dates. Reader owns credentials and source configuration throughout.

DB Health ratings: above 100% Healthy; exactly 100% Watch; below 100% Unhealthy. Low-level exported `calculate*` helpers perform arithmetic on supplied facts; core reporting scope is enforced by the `get*` methods.

Run `npm test`.

## Escaped Defect Rate by workstream

Pass `workstreamIds: ["M1"]` or `["M2"]` to `getEscapedDefectRate`. IDs come from Reader's `requestWorkstreams({ game })`; Reader owns their meaning and validation. The same filter is passed to both cohorts of every selected release. Each workstream has its own cached facts; duplicate IDs use the same cache entry. Omitting the filter preserves the inclusive game-wide reading.

Release selection stays game-wide: both workstreams use the same latest majors, up to three, with the same smaller-sample warning when only one or two exist. Unknown or partial workstream evidence prevents a numeric rate; empty cohorts are not reported as zero-percent KPIs. Reader's current Stumble Guys taxonomy defines M1 as the 0.100 line and M2 as versions 1.0 and above, excluding other 0.xxx lines.

Live check on December 1, 2026: both M1 and M2 returned UNAVAILABLE for the three-major sample 0.104, 0.103, 0.102 because Reader could not assign ambiguous issue associations. The inclusive game-wide rate remains a different scope and must not be reused for either workstream.

## Time-based KPIs by workstream

`getDbHealth` and `getTimeToFix` also accept `workstreamIds`, for example `{ game: "stumble-guys", asOf: "2026-12-01", workstreamIds: ["M2"] }`. Both forward the selection to Reader, preserve the three-calendar-month `ALL` window, and isolate cached results by workstream. DB Health includes all eligible priorities; Time to Fix uses only Reader-defined critical measurements. These metrics do not require a LIVE release, so unreleased M2 work can contribute. Reader availability still governs whether the KPI is measurable.
