# Project Q Data Access and KPI Handoff

Last reviewed against the Project Q implementation on 2026-10-05.

## Purpose

This document transfers the reusable Project Q knowledge needed to start a different product that consumes game-quality data.

It focuses on:

- accessing Jira, Confluence, and release metadata for the game projects currently supported by Project Q;
- the project-specific rules used to classify DEV and LIVE bugs;
- project-specific priorities, reopen workflows, release sources, and feature mappings;
- how each KPI is measured;
- how panel scores are combined into an overall health-card rating;
- how the same integration architecture can be extended to TAPD and ClickUp.

It intentionally does not cover the existing Project Q UI, performance tuning, security design, or hosting.

## Current Source Coverage

Project Q currently contains working definitions for these game scopes:

| Game | Internal scope | Jira project | Additional source |
| --- | --- | --- | --- |
| ScrabbleGO | `SCR` | `SCR` | Confluence release calendar |
| Scrabble 2.0 | `SCR2` | `SCR` | Confluence release calendar |
| Stumble Guys | `SPACE` | `SPACE` | Jira versions |
| Dice with Buddies | `DICEPROJ` | `DICEPROJ` | Asana release calendar and Confluence feature glossary |
| Wheel of Fortune | `WOF` | `WOF` | Confluence builds table |

`SCR2` is an internal Project Q scope key. Queries still target Jira project `SCR`; the scope key prevents ScrabbleGO and Scrabble 2.0 snapshots and release calendars from being mixed.

Access is permission-bound. API credentials can only retrieve projects, pages, and workspaces that the corresponding account is already allowed to view.

## Credentials and API Access

Do not transfer credential values into source control or a handoff document. Use environment variables or the new project's secret-management mechanism.

### Jira

Current settings:

```dotenv
JIRA_BASE_URL=https://scopely.atlassian.net
JIRA_AUTH_MODE=basic
JIRA_EMAIL=
JIRA_TOKEN=
JIRA_REQUEST_TIMEOUT_MS=45000
```

Project Q supports:

- Basic authentication: `Authorization: Basic base64(email:token)`.
- Bearer authentication: `Authorization: Bearer <token>` when `JIRA_AUTH_MODE` is not `basic`.

The implementation uses Jira Cloud REST API v3:

| Purpose | Endpoint |
| --- | --- |
| Count a JQL result | `POST /rest/api/3/search/approximate-count` |
| Retrieve issues with selected fields | `POST /rest/api/3/search/jql` |
| Retrieve status history | `GET /rest/api/3/issue/{issueKey}/changelog` |
| Retrieve project versions | `GET /rest/api/3/project/{projectKey}/versions` |

Issue retrieval follows Jira's `nextPageToken` until all pages have been collected.

### Confluence

Current settings:

```dotenv
CONFLUENCE_BASE_URL=https://scopely.atlassian.net/
CONFLUENCE_EMAIL=
CONFLUENCE_TOKEN=
CONFLUENCE_REQUEST_TIMEOUT_MS=45000
```

If the Confluence email or token is omitted, Project Q falls back to `JIRA_EMAIL` and `JIRA_TOKEN`. This is valid when the same Atlassian account has access to both products.

Pages are read through Confluence Cloud API v2:

```text
GET {site}/wiki/api/v2/pages/{pageId}?body-format=storage
```

Project Q parses the returned storage-format HTML. This means table headings and column labels are part of the data contract and parser failures should be explicit rather than silently producing empty data.

### Asana

Dice release information currently uses:

```dotenv
ASANA_TOKEN=
ASANA_BASE_URL=https://app.asana.com/api/1.0
ASANA_DICE_RELEASES_PROJECT_ID=1209554880845130
ASANA_REQUEST_TIMEOUT_MS=45000
```

Authentication uses `Authorization: Bearer <token>`. Collection requests follow Asana's `next_page.uri` pagination.

## Game-Specific Data Contracts

### Stumble Guys

**Jira project:** `SPACE`

Base bug scope:

```jql
project = SPACE
AND issuetype = Bug
AND resolution = Unresolved
AND status != Archived
AND (component != "Toolbox" OR component IS EMPTY)
```

Custom environment field:

```text
"Environment(multi-select)[Select List (multiple choices)]"
```

LIVE classification:

```jql
affectedVersion IN releasedVersions(SPACE)
AND (
  "Environment(multi-select)[Select List (multiple choices)]"
    IN choiceOption("LIVE", "STAGE", "BETA", "TEST")
  OR "Environment(multi-select)[Select List (multiple choices)]" IS EMPTY
)
```

DEV classification:

```jql
(
  affectedVersion NOT IN releasedVersions(SPACE)
  OR affectedVersion IS EMPTY
  OR "Environment(multi-select)[Select List (multiple choices)]"
    NOT IN choiceOption("LIVE", "STAGE", "BETA", "TEST")
)
```

The daily classification is accepted only when `LIVE count + DEV count = total in-scope count`. A failed reconciliation makes the result unavailable rather than publishing inconsistent counts.

Priority mapping:

| Jira value | Normalized bucket |
| --- | --- |
| `P0` | P0 |
| `P1` | P1 |
| `P2` | P2 |
| `P3` | P3 |

The critical/high-priority group is P0 + P1. P0 is the highest-priority bucket.

Fix Quality workflow:

- completed statuses: `Ready for QA`, `Done`, `Closed`;
- reopened statuses: `In Progress`, `In PR Review`, `Blocked`, `Need More Info`.

Release handling:

- Jira project versions are the release source.
- LIVE leakage uses released versions and their Jira release dates.
- Player-facing bugs are identified through labels `cs`, `cs-cm`, `cs-sm`, and `cscm`.

Known Jira-data caveat: classification depends on the Jira `released` flag being maintained correctly. A shipped version still marked unreleased will be treated as DEV.

### Dice with Buddies

**Jira project:** `DICEPROJ`

Base open-bug scope:

```jql
project = "DICEPROJ"
AND issuetype = "Bug"
AND resolution = Unresolved
AND status != Archived
```

Latest-release selection:

1. Read Dice release blocks from the Asana Releases project.
2. Match the Asana release name to a Jira project version.
3. Select the newest release whose release date is on or before the effective date.
4. If Asana cannot produce a matching release, fall back to the latest Jira version marked released.

LIVE classification, where `<LATEST>` is the selected release:

```jql
((fixVersion > "<LATEST>" OR fixVersion IS EMPTY)
 AND (affectedVersion <= "<LATEST>" OR affectedVersion IS EMPTY))
```

DEV is the complement of LIVE within the base scope:

```jql
((fixVersion <= "<LATEST>" AND fixVersion IS NOT EMPTY)
 OR (affectedVersion > "<LATEST>" AND affectedVersion IS NOT EMPTY))
```

Project Q additionally verifies the result in application code using Jira's version ordering. LIVE takes precedence and DEV is everything in scope that is not LIVE.

Priority mapping:

| Jira value | Normalized bucket |
| --- | --- |
| `Blocker` | P0 |
| `Critical` | P1 |
| `Major` | P2 |
| `Minor` | P3 |
| `Trivial` | Trivial |

The critical/high-priority group is Blocker + Critical. Blocker is the highest-priority bucket. Trivial belongs to the non-critical group.

Fix Quality workflow:

- completed statuses: `Done`, `Closed`, `Resolved`, `N/A`, `Cancelled`, `DEPRECATED (JIRA 2.0)`, `Closed Invalid`;
- reopened statuses: `Open`, `In Progress`, `Reopened`.

Release source:

- Asana project: `Releases`;
- project ID: `1209554880845130`;
- known project URL: `https://app.asana.com/1/9225460311614/project/1209554880845130/list/1209554836428323`.

Release parsing rules:

- release blocks are tasks whose names begin with `RELEASE`;
- the numeric version is extracted from the release task name;
- release date is the latest `due_on` from a `Client Rollout` or `Full Rollout` subtask;
- lockdown date is the `Create Build` due/start date, falling back to the start date of `Condensed Sweep Production`.

Feature mapping for LIVE Hotspot Concentration:

- Confluence page: [QA Labels Glossary](https://scopely.atlassian.net/wiki/spaces/DiceFranchise/pages/484180997/QA+Labels+Glossary);
- page ID: `484180997`;
- read the first table after the `By Feature` heading;
- use its `Feature` and `Labels` columns;
- each accepted Jira label maps to one feature;
- when an issue has multiple matching labels, the first glossary match wins;
- issues without a recognized glossary label are grouped as `Unmapped`;
- the feature name is the business-facing dimension, while the Jira label remains an internal lookup value.

### ScrabbleGO

**Jira project:** `SCR`

Product scope:

```jql
project = SCR
AND (
  "Scrabble Version[Dropdown]" = "Scrabble 1.0"
  OR "Scrabble Version[Dropdown]" = "Scrabble 1.x"
)
AND issuetype = Bug
```

Open issues add:

```jql
AND statusCategory != Done
```

Release source:

- Confluence page: [Releases Info](https://scopely.atlassian.net/wiki/spaces/YJ/pages/101555866/Releases+Info);
- page ID: `101555866`;
- use the table after the `Done` heading;
- select rows where `Scrabble Version` is `ScrabbleGo`;
- read the numeric value from `Version Number` and convert it to Jira name `Release <version>`;
- `Code Freeze` is the lockdown date;
- `Estimated Release` or `Final Release Date` is the release date;
- the newest valid release row is used for current classification.

LIVE classification:

```jql
affectedVersion <= "Release <LATEST>"
```

DEV classification:

```jql
(affectedVersion > "Release <LATEST>" OR affectedVersion IS EMPTY)
```

Priority mapping:

| Jira value | Normalized bucket |
| --- | --- |
| `P0 / Critical` | P0 |
| `Blocker` | Blocker, ordered between P0 and P1 |
| `P1 / Important` | P1 |
| `P2 / Normal` | P2 |
| `P3 / Minor` | P3 |

For shared high-priority calculations, the critical group is P0 + Blocker + P1. The highest individual priority is P0.

Fix Quality workflow:

- completed status: `Closed`;
- reopened status: `Open`.

### Scrabble 2.0

**Jira project:** `SCR`  
**Internal scope:** `SCR2`

Scrabble 2.0 deliberately shares most ScrabbleGO behavior. The differences are the product discriminator and the release-table product value.

Product scope:

```jql
project = SCR
AND "Scrabble Version[Dropdown]" = "Scrabble 2.0"
AND issuetype = Bug
```

Release source:

- use the same [Releases Info](https://scopely.atlassian.net/wiki/spaces/YJ/pages/101555866/Releases+Info) page;
- select rows where `Scrabble Version` is `Scrabble (2.0)`;
- apply the same version naming, Code Freeze, release date, DEV/LIVE, priority, and Fix Quality rules used by ScrabbleGO.

Keep ScrabbleGO and Scrabble 2.0 caches, snapshots, and latest-release state separate even though they share Jira project `SCR`.

### Wheel of Fortune

**Jira project:** `WOF`

Base open-bug scope:

```jql
project = "WOF"
AND issuetype = Bug
AND statusCategory != Done
```

Release source:

- Confluence page: [Wheel of Fortune Builds](https://scopely.atlassian.net/wiki/spaces/WFD/pages/669255125/Wheel+of+Fortune+Builds);
- page ID: `669255125`;
- identify the table containing `Branch`, `Live Date`, and `Status`;
- read iOS and Android status/date columns;
- a build is production when at least one platform has status `LIVE` and a Live Date;
- the latest production version is the numerically highest production version;
- when both platforms are LIVE, the earliest platform Live Date is used as the production date;
- the selected version must also exist in the WOF Jira version list.

Project Q builds explicit version sets from Jira numeric version names:

- LIVE versions: versions numerically less than or equal to the latest production version;
- DEV versions: versions numerically greater than the latest production version;
- DEV explicitly excludes all LIVE versions;
- issues with an empty `affectedVersion` are currently outside both classifications.

Equivalent shape:

```jql
-- LIVE
affectedVersion IN (<all numeric versions <= latest production>)

-- DEV
affectedVersion IN (<all numeric versions > latest production>)
AND affectedVersion NOT IN (<all LIVE versions>)
```

Priority mapping:

| Jira value | Normalized bucket |
| --- | --- |
| `Blocker` | P0 |
| `Critical` | P1 |
| `Major` or `Medium` | P2 |
| `Minor` | P3 |
| `Trivial` | Trivial |

The critical/high-priority group is Blocker + Critical. Blocker is the highest-priority bucket.

Fix Quality workflow:

- completed status: `Closed`;
- reopened status: `Verify`.

WOF LIVE leakage is supported using the Confluence Live Date. DEV leakage is unavailable because the source does not provide a release-lockdown date.

## Release Leakage Model

Leakage is release-specific and uses `affectedVersion` to associate a Jira bug with a release.

### Denominator

The denominator is the number of release defects created on or before the relevant anchor date:

- DEV leakage: bugs for the release created on or before the lockdown date;
- LIVE leakage: bugs for the release created on or before the release date.

At least 20 denominator defects are required. When the default/latest release has fewer than 20, the health card searches backward for the latest release with a sufficient sample. A specifically selected dashboard release can still show its own insufficient-sample state.

### Leakage candidates

- DEV leakage bugs are created strictly after lockdown and through the release date. Bugs created on the lockdown date remain in the denominator and are not leaks.
- DICE and Scrabble LIVE leakage bugs are created strictly after release date through the observation date.
- SPACE and WOF LIVE leakage bugs are created on or after release date through the observation date.
- SPACE additionally requires LIVE environment, excludes `Bug found during = Pre-Live (Live Ops)`, excludes Toolbox, and excludes the `backtracking` label.
- DICE additionally excludes Toolbox and the `backtracking` label.
- Scrabble uses its product scope.
- WOF uses its WOF bug scope.

### Leakage severity inputs

| Panel | Weight | Score 0 | Score 1 | Score 2 | Score 3 |
| --- | ---: | --- | --- | --- | --- |
| Leakage Rate | 55% | `<3%` | `3% to <6%` | `6% to 10%` | `>10%` |
| Leaks found more than 7 days after anchor | 25% | `<15%` | `15% to <30%` | `30% to <50%` | `>=50%` |
| Leaked highest-priority bugs | 20% | 0 | 1 | 2 | 3 or more |

For the highest-priority leakage count, the normalized P0 bucket is used: P0 for SPACE/Scrabble, Blocker for DICE/WOF.

## KPI Measurement and Thresholds

Every available panel receives severity `0`, `1`, `2`, or `3`. Lower is healthier.

Unless noted otherwise, the thresholds and weights below are shared across supported projects after applying each project's priority normalization and DEV/LIVE issue classification.

### Open Defect Load

| Panel | Weight | Scope | Score 0 | Score 1 | Score 2 | Score 3 |
| --- | ---: | --- | --- | --- | --- | --- |
| Total Open Bugs | 55% | DEV | `<300` | `300-399` | `400-500` | `>500` |
| Total Open Bugs | 55% | LIVE | `<500` | `500-649` | `650-800` | `>800` |
| Resolved / Created, last 30 days | 25% | Both | `>=1.05` | `0.90-<1.05` | `0.75-<0.90` | `<0.75` |
| Critical share or highest-priority count | 20% | DEV | `<5%` and 0 highest | `5-<10%` or 1 | `10-<15%` or 2 | `>=15%` or 3+ |
| Critical share or highest-priority count | 20% | LIVE | `<=10%` and 0 highest | `11-20%` or 1 | `21-30%` or 2 | `>30%` or 3+ |

The created/resolved panel requires at least 20 created bugs in the 30-day window. The priority-share panel requires at least 20 open bugs.

Red safeguard: Total Open Bugs is score 3 and Created vs Resolved is score 2 or 3.

### Critical Aging

Critical means the project's normalized critical group.

| Panel | Weight | Scope | Score 0 | Score 1 | Score 2 | Score 3 |
| --- | ---: | --- | --- | --- | --- | --- |
| Oldest critical exposure | 55% | DEV | none older than 60d | any older than 60d | any older than 120d | any older than 365d |
| Aged critical count, using 60d baseline | 45% | DEV | `0-5` | `6-15` | `16-30` | `>30` |
| Oldest critical exposure | 55% | LIVE | none older than 30d | any older than 30d | any older than 90d | any older than 730d |
| Aged critical count, using 30d baseline | 45% | LIVE | `0-15` | `16-40` | `41-70` | `>70` |

Red safeguard: at least one critical bug exceeds the score-3 age boundary.

### Overall Aging

| Panel | Weight | Scope | Score 0 | Score 1 | Score 2 | Score 3 |
| --- | ---: | --- | --- | --- | --- | --- |
| Share of open bugs older than 60d | 70% | DEV | `<60%` | `60-<75%` | `75-<90%` | `>=90%` |
| Share of all open bugs that are critical and older than 7d | 30% | DEV | `<10%` | `10-<20%` | `20-<30%` | `>=30%` |
| Share of open bugs older than 45d | 70% | LIVE | `<70%` | `70-<85%` | `85-<95%` | `>=95%` |
| Share of all open bugs that are critical and older than 3d | 30% | LIVE | `<5%` | `5-<10%` | `10-<20%` | `>=20%` |

Red safeguard: the critical-aging share panel is score 3.

### Resolution Speed

Cycle time is `resolutiondate - created`, expressed in days, for valid resolved bugs. Overall and per-priority values are arithmetic averages.

For the priority panel:

1. average the available critical-bucket averages into one critical-cycle value;
2. separately read the normalized P2 value;
3. score both values;
4. use the worse of those two severities.

| Panel | Weight | Scope | Score 0 | Score 1 | Score 2 | Score 3 |
| --- | ---: | --- | --- | --- | --- | --- |
| Overall average cycle time | 30% | DEV | `<=15d` | `>15-30d` | `>30-90d` | `>90d` |
| Overall average cycle time | 30% | LIVE | `<=15d` | `>15-30d` | `>30-60d` | `>60d` |
| Critical average cycle time | part of 70% | Both | `<=10d` | `>10-20d` | `>20-40d` | `>40d` |
| P2 average cycle time | part of 70% | DEV | `<=30d` | `>30-60d` | `>60-120d` | `>120d` |
| P2 average cycle time | part of 70% | LIVE | `<=30d` | `>30-60d` | `>60-240d` | `>240d` |

Red safeguard: the 70% priority panel is score 3.

Current implementation detail: DICE, Scrabble, and WOF health contexts calculate this from resolved issues in the latest 30-day scoring window. SPACE uses the latest useful stored daily resolution-speed snapshot.

### Fix Quality

Fix Quality is currently a DEV health card.

- Closure count: transitions into a project-specific completed status during the day.
- Reopen count: direct transitions from a completed status into a project-specific reopened status during the day.
- Time to reopen: elapsed time from the most recent transition into completed status to the qualifying reopen transition.
- Health-card values aggregate a rolling 30-day window.

| Panel | Weight | Score 0 | Score 1 | Score 2 | Score 3 |
| --- | ---: | --- | --- | --- | --- |
| Reopened / closures | 75% | `<5%` | `5-<10%` | `10-<15%` | `>=15%` |
| Average time to reopen | 25% | `>=21d` | `14-<21d` | `7-<14d` | `<7d` |

The rate panel requires at least 20 closures in the last 30 days. The time panel requires at least one qualifying reopened issue with changelog data.

Red safeguard: the reopen-rate panel is score 3.

### Resolution Outcome Health

Resolution Outcome Health is currently a DEV health card and uses resolved bugs from the latest 30-day delta.

Resolution normalization:

| Bucket | Jira resolution names |
| --- | --- |
| Done | `Fixed`, `Done`, `Verified Fixed`, `Closed`, `Claimed Fixed`, `Implemented` |
| Won't Fix | `Won't Fix`, `Wont Fix`, `Won't Do`, `Wont Do`, `Declined` |
| By Design | `Not a Bug`, `By Design`, `No Change Required` |
| Duplicate | `Duplicate` |
| Other | anything else |

The non-positive group is Won't Fix + By Design + Other. Duplicate is kept separate and is not included in that non-positive numerator.

| Panel | Weight | Score 0 | Score 1 | Score 2 | Score 3 |
| --- | ---: | --- | --- | --- | --- |
| Done ratio | 70% | `>=75%` | `65-<75%` | `50-<65%` | `<50%` |
| Non-positive outcome share | 30% | `<15%` | `15-<25%` | `25-<35%` | `>=35%` |

At least 20 resolved bugs are required. Red safeguard: either panel is score 3.

### Bug Risk

Bug Risk is currently a LIVE health card.

| Panel | Weight | Score 0 | Score 1 | Score 2 | Score 3 |
| --- | ---: | --- | --- | --- | --- |
| Critical/high-priority share | 60% | `<=10%` | `>10-20%` | `>20-30%` | `>30%` |
| Highest-priority bug count | 40% | 0 | 1 | 2 | 3 or more |

At least 20 open LIVE bugs are required. Red safeguard: either panel is score 3.

### Hotspot Concentration

Hotspot Concentration is currently a LIVE health card.

- SPACE groups by the first Jira component.
- DICE groups by feature using the Confluence label glossary.
- Scrabble and WOF are currently marked Data not available.

Component/feature risk score:

```text
risk score = P0*16 + P1*8 + P2*3 + P3*1 + Trivial*0.5
```

| Panel | Weight | Score 0 | Score 1 | Score 2 | Score 3 |
| --- | ---: | --- | --- | --- | --- |
| Share of bugs in top three dimensions by count | 55% | `<25%` | `25-<35%` | `35-<50%` | `>=50%` |
| Share of total risk score in top-risk dimension | 30% | `<25%` | `25-<35%` | `35-<50%` | `>=50%` |
| Highest-priority count in top-risk dimension | 15% | 0 | 1 | 2 | 3 or more |

Red safeguard: any panel is score 3.

### Player-Facing Defect Concentration

This LIVE health card is currently implemented only for SPACE. DICE, Scrabble, and WOF are marked Data not available.

| Panel | Weight | Score 0 | Score 1 | Score 2 | Score 3 |
| --- | ---: | --- | --- | --- | --- |
| Player-facing share of all open LIVE bugs | 65% | `<20%` | `20-<30%` | `30-<40%` | `>=40%` |
| Critical player-facing bugs older than 3d, as share of player-facing bugs | 35% | `0%` | `>0-<5%` | `5-<10%` | `>=10%` |

At least 20 total open LIVE bugs are required for the card. The aging panel separately requires at least 20 player-facing bugs. Red safeguard: either available panel is score 3.

## Overall Health-Card Rating

The overall score is a weighted average of the available panel severities:

```text
weighted score = sum(panel severity * panel weight) / sum(available panel weights)
```

Unavailable panels are excluded from both the numerator and available-weight denominator. A card is rated only when at least 60% of its configured total weight is available.

Color selection is evaluated in this order:

| Rating | Rule |
| --- | --- |
| Red | weighted score `>=2.00`, or the KPI-specific red safeguard is true |
| Orange | weighted score `>=1.25`, or any available panel has severity 3 |
| Yellow | weighted score `>=0.50`, or any available panel has severity 2 or 3 |
| Green | none of the conditions above |

Consequences worth preserving:

- A severe minority panel can worsen the color even when the weighted average is low.
- Missing panels cause the score to be renormalized across available weights.
- A card with less than 60% measurable weight is not colored.
- `Insufficient sample` means the structured data exists but does not meet a documented minimum.
- `Data not available` means a required structured input or supported mapping is absent.

Most sample-based KPI panels use a minimum of 20 observations. This is a product rule intended to reduce volatile percentages; it is not a universal statistical guarantee and should remain configurable in the new product.

## Current KPI Availability by Project

| KPI | SPACE | DICEPROJ | ScrabbleGO | Scrabble 2.0 | WOF |
| --- | --- | --- | --- | --- | --- |
| DEV Open Defect Load | Available | Available | Available | Available | Available |
| DEV Critical Aging | Available | Available | Available | Available | Available |
| DEV Overall Aging | Available | Available | Available | Available | Available |
| DEV Resolution Speed | Available | Available | Available | Available | Available |
| DEV Fix Quality | Available | Available | Available | Available | Available |
| DEV Leakage Risk | Data not available | Available | Available | Available | Data not available |
| DEV Resolution Outcome Health | Available | Available | Available | Available | Available |
| LIVE Open Defect Load | Available | Available | Available | Available | Available |
| LIVE Critical Aging | Available | Available | Available | Available | Available |
| LIVE Overall Aging | Available | Available | Available | Available | Available |
| LIVE Resolution Speed | Available | Available | Available | Available | Available |
| LIVE Bug Risk | Available | Available | Available | Available | Available |
| LIVE Leakage / Escape Risk | Available | Available | Available | Available | Available |
| LIVE Hotspot Concentration | Available | Available | Data not available | Data not available | Data not available |
| LIVE Player-Facing Defect Concentration | Available | Data not available | Data not available | Data not available | Data not available |

Availability still depends on credentials, source permissions, valid release metadata, and minimum samples.

## Recommended Architecture for the New Project

The current Project Q implementation is a single Node.js server with source-specific functions and project-specific branches. The reusable design should be carried forward, but the new product should make the project rules declarative.

### 1. Source adapters

Create one adapter per external platform:

```text
JiraAdapter
ConfluenceAdapter
AsanaAdapter
TapdAdapter
ClickUpAdapter
```

Each adapter should own authentication, pagination, error normalization, and raw API requests. It should not contain game-specific KPI rules.

### 2. Project definitions

Represent each game as configuration implementing a common contract:

```text
ProjectDefinition
  id
  displayName
  issueSource
  sourceProjectId
  baseBugScope
  classifyEnvironment(issue, releaseContext)
  priorityMapping
  criticalPriorityBuckets
  completedStatuses
  reopenedStatuses
  releaseProvider
  hotspotDimensionProvider
  playerFacingRule
  supportedKpis
```

ScrabbleGO and Scrabble 2.0 should be separate definitions sharing the same Jira adapter and common Scrabble behavior.

### 3. Release providers

Normalize Jira, Confluence, and Asana output to one shape:

```text
Release
  projectScope
  name
  version
  releaseDate
  lockdownDate|null
  externalId
  source
```

The KPI layer should consume normalized releases without knowing whether the source was Jira, Confluence, Asana, TAPD, or ClickUp.

### 4. Normalized issue model

Convert source records into a shared issue model before calculating KPIs:

```text
Issue
  id
  key
  createdAt
  resolvedAt|null
  status
  resolution|null
  priorityBucket|null
  affectedVersions[]
  fixVersions[]
  labels[]
  components[]
  environment|null
  productScope|null
```

Preserve the raw record or source URL for diagnostics.

### 5. Environment classifier

Make DEV/LIVE classification a project strategy. It should return exactly one of:

```text
LIVE | DEV | OUT_OF_SCOPE | UNCLASSIFIED
```

Where a project expects full coverage, run a reconciliation check before publishing results.

### 6. KPI definitions

Move weights, thresholds, sample rules, and safeguards out of procedural code and into validated configuration. A KPI definition should contain:

```text
KpiDefinition
  panels[]
    metric
    weight
    thresholds[0..3]
    minimumSample
  minimumAvailableWeightRatio
  safeguards[]
```

Keep metric calculation code separate from rating configuration. This allows a game to reuse the same metric but adopt a different threshold set later.

### 7. Snapshot boundary

Project Q stores daily normalized snapshots as local JSON for trend reconstruction. The new project should retain the concept of immutable dated snapshots even if it chooses a different storage technology. Store definition-version metadata with each snapshot so a historical point can be traced back to the classification and scoring rules that created it.

## Extending the Model to TAPD

Project Q does not currently contain a TAPD connector or TAPD credentials, but TAPD can be integrated through its official Open API.

Supported authentication paths include:

- company API account and password using HTTP Basic authentication;
- an open application using OAuth and a Bearer access token.

TAPD's company API credentials are managed by the company administrator. Requests use `https://api.tapd.cn`, and most project-level resources require a `workspace_id`. Bugs, stories, releases, status changes, and webhooks can be mapped into the normalized adapter contracts above.

Before implementing a TAPD game definition, collect:

- TAPD workspace ID;
- approved authentication method and credentials;
- bug type and in-scope filters;
- status/workflow mapping;
- priority values;
- DEV/LIVE discriminator;
- release version, release date, and lockdown-date fields or endpoints;
- labels/components/custom fields needed by KPIs;
- timestamp semantics and timezone.

Official references:

- [TAPD API authentication](https://open.tapd.cn/document/api-doc/API%E6%96%87%E6%A1%A3/API%E9%85%8D%E7%BD%AE%E6%8C%87%E5%BC%95.html)
- [TAPD OAuth API access](https://open.tapd.cn/document/api-doc/%E5%BF%AB%E9%80%9F%E5%85%A5%E9%97%A8/%E5%BC%80%E5%8F%91%E5%BA%94%E7%94%A8/%E4%BD%BF%E7%94%A8API.html)

## Extending the Model to ClickUp

Project Q does not currently contain a ClickUp connector or ClickUp credentials, but ClickUp can be integrated through its public API.

Authentication options:

- personal API token for an individual/local integration;
- OAuth authorization-code flow for a shared application used by multiple users.

Tokens are sent in the `Authorization` request header. ClickUp tasks can be retrieved by Workspace/List/View and include statuses, priorities, dates, tags, and custom fields. Pagination and plan-specific rate limits must be handled by the ClickUp adapter.

Before implementing a ClickUp game definition, collect:

- Workspace, Space, Folder, List, or View IDs that define scope;
- authentication approach;
- task type used for bugs;
- status/workflow mapping;
- priority mapping;
- DEV/LIVE discriminator;
- release and lockdown representation;
- relevant custom-field IDs and option IDs;
- whether subtasks and tasks in multiple lists are included.

Official references:

- [ClickUp API authentication](https://developer.clickup.com/docs/authentication)
- [ClickUp Get Tasks endpoint](https://developer.clickup.com/reference/gettasks)

## Implementation Warnings to Carry Forward

- Do not compare version names as plain strings. Use Jira ordering or numeric version comparison as required by the project.
- Do not assume two products in one Jira project share release state; ScrabbleGO and Scrabble 2.0 prove they may need separate internal scopes.
- Do not assume an empty version has the same meaning for every project. SPACE, DICE, Scrabble, and WOF intentionally handle empties differently.
- Do not assume common priority names. Normalize source priorities before any KPI calculation.
- Do not infer reopened issues from current status alone. Use changelog transitions and project-specific completed/reopened status sets.
- Treat Confluence and Asana table/task names as explicit data contracts and surface parser failures.
- Keep Data not available distinct from Insufficient sample.
- Store the query/scoring definition version with historical snapshots; changing classification rules otherwise makes trends misleading.
- Current health-card threshold logic lives primarily in `server.mjs`, not in `public/data/kpi_thresholds.csv`. The new project should consolidate it into one validated configuration source.

## Source Locations in Project Q

The implementation summarized here is primarily located in:

- `server.mjs`: source adapters, project classification, release parsing, KPI metrics, scoring, and snapshots;
- `public/data/game_projects.csv`: game display names, IDs, and Jira project keys;
- `data/*_release_calendar.json`: cached normalized release calendars;
- `data/dice_feature_glossary.json`: cached DICE feature-to-label mapping;
- `data/*_snapshots.json`: historical normalized KPI snapshots;
- `.env.local`: local credential/configuration values; never transfer or commit this file.
