# STFC Reader adapter

Adapter capability version: `stfc.v1`.

Use the generic Reader API with `game: "stfc"`. Consumers do not supply Jira
project keys, field names, or JQL.

```js
const live = await requestIssues({ game: "stfc", context: "LIVE" });
const dev = await requestIssues({ game: "stfc", context: "DEV" });
const capabilities = getGameCapabilityManifest({ game: "stfc" });
```

The configured source is Jira project `ST`. Eligible issues are Bugs outside
the `Web` component. No label exclusion and no MSF-specific archived-status
exclusion are applied.

`environment` is `LIVE` for `LIVE_ONLY` and `MIXED`; `DEV` for `DEV_ONLY`; and
`UNKNOWN` for `UNCLASSIFIED`. The separate mutually exclusive display category
is at `classification.displayCategory`:

| Display category | Meaning |
| --- | --- |
| `LIVE_ONLY` | Every supplied Affects Version is released, or none is assigned. |
| `DEV_ONLY` | Every supplied Affects Version is unreleased. |
| `MIXED` | Both released and unreleased Affects Versions are present. |
| `UNCLASSIFIED` | Affects Version is populated but Jira did not supply a release state. |

Current Jira version state is the authority. Historical release-state,
lockdown dates, release cohorts, lifecycle facts, cycle-time facts, player
facing, and Game Area/feature classification are unsupported until their
business rules and evidence sources are validated. A dated release calendar is
required before historical environment reporting can be enabled.
