# Reporting time boundaries

Project Reader treats report inputs as local calendar dates, not UTC date strings. The default Stumble Guys reporting timezone is `Europe/Madrid`; a request may explicitly provide another valid IANA timezone through its `timezone` parameter.

## Window rule

For a supplied `from` / `to` date, Reader resolves the reporting window as:

```text
startInclusive = from at 00:00 in the reporting timezone
endExclusive   = day after to at 00:00 in the reporting timezone
include when startInclusive <= timestamp < endExclusive
```

For example, a Madrid report for `2026-03-29` resolves to:

```text
startInclusive = 2026-03-28T23:00:00.000Z
endExclusive   = 2026-03-29T22:00:00.000Z
```

The shorter UTC duration reflects Madrid's daylight-saving transition. A winter date instead has the normal 24-hour UTC span. Reader computes local midnights from the IANA timezone; it does not use a fixed UTC end-of-day value.

## Cycle-time source requests

`requestAverageCycleTime({ game, context, from, to, timezone }, jiraSource)` owns the Jira JQL date clauses. A Madrid date window is expressed to Jira as local calendar boundaries:

```jql
resolutiondate >= "2026-10-01 00:00"
AND resolutiondate < "2026-11-01 00:00"
```

The Jira integration account **must use the same reporting timezone**—`Europe/Madrid` by default—so Jira interprets those local JQL timestamps consistently with Reader.

## Result provenance and count semantics

Every cycle-time summary returns `timeBoundary` with:

- `timezone`
- `asOfDate`
- explicit `startDate` and `endDate`
- UTC `startInclusive` and `endExclusive`
- `extractionTimestamp`

For a source-backed resolution-date window, unresolved issues cannot match Jira's `resolutiondate` condition and are therefore not returned or counted as unavailable. Returned resolved issues with missing or invalid cycle-time source data remain unavailable; they are never converted to zero. When a caller supplies an already-selected issue set directly, Reader reports available values outside the resolved window in `excludedIssues`.

## Historical limitation

Time-boundary provenance makes a report reproducible only when the same raw Jira extraction or a historical source snapshot is available. Reader does not reconstruct past Jira issue fields from a current extraction. Historical Affects Version state follows the separate exact/last-known provenance contract.
