# Project KPI

Project KPI calculates and presents DB Health from factual aggregates supplied by [Project Reader](../Project%20Reader/src/index.js). It owns the formula, rating policy, wording, dashboard view model, and response cache. Project Reader remains the sole authority for Jira transport and credentials, query construction, eligibility, DEV/LIVE/BOTH/UNKNOWN interpretation, time boundaries, and issue facts.

## DB Health

`resolved issue count ÷ created issue count × 100`

- Above 100%: more issues resolved than created (Healthy)
- 100%: creations and resolutions are balanced (Watch)
- Below 100%: issues are being created faster than resolved (Unhealthy)

## Use

```js
import { createProjectKpi } from "./src/index.js";

const kpi = createProjectKpi();

const result = await kpi.getDbHealth({
  game: "stumble-guys", context: "ALL", // or DEV / LIVE
  from: "2026-11-01", to: "2026-11-07",
});
```

Each uncached request makes exactly one aggregate `requestIssueFacts` call for both `created` and `resolved`, with `includeIssueKeys: false`. Unavailable results remain unavailable and are never presented as zero.

Project KPI never provides a Jira source or credentials. Reader resolves and uses its own configured source internally.

`ALL` is Project Reader's environment-agnostic selection of every eligible issue. It does not require or use Affects Version environment classification.

## Time to Fix

`getTimeToFix(...)` calls Reader's `requestCycleTimeFacts(...)` once with `context: "ALL"`, `granularity: "period"`, and no issue keys. Reader returns its own critical-issue total hours and measurable-issue count; Project KPI calculates the average without interpreting priority, Jira status, timestamps, or environment.

## Escaped Defect Rate

`getEscapedDefectRate(...)` asks Reader for its latest eligible LIVE release and Reader-owned pre- and post-release defect cohorts. Project KPI calculates `post-release Reader-classified critical defects ÷ all eligible defects found for that release (pre + post) × 100`. The default `asOf` date is today in the Reader reporting timezone.

Run `npm test`.
