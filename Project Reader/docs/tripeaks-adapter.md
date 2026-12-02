# Tripeaks adapter — initial contract

Capability version: `tripeaks.v2`. Game identifier: `tripeaks`.
Rules supplied by Xavier Figueras on 2026-12-02. Team policy owner and reporting
timezone remain to be confirmed. Jira is the validated issue source; the release
spreadsheet is pending access and schema validation.

## Confirmed capabilities

| Reader capability | Rule | Source and evidence | Missing evidence |
| --- | --- | --- | --- |
| Issue eligibility | All TP Bugs, excluding any bug containing the exact WebStore component (13411). No status, label, date or other component exclusions in the bugbase. | User instruction; raw TP-78177; TP Bug create metadata: project 11024, issue type 10010, components. | UNKNOWN scope when project, type or a complete Components list is absent. A known exclusion still wins. |
| Priority criticality | Blocker and High are CRITICAL. Medium, Minor and Low are NON_CRITICAL. | User instruction and screenshot; raw Jira Priority metadata confirms Blocker 10000, High 2, Medium 3, Minor 10002, Low 4, Undefined 10003. | Undefined, missing or unmapped priorities remain UNKNOWN. |
| Priority dimensions | Reader IDs BLOCKER, HIGH, MEDIUM, MINOR, LOW, UNDEFINED; additional UNKNOWN bucket for missing/unmapped evidence. | Same validated Jira Priority metadata. | No substitution of another game's priority scale. |

`WebStore Admin`, `WebStore Frontend ` and other names sharing the prefix remain
included unless the exact WebStore component is also present. This is deliberate:
the user excluded only WebStore. Jira TP-78204 demonstrates the distinction.

The default `includeResolved: false` option follows Jira's status category to
filter out Done issues. Use `includeResolved: true` for the complete bugbase.
Normalized current status uses Jira status-category keys `new`/`indeterminate`
(OPEN), `done` (RESOLVED), or UNKNOWN. This does not establish completed/reopened
transitions or final-resolution outcome policy.

## Approved DEV/LIVE policy

- LIVE: at least one affected version has a confirmed player rollout.
- DEV: every affected version is confirmed as internal/testing only.
- UNKNOWN: affected versions are missing, unmapped or uncertain, unless another
  affected version supplies confirmed player-rollout evidence (LIVE takes precedence).

Before v2 every issue was unconditionally UNKNOWN. The v2 classifier applies the
approved policy when confirmed evidence exists. Normal configured reads remain
UNKNOWN until Reader can obtain validated rollout evidence; consumers need no
new request parameters or source callbacks. Historical meaning is still pending.

The internal provider boundary matches exact Jira version IDs to rollout state
and source reference. Missing references, unsupported states and contradictory
records for one version remain uncertain. Fix Versions, version-name order,
Jira release flags and planned dates cannot confirm player rollout or internal-only
status. Fixture tests cover LIVE plus internal/unknown versions, all-internal
DEV, missing/empty/unmapped evidence, conflicts and generic context filtering.
This internal boundary is preparation for source integration, not a supported
consumer input contract.

## Pending decisions and sources

| Capability | Status | Needed next |
| --- | --- | --- |
| DEV/LIVE release context | UNSUPPORTED | Policy approved and classifier tested (see below). Authoritative rollout source and exact version mapping remain unvalidated. Normal source-backed reads remain UNKNOWN meanwhile. |
| Historical release state and issue history | UNSUPPORTED | Approved historical meaning, dated source evidence and relevant issue changelogs. Date-filtered and historical issue requests are rejected. |
| Release catalog, timeline, latest major | UNSUPPORTED | Spreadsheet link, accessible source, worksheet/columns, exact version identity, actual versus planned release dates and completion rule. |
| Release membership, cohorts and deadline facts | UNSUPPORTED | Approved membership rule plus selected release and authoritative release/lockdown dates. |
| Lifecycle, outcomes and cycle time | UNSUPPORTED | Completed/reopened workflow rules, resolution outcome values and final-resolution definition. |
| Game Areas, features, player-facing, discovery context and workstreams | UNSUPPORTED | Team-approved fields and mappings. |
| Aggregated issue and cycle-time facts | UNSUPPORTED | Validated context and measurement policies. |

The naming rule recorded for future release selection is exactly three numeric
components ending in `.0`: `16.4.0` and `16.5.0` qualify; `16.3.2` does not.
It is tested internally but does not make latest-major-release AVAILABLE.
Jira release flags and dates cannot replace the pending spreadsheet source.
No spreadsheet callback or game-specific interpretation is required of callers.

## Generic integration

```js
import {
  getGameCapabilityManifest,
  getConfiguredSourceStatus,
  requestIssues,
  requestPriorityDimensions,
  requestLatestMajorRelease,
} from "project-reader";

const game = "tripeaks";
const manifest = getGameCapabilityManifest({ game });
const jiraReadiness = getConfiguredSourceStatus({ game });
const priorities = requestPriorityDimensions({ game });
const bugbase = await requestIssues({ game, context: "ALL", includeResolved: true });
const major = await requestLatestMajorRelease({ game }); // UNAVAILABLE pending spreadsheet
```

Reader owns the source profile, credentials, query, fields, exclusions and
priority mapping. Source readiness checks configuration presence; it does not
prove network access or grant release capability support. The Jira source uses
the existing shared Jira deployment configuration. No new secrets are needed.

Use only the three AVAILABLE capabilities above. `requestIssues` with DEV or
LIVE produces no classified matches and reports candidates in
`unclassifiedIssues`; this must not be interpreted as zero bugs. `context: ALL`
retains UNKNOWN environments. Unknown scope evidence is visibly marked on each
issue and must not be treated as a confirmed eligible count. Release catalog and
latest-major calls return UNAVAILABLE; other undeclared operations must be
checked against the manifest before use.

## Validation on 2026-12-02

- Read TP-78177 through the Atlassian connector and through Reader's configured
  Jira source. Both identify a TP Bug, Features component, Blocker priority and
  Affects/Fix Version 17.4.0 (34629). Reader returns ELIGIBLE, CRITICAL, UNKNOWN
  environment and unavailable cycle time.
- Read TP Bug field metadata to validate exact priority and component IDs.
- Ran the scoped bug query read-only. TP-78206/TP-78205 demonstrate Undefined
  priority and empty Affects Versions; TP-78204 demonstrates the distinct
  WebStore Frontend component and High priority.
- Fixture coverage: `test/tripeaks-adapter.test.js`, including excluded mixed
  components, unknown scope, every priority, raw evidence preservation, unknown
  release context, unsupported date requests, public API routing, configured
  source resolution and capability manifest conformance.

Evidence links: [TP-78177](https://scopely.atlassian.net/browse/TP-78177),
[TP-78206](https://scopely.atlassian.net/browse/TP-78206),
[TP-78204](https://scopely.atlassian.net/browse/TP-78204).
