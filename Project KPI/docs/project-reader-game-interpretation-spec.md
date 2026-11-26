# Project Reader: Project Q game interpretation specification

Reviewed against current code on 2026-11-05. This is the migration contract for moving game-specific source interpretation from Project Q into Project Reader. Reader owns source scope, translation, evidence, classification, release cohorts, and bounded requests. Project Q keeps KPI arithmetic, thresholds, ratings, dashboards, and the complete legacy implementation during cutover.

## Adapter registrations

| Proposed Reader id | Q scope / Jira | Required non-Jira source | Isolation requirement |
| --- | --- | --- | --- |
| `stumble-guys` | `SPACE` / `SPACE` | approved lockdown records | Exists today |
| `dice-with-buddies` | `DICEPROJ` / `DICEPROJ` | Asana Releases; Confluence QA Labels Glossary | Separate release context |
| `scrabble-go` | `SCR` / `SCR` | Confluence Releases Data database `1994620992` | Product-scoped state |
| `scrabble-2` | `SCR2` / `SCR` | Same Confluence database | Must not share `SCR` cache/catalogue with GO |
| `wheel-of-fortune` | `WOF` / `WOF` | Confluence Wheel of Fortune Builds | Separate numeric version sets |

Every adapter should expose the existing game-agnostic Reader surface: `requestIssues`, `requestIssueHistory`, `requestIssueFacts`, `requestCycleTimeFacts`, `requestLifecycleFacts`, `requestReleases`, `requestReleaseIssueSubset`, `getGameRequestDefinition`, and `getGameCapabilities`. `requestGameAreas` is available only where a validated mapping exists.

Common raw Jira fields are `project`, `issuetype`, `status` (including statusCategory), `resolution`, `created`, `updated`, `resolutiondate`, `priority`, `versions` (Affects Version), `fixVersions`, `components`, and `labels`. Lifecycle also requires complete paginated changelogs; all release-aware adapters need the Jira version catalogue.

## Capability map for game teams

**Legend:** **Full** = the current rules and source evidence support the reading; **Partial** = it works only for a context, requires supplied evidence, or lacks historically reliable interpretation; **Not supported** = no validated rule/source exists and Reader should return unavailable rather than infer it.

| Able to identify / read | Stumble Guys | ScrabbleGO | Scrabble 2.0 | Dice with Buddies | Wheel of Fortune |
| --- | --- | --- | --- | --- | --- |
| Issue belongs to a release version | **Full** — selected Affects Version membership | **Full** — Affects Version, product-scoped | **Full** — Affects Version, product-scoped | **Full** — Affects Version, cross-checked with Jira versions | **Full** — Affects Version, numeric Jira versions |
| Current DEV/LIVE issue context | **Full** — any released Affects Version makes the issue LIVE; DEV requires every supplied version to be unreleased | **Full** — latest product release; blank Affects Version is DEV | **Full** — same policy, separate product release | **Full** — Affects + Fix Version relative to selected latest release | **Full** — explicit production-version sets; blank Affects Version is excluded |
| Historical DEV/LIVE issue context | **Full** — only with supplied exact/last-known version-state observations | **Partial** — legacy applies current latest release to history | **Partial** — same limitation | **Partial** — date-effective release selection, but no historic Jira-version-state record | **Partial** — current production build/version set is applied |
| Release lockdown / code-freeze date | **Partial** — needs approved externally supplied lockdown metadata | **Full** — Confluence Code Freeze | **Full** — Confluence Code Freeze | **Full** — Asana Create Build, then Condensed Sweep fallback | **Not supported** — build source has no validated lockdown |
| Release / live date | **Full** — Jira version release date | **Full** — Confluence Estimated/Final Release | **Full** — same page, 2.0 rows | **Full** — latest Client/Full Rollout due date | **Full** — earliest LIVE platform Live Date |
| Critical vs non-critical issues | **Full** — P0/P1 vs P2/P3/Sub0 | **Full** — P0, Blocker, P1 critical | **Full** — same | **Full** — Blocker/Critical critical | **Full** — Blocker/Critical critical; Major/Medium=P2 |
| Reopened defects / time to reopen | **Full** — Closed → any non-Closed; changelog-backed | **Full** — Closed → Open | **Full** — Closed → Open | **Full** — configured completion → Open/In Progress/Reopened | **Full** — Closed → Verify |
| Resolution outcome | **Partial** — current Reader has a deliberately narrower alias map than legacy Q | **Full** — legacy shared outcome aliases | **Full** — legacy shared outcome aliases | **Full** — legacy shared outcome aliases | **Full** — legacy shared outcome aliases |
| Cycle time | **Full** — created to final resolutiondate | **Full** — same measurement | **Full** — same measurement | **Full** — same measurement | **Full** — same measurement |
| Game area / component or feature | **Full** — primary Component → Reader Game Area | **Not supported** | **Not supported** | **Full** — Confluence label glossary → Feature | **Not supported** |
| Player-facing issues | **Full** — eligible LIVE label `cs`, `cs-cm`, `cs-sm`, or `cscm` | **Not supported** | **Not supported** | **Not supported** | **Not supported** |
| Localization issues | **Not supported** — no validated field/rule | **Not supported** — no validated field/rule | **Not supported** — no validated field/rule | **Not supported** — no validated field/rule | **Not supported** — no validated field/rule |
| Release cohorts for leakage analysis | **Full** — pre/post/dev/RT Reader subsets; DEV/RT require lockdown | **Full** — DEV and LIVE boundaries | **Full** — same | **Full** — DEV and LIVE boundaries | **Partial** — LIVE only; no lockdown means no DEV cohort |

The current source evidence does not establish a localization taxonomy for any game. This is intentionally shown as **Not supported**, not as a negative finding about the number of localization defects.

## The complete comparison matrix

| Rule | Stumble Guys / SPACE | Dice / DICEPROJ | ScrabbleGO / SCR | Scrabble 2.0 / SCR2 on SCR | WOF / WOF |
| --- | --- | --- | --- | --- | --- |
| Current open base scope | Bug; unresolved; not Archived; no Toolbox | Bug; unresolved; not Archived | Bug in product scope; `statusCategory != Done` | Same | Bug; `statusCategory != Done` |
| DEV/LIVE authority | Affects Version `released` state | Asana/Jira-selected latest version + Jira version order + Affects/Fix Version | Latest valid Confluence release | Same, own product/latest release | Confluence production build + Jira numeric versions |
| Missing Affects Version | `UNKNOWN`, exclude from both | May be LIVE; evaluate full Dice predicate | DEV | DEV | Exclude from both |
| Critical priorities | P0, P1 | Blocker, Critical | P0, Blocker, P1 | Same | Blocker, Critical |
| Completion / qualifying reopen | Reader: Closed → any non-Closed | listed completed → Open/In Progress/Reopened | Closed → Open | Same | Closed → Verify |
| Hotspot dimension | primary Jira component → opaque Reader Game Area | Confluence label → Feature | unsupported | unsupported | unsupported |
| Player-facing | eligible LIVE + `cs`/`cs-cm`/`cs-sm`/`cscm` | unsupported | unsupported | unsupported | unsupported |

Reader must explicitly return `UNKNOWN`, `UNAVAILABLE`, or a documented exclusion reason. An unsupported mapping or missing external metadata must never become a zero count.

## SPACE: current Reader baseline

### Eligibility and environment

Eligible is `SPACE` + `Bug` + non-Archived + no `Toolbox` component. Missing Project, issue type, or status evidence is unknown.

| Affects Versions evidence | Reader environment |
| --- | --- |
| At least one supplied version is released (including a released/unreleased mix) | LIVE |
| All versions supplied and unreleased | DEV |
| Empty, or no supplied version has a usable release state | UNKNOWN |

This is intentionally different from legacy Q. Legacy LIVE required a released affected version plus Environment (`LIVE`, `STAGE`, `BETA`, `TEST`, or blank); legacy DEV was a broad complement. Current Reader treats any released Affects Version as decisive for LIVE, while retaining `UNKNOWN` only when no usable release-state evidence exists. `Bug found during` and Environment are evidence only.

SPACE-specific fields are `customfield_16528` (Bug found during), `customfield_10657` / `cf[10657]` (legacy Environment), versions, fixVersions, components, and labels. Historical state is source-injected and version-ID keyed with `released`, `archived`, `release_date`, `snapshot_date`, and `snapshot_timestamp_utc`. Exact history must use only that day; `last-known` is opt-in and must preserve provenance.

### Priority, classifications, and workflow

- P0/P1 → `CRITICAL`; P2/P3/Sub0 → `NON_CRITICAL`; all other/missing values → `UNKNOWN`.
- First component becomes a Reader-issued Game Area ID; none is `Unassigned`. Do not expose Jira component semantics to Q.
- Eligible LIVE issues with a normalized matching label (`cs`, `cs-cm`, `cs-sm`, `cscm`) are `PLAYER_FACING`. Missing labels are `UNKNOWN`.
- Current Reader Fix Quality: any transition **to Closed** is completed; **Closed → any non-Closed** is reopened; duration is from the latest preceding Closed transition.
- Current Reader outcome mapping is exact: Done, Won't Fix/typographic variant, By Design, Duplicate; other supplied resolutions are `OTHER`.

### Release subsets

Jira versions supply current release state/date; approved lockdowns are a separate supplied source. Reader owns selected Affects-Version membership and excludes ineligible, Toolbox, `backtracking`, missing-label, and missing-membership records.

| Cohort | Reader boundary |
| --- | --- |
| `PRE_RELEASE_DEFECTS` | `created < releaseDate` |
| `POST_RELEASE_DEFECTS` | `releaseDate <= created <= asOf` |
| `DEV_DEFECTS` | `created < lockdownDate` |
| `RT_DEFECTS` | `lockdownDate <= created < releaseDate` |

DEV/RT are unavailable without an approved lockdown. Pre/post continue without it.

## Dice with Buddies

**Base scope:** `project = DICEPROJ`, Bug, unresolved, non-Archived.

**Release context:** parse Asana project `1209554880845130` (configurable). A task beginning `RELEASE` supplies a numeric version. Its release date is the latest `due_on` among `Client Rollout`/`Full Rollout`; lockdown is the latest Create Build due/start date, falling back to Condensed Sweep Production start. Select the newest dated-on-or-before-effective-date Asana release that matches a Jira version. Fall back to Jira's newest `released: true` version. Return provenance (`asana-jira-match` or `jira-release-fallback`); no selected version is unavailable.

**DEV/LIVE:** for selected version `L`:

```text
LIVE = (no Fix Version OR any Fix Version after L)
       AND (no Affects Version OR any Affects Version at/before L)
DEV  = eligible base-scope complement of LIVE
```

The legacy JQL uses `fixVersion > L` / `affectedVersion <= L`, but Q verifies in application code with Jira version IDs and catalogue ordering. Reader must do that post-filter too, especially for multi-version issues.

**Priority/workflow:** Blocker=P0 critical; Critical=P1 critical; Major=P2; Minor=P3; Trivial=non-critical. Completed statuses: Done, Closed, Resolved, N/A, Cancelled, DEPRECATED (JIRA 2.0), Closed Invalid. Qualifying reopened destinations: Open, In Progress, Reopened.

**Feature/release subsets:** Confluence `484180997`, first table after **By Feature**, maps `Labels` to `Feature`; first glossary match wins and no match is `Unmapped`. Player-facing is unsupported. Release membership uses Affects Version; exclude Toolbox/backtracking. DEV candidates are strictly after lockdown through release; LIVE candidates are strictly after release through as-of. Denominators are created on/before the corresponding anchor.

## ScrabbleGO and Scrabble 2.0

They share Jira project `SCR` and policy mechanics, but are two adapters and must have distinct caches, snapshot namespaces, latest-release values, and catalogues.

| Rule | ScrabbleGO | Scrabble 2.0 |
| --- | --- | --- |
| Jira product filter | `Scrabble Version[Dropdown] = Scrabble 1.0 OR Scrabble 1.x` | `Scrabble Version[Dropdown] = Scrabble 2.0` |
| Confluence product row | `ScrabbleGo` | `Scrabble (2.0)` |
| Scope | Bug; product filter; current open `statusCategory != Done` | Same |

Parse Confluence Releases Data database `1994620992`. Match `Version Number` to the Jira Release link (or Jira `Release <number>` fallback); use `CF Actual` for lockdown when available, otherwise `CF Estimated`; use `Android Rollout Start` as the LIVE date. `Release Start Estimated` is planning evidence only and never makes a version LIVE. For a date-effective context, select the latest product release whose Android rollout began on or before that date; LIVE is `affectedVersion <= L`; DEV is `affectedVersion > L OR affectedVersion IS EMPTY`.

Priority: `P0 / Critical`, `Blocker`, and `P1 / Important` are critical (Blocker is its own bucket); `P2 / Normal` and `P3 / Minor` are non-critical. Workflow is Closed → Open. Product scope is mandatory for every cohort; unlike Dice, legacy policy does not exclude Toolbox/backtracking. Hotspot and player-facing are unsupported.

Legacy snapshots classify with the current latest Confluence release rather than a dated historical observation. Preserve this as an explicit `CURRENT_RELEASE_CONTEXT` limitation; do not promise historic DEV/LIVE accuracy until dated release evidence is available.

## Wheel of Fortune

**Scope:** `project = WOF AND issuetype = Bug`; current open is `statusCategory != Done`.

**Release context:** parse Confluence page `669255125`, the table containing Branch, Live Date, and Status. For numeric versions, a build is production if iOS or Android has Status=`LIVE` and a Live Date. Choose the numerically highest production build; its production date is the earliest Live Date among LIVE platforms. It must exist in the Jira WOF version catalogue.

Create numeric Jira version sets: LIVE is every version `<=` selected production version; DEV is every version `>` production version and not LIVE. Empty Affects Version is neither context. This is a deliberate third missing-version policy—not SPACE `UNKNOWN`, Dice possibly LIVE, or Scrabble DEV.

Priorities: Blocker=P0 critical; Critical=P1 critical; Major and Medium=P2; Minor=P3; Trivial=non-critical. Workflow is Closed → Verify. WOF live release subsets begin on the Confluence Live Date; DEV release leakage is unavailable because no validated lockdown date exists. Hotspot/player-facing are unsupported.

## Cross-game migration traps

1. **Do not reuse a generic “unreleased means DEV” rule.** Missing Affects Version differs for every game.
2. **Do not reuse a generic “reopened” status.** Use the source/destination transition table for that game, then match each reopen to its latest preceding completion.
3. **Do not infer criticality from priority spelling.** Scrabble Blocker is critical; WOF Major and Medium share P2.
4. **Do not key state by Jira project only.** `SCR` contains two independent product games.
5. **Do not apply a global release source.** SPACE=Jira, Dice=Asana+Jira, Scrabble=Confluence, WOF=Confluence+Jira.
6. **Do not silently broaden scope.** SPACE/Dice explicitly exclude Archived; legacy Scrabble/WOF current-open scope does not. Preserve parity first, then validate desired normalization.
7. **Do not calculate release leakage in Reader.** Reader returns selected-release factual cohorts, boundaries, source provenance, and exclusions; Q calculates numerator/denominator/rates.

### Resolution outcomes are shared legacy policy, except where SPACE Reader differs

Legacy Q uses the same outcome aliases for every current game: `Fixed`, `Done`, `Verified Fixed`, `Closed`, `Claimed Fixed`, and `Implemented` → `DONE`; `Won't Fix`, `Wont Fix`, `Won't Do`, `Wont Do`, and `Declined` → `WONT_FIX`; `Not a Bug`, `By Design`, and `No Change Required` → `BY_DESIGN`; `Duplicate` → `DUPLICATE`; other supplied resolutions → `OTHER`. Missing Resolution on a resolved workflow state is not a safe DONE inference. Keep this as an adapter data table so SPACE can retain its presently narrower Reader mapping until the explicit decision below is made.

### Historical-context limitation by game

| Game | Current legacy historical behaviour | Reader migration requirement |
| --- | --- | --- |
| SPACE | Legacy history uses Q snapshot logic; Reader can use supplied exact/last-known version observations | Preserve observation timestamp and mode |
| Dice | Selects release context for the requested effective date | Retain effective-date selection and source provenance |
| ScrabbleGO / Scrabble 2.0 | Applies the current parsed latest release | Mark as current-release-context, not historically verified |
| WOF | Applies the current production build/version set | Mark as current-build-context, not historically verified |

## Known SPACE cutover deltas requiring a decision

These should remain documented, not hidden by an attempted parity shim:

| Area | Legacy Q | Current Reader | Required decision |
| --- | --- | --- | --- |
| DEV/LIVE | Environment-plus-version JQL; can include ambiguous cases | any released Affects Version is LIVE; DEV requires all supplied versions unreleased | Reader policy is already authoritative |
| Completion | Ready for QA, Done, Closed | Closed only | Confirm intended Fix Quality semantics |
| Reopen destinations | In Progress, In PR Review, Blocked, Need More Info | any non-Closed after Closed | Confirm intended Fix Quality semantics |
| Resolution aliases | Fixed/Verified Fixed/Closed/etc. can be DONE | exact narrow mapping; otherwise OTHER | Confirm outcome parity policy |

## Recommended implementation and validation order

1. Build the reusable Reader adapter framework with evidence, strict availability, timezone provenance, priority/outcome tables, lifecycle transition translation, and bounded Jira/changelog paging.
2. Implement ScrabbleGO and Scrabble 2.0 together with separate configurations/state.
3. Implement WOF and test Builds-table parser drift/failure behaviour.
4. Implement Dice and test Asana parsing, Jira-version-order post-filter, and glossary mapping.
5. Keep current SPACE Reader as the reference public contract; resolve the three SPACE semantic decisions above before claiming KPI parity.
6. For every game/context, run legacy and Reader with the same source date; reconcile **issue keys**, criticality, lifecycle events, release cohort membership, and exclusion reasons—not only totals.

## Primary evidence

- Current Q implementation: `/Users/xavi.figueras/Projects/Project Q/server.mjs` (rules near lines 99–282; release parsers 3815–4470; classifiers 4538–4745; lifecycle JQL 5172–5275; leakage 5323–5410).
- Existing Q handoff: `/Users/xavi.figueras/Projects/Project Q/docs/project-q-data-access-and-kpi-handoff.md`.
- Current SPACE Reader contract: `/Users/xavi.figueras/Projects/Project Reader/docs/capabilities.md`, `/Users/xavi.figueras/Projects/Project Reader/src/config/stumble-guys.js`, and `/Users/xavi.figueras/Projects/Project Reader/src/games/stumble-guys*.js`.
- SPACE migration validation: `/Users/xavi.figueras/Projects/Project Q/docs/project-reader-stumble-guys-validation.md`.
