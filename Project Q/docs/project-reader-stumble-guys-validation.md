# Project Reader Stumble Guys DEV/LIVE validation

Validation ran at `2026-11-03T11:21:34.404Z` using Project Q's configured
read-only Jira credentials. Both paths used the same unresolved, non-archived
`SPACE` Bug scope and excluded the `Toolbox` component. Project Reader received
the affected-version release states required by its contract.

> Historical note: this comparison predates the mutually-exclusive environment
> contract introduced in `stumble-guys-space.v21`. The mixed-version category
> below is retained only as an audit record; current Reader behavior classifies
> those issues as `UNKNOWN`, never as DEV or LIVE.

| Metric | Existing Project Q | Project Reader | Difference |
| --- | ---: | ---: | --- |
| DEV issues | 85 | 228 | +143 |
| LIVE issues | 10 | 442 | +432 |
| Mixed-version issues (former overlap policy) | not supported | 335 | Historical record only |
| UNKNOWN issues | not supported | 110 | Project Reader preserves insufficient evidence |

The figures above are not comparable with the current Reader contract. Reader
now returns mutually-exclusive DEV, LIVE, or UNKNOWN results; mixed-version
issues are UNKNOWN and are excluded from both requested contexts.

## Verified differences

The differences are rule-based, not a scope or transport defect:

- Legacy DEV-only selection contains 85 issues, including `SPACE-115395`,
  `SPACE-115394`, `SPACE-108623`, and `SPACE-108622`; Project Reader classifies
  those samples as `UNKNOWN` because Affects Version is empty. It does not infer
  player impact from the legacy environment condition or from `Bug found during`.
- `SPACE-115876` is selected as legacy LIVE but has mixed released and
  unreleased affected versions. Current Reader behavior classifies it as
  `UNKNOWN` rather than assigning it to DEV or LIVE.
- Reader DEV-only examples (`SPACE-115890`, `SPACE-115885`, `SPACE-115883`) and
  LIVE-only examples (`SPACE-115539`, `SPACE-115465`, `SPACE-115379`) are
  omitted by legacy's additional environment-field conditions despite having
  version-release evidence.

Project Reader's rule is authoritative: released affected versions are LIVE,
unreleased affected versions are DEV, and mixed, absent, or incomplete release
evidence is UNKNOWN. The current capability is `stumble-guys-space.v23`.

## Switch decision

`STUMBLE_GUYS_ISSUE_SOURCE` accepts `reader` and `legacy`; `reader` is now the
default for Stumble Guys. `legacy` remains as a rollback/comparison option.
Reader/Jira failures are propagated to the API instead of silently falling back
to a potentially incorrect issue set.

## Criticality migration validation

At `2026-11-03T11:53:39.138Z`, Project Q compared the legacy Stumble Guys
criticality rule (`Priority IN (P0, P1)`) with Project Reader's normalized
`priority.criticality` over the current Reader-selected issue sets.

| Context | Selected issues | Legacy P0/P1 critical | Reader CRITICAL | Mismatches | UNKNOWN |
| --- | ---: | ---: | ---: | ---: | ---: |
| DEV | 566 | 69 | 69 | 0 | 1 |
| LIVE | 777 | 33 | 33 | 0 | 0 |

Project Q now uses Reader's `CRITICAL` classification for Stumble Guys
critical-aging inputs. Existing health thresholds, score formulas, and all
other game implementations remain in Project Q unchanged.

## Historical-data boundary after the Reader cutover

The historical `SPACE` snapshot stores use Project Q's established historical
DEV/LIVE rule. The current summary uses Project Reader's current issue-level
translation. These are deliberately presented as separate sources rather than
silently combined into a single time series.

When `STUMBLE_GUYS_ISSUE_SOURCE=reader` (the default), Project Q now:

- uses Reader's current DEV/LIVE selection and `priority.criticality` for Open
  Defect Load, Critical Aging, Overall Aging, and the current Bug Risk inputs;
- continues to refresh and display the existing Project Q historical dashboards
  and snapshot series; and
- labels Stumble Guys dashboards as `Historical dashboard source: Project Q`.

The backup/snapshot files remain intact. `STUMBLE_GUYS_ISSUE_SOURCE=legacy`
continues to use the complete prior Project Q implementation for both current
and historical Stumble Guys data.

## Reader capability consumer migration

Project Q now consumes the Reader-owned Stumble Guys request and
translation contract when `STUMBLE_GUYS_ISSUE_SOURCE=reader`. The adapter no
longer assembles Stumble Guys Jira JQL or a Stumble Guys field list.

Current Stumble Guys Reader-mode consumers now use:

- Reader eligibility and workflow status for qualifying/open issue selection;
- Reader resolution outcomes for Resolution Outcome Health;
- Reader lifecycle events for Fix Quality and Reader timestamps/priority for
  Resolution Speed inputs;
- Reader component and player-facing classifications for the LIVE health
  cards; and
- Reader release/discovery context on every normalized issue; and
- Reader's approved LIVE release catalogue and leakage decisions for Leakage
  Risk. Project Q supplies a raw SPACE Jira feed and raw version-state
  observations only. Reader determines release eligibility, selected Affects
  Version membership, timing windows, discovery treatment, Toolbox and
  `backtracking` exclusions, and unknown evidence.

Reader-derived Leakage Risk snapshots use a distinct
`space-reader-leakage-risk-v1-2026-11-04` version and are never mixed with the
previous Project Q leakage snapshots. Historical release state uses Reader's
explicit `last-known` provenance when an exact daily state observation is not
available. A Reader `UNKNOWN` eligibility result stops the calculation instead
of silently substituting a legacy result.

The published Reader policy is LIVE-only. Leakage Risk remains unavailable in
Reader DEV mode until Reader publishes a DEV policy. With
`STUMBLE_GUYS_ISSUE_SOURCE=legacy`, none of these Reader-mode paths run and the
prior Project Q implementation, queries, and snapshots are used.
