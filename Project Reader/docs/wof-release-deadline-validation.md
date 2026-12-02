# WOF release-deadline validation — December 1, 2026

Adapter: `wheel-of-fortune.v5`. Capability: `release-deadline-facts`.
Request/response family: `1.0`, `release_deadline_facts`.

## Consumer call

```js
import { requestLatestMajorRelease, requestReleaseDeadlineFacts } from "project-reader";

const selected = await requestLatestMajorRelease({ game: "wheel-of-fortune" });
if (selected.availability === "AVAILABLE") {
  const facts = await requestReleaseDeadlineFacts({
    game: "wheel-of-fortune",
    releaseId: selected.releaseId,
    deadline: "RELEASE_DATE",
  });
  // Use only complete facts for an exact KPI; also handle a zero total.
  if (facts.availability === "AVAILABLE" && facts.totalIssueCount > 0) {
    const unresolvedAtLaunchPercent =
      facts.unresolvedAtDeadlineCount / facts.totalIssueCount * 100;
  }
}
```

The same request can be sent through:

```js
await dispatchRequest({
  operation: "requestReleaseDeadlineFacts",
  parameters: {
    game: "wheel-of-fortune",
    releaseId: "47394",
    deadline: "RELEASE_DATE",
  },
});
```

The public export already existed; WOF now supplies its registered handler.
`getSupportedOperations()` lists this operation. The request contract is
`contracts/wof-release-deadline-facts-request.v1.schema.json` and is referenced
by `contracts/request.v1.schema.json` for WOF deadline requests.

## Implemented behavior

- Exact selected Jira ID resolves the Confluence Branch and completed live date
  through the existing shared resolver. A current LIVE patch is not substituted.
- The denominator is eligible selected-release PRE_RELEASE_DEFECTS, using the
  exact Affects Version ID, with no automatic patch-family expansion.
- Issue creation dates and status-history boundary use the same reporting
  timezone, default Europe/Madrid. The deadline is local midnight at the start
  of the completed live date, matching the existing Reader deadline convention.
- Complete paginated Jira status history establishes the status at that instant.
  Closed is completed, matching the existing WOF lifecycle rule; Verify and other
  non-Closed statuses are unresolved. Transitions at the boundary are applied.
- Current issue status and final resolutiondate are never historical substitutes.
  Missing, malformed or inaccessible history contributes to unavailable counts.
- Counts are total, resolvedByDeadline, unresolvedAtDeadline, and unavailable.
  Some unavailable histories produce PARTIALLY_AVAILABLE; all unavailable
  histories produce UNAVAILABLE. An empty successful cohort is AVAILABLE with
  zero counts. Consumers must check availability before using the counts.
- `includeIssueKeys: true` adds keys and per-issue status-decision evidence.
  Default output omits these lists. History concurrency defaults to 8, bounded
  from 1 to 50. Source retries and pagination remain Reader-owned.
- The capability is PARTIAL because LOCKDOWN_DATE lacks approved evidence.
  `supportedDeadlines` explicitly lists RELEASE_DATE; `deadlineAvailability`
  marks RELEASE_DATE AVAILABLE and LOCKDOWN_DATE UNSUPPORTED. Lockdown requests
  return UNAVAILABLE with the missing-evidence reason.

## Fixture validation

Full suite: **104 tests passed, 0 failed**.

New coverage includes major/patch identity, pre-release membership, resolution
before/after launch, reopenings on either side of the boundary, Verify state,
current-state independence, missing/malformed history, partial/all failures,
exact-midnight transitions, timezone overrides, platform date conflicts,
permission errors, concurrency limits, paginated history, unavailable source
or date evidence, missing lockdown evidence, empty cohorts, strict parameters,
public exports, configured calls, dispatcher, manifests, schemas, and a local
installed consumer import/call. Existing SG and Dice deadline tests still pass.

Contract JSON parses successfully; diff whitespace checks pass.

## Live read-only validation

Direct package and public-dispatcher calls both passed against configured Jira
and Confluence sources. No source records were modified.

| Field | Observed value |
| --- | --- |
| availability | AVAILABLE |
| release | 4.15 |
| releaseId | 47394 |
| completed live date | 2026-11-12 |
| timezone | Europe/Madrid |
| UTC boundary | 2026-11-11T23:00:00.000Z |
| totalIssueCount | 2 |
| resolvedByDeadlineCount | 0 |
| unresolvedAtDeadlineCount | 2 |
| unavailableIssueCount | 0 |

The inspected histories place both bugs in non-Closed workflow states at the
release boundary. LOCKDOWN_DATE explicitly returned UNAVAILABLE because its
date is absent. These are source-backed counts, not a KPI calculated by Reader.

## Files changed for deadline support

- src/games/release-deadline-facts.js: adapter-configured historical deadline reader.
- src/games/other-game-adapters.js: WOF handler/capability registration, v5, consistent cohort timezone.
- src/config/wheel-of-fortune.js: explicit Closed completion policy.
- src/dispatcher.js: public deadline operation registry.
- contracts/capability-manifests.v1.json: WOF v5 and partial capability with supported deadline modes.
- contracts/request.v1.schema.json: deadline dispatch and WOF parameter schema reference.
- contracts/wof-release-deadline-facts-request.v1.schema.json: strict WOF parameters.
- test/wof-release-deadline-facts.test.js: new fixture and public-integration coverage.
- test/latest-major-release.test.js: expected WOF v5.
- test/wof-release-cohorts.test.js: expected WOF v5.
- README.md: consumer integration example and supported behavior.
- docs/capabilities.md: capability and supported deadline modes.
- docs/public-api-migration.md: public function and dispatcher guidance.
- docs/release-context-contract.md: history, boundary, evidence and failure semantics.
- docs/wof-release-deadline-validation.md: this validation record.

## Remaining limitations

No approved WOF lockdown date exists. Full histories and read permissions are
required; missing evidence remains unavailable. Source release context retains
its existing 15-minute cache. This operation adds no patch-family aggregation,
KPI thresholds or scoring, and does not change SG/Dice deadline handlers.
