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
