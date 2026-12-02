# Stumble Guys major-release API validation — December 1, 2026

Capability: `latest-major-release`. Adapter: `stumble-guys-space.v33`.
Request/response contract: `1.0`.

## Public integration

```js
import {
  requestLatestMajorRelease,
  requestReleases,
  requestReleaseIssueSubset,
  dispatchRequest,
} from "project-reader";

const selected = await requestLatestMajorRelease({ game: "stumble-guys" });
// Equivalent dispatch:
// await dispatchRequest({
//   operation: "requestLatestMajorRelease",
//   parameters: { game: "stumble-guys" },
// });

if (selected.availability === "AVAILABLE") {
  const post = await requestReleaseIssueSubset({
    game: "stumble-guys",
    releaseId: selected.releaseId,
    cohort: "POST_RELEASE_DEFECTS",
    asOf: "2026-12-01",
  });
  // Check post.availability before using its issues/includedIssueKeys.
}

const catalog = await requestReleases({ game: "stumble-guys", context: "LIVE" });
const majors = catalog.releases.filter((release) => release.isMajorRelease === true);
```

Only `game` is accepted by the major selector. Unknown games throw RangeError;
extra/missing parameters throw TypeError. Source/evidence failures return the
standard UNAVAILABLE response. There is no latest-release fallback.

## Classification and selection

Version names are trimmed. Exactly two numeric components match `MAJOR`:
`1.105`, `1.00`, `0.101`, `0.100`, `0.99`. There is no fixed component width.
Three-part names such as `0.105.5` and `0.104.1` match `PATCH` (minor release).
Other names, including develop, are UNKNOWN.

Release catalogue and cohort release metadata expose:

| releaseType | isMajorRelease |
| --- | --- |
| MAJOR | true |
| PATCH | false |
| UNKNOWN | null |

These fields describe the name independently of eligibility/release state.
The selector uses the existing SPACE LIVE release interpreter: released=true,
not archived, valid Jira releaseDate. It orders eligible majors numerically,
including major-component changes such as 0.108 to 1.00, preserves the original
version spelling, and requires an unambiguous exact Jira ID/date mapping.
Repeated identical rows are harmless; conflicting selected ID/date evidence
returns UNAVAILABLE rather than substituting a patch or older identity.

liveDate comes from Jira releaseDate. Separate iOS/Android dates are null;
Stumble Guys does not require Confluence or lockdown retrieval for this operation.
Existing cohorts share the same translated release catalogue and expose
release.releaseDate and release.liveDate. Exact selected Affects Version
membership, SPACE eligibility, historical modes and lockdown policies remain
in effect. No patch-family aggregation is added.

## Tests

Full suite: **94 tests passed, 0 failed**.

New fixtures exercise the user’s version examples, numeric ordering, unreleased
and archived exclusions, real calendar-date validity, duplicate/conflicting
rows, missing IDs, source failures, Jira-only retrieval, patch/major independence,
public classification fields, schema/manifest discovery, strict parameters,
public dispatcher access, local installed consumer import/call, and direct
selector-ID handoff to pre/post cohorts. Existing WOF fixtures pass.

Contract JSON parses successfully; diff whitespace checks pass.

## Read-only live validation

Public package imports and the dispatcher were called against configured live
Jira SPACE data. All reads were read-only; no source records were modified.

| Reading | Result | Version | Release ID | Date |
| --- | --- | --- | --- | --- |
| Latest major | AVAILABLE | 0.104 | 41897 | 2026-11-02 |
| Generic latest release | AVAILABLE / PATCH | 0.104.1 | 49786 | 2026-11-20 |
| PRE_RELEASE_DEFECTS | AVAILABLE, 447 included | 0.104 | 41897 | 2026-11-02 |
| POST_RELEASE_DEFECTS, asOf 2026-12-01 | AVAILABLE, 58 included | 0.104 | 41897 | 2026-11-02 |

Direct and dispatcher major results match. Cohort release metadata classifies
0.104 as MAJOR / true and returns the same liveDate. Counts are observed exact
version cohort results, not an Escaped Defect Rate calculation.

WOF regression live check: 4.15 / 47394 / 2026-11-12 remains AVAILABLE.

## Files changed for Stumble Guys support

- src/games/stumble-guys-releases.js: selector, shared classification and valid date interpretation; cohort date alias.
- src/games/stumble-guys-space-capabilities.js: capability and v33 registration.
- src/game-registry.js: adapter dispatch; require external context only for adapters that use it.
- src/latest-major-release.js: generic unavailable response helper.
- src/games/wheel-of-fortune-releases.js: reuse generic unavailable response shape.
- contracts/capability-manifests.v1.json: SG capability, version and generic catalogue label.
- contracts/latest-major-release-request.v1.schema.json: supported source semantics.
- contracts/latest-major-release-response.v1.schema.json: shared response and SG classification schema.
- test/stumble-guys-major-release.test.js: new fixture and public integration coverage.
- test/latest-major-release.test.js: unsupported-capability fixture now uses STFC.
- test/project-reader.test.js: SG expected adapter version updated to v33.
- README.md: calls, classification and source guidance.
- docs/capabilities.md: capability reference.
- docs/public-api-migration.md: generic consumer guidance.
- docs/release-context-contract.md: SG classification and cohort integration.
- docs/stumble-guys-major-release-validation.md: this validation record.

## Limitations

The major selector reads current source state and accepts no historical asOf.
It requires configured Jira access, released state and a valid Jira release date.
It does not infer a live date from the screenshot or from patch dates, and does
not supply separate platform rollout dates. Other unregistered game capabilities
remain explicitly unavailable. Consumers retain ownership of KPI calculations.
