# Reader-owned workstreams

Stumble Guys adapter `stumble-guys-space.v35` publishes the `workstreams`
capability. Taxonomy version: `stumble-guys.workstreams.v2`.

## Public usage

```js
import {
  requestWorkstreams,
  requestIssueFacts,
  requestCycleTimeFacts,
  requestReleaseIssueSubset,
  requestReleaseDeadlineFacts,
} from "project-reader";

const discovery = await requestWorkstreams({ game: "stumble-guys" });

const health = await requestIssueFacts({
  game: "stumble-guys",
  context: "ALL",
  from: "2026-09-01",
  to: "2026-12-01",
  metrics: ["created", "resolved"],
  workstreamIds: ["M1"],
});

const timeToFix = await requestCycleTimeFacts({
  game: "stumble-guys",
  context: "ALL",
  from: "2026-09-01",
  to: "2026-12-01",
  workstreamIds: ["M1"],
});
```

All four APIs accept optional `workstreamIds: string[]`. Use IDs from
`requestWorkstreams`; pass the same selection unchanged to every KPI reading
and include it in the consumer cache key. Project KPI must not parse version
names or inspect fields, labels, components, epics or release metadata to infer
a workstream. Reader owns the classification and returns the aggregates.

Unknown IDs, reserved classification states used as IDs, empty arrays, null,
and non-array/non-string values throw TypeError before source retrieval. Duplicate
IDs are canonicalized without double-counting. Omitted or undefined filters
include every normally eligible issue, including unassigned and unknown states.

The public dispatcher lists all five operations:

```js
await dispatchRequest({
  operation: "requestIssueFacts",
  parameters: {
    game: "stumble-guys", context: "ALL",
    from: "2026-09-01", to: "2026-12-01",
    metrics: ["created", "resolved"], workstreamIds: ["M1"],
  },
});
```

Other registered games currently return explicit UNAVAILABLE discovery results.
Supplying workstreamIds to their factual operations throws TypeError rather
than silently returning unfiltered facts. Calls without workstreamIds retain
their existing aggregation and availability behavior.

## Reader association and taxonomy

The authoritative association is the issue’s **Affects Version** (`versions`),
the existing Reader-approved association for Stumble Guys release membership.
Fix Version is not a fallback. Labels, components, epics, selected release ID,
release flags and release dates do not establish a workstream.

| ID | Reader-owned numeric rule | Examples |
| --- | --- | --- |
| M1 | First numeric component is 0; at least two numeric components, including patches | 0.99, 0.100, 0.104, 0.105.5 |
| M2 | First numeric component is at least 1; at least two numeric components | 1.0, 1.00, 1.105.2, 2.0 |

M1 includes all numeric 0.xxx versions, including 0.101, 0.104 and 0.105.5.
M2 never includes any 0.xxx version. Numeric components are interpreted numerically; whitespace is
trimmed and version spelling does not change the workstream rule.

Every associated version must resolve to the same workstream for ASSIGNED.
Multiple versions in the same workstream, including duplicate version entries,
remain one assignment. There is no double-counting across M1 and M2.

- UNASSIGNED: an explicitly empty association, or all supplied names are known
  to fall outside both rules (including unrelated numeric lines and develop).
- UNKNOWN: missing/non-array association evidence, missing version names,
  conflicting names for one version ID, associations spanning M1 and M2, or a
  mixture of matching and outside-taxonomy versions.

UNASSIGNED and UNKNOWN are classification states, not selectable workstream IDs.
The public translated issue metadata includes `workstream.state`, `id`, `reason`
and `taxonomyVersion`. Consumers can use these Reader classifications if they
need issue details; they must not reconstruct them from source fields.

Association perspective is CURRENT_ISSUE_ASSOCIATION, even for historical KPI
windows or historical environment classification. Reader does not claim to
reconstruct past Affects Version edits. This perspective is explicit in evidence.

## Aggregation placement and release behavior

Normal issue eligibility and DEV/LIVE/ALL context selection run first.
Existing Game Area filtering also remains in effect. Workstream filtering runs
before created/resolved aggregation and before Reader-critical cycle-time totals.

For release KPIs, select a release game-wide as before, then apply exactly the
same workstreamIds to each requested issue cohort:

```js
const shared = {
  game: "stumble-guys",
  releaseId: selectedRelease.releaseId,
  workstreamIds: ["M1"],
};

const pre = await requestReleaseIssueSubset({
  ...shared, cohort: "PRE_RELEASE_DEFECTS",
});
const post = await requestReleaseIssueSubset({
  ...shared, cohort: "POST_RELEASE_DEFECTS", asOf: "2026-12-01",
});
const launch = await requestReleaseDeadlineFacts({
  ...shared, deadline: "RELEASE_DATE",
});
```

Cohort membership, SPACE eligibility, backtracking exclusion and creation-date
boundaries precede workstream selection. Deadline facts reuse that filtered
pre-release cohort before fetching and aggregating historical status. Normal
lockdown requirements still apply to DEV/RT or LOCKDOWN_DATE readings.

The workstream selection does not change the selected release. For example,
release 0.104 and patch 0.105.5 belong to M1 by their version names. Reader
still classifies each issue from all its associated Affects Versions; an issue
spanning numeric 0.xxx and 1.xxx remains UNKNOWN, regardless of the selected
release. Patch-family membership is not expanded.
`requestLatestMajorRelease` continues to reject workstreamIds.

The Reader-owned deadline cache includes canonical workstream IDs, omitted/all
scope, and taxonomy version. Requests for different workstreams cannot reuse
each other’s aggregate result.

## Evidence and availability

Each of the four public factual responses contains `evidence.workstreamFilter`:

- `applied`, canonical `selectedIds` (null for omitted/all).
- `taxonomyVersion`, taxonomy rules/provenance and approved version association.
- Candidate, included and excluded issue counts.
- `classificationCounts`: M1, M2, UNASSIGNED and UNKNOWN.
- `excludedCountsByReason`, including non-selected workstream, outside taxonomy,
  no associated versions, missing names/evidence and ambiguous association.
- Workstream evidence availability and an explicit count-scope description.

Issue-fact response counts describe unique eligible/context/Game-Area-selected
candidate issues across the window, not sums of daily snapshots. They are not
replacements for created/resolved event counts. Cycle-time and cohort evidence
apply to their respective normally selected candidate sets.

A known UNASSIGNED issue is a known exclusion when a filter is applied. An
UNKNOWN issue may belong to a selected workstream, so it cannot be treated as a
known non-match:

| Situation | Result |
| --- | --- |
| Filter omitted | Existing inclusive behavior; unknown/unassigned states remain included |
| Filter applied, no uncertain associations | Existing factual availability preserved |
| Some definite selected issues plus UNKNOWN candidates | PARTIALLY_AVAILABLE, or UNAVAILABLE if underlying facts are unavailable |
| UNKNOWN candidates and no definite selected issues | UNAVAILABLE, not an available zero |
| No selected issues, all exclusions known | Genuine AVAILABLE zero if the source reading succeeded |

Filtered issue facts omit measurements when workstream evidence is wholly
unavailable. Cycle-time aggregates are null for wholly unavailable points.
Deadline counts are null when the selected workstream cohort cannot be
established. Partial counts represent only definite included issues and are
incomplete; consumers must check availability before calculating exact formulas.
Missing changelog or source evidence keeps its existing unavailable semantics.
Source failures still include selected IDs and taxonomy provenance, with null
filter counts because there was no evaluated candidate set.

Unfiltered operations on games without a taxonomy include `applied: false` and
unavailable workstream evidence; this does not change the parent response’s
availability. A filter was not requested in that case.

Schemas: `contracts/workstreams.v1.schema.json` defines discovery requests,
discovery responses, optional filtering and filter evidence. Public dispatcher
requests reference it through `contracts/request.v1.schema.json`.

## Historical validation — original v1 rule, December 1, 2026

Full suite: **122 passed, 0 failed**. The 18 new workstream tests cover
classification, M1/M2 exclusivity and additive classified totals, known outside
lines, empty/missing/conflicting associations, daily/period facts, critical
cycle-time aggregation, pre/post membership, deadline history, cache isolation,
source failures, invalid/unsupported IDs, omitted-filter behavior, public
exports/dispatcher, schemas, and a local installed consumer.

Read-only live checks used the public operations against configured Jira data:

| Reading | Scope | Result |
| --- | --- | --- |
| Discovery | Stumble Guys | AVAILABLE; M1 and M2; taxonomy v1; adapter v34 |
| Issue facts, Dec 1 | M1 | PARTIALLY_AVAILABLE; 30 definite included candidates |
| Issue facts, Dec 1 | M2 | PARTIALLY_AVAILABLE; 147 definite included candidates |
| Cycle time, Dec 1 | M1 | AVAILABLE; zero selected resolved candidates |
| Cycle time, Dec 1 | M2 | AVAILABLE; one selected resolved candidate, non-critical |
| 0.104 / 41897 pre-release | M1 | UNAVAILABLE; zero definite matches and 69 ambiguous candidates |
| 0.104 / 41897 post-release through Dec 1 | M1 | AVAILABLE; zero matches, all 58 exclusions known |
| 0.104 / 41897 release deadline | M1 | UNAVAILABLE; counts null, matching pre-release ambiguity |

The issue-fact candidate set contained 1,041 eligible/context-selected issues:
30 M1, 147 M2, 759 UNASSIGNED and 105 UNKNOWN. These are candidate/filter
evidence counts, not created/resolved event totals. All UNKNOWN live candidates
in this sample had ambiguous multi-version associations. Reader did not assign
them to either workstream. The observed availability differences are required
safeguards, not source failures. No source records were modified.

Contract JSON parses successfully; diff whitespace checks pass.

Files changed for this feature:

- `src/games/stumble-guys-workstreams.js`: versioned taxonomy, classifier and filter accounting.
- `src/workstreams.js`: public validation, availability composition and evidence defaults.
- `src/games/stumble-guys.js`: Reader-owned workstream classification.
- `src/games/stumble-guys-facts.js`: filtering before daily/period aggregation.
- `src/games/stumble-guys-cycle-time-facts.js`: filtering before overall/critical totals.
- `src/games/stumble-guys-releases.js`: filtering after normal cohort rules.
- `src/games/stumble-guys-release-deadline-facts.js`: filtered cohorts, availability and cache isolation.
- `src/games/stumble-guys-space-capabilities.js`: v34/capability registration and defensive missing-version handling.
- `src/game-registry.js`: discovery, validation and evidence on all four APIs.
- `src/index.js`: public discovery export.
- `src/dispatcher.js`: discovery and factual-operation registry.
- `src/capability-manifests.js`: workstream handler conformance.
- `contracts/capability-manifests.v1.json`: taxonomy/capability provenance and supported operations.
- `contracts/request.v1.schema.json`: dispatcher/schema integration.
- `contracts/workstreams.v1.schema.json`: discovery, filter and evidence definitions.
- `test/workstreams.test.js`: feature and consumer integration coverage.
- `test/project-reader.test.js`: expected v34.
- `test/stumble-guys-major-release.test.js`: expected v34.
- `README.md`, `docs/capabilities.md`, `docs/public-api-migration.md`,
  `docs/release-context-contract.md`, `docs/workstreams.md`: integration guidance and validation.

## M1 expansion — taxonomy v2

The user broadened M1 from the 0.100 line to **every numeric 0.xxx version**,
including patches such as 0.105.5. Adapter v35 publishes taxonomy v2 through
discovery, capability manifests and response evidence. M2 remains >= 1.0 and
never includes 0.xxx. Multiple numeric 0.xxx associations now agree on M1;
cross-M1/M2, missing-name and conflicting-identity associations remain UNKNOWN.
Non-version names and empty associations remain UNASSIGNED.

All four factual APIs use the shared classifier, so the rule applies to health,
critical cycle time, pre/post cohorts and launch facts. The public call shape and
workstream IDs are unchanged. Reader deadline cache keys already include the
taxonomy version, separating new readings from v1 results. Consumers should
refresh previously cached M1 results after updating to v35.

Expansion validation on December 1, 2026: **136 tests passed, 0 failed**.
The added regression exercises 0.105.5 plus 0.104 across all four factual APIs,
preserves M2 exclusivity and keeps cross-stream associations UNKNOWN.
Read-only live calls for release 0.104 / 41897 with workstreamIds [M1] returned
AVAILABLE: **447 pre-release issues** and **58 post-release issues** through
December 1. All selected issues classified as M1 under taxonomy v2, with no
unknown workstream associations in these two cohorts. Discovery reports v2 and
explicitly includes patches such as 0.105.5. No source records were modified.
