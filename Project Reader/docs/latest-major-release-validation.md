# Latest major release API validation — December 1, 2026

Public call:

```js
import { requestLatestMajorRelease } from "project-reader";
await requestLatestMajorRelease({ game: "wheel-of-fortune" });
```

Capability: `latest-major-release`. Adapter: `wheel-of-fortune.v3`.
Contract: `1.0`.

Read-only live validation used the configured Reader source against Confluence
page `669255125` and the Jira WOF version catalogue. A separate connected
Confluence read confirmed the source page (version 200). Neither source was edited.

| Reading | Version | Date | Jira release ID |
| --- | --- | --- | --- |
| `requestLatestMajorRelease` | `4.15` | `2026-11-12` | `47394` |
| `requestLatestRelease` | `4.15.2` | `2026-11-26` | `48563` |

For branch `4.15`, iOS Live Date is `2026-11-12`; Android lists 50% rollout
`2026-11-10` and 100% rollout `2026-11-12`. Both completed platform dates agree.
The selected Jira version name is exactly `4.15`, separate from `4.15.2`.

The full test suite passed: 76 tests, 0 failures. Coverage includes patch
exclusion, numeric ordering, develop exclusion, formatting, duplicate branches,
missing/invalid dates, platform conflicts, partial/full Android rollout dates,
source failures, missing/ambiguous ID mappings, strict parameters, manifest
conformance, public exports, dispatcher routing, configured source selection,
and an external local package consumer import/call.

Limitations: current-only operation, available for WOF only; requires configured
Jira and Confluence read access and an unambiguous exact Jira version mapping.
Source context uses Reader’s existing 15-minute cache. The parser supports the
source’s platform headers, merged cells, ISO/time-element dates and day/month/year
text dates; an unrecognized source table/date format produces unavailable evidence.
Duplicate rows preserve all distinct platform dates in evidence and use the latest
observed date per platform. The initial v3 implementation did not connect major-release metadata to the
cohort API; the v4 follow-up below resolves that integration gap.

## Files changed

- `package.json`: package entry point and public exports.
- `src/index.js`: public function and dispatcher exports.
- `src/game-registry.js`: strict public request validation and adapter dispatch.
- `src/dispatcher.js`: generic release operation registry and dispatcher.
- `src/capability-manifests.js`: capability-to-handler conformance check.
- `src/games/other-game-adapters.js`: WOF handler registration and version bump.
- `src/games/wheel-of-fortune-releases.js`: Branch parsing and major selection.
- `src/sources/configured-source.js`: configured Confluence parser integration.
- `contracts/capability-manifests.v1.json`: published capability and adapter version.
- `contracts/latest-major-release-request.v1.schema.json`: strict parameters.
- `contracts/request.v1.schema.json`: release dispatcher request envelope.
- `test/latest-major-release.test.js`: fixture and consumer integration coverage.
- `README.md`: public call, dispatch example, response and limitations.
- `docs/capabilities.md`: capability reference.
- `docs/public-api-migration.md`: generic integration guidance.
- `docs/latest-major-release-validation.md`: validation record and changed files.

## Cohort integration follow-up — wheel-of-fortune.v4

The selector and cohort API now share one internal resolver for all numeric
Confluence Branch records. Pre/post-release cohorts resolve the requested exact
Jira version ID even if the current LIVE production build is a newer patch.
Responses expose the selected release’s `releaseDate`, `liveDate`, platform dates,
and Confluence/Jira evidence. No consumer-supplied date or new public function
is required. Exact Affects Version ID membership is preserved.

Read-only live validation on December 1, 2026 passed using the public package
imports and the configured Reader source:

| Request | Availability | Selected release | Completed date | Included issues |
| --- | --- | --- | --- | --- |
| Latest major | AVAILABLE | 4.15 / 47394 | 2026-11-12 | — |
| PRE_RELEASE_DEFECTS | AVAILABLE | 4.15 / 47394 | 2026-11-12 | 2 |
| POST_RELEASE_DEFECTS, asOf 2026-12-01 | AVAILABLE | 4.15 / 47394 | 2026-11-12 | 1 |

Both platforms completed on November 12. Generic latest release still returns
patch 4.15.2 / 48563. Counts are observed exact-version cohort results, not a
calculated Escaped Defect Rate. All source access was read-only.

Full suite: **84 tests passed, 0 failed**. Added fixtures cover selector-to-cohort
ID handoff, launch/asOf boundaries, older branches and patches, conflicting and
duplicate platform evidence, completed Android rollout parsing without any
current LIVE build, ambiguous/absent mappings, source failures, exact-version
membership, configured public calls, missing asOf, and unavailable lockdown dates.

Follow-up files changed:

- `src/games/wheel-of-fortune-releases.js`: shared catalogue and exact-ID resolver.
- `src/games/other-game-adapters.js`: cohort integration, response metadata, exact-ID query, v4.
- `contracts/capability-manifests.v1.json`: v4 and selected-release cohort evidence requirements.
- `test/wof-release-cohorts.test.js`: new regression coverage.
- `test/latest-major-release.test.js`: expected adapter version updated to v4.
- `README.md`: cohort handoff guidance and v4.
- `docs/release-context-contract.md`: WOF consumer example and membership/date semantics.
- `docs/capabilities.md`: shared release metadata and v4.
- `docs/public-api-migration.md`: integration guidance and v4.
- `docs/latest-major-release-validation.md`: this validation record.

Remaining limitations: DEV/RT cohorts lack approved lockdown evidence; source
context retains the existing 15-minute cache. Patch-family aggregation and
consumer KPI calculations are outside the exact-version cohort contract.
