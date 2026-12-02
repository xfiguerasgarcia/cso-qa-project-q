import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createJiraSource, captureHistoricalVersionStateSnapshot, getCapabilityManifestCatalog, getConfiguredSourceStatus, getGameCapabilities, getGameCapabilityManifest, getGameCapabilityVersion, getGameRequestDefinition, getHistoricalVersionStateCoverage, getSupportedGames, importHistoricalVersionStateRecords, isNormalizedIssue, requestAverageCycleTime, requestCycleTimeFacts, requestGameAreas, requestInterpretedIssues, requestInterpretedIssuesFromSource, requestIssueFacts, requestIssueHistory, requestIssues, requestLatestRelease, requestLifecycleFacts, requestPriorityDimensions, requestReleaseDeadlineFacts, requestReleaseIssueSubset, requestReleaseIssues, requestReleaseTimeline, requestReleases, resolveReportingWindow, selectIssuesForContext, summarizeAverageCycleTime, translateIssue, translateIssueLifecycleEvents, translateIssueResolutionOutcome } from "../src/index.js";
import { getGameAdapter } from "../src/game-registry.js";
import { validateCapabilityManifest } from "../src/capability-manifests.js";
import { registerConfiguredSourceProfile, setConfiguredSourceResolverForTesting, unregisterConfiguredSourceProfileForTesting } from "../src/sources/configured-source.js";

// Exercise the generic public surface while preserving the existing fixtures'
// concise naming. Project-specific function exports are intentionally absent.
const translateStumbleGuysIssue = (issue, options) => translateIssue({ game: "stumble-guys", issue, options });
const translateResolutionOutcome = (issue) => translateIssueResolutionOutcome({ game: "stumble-guys", issue });
const translateLifecycleEvents = (issue, window) => translateIssueLifecycleEvents({ game: "stumble-guys", issue, ...window });
const getStumbleGuysRequestDefinition = (request) => getGameRequestDefinition({ game: "stumble-guys", ...request });
const requestStumbleGuysIssues = (request, source) => requestIssues({ game: "stumble-guys", ...request }, source);
const requestStumbleGuysReleases = (request) => requestReleases({ game: "stumble-guys", ...request });
const requestStumbleGuysReleaseIssues = (request) => requestReleaseIssues({ game: "stumble-guys", ...request });

const raw = (key, versions, priority = "P1", extraFields = {}) => ({ key, self: `https://scopely.atlassian.net/browse/${key}`, fields: { status: { name: "In Progress", statusCategory: { name: "In Progress" } }, priority: priority ? { name: priority } : null, created: "2026-01-01T00:00:00.000+0000", updated: "2026-01-02T00:00:00.000+0000", versions, ...extraFields } });
const released = { id: "40649", name: "0.103", released: true };
const unreleased = { id: "43695", name: "0.105", released: false };
const legacyLive = { customfield_10657: { value: "LIVE" } };

test("SPACE translation satisfies v1 and preserves Jira traceability", () => {
  const output = translateStumbleGuysIssue(raw("SPACE-101", [released]));
  assert.equal(isNormalizedIssue(output), true);
  assert.equal(output.source.issueKey, "SPACE-101");
  assert.equal(output.environment, "LIVE");
  assert.equal(output.priority.original, "P1");
  assert.equal(output.priority.criticality, "CRITICAL");
  assert.deepEqual(output.translation.evidence.at(-1), { sourceField: "Priority", observedValue: "P1", interpretation: "CRITICAL" });
});

test("the public API is game-agnostic and routes Stumble Guys through its registered adapter", async () => {
  assert.equal(getGameCapabilityVersion("stumble-guys"), "stumble-guys-space.v35");
  assert.deepEqual(getSupportedGames(), ["stfc", "stumble-guys", "dice-with-buddies", "scrabble-go", "scrabble-2", "wheel-of-fortune", "tripeaks"]);
  assert.ok(getGameCapabilities("stumble-guys").includes("release-catalog"));
  assert.throws(() => translateIssue({ game: "unknown-game", issue: {} }), /Unsupported game/);
  const source = createJiraSource({ searchPage: async () => ({ issues: [raw("SPACE-GENERIC", [released], "P1", { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [] })], isLast: true }) });
  const response = await requestIssues({ game: "stumble-guys", context: "LIVE" }, source);
  assert.deepEqual(response.issues.map((issue) => issue.source.issueKey), ["SPACE-GENERIC"]);
});

test("STFC applies approved eligibility, criticality, and four-way current release-state display categories", () => {
  const base = { project: { key: "ST" }, issuetype: { name: "Bug" }, components: [], priority: { name: "P0 / Critical" }, status: { name: "Open" }, created: "2026-11-10T00:00:00.000Z", updated: "2026-11-10T00:00:00.000Z" };
  const translate = (key, versions, extra = {}) => translateIssue({ game: "stfc", issue: { key, fields: { ...base, versions, ...extra } } });
  const live = translate("ST-1", [{ id: "1", name: "M96", released: true }]);
  const empty = translate("ST-2", []);
  const dev = translate("ST-3", [{ id: "2", name: "M97", released: false }], { priority: { name: "P3 / Minor" } });
  const mixed = translate("ST-4", [{ id: "1", name: "M96", released: true }, { id: "2", name: "M97", released: false }]);
  const unknown = translate("ST-5", [{ id: "x", name: "Missing" }]);
  const web = translate("ST-6", [], { components: [{ name: "Web" }] });
  assert.equal(live.environment, "LIVE");
  assert.equal(live.classification.displayCategory, "LIVE_ONLY");
  assert.equal(empty.environment, "LIVE");
  assert.equal(empty.classification.displayCategory, "LIVE_ONLY");
  assert.equal(dev.environment, "DEV");
  assert.equal(dev.classification.displayCategory, "DEV_ONLY");
  assert.equal(dev.priority.criticality, "NON_CRITICAL");
  assert.equal(mixed.environment, "LIVE");
  assert.equal(mixed.classification.displayCategory, "MIXED");
  assert.equal(unknown.environment, "UNKNOWN");
  assert.equal(unknown.classification.displayCategory, "UNCLASSIFIED");
  assert.equal(web.eligibility.value, "INELIGIBLE");
});

test("STFC owns the approved current-state Jira transport JQL", () => {
  const live = getGameRequestDefinition({ game: "stfc", context: "LIVE" });
  const dev = getGameRequestDefinition({ game: "stfc", context: "DEV" });
  assert.match(live.jql, /affectedVersion IN releasedVersions\(ST\)/);
  assert.match(live.jql, /affectedVersion IS EMPTY/);
  assert.match(dev.jql, /affectedVersion IN unreleasedVersions\(ST\)/);
  assert.match(dev.jql, /affectedVersion NOT IN releasedVersions\(ST\)/);
  assert.match(dev.jql, /component NOT IN \("Web"\)/);
});

test("STFC exposes a current Jira release catalog but rejects historical state without a dated calendar", () => {
  const current = requestReleases({ game: "stfc", context: "LIVE", sourceVersions: [{ id: "96", name: "M96", released: true, archived: false, releaseDate: "2026-11-01" }] });
  assert.equal(current.releases.length, 1);
  const historical = requestReleases({ game: "stfc", context: "LIVE", asOf: "2026-10-01", sourceVersions: [] });
  assert.equal(historical.availability, "UNAVAILABLE");
});

test("every registered adapter has a conformance-checked, machine-readable capability manifest", () => {
  const catalog = getCapabilityManifestCatalog();
  assert.equal(catalog.schemaVersion, "1.0");
  assert.deepEqual(Object.keys(catalog.statusDefinitions).sort(), ["AVAILABLE", "PARTIAL", "UNSUPPORTED"]);
  for (const game of getSupportedGames()) {
    const manifest = getGameCapabilityManifest({ game });
    const validation = validateCapabilityManifest(game, getGameAdapter(game));
    assert.equal(validation.valid, true, `${game}: ${validation.violations.join("; ")}`);
    assert.equal(manifest.owner, "Xavier Figueras");
    assert.equal(manifest.adapterCapabilityVersion, getGameCapabilityVersion(game));
    assert.ok(Object.values(manifest.capabilities).every((capability) => capability.evidenceRequirement));
    assert.ok(Object.values(manifest.capabilities).filter((capability) => capability.status !== "UNSUPPORTED").every((capability) => capability.testEvidence));
    assert.ok(Object.values(manifest.capabilities).filter((capability) => capability.status === "PARTIAL").every((capability) => capability.requiresReview && capability.limitation));
  }
  const wof = getGameCapabilityManifest({ game: "wheel-of-fortune" });
  assert.equal(wof.capabilities["release-cohorts"].status, "PARTIAL");
  assert.equal(wof.capabilities["game-areas"].status, "UNSUPPORTED");
});

test("generic public APIs resolve a configured source when no injected source is supplied", async () => {
  const issue = raw("SPACE-CONFIGURED", [released], "P1", { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], labels: [], created: "2026-01-01T00:00:00.000Z", resolutiondate: "2026-01-01T12:00:00.000Z", status: { name: "Closed", statusCategory: { name: "Done" } } });
  const configured = createJiraSource({
    searchPage: async () => ({ issues: [issue], isLast: true }),
    fetchVersions: async () => [{ ...released, archived: false, releaseDate: "2026-01-01" }],
    fetchLockdownDates: async () => [],
    fetchHistoricalVersionStates: async () => [],
    fetchGameAreas: async () => [{ id: "12", name: "Gameplay", status: "ACTIVE" }],
    fetchIssueChangelog: async () => ({ histories: [], isLast: true }),
  });
  setConfiguredSourceResolverForTesting(async ({ game }) => { assert.equal(game, "stumble-guys"); return configured; });
  try {
    const request = { game: "stumble-guys", context: "LIVE", from: "2026-01-01", to: "2026-01-01", granularity: "day" };
    assert.equal((await requestIssues({ game: "stumble-guys", context: "LIVE", includeResolved: true })).issues.length, 1);
    assert.equal((await requestIssueFacts({ ...request, metrics: ["created", "resolved"] })).availability, "AVAILABLE");
    assert.equal((await requestLifecycleFacts({ ...request, metrics: ["completed"] })).availability, "AVAILABLE");
    assert.equal((await requestCycleTimeFacts(request)).availability, "AVAILABLE");
    assert.equal((await requestGameAreas({ game: "stumble-guys" })).gameAreas.length, 1);
    assert.equal((await requestReleases({ game: "stumble-guys", context: "LIVE" })).releases.length, 1);
    assert.equal((await requestReleaseIssueSubset({ game: "stumble-guys", releaseId: released.id, cohort: "PRE_RELEASE_DEFECTS" })).availability, "AVAILABLE");
  } finally {
    setConfiguredSourceResolverForTesting();
  }
});

test("latest release is selected from Reader-owned configured release catalog", async () => {
  const source = createJiraSource({ searchPage: async () => ({ issues: [], isLast: true }), fetchVersions: async () => [
    { id: "1", name: "0.100", released: true, archived: false, releaseDate: "2026-01-01" },
    { id: "2", name: "0.101", released: true, archived: false, releaseDate: "2026-02-01" },
    { id: "3", name: "0.102", released: false, archived: false, releaseDate: "2026-03-01" },
  ], fetchLockdownDates: async () => [], fetchHistoricalVersionStates: async () => [] });
  setConfiguredSourceResolverForTesting(async () => source);
  try {
    const result = await requestLatestRelease({ game: "stumble-guys" });
    assert.equal(result.availability, "AVAILABLE");
    assert.equal(result.release.id, "2");
    assert.equal(result.release.releaseDate, "2026-02-01");
  } finally { setConfiguredSourceResolverForTesting(); }
});

test("Reader-owned Stumble Guys historical ledger imports, captures, and reports exact-date coverage", async () => {
  const directory = await mkdtemp(join(tmpdir(), "project-reader-history-"));
  const storePath = join(directory, "space.ndjson");
  try {
    const imported = await importHistoricalVersionStateRecords({ game: "stumble-guys", storePath, records: [
      { snapshot_timestamp_utc: "2026-01-01T01:00:00.000Z", snapshot_date: "2026-01-01", project_key: "SPACE", version_id: "40649", version_name: "0.103", released: true, archived: false, release_date: "2025-12-20", query_definition_version: "legacy-snapshot.v1" },
      { snapshot_timestamp_utc: "2026-01-01T01:00:00.000Z", snapshot_date: "2026-01-01", project_key: "SPACE", version_id: "bad", released: "true" },
    ] });
    assert.equal(imported.importedRecordCount, 1);
    assert.equal(imported.storedRecordCount, 1);
    const source = createJiraSource({ searchPage: async () => ({ issues: [], isLast: true }), fetchVersions: async () => [
      { id: "40649", name: "0.103", released: true, archived: false, releaseDate: "2025-12-20", description: "Production" },
      { id: "43695", name: "0.105", released: false, archived: false, releaseDate: null },
    ] });
    const snapshot = await captureHistoricalVersionStateSnapshot({ game: "stumble-guys", snapshotDate: "2026-01-03", capturedAt: "2026-01-03T01:00:00.000Z", storePath }, source);
    assert.equal(snapshot.availability, "AVAILABLE");
    assert.equal(snapshot.versionCount, 2);
    const coverage = await getHistoricalVersionStateCoverage({ game: "stumble-guys", from: "2026-01-01", to: "2026-01-03", storePath });
    assert.equal(coverage.availability, "PARTIALLY_AVAILABLE");
    assert.deepEqual(coverage.missingSnapshotDates, ["2026-01-02"]);
    assert.equal(coverage.recordsBySnapshotDate["2026-01-03"], 2);
    assert.match(coverage.evidence.exactMode, /exactly/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("release timeline returns dated releases with LIVE, RELEASED, and NOT_RELEASED status", async () => {
  const source = createJiraSource({ searchPage: async () => ({ issues: [], isLast: true }), fetchVersions: async () => [
    { id: "1", name: "0.100", released: true, archived: false, releaseDate: "2026-01-01" },
    { id: "2", name: "0.101", released: true, archived: false, releaseDate: "2026-02-01T09:00:00.000+0100" },
    { id: "3", name: "0.102", released: false, archived: false, releaseDate: "2026-03-01" },
    { id: "4", name: "Archived", released: true, archived: true, releaseDate: "2026-02-15" },
  ] });
  const result = await requestReleaseTimeline({ game: "stumble-guys", from: "2026-01-01", to: "2026-03-31", asOf: "2026-02-15" }, source);
  assert.equal(result.availability, "AVAILABLE");
  assert.deepEqual(result.releases.map((release) => [release.id, release.status]), [["1", "RELEASED"], ["2", "LIVE"], ["3", "NOT_RELEASED"]]);
});

test("release timelines use each adapter's authoritative release provider rather than Jira version dates", async () => {
  const diceSource = createJiraSource({ searchPage: async () => ({ issues: [], isLast: true }), fetchVersions: async () => [
    { id: "d1", name: "1.0", released: true, archived: false, releaseDate: "2026-01-02" },
    { id: "d2", name: "1.1", released: true, archived: false, releaseDate: "2026-01-03" },
  ], fetchReleaseContext: async () => ({ releases: [
    { name: "1.0", releaseDate: "2026-02-01", lockdownDate: "2026-01-25" },
    { name: "1.1", releaseDate: "2026-03-01", lockdownDate: "2026-02-22" },
  ], provenance: { asanaProjectId: "1209554880845130" } }) });
  const dice = await requestReleaseTimeline({ game: "dice-with-buddies", from: "2026-02-01", to: "2026-03-31", asOf: "2026-02-15" }, diceSource);
  assert.deepEqual(dice.releases.map((release) => [release.id, release.releaseDate, release.status]), [["d1", "2026-02-01", "LIVE"], ["d2", "2026-03-01", "NOT_RELEASED"]]);
  assert.equal(dice.releases[0].evidence[0].sourceField, "Asana Releases rollout date");

  const scrabbleSource = createJiraSource({ searchPage: async () => ({ issues: [], isLast: true }), fetchVersions: async () => [
    { id: "s1", name: "Release 1.0", archived: false, releaseDate: "2026-01-01" },
    { id: "s2", name: "Release 1.1", archived: false, releaseDate: "2026-01-02" },
  ], fetchReleaseContext: async () => ({ releases: [
    { product: "ScrabbleGo", version: "1.0", name: "Release 1.0", releaseDate: "2026-02-10", lockdownDate: "2026-02-03" },
    { product: "ScrabbleGo", version: "1.1", name: "Release 1.1", releaseDate: "2026-03-10", lockdownDate: "2026-03-03" },
    { product: "Scrabble (2.0)", version: "2.0", name: "Release 2.0", releaseDate: "2026-02-12" },
  ], provenance: { confluencePageId: "101555866" } }) });
  const scrabble = await requestReleaseTimeline({ game: "scrabble-go", from: "2026-02-01", to: "2026-03-31", asOf: "2026-02-20" }, scrabbleSource);
  assert.deepEqual(scrabble.releases.map((release) => [release.id, release.releaseDate, release.status]), [["s1", "2026-02-10", "LIVE"], ["s2", "2026-03-10", "NOT_RELEASED"]]);
  assert.equal(scrabble.releases[0].evidence[0].sourceField, "Confluence Releases Data Android Rollout Start");

  const wofSource = createJiraSource({ searchPage: async () => ({ issues: [], isLast: true }), fetchVersions: async () => [
    { id: "w1", name: "4.13.0", archived: false, releaseDate: "2026-01-01" },
    { id: "w2", name: "4.14.0", archived: false, releaseDate: "2026-01-02" },
  ], fetchReleaseContext: async () => ({ releases: [
    { name: "4.13.0", releaseDate: "2026-02-05" }, { name: "4.14.0", releaseDate: "2026-03-05" },
  ], latestProduction: { name: "4.14.0", releaseDate: "2026-03-05" }, provenance: { confluencePageId: "669255125" } }) });
  const wof = await requestReleaseTimeline({ game: "wheel-of-fortune", from: "2026-02-01", to: "2026-03-31", asOf: "2026-02-20" }, wofSource);
  assert.deepEqual(wof.releases.map((release) => [release.id, release.releaseDate, release.status]), [["w1", "2026-02-05", "LIVE"], ["w2", "2026-03-05", "NOT_RELEASED"]]);
  assert.equal(wof.releases[0].evidence[0].sourceField, "Confluence Builds live date");
});

test("Dice adapter owns Asana/Jira release context, version-order classification, and workflow rules", async () => {
  const versions = [
    { id: "d1", name: "1.0", released: true, releaseDate: "2026-01-01" },
    { id: "d2", name: "1.1", released: true, releaseDate: "2026-02-01" },
    { id: "d3", name: "1.2", released: false, releaseDate: null },
  ];
  const dice = (key, fixVersions, affectedVersions, labels = ["combat"], status = "Open") => ({ key, fields: { project: { key: "DICEPROJ" }, issuetype: { name: "Bug" }, status: { name: status, statusCategory: { name: status === "Closed" ? "Done" : "To Do" } }, components: [], labels, priority: { name: "Blocker" }, versions: affectedVersions, fixVersions, created: "2026-02-01T10:00:00.000Z", updated: "2026-02-01T10:00:00.000Z" } });
  const source = createJiraSource({
    searchPage: async (request) => { assert.match(request.jql, /project = DICEPROJ/); return { issues: [
      dice("DICE-LIVE", [{ id: "d3", name: "1.2" }], [{ id: "d1", name: "1.0" }]),
      dice("DICE-DEV", [{ id: "d1", name: "1.0" }], [{ id: "d3", name: "1.2" }]),
      dice("DICE-EMPTY", [], []),
    ], isLast: true }; },
    fetchVersions: async () => versions,
    fetchReleaseContext: async () => ({ releases: [{ name: "1.0", releaseDate: "2026-01-01", asanaOrder: 0 }, { name: "1.1", releaseDate: "2026-02-01", lockdownDate: "2026-01-25", asanaOrder: 1 }, { name: "1.2", releaseDate: null, asanaOrder: 2 }], featureGlossary: [{ label: "combat", feature: "Combat" }], provenance: { asanaProjectId: "1209554880845130", confluencePageId: "484180997" } }),
    fetchIssueChangelog: async () => ({ histories: [], isLast: true }),
  });
  const live = await requestIssues({ game: "dice-with-buddies", context: "LIVE", includeResolved: true, asOf: "2026-02-05" }, source);
  assert.equal(live.availability, undefined);
  assert.deepEqual(live.issues.map((issue) => issue.source.issueKey).sort(), ["DICE-EMPTY", "DICE-LIVE"]);
  assert.equal(live.issues[0].priority.criticality, "CRITICAL");
  assert.equal(live.issues[0].classifications.feature.normalized, "Combat");
  const dev = await requestIssues({ game: "dice-with-buddies", context: "DEV", includeResolved: true, asOf: "2026-02-05" }, source);
  assert.deepEqual(dev.issues.map((issue) => issue.source.issueKey), ["DICE-DEV"]);
  const releases = await requestReleases({ game: "dice-with-buddies", context: "LIVE", asOf: "2026-02-05" }, source);
  assert.equal(releases.releases[0].name, "1.1");
  assert.equal(releases.releases[0].source.projectKey, "DICEPROJ");
  const lifecycle = translateIssueLifecycleEvents({ game: "dice-with-buddies", issue: { changelog: { histories: [{ created: "2026-02-02T00:00:00.000Z", items: [{ field: "status", fromString: "Open", toString: "Closed" }] }, { created: "2026-02-03T00:00:00.000Z", items: [{ field: "status", fromString: "Closed", toString: "Reopened" }] }] } } });
  assert.deepEqual(lifecycle.events.map((event) => event.type), ["COMPLETED", "REOPENED"]);
});

test("Dice historical context uses Asana order and Jira Affects/Fix Version history", async () => {
  const versions = [{ id: "d1", name: "1.0" }, { id: "d2", name: "1.1" }, { id: "d3", name: "1.2" }];
  const issue = { key: "DICE-HISTORY", fields: { project: { key: "DICEPROJ" }, issuetype: { name: "Bug" }, status: { name: "Open" }, components: [], labels: ["combat"], priority: { name: "Blocker" }, versions: [versions[2]], fixVersions: [versions[1]], created: "2026-01-01T00:00:00.000Z", updated: "2026-02-01T00:00:00.000Z" } };
  const source = createJiraSource({ searchPage: async () => ({ issues: [issue], isLast: true }), fetchVersions: async () => versions, fetchReleaseContext: async () => ({ releases: [{ name: "1.0", releaseDate: "2026-01-05", asanaOrder: 0 }, { name: "1.1", releaseDate: "2026-01-10", asanaOrder: 1 }, { name: "1.2", releaseDate: null, asanaOrder: 2 }] }), fetchIssueChangelog: async () => ({ histories: [{ created: "2026-01-20T00:00:00.000Z", items: [{ field: "Affects Version/s", fromString: "1.0", toString: "1.2" }, { field: "Fix Version/s", fromString: "1.2", toString: "1.1" }] }], isLast: true }) });
  const response = await requestIssues({ game: "dice-with-buddies", context: "LIVE", includeResolved: true, asOf: "2026-01-15" }, source);
  assert.deepEqual(response.issues.map((item) => item.source.issueKey), ["DICE-HISTORY"]);
  assert.equal(response.issues[0].releaseContext.selected.versionName, "1.1");
});

test("Dice facts use Reader priority IDs, Feature Game Areas, aging cross-tabs, and explicit player-facing support", async () => {
  const versions = [{ id: "d1", name: "1.0", released: true }, { id: "d2", name: "1.1", released: true }, { id: "d3", name: "1.2", released: false }];
  const source = createJiraSource({
    searchPage: async () => ({ issues: [{ key: "DICE-FACT", fields: { project: { key: "DICEPROJ" }, issuetype: { name: "Bug" }, status: { name: "Closed", statusCategory: { name: "Done" } }, components: [], labels: ["combat"], priority: { name: "Blocker" }, versions: [versions[0]], fixVersions: [versions[2]], created: "2026-02-01T10:00:00.000Z", updated: "2026-02-02T10:00:00.000Z", resolutiondate: "2026-02-02T10:00:00.000Z", resolution: { name: "Fixed" } } }], isLast: true }),
    fetchVersions: async () => versions,
    fetchReleaseContext: async () => ({ releases: [{ name: "1.0", releaseDate: "2026-01-01", asanaOrder: 0 }, { name: "1.1", releaseDate: "2026-02-01", lockdownDate: "2026-01-25", asanaOrder: 1 }, { name: "1.2", releaseDate: null, asanaOrder: 2 }], featureGlossary: [{ label: "combat", feature: "Combat" }], fetchedAt: "2026-02-02T12:00:00.000Z" }),
  });
  const catalog = await requestGameAreas({ game: "dice-with-buddies" }, source);
  assert.equal(catalog.gameAreas[0].id, "DICE_FEATURE_COMBAT");
  const priorities = requestPriorityDimensions({ game: "dice-with-buddies" });
  assert.equal(priorities.dimensions[0].id, "BLOCKER");
  const facts = await requestIssueFacts({ game: "dice-with-buddies", context: "LIVE", from: "2026-02-02", to: "2026-02-02", granularity: "day", metrics: ["open", "resolved", "priority", "criticality", "aging", "gameArea", "playerFacing", "resolutionOutcome"], ageBuckets: [{ id: "FRESH", minDays: 0, maxDays: 30 }], gameAreaIds: ["DICE_FEATURE_COMBAT"] }, source);
  assert.equal(facts.availability, "AVAILABLE");
  assert.equal(facts.points[0].open.priorityCounts.BLOCKER, 0);
  assert.equal(facts.points[0].resolved.resolutionOutcomeCounts.DONE, 1);
  assert.equal(facts.points[0].gameArea.unassignedIssueCount, 0);
  assert.equal(facts.points[0].playerFacing.availability, "UNSUPPORTED");
});

test("Scrabble adapters isolate product scope and use their own Confluence current release", async () => {
  const versions = [{ id: "s1", name: "Release 1.0" }, { id: "s2", name: "Release 2.0" }, { id: "s3", name: "Release 2.1" }];
  const issue = (key, product, affected) => ({ key, fields: { project: { key: "SCR" }, issuetype: { name: "Bug" }, status: { name: "Open", statusCategory: { name: "To Do" } }, customfield_11095: { value: product }, versions: affected, fixVersions: [], priority: { name: "Blocker" }, labels: [], components: [], created: "2026-01-01T00:00:00.000Z", updated: "2026-01-01T00:00:00.000Z" } });
  const source = createJiraSource({ searchPage: async (request) => { assert.match(request.jql, /cf\[11095\]/); return { issues: [issue("SCR-GO-LIVE", "Scrabble 1.0", [versions[0]]), issue("SCR-GO-OTHER", "Scrabble 2.0", [versions[1]]), issue("SCR-2-DEV", "Scrabble 2.0", [versions[2]])], isLast: true }; }, fetchVersions: async () => versions, fetchReleaseContext: async () => ({ releases: [{ product: "ScrabbleGo", version: "1.0", name: "Release 1.0", releaseDate: "2026-01-20", lockdownDate: "2026-01-10" }, { product: "Scrabble (2.0)", version: "2.0", name: "Release 2.0", releaseDate: "2026-01-21", lockdownDate: "2026-01-11" }], provenance: { confluencePageId: "101555866" } }) });
  const go = await requestIssues({ game: "scrabble-go", context: "LIVE", includeResolved: true }, source);
  assert.deepEqual(go.issues.map((item) => item.source.issueKey), ["SCR-GO-LIVE"]);
  const two = await requestIssues({ game: "scrabble-2", context: "DEV", includeResolved: true }, source);
  assert.deepEqual(two.issues.map((item) => item.source.issueKey), ["SCR-2-DEV"]);
  assert.equal(two.issues[0].priority.criticality, "CRITICAL");
});

test("Wheel of Fortune adapter uses the Confluence production build and excludes empty Affects Version", async () => {
  const versions = [{ id: "w1", name: "1.0" }, { id: "w2", name: "1.1" }, { id: "w3", name: "1.2" }];
  const issue = (key, affected) => ({ key, fields: { project: { key: "WOF" }, issuetype: { name: "Bug" }, status: { name: "Open", statusCategory: { name: "To Do" } }, versions: affected, priority: { name: "Critical" }, components: [], labels: [], created: "2026-01-01T00:00:00.000Z", updated: "2026-01-01T00:00:00.000Z" } });
  const source = createJiraSource({ searchPage: async (request) => { assert.match(request.jql, /project = WOF/); return { issues: [issue("WOF-LIVE", [versions[0]]), issue("WOF-DEV", [versions[2]]), issue("WOF-EMPTY", [])], isLast: true }; }, fetchVersions: async () => versions, fetchReleaseContext: async () => ({ latestProduction: { name: "1.1", releaseDate: "2026-01-15" }, provenance: { confluencePageId: "669255125" } }) });
  const live = await requestIssues({ game: "wheel-of-fortune", context: "LIVE", includeResolved: true }, source);
  const dev = await requestIssues({ game: "wheel-of-fortune", context: "DEV", includeResolved: true }, source);
  assert.deepEqual(live.issues.map((item) => item.source.issueKey), ["WOF-LIVE"]);
  assert.deepEqual(dev.issues.map((item) => item.source.issueKey), ["WOF-DEV"]);
  assert.deepEqual(live.unclassifiedIssues.map((item) => item.source.issueKey), ["WOF-EMPTY"]);
});

test("non-SPACE adapters expose source-backed history, issue facts, lifecycle facts, and cycle-time facts", async () => {
  const versions = [{ id: "d1", name: "1.0", released: true }, { id: "d2", name: "1.1", released: true }, { id: "d3", name: "1.2", released: false }];
  const issue = { key: "DICE-FACTS", fields: { project: { key: "DICEPROJ" }, issuetype: { name: "Bug" }, status: { name: "Closed", statusCategory: { name: "Done" } }, priority: { name: "Critical" }, components: [], labels: ["combat"], versions: [versions[0]], fixVersions: [versions[2]], created: "2026-02-01T10:00:00.000Z", updated: "2026-02-02T10:00:00.000Z", resolutiondate: "2026-02-02T10:00:00.000Z" } };
  const source = createJiraSource({ searchPage: async () => ({ issues: [issue], isLast: true }), fetchVersions: async () => versions, fetchReleaseContext: async () => ({ releases: [{ name: "1.1", releaseDate: "2026-02-01", lockdownDate: "2026-01-25" }], featureGlossary: [{ label: "combat", feature: "Combat" }] }), fetchIssueChangelog: async () => ({ histories: [{ created: "2026-02-02T10:00:00.000Z", items: [{ field: "status", fromString: "Open", toString: "Closed" }] }], isLast: true }) });
  const base = { game: "dice-with-buddies", context: "LIVE", from: "2026-02-01", to: "2026-02-02", granularity: "day" };
  assert.equal((await requestIssueHistory(base, source)).availability, "AVAILABLE");
  assert.equal((await requestIssueFacts({ ...base, metrics: ["open", "created", "resolved", "priority", "criticality"] }, source)).availability, "AVAILABLE");
  assert.equal((await requestLifecycleFacts({ ...base, metrics: ["completed", "reopened"] }, source)).availability, "AVAILABLE");
  const cycleFacts = await requestCycleTimeFacts({ ...base, context: "ALL", granularity: "period" }, source);
  assert.equal(cycleFacts.availability, "AVAILABLE");
  assert.deepEqual(cycleFacts.points[0].critical, { availability: "AVAILABLE", measuredIssueCount: 1, unavailableIssueCount: 0, totalHours: 24, unavailableReasons: [] });
});

test("release deadline facts reconstruct selected-release status at release and lockdown deadlines", async () => {
  const base = { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], labels: [], status: { name: "Open", statusCategory: { name: "To Do" } } };
  const issue = (key, created, extra = {}) => raw(key, [released], "P1", { ...base, created, ...extra });
  const source = createJiraSource({
    searchPage: async (request) => {
      assert.match(request.jql, /affectedVersion = "0\.103"/);
      return { issues: [
        issue("SPACE-DEADLINE-RESOLVED", "2026-02-01T10:00:00.000Z"),
        issue("SPACE-DEADLINE-LATE", "2026-02-01T10:00:00.000Z"),
        issue("SPACE-DEADLINE-REOPENED", "2026-02-01T10:00:00.000Z"),
        issue("SPACE-DEADLINE-AFTER-LOCKDOWN", "2026-02-06T10:00:00.000Z"),
        issue("SPACE-DEADLINE-NO-HISTORY", "2026-02-01T10:00:00.000Z"),
        issue("SPACE-DEADLINE-TOOLBOX", "2026-02-01T10:00:00.000Z", { components: [{ name: "Toolbox" }] }),
        issue("SPACE-DEADLINE-BACKTRACK", "2026-02-01T10:00:00.000Z", { labels: ["backtracking"] }),
        issue("SPACE-DEADLINE-NO-LABELS", "2026-02-01T10:00:00.000Z", { labels: null }),
      ], isLast: true };
    },
    fetchVersions: async () => [{ ...released, archived: false, releaseDate: "2026-02-10" }],
    fetchLockdownDates: async () => [{ version_id: released.id, lockdown_date: "2026-02-05" }],
    fetchIssueChangelog: async ({ issueKey }) => {
      const histories = {
        "SPACE-DEADLINE-RESOLVED": [{ created: "2026-02-02T10:00:00.000Z", items: [{ field: "status", fromString: "Open", toString: "Closed" }] }],
        "SPACE-DEADLINE-LATE": [{ created: "2026-02-12T10:00:00.000Z", items: [{ field: "status", fromString: "Open", toString: "Closed" }] }],
        "SPACE-DEADLINE-REOPENED": [{ created: "2026-02-02T10:00:00.000Z", items: [{ field: "status", fromString: "Open", toString: "Closed" }] }, { created: "2026-02-15T10:00:00.000Z", items: [{ field: "status", fromString: "Closed", toString: "Open" }] }],
        "SPACE-DEADLINE-AFTER-LOCKDOWN": [{ created: "2026-02-07T10:00:00.000Z", items: [{ field: "status", fromString: "Open", toString: "Closed" }] }],
        "SPACE-DEADLINE-NO-HISTORY": [],
      };
      return { histories: histories[issueKey] ?? [], isLast: true };
    },
  });
  const releaseFacts = await requestReleaseDeadlineFacts({ game: "stumble-guys", releaseId: released.id, deadline: "RELEASE_DATE", includeIssueKeys: false }, source);
  assert.equal(releaseFacts.availability, "PARTIALLY_AVAILABLE");
  assert.equal(releaseFacts.deadline.date, "2026-02-10");
  assert.deepEqual({ total: releaseFacts.totalIssueCount, resolved: releaseFacts.resolvedByDeadlineCount, unresolved: releaseFacts.unresolvedAtDeadlineCount, unavailable: releaseFacts.unavailableIssueCount }, { total: 5, resolved: 3, unresolved: 1, unavailable: 1 });
  assert.equal(Object.hasOwn(releaseFacts, "resolvedByDeadlineIssueKeys"), false);
  const lockdownFacts = await requestReleaseDeadlineFacts({ game: "stumble-guys", releaseId: released.id, deadline: "LOCKDOWN_DATE", includeIssueKeys: true }, source);
  assert.equal(lockdownFacts.deadline.date, "2026-02-05");
  assert.deepEqual({ total: lockdownFacts.totalIssueCount, resolved: lockdownFacts.resolvedByDeadlineCount, unresolved: lockdownFacts.unresolvedAtDeadlineCount, unavailable: lockdownFacts.unavailableIssueCount }, { total: 4, resolved: 2, unresolved: 1, unavailable: 1 });
  assert.deepEqual(lockdownFacts.resolvedByDeadlineIssueKeys.sort(), ["SPACE-DEADLINE-REOPENED", "SPACE-DEADLINE-RESOLVED"]);
  assert.deepEqual(lockdownFacts.unresolvedAtDeadlineIssueKeys, ["SPACE-DEADLINE-LATE"]);
  assert.deepEqual(lockdownFacts.unavailableIssueKeys, ["SPACE-DEADLINE-NO-HISTORY"]);
});

test("Dice release deadline facts use Reader-owned Dice cohorts and completed-status history", async () => {
  const versions = [
    { id: "d1", name: "1.0", released: true },
    { id: "d2", name: "1.1", released: true },
    { id: "d3", name: "1.2", released: false },
  ];
  const diceIssue = (key, created, extra = {}) => ({
    key,
    fields: {
      project: { key: "DICEPROJ" },
      issuetype: { name: "Bug" },
      status: { name: "Open", statusCategory: { name: "To Do" } },
      priority: { name: "Critical" },
      components: [],
      labels: ["combat"],
      versions: [versions[1]],
      fixVersions: [],
      created,
      updated: created,
      ...extra,
    },
  });
  const source = createJiraSource({
    searchPage: async (request) => {
      assert.match(request.jql, /project = DICEPROJ/);
      assert.match(request.jql, /affectedVersion = "1\.1"/);
      return {
        issues: [
          diceIssue("DICE-DEADLINE-RESOLVED", "2026-02-01T10:00:00.000Z"),
          diceIssue("DICE-DEADLINE-LATE", "2026-02-01T10:00:00.000Z"),
          diceIssue("DICE-DEADLINE-REOPENED", "2026-02-01T10:00:00.000Z"),
          diceIssue("DICE-DEADLINE-NO-HISTORY", "2026-02-01T10:00:00.000Z"),
          diceIssue("DICE-DEADLINE-BACKTRACK", "2026-02-01T10:00:00.000Z", { labels: ["backtracking"] }),
        ],
        isLast: true,
      };
    },
    fetchVersions: async () => versions,
    fetchReleaseContext: async () => ({
      releases: [{ name: "1.1", releaseDate: "2026-02-10", lockdownDate: "2026-02-05" }],
    }),
    fetchIssueChangelog: async ({ issueKey }) => ({
      histories: {
        "DICE-DEADLINE-RESOLVED": [{ created: "2026-02-02T10:00:00.000Z", items: [{ field: "status", fromString: "Open", toString: "Resolved" }] }],
        "DICE-DEADLINE-LATE": [{ created: "2026-02-12T10:00:00.000Z", items: [{ field: "status", fromString: "Open", toString: "Closed" }] }],
        "DICE-DEADLINE-REOPENED": [
          { created: "2026-02-02T10:00:00.000Z", items: [{ field: "status", fromString: "Open", toString: "Closed" }] },
          { created: "2026-02-15T10:00:00.000Z", items: [{ field: "status", fromString: "Closed", toString: "Open" }] },
        ],
        "DICE-DEADLINE-NO-HISTORY": [],
      }[issueKey] ?? [],
      isLast: true,
    }),
  });

  const result = await requestReleaseDeadlineFacts({
    game: "dice-with-buddies",
    releaseId: "d2",
    deadline: "RELEASE_DATE",
    includeIssueKeys: false,
  }, source);

  assert.equal(result.availability, "PARTIALLY_AVAILABLE");
  assert.equal(result.deadline.date, "2026-02-10");
  assert.deepEqual(
    {
      total: result.totalIssueCount,
      resolved: result.resolvedByDeadlineCount,
      unresolved: result.unresolvedAtDeadlineCount,
      unavailable: result.unavailableIssueCount,
    },
    { total: 4, resolved: 2, unresolved: 1, unavailable: 1 },
  );
  assert.equal(Object.hasOwn(result, "resolvedByDeadlineIssueKeys"), false);
  assert.match(result.unavailableReasons.join(" "), /No Jira status-change history/);
});

test("Dice latest-release selection uses the same Asana rollout date as its deadline facts", async () => {
  const source = createJiraSource({
    searchPage: async () => ({ issues: [], isLast: true }),
    fetchVersions: async () => [{ id: "d2", name: "1.1", released: true, archived: false, releaseDate: "2026-02-08" }],
    fetchReleaseContext: async () => ({ releases: [{ name: "1.1", releaseDate: "2026-02-10", lockdownDate: "2026-02-05" }] }),
  });
  const latest = await requestLatestRelease({ game: "dice-with-buddies", asOf: "2026-02-11" }, source);
  assert.equal(latest.availability, "AVAILABLE");
  assert.equal(latest.release.releaseDate, "2026-02-10");
  assert.equal(latest.release.lockdownDate, "2026-02-05");
});

test("release deadline facts bound changelog concurrency, categorize transport failures, and cache aggregate reads", async () => {
  const base = { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], labels: [], status: { name: "Open", statusCategory: { name: "To Do" } }, created: "2026-02-01T10:00:00.000Z" };
  let active = 0; let maximum = 0; let calls = 0;
  const source = createJiraSource({
    searchPage: async () => ({ issues: ["OK", "EMPTY", "LIMIT", "INVALID"].map((name) => raw(`SPACE-DEADLINE-${name}`, [released], "P1", base)), isLast: true }),
    fetchVersions: async () => [{ ...released, archived: false, releaseDate: "2026-02-10" }],
    fetchLockdownDates: async () => [{ version_id: released.id, lockdown_date: "2026-02-05" }],
    fetchIssueChangelog: async ({ issueKey }) => { calls += 1; active += 1; maximum = Math.max(maximum, active); await new Promise((resolve) => setTimeout(resolve, 2)); active -= 1; if (issueKey.endsWith("LIMIT")) { const error = new Error("too many requests"); error.status = 429; throw error; } if (issueKey.endsWith("EMPTY")) return { histories: [], isLast: true }; if (issueKey.endsWith("INVALID")) return { histories: [{ created: null, items: [{ field: "status", fromString: "Open", toString: "Closed" }] }], isLast: true }; return { histories: [{ created: "2026-02-02T10:00:00.000Z", items: [{ field: "status", fromString: "Open", toString: "Closed" }] }], isLast: true }; },
  });
  const request = { game: "stumble-guys", releaseId: released.id, deadline: "RELEASE_DATE", changelogConcurrency: 2, cacheTtlMs: 60_000 };
  const result = await requestReleaseDeadlineFacts({ ...request, includeIssueKeys: true }, source);
  assert.equal(maximum <= 2, true);
  assert.equal(result.resolvedByDeadlineCount, 1);
  assert.equal(result.unavailableIssueCount, 3);
  assert.match(result.unavailableReasons.join(" "), /RATE_LIMIT_OR_RETRY_EXHAUSTED/);
  assert.match(result.unavailableReasons.join(" "), /No Jira status-change history/);
  assert.match(result.unavailableReasons.join(" "), /timestamp is invalid/);
  const before = calls;
  await requestReleaseDeadlineFacts({ ...request, includeIssueKeys: false }, source);
  const afterFirstAggregate = calls;
  const cached = await requestReleaseDeadlineFacts({ ...request, includeIssueKeys: false }, source);
  assert.equal(calls, afterFirstAggregate);
  assert.equal(cached.evidence.cache.state, "HIT");
  assert.equal(afterFirstAggregate > before, true);
});

test("configured source profiles and readiness are generic and non-sensitive", async () => {
  const status = getConfiguredSourceStatus({ game: "stumble-guys" });
  assert.equal(status.game, "stumble-guys");
  assert.equal(status.sourceType, "jira");
  assert.equal(JSON.stringify(status).includes("super-secret-value"), false);
  registerConfiguredSourceProfile({ game: "future-game", sourceType: "mock", createSource: async () => createJiraSource({ searchPage: async () => ({ issues: [], isLast: true }) }) });
  try {
    const { resolveConfiguredSource } = await import("../src/sources/configured-source.js");
    const future = await resolveConfiguredSource({ game: "future-game" });
    assert.equal(typeof future.fetchIssues, "function");
  } finally { unregisterConfiguredSourceProfileForTesting("future-game"); }
});

test("configured Stumble Guys source uses shared Jira variables and unwraps a Jira versions envelope", async () => {
  const previous = Object.fromEntries(["JIRA_BASE_URL", "JIRA_EMAIL", "JIRA_API_TOKEN"].map((name) => [name, process.env[name]]));
  const originalFetch = globalThis.fetch;
  process.env.JIRA_BASE_URL = "https://jira.example.test"; process.env.JIRA_EMAIL = "reader@example.test"; process.env.JIRA_API_TOKEN = "not-a-real-token";
  globalThis.fetch = async (url) => {
    assert.match(String(url), /\/rest\/api\/3\/project\/SPACE\/versions$/);
    return new Response(JSON.stringify({ values: [{ id: "41897", name: "0.104", released: true, archived: false, releaseDate: "2026-11-02" }], isLast: true }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const { resolveConfiguredSource, setConfiguredSourceResolverForTesting } = await import("../src/sources/configured-source.js");
    setConfiguredSourceResolverForTesting();
    const source = await resolveConfiguredSource({ game: "stumble-guys" });
    assert.deepEqual(await source.fetchVersions({ game: "stumble-guys" }), [{ id: "41897", name: "0.104", released: true, archived: false, releaseDate: "2026-11-02" }]);
    assert.equal(getConfiguredSourceStatus({ game: "stumble-guys" }).configured, true);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [name, value] of Object.entries(previous)) value == null ? delete process.env[name] : process.env[name] = value;
    const { setConfiguredSourceResolverForTesting } = await import("../src/sources/configured-source.js"); setConfiguredSourceResolverForTesting();
  }
});

test("ScrabbleGO, Scrabble 2.0, and WOF configured profiles reuse shared Jira configuration", async () => {
  const names = ["JIRA_BASE_URL", "JIRA_EMAIL", "JIRA_API_TOKEN", "CONFLUENCE_BASE_URL"];
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  const originalFetch = globalThis.fetch;
  process.env.JIRA_BASE_URL = "https://jira.example.test";
  process.env.JIRA_EMAIL = "reader@example.test";
  process.env.JIRA_API_TOKEN = "not-a-real-token";
  process.env.CONFLUENCE_BASE_URL = "https://jira.example.test/wiki";
  globalThis.fetch = async (url) => {
    assert.match(String(url), /\/rest\/api\/3\/project\/SCR\/versions$/);
    return new Response(JSON.stringify({ values: [], isLast: true }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const { resolveConfiguredSource, setConfiguredSourceResolverForTesting } = await import("../src/sources/configured-source.js");
    setConfiguredSourceResolverForTesting();
    for (const game of ["scrabble-go", "scrabble-2", "wheel-of-fortune"]) {
      assert.equal(getConfiguredSourceStatus({ game }).configured, true);
    }
    const source = await resolveConfiguredSource({ game: "scrabble-go" });
    assert.deepEqual(await source.fetchVersions({ game: "scrabble-go" }), []);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [name, value] of Object.entries(previous)) value == null ? delete process.env[name] : process.env[name] = value;
    const { setConfiguredSourceResolverForTesting } = await import("../src/sources/configured-source.js"); setConfiguredSourceResolverForTesting();
  }
});

test("configured ScrabbleGO source parses the Releases Data database", async () => {
  const names = ["JIRA_BASE_URL", "JIRA_EMAIL", "JIRA_API_TOKEN", "CONFLUENCE_BASE_URL"];
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  const originalFetch = globalThis.fetch;
  process.env.JIRA_BASE_URL = "https://jira.example.test";
  process.env.JIRA_EMAIL = "reader@example.test";
  process.env.JIRA_API_TOKEN = "not-a-real-token";
  process.env.CONFLUENCE_BASE_URL = "https://jira.example.test/wiki";
  globalThis.fetch = async (url) => {
    const target = String(url);
    if (target.includes("/project/SCR/versions")) return new Response(JSON.stringify({ values: [{ id: "go-111", name: "Release 1.111.0", released: true, archived: false }], isLast: true }), { status: 200, headers: { "content-type": "application/json" } });
    if (target.includes("/api/v2/databases/1994620992/fields")) return new Response(JSON.stringify({ results: [{ id: "version", name: "Version Number" }, { id: "game", name: "Game" }, { id: "status", name: "Status" }, { id: "actualCf", name: "CF Actual" }, { id: "actualRelease", name: "Android Rollout Start" }, { id: "jira", name: "Jira Release" }] }), { status: 200, headers: { "content-type": "application/json" } });
    if (target.includes("/api/v2/databases/1994620992/entries")) return new Response(JSON.stringify({ results: [{ id: "release-111", values: { version: "1.111.0", game: "Scrabble GO", status: "Complete", actualCf: "2026-09-14", actualRelease: "2026-09-22", jira: { url: "https://scopely.atlassian.net/projects/SCR/versions/go-111" } } }] }), { status: 200, headers: { "content-type": "application/json" } });
    throw new Error(`Unexpected URL: ${target}`);
  };
  try {
    const { setConfiguredSourceResolverForTesting } = await import("../src/sources/configured-source.js");
    setConfiguredSourceResolverForTesting();
    const latest = await requestLatestRelease({ game: "scrabble-go" });
    assert.equal(latest.availability, "AVAILABLE");
    assert.deepEqual({ id: latest.release.id, name: latest.release.name, releaseDate: latest.release.releaseDate, lockdownDate: latest.release.lockdownDate }, { id: "go-111", name: "Release 1.111.0", releaseDate: "2026-09-22", lockdownDate: "2026-09-14" });
  } finally {
    globalThis.fetch = originalFetch;
    for (const [name, value] of Object.entries(previous)) value == null ? delete process.env[name] : process.env[name] = value;
    const { setConfiguredSourceResolverForTesting } = await import("../src/sources/configured-source.js"); setConfiguredSourceResolverForTesting();
  }
});

test("Scrabble historical context uses the dated database release and Jira Affects Version history", async () => {
  const versions = [{ id: "v1", name: "Release 1.0" }, { id: "v2", name: "Release 1.1" }];
  const issue = { key: "SCR-HISTORY", fields: { project: { key: "SCR" }, issuetype: { name: "Bug" }, customfield_11095: { value: "Scrabble 1.0" }, status: { name: "Open", statusCategory: { name: "To Do" } }, priority: { name: "P1 / Important" }, versions: [versions[1]], created: "2026-01-01T09:00:00.000Z", updated: "2026-02-01T09:00:00.000Z" } };
  const source = createJiraSource({ searchPage: async (request) => { assert.match(request.jql, /created <= "2026-01-15 23:59"/); return { issues: [issue], isLast: true }; }, fetchVersions: async () => versions, fetchReleaseContext: async () => ({ releases: [{ product: "Scrabble GO", version: "1.0", name: "Release 1.0", releaseDate: "2026-01-10", lockdownDate: "2026-01-05" }, { product: "Scrabble GO", version: "1.1", name: "Release 1.1", releaseDate: "2026-01-20", lockdownDate: "2026-01-15" }] }), fetchIssueChangelog: async () => ({ histories: [{ created: "2026-01-18T09:00:00.000Z", items: [{ field: "Affects Version/s", fromString: "Release 1.0", toString: "Release 1.1" }] }], isLast: true }) });
  const response = await requestIssues({ game: "scrabble-go", context: "LIVE", includeResolved: true, asOf: "2026-01-15" }, source);
  assert.deepEqual(response.issues.map((item) => item.source.issueKey), ["SCR-HISTORY"]);
  assert.equal(response.issues[0].releaseContext.selected.asOf, "2026-01-15");
  assert.match(response.issues[0].translation.evidence.at(-2).interpretation, /HISTORICAL/);
});

test("SPACE Priority maps P0/P1 to critical and known lower priorities to non-critical", () => {
  for (const priority of ["P0", "P1"]) assert.equal(translateStumbleGuysIssue(raw(`SPACE-${priority}`, [released], priority)).priority.criticality, "CRITICAL");
  for (const priority of ["P2", "P3", "Sub0"]) assert.equal(translateStumbleGuysIssue(raw(`SPACE-${priority}`, [released], priority)).priority.criticality, "NON_CRITICAL");
});

test("missing and unrecognized SPACE Priorities remain unknown with evidence", () => {
  const missing = translateStumbleGuysIssue(raw("SPACE-MISSING", [released], null));
  const unrecognized = translateStumbleGuysIssue(raw("SPACE-OTHER", [released], "P9"));
  assert.equal(missing.priority.criticality, "UNKNOWN");
  assert.deepEqual(missing.translation.evidence.at(-1), { sourceField: "Priority", observedValue: null, interpretation: "UNKNOWN" });
  assert.equal(unrecognized.priority.criticality, "UNKNOWN");
  assert.deepEqual(unrecognized.translation.evidence.at(-1), { sourceField: "Priority", observedValue: "P9", interpretation: "UNKNOWN" });
});

test("a released affected version makes SPACE LIVE, while absent release evidence remains UNKNOWN", () => {
  const sourceIssues = [raw("SPACE-DEV", [unreleased]), raw("SPACE-LIVE", [released]), raw("SPACE-MIXED", [released, unreleased]), raw("SPACE-UNKNOWN", [])];
  const dev = requestInterpretedIssues({ game: "stumble-guys", context: "DEV", sourceIssues });
  const live = requestInterpretedIssues({ game: "stumble-guys", context: "LIVE", sourceIssues });
  assert.deepEqual(dev.issues.map((issue) => issue.source.issueKey), ["SPACE-DEV"]);
  assert.deepEqual(live.issues.map((issue) => issue.source.issueKey), ["SPACE-LIVE", "SPACE-MIXED"]);
  assert.deepEqual(dev.unclassifiedIssues.map((issue) => issue.source.issueKey), ["SPACE-UNKNOWN"]);
  const mixed = translateStumbleGuysIssue(sourceIssues[2]);
  assert.equal(mixed.environment, "LIVE");
  assert.equal(mixed.translation.evidence[0].interpretation, "LIVE_WITH_MIXED_RELEASE_STATE");
  assert.match(mixed.translation.notes[0], /released.*LIVE/i);
});

test("source adapter pages records and preserves contract filtering", async () => {
  const calls = [];
  const source = createJiraSource({ searchPage: async ({ nextPageToken }) => { calls.push(nextPageToken ?? "first"); return nextPageToken ? { issues: [raw("SPACE-2", [released])], isLast: true } : { issues: [raw("SPACE-1", [unreleased])], nextPageToken: "next", isLast: false }; } });
  const response = await requestInterpretedIssuesFromSource({ game: "stumble-guys", context: "LIVE", jql: "project = SPACE", fields: [] }, source);
  assert.deepEqual(calls, ["first", "next"]);
  assert.deepEqual(response.issues.map((issue) => issue.source.issueKey), ["SPACE-2"]);
});

test("done-category issues are excluded by default and no KPI fields are introduced", () => {
  const resolved = raw("SPACE-RESOLVED", [released], "P1", { status: { name: "Closed", statusCategory: { name: "Done" } } });
  assert.equal(requestInterpretedIssues({ game: "stumble-guys", context: "LIVE", sourceIssues: [resolved] }).issues.length, 0);
  assert.equal(requestInterpretedIssues({ game: "stumble-guys", context: "LIVE", includeResolved: true, sourceIssues: [resolved] }).issues.length, 1);
  assert.equal(Object.hasOwn(translateStumbleGuysIssue(raw("SPACE-1", [released])), "totalOpenBugs"), false);
  assert.equal(selectIssuesForContext([translateStumbleGuysIssue(raw("SPACE-UNKNOWN", []))], "DEV").unclassifiedIssues.length, 1);
});

test("SPACE eligibility owns Bug scope, Archived, and Toolbox exclusions", () => {
  const eligible = translateStumbleGuysIssue(raw("SPACE-ELIGIBLE", [released], "P1", { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [] }));
  const archived = translateStumbleGuysIssue(raw("SPACE-ARCHIVED", [released], "P1", { project: { key: "SPACE" }, issuetype: { name: "Bug" }, status: { name: "Archived", statusCategory: { name: "Done" } }, components: [] }));
  const toolbox = translateStumbleGuysIssue(raw("SPACE-TOOLBOX", [released], "P1", { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [{ name: "Toolbox" }] }));
  assert.equal(eligible.eligibility.value, "ELIGIBLE");
  assert.equal(archived.eligibility.value, "INELIGIBLE");
  assert.equal(toolbox.eligibility.value, "INELIGIBLE");
});

test("Game Areas use Reader-owned stable IDs, primary mapping, and explicit unassigned state", async () => {
  const source = createJiraSource({ searchPage: async () => ({ issues: [], isLast: true }), fetchGameAreas: async () => [{ id: "12", name: "Gameplay", status: "ACTIVE" }, { name: "Old", status: "INACTIVE" }] });
  const catalog = await requestGameAreas({ game: "stumble-guys" }, source);
  assert.deepEqual(catalog.gameAreas, [{ id: "stumble-guys:area:12", name: "Gameplay", status: "ACTIVE", source: "READER_INTERNAL" }]);
  const primary = translateStumbleGuysIssue(raw("SPACE-AREA", [released], "P1", { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [{ id: "12", name: "Gameplay" }, { id: "13", name: "UI" }] }));
  const unassigned = translateStumbleGuysIssue(raw("SPACE-NO-AREA", [released], "P1", { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [] }));
  assert.deepEqual(primary.gameArea, { state: "ASSIGNED", id: "stumble-guys:area:12", name: "Gameplay", evidence: primary.gameArea.evidence });
  assert.equal(unassigned.gameArea.state, "UNASSIGNED");
  assert.equal(unassigned.gameArea.name, "Unassigned");
});

test("resolution, lifecycle, classifications, and release context preserve unknown evidence", () => {
  const outcome = translateResolutionOutcome({ fields: { status: { statusCategory: { name: "Done" } }, resolution: { name: "Duplicate" } } });
  const missing = translateResolutionOutcome({ fields: { status: { statusCategory: { name: "Done" } } } });
  assert.equal(outcome.normalized, "DUPLICATE");
  assert.equal(missing.normalized, "UNKNOWN");
  const events = translateLifecycleEvents({ changelog: { histories: [{ created: "2026-01-10T00:00:00.000Z", items: [{ field: "status", fromString: "In Progress", toString: "Closed" }] }, { created: "2026-01-11T00:00:00.000Z", items: [{ field: "status", fromString: "Closed", toString: "Open" }] }] } }, { from: "2026-01-01", to: "2026-01-31" });
  assert.deepEqual(events.events.map((event) => event.type), ["COMPLETED", "REOPENED"]);
  const output = translateStumbleGuysIssue(raw("SPACE-CONTEXT", [released], "P2", { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], fixVersions: [unreleased], customFields: { "Bug found during": { value: { value: "Release Train" } } } }));
  assert.equal(output.classifications.component.state, "UNASSIGNED");
  assert.equal(output.classifications.playerFacing.normalized, "UNKNOWN");
  assert.equal(output.classifications.feature.status, "unsupported");
  assert.equal(output.releaseContext.discovery.normalized, "RELEASE_TRAIN");
  assert.equal(output.releaseContext.fixVersions[0].released, false);
});

test("Stumble Guys resolution outcomes use the approved ScrabbleGO-compatible grouping", () => {
  for (const value of ["Fixed", "Done", "Verified Fixed", "Closed", "Claimed Fixed", "Implemented"]) assert.equal(translateResolutionOutcome({ fields: { status: { statusCategory: { name: "Done" } }, resolution: { name: value } } }).normalized, "DONE");
  for (const value of ["Won't Fix", "Wont Fix", "Won't Do", "Wont Do", "Declined"]) assert.equal(translateResolutionOutcome({ fields: { status: { statusCategory: { name: "Done" } }, resolution: { name: value } } }).normalized, "WONT_FIX");
  for (const value of ["Not a Bug", "By Design", "No Change Required"]) assert.equal(translateResolutionOutcome({ fields: { status: { statusCategory: { name: "Done" } }, resolution: { name: value } } }).normalized, "BY_DESIGN");
  assert.equal(translateResolutionOutcome({ fields: { status: { statusCategory: { name: "Done" } }, resolution: { name: "Duplicate" } } }).normalized, "DUPLICATE");
  assert.equal(translateResolutionOutcome({ fields: { status: { statusCategory: { name: "Done" } }, resolution: { name: "Vendor Decision" } } }).normalized, "OTHER");
  assert.equal(translateResolutionOutcome({ fields: { status: { statusCategory: { name: "In Progress" } } } }).normalized, "UNRESOLVED");
  const incomplete = translateLifecycleEvents({});
  assert.equal(incomplete.status, "missing-evidence");
  const unknown = translateStumbleGuysIssue(raw("SPACE-UNKNOWN-CAPABILITY", [released]));
  assert.equal(unknown.eligibility.value, "UNKNOWN");
  assert.equal(unknown.classifications.component.state, "UNKNOWN");
  assert.equal(unknown.classifications.playerFacing.normalized, "UNKNOWN");
});

test("Reader publishes SPACE request definitions and declares injected historical release state", () => {
  const current = getStumbleGuysRequestDefinition({ useCase: "quality-issues" });
  const historical = getStumbleGuysRequestDefinition({ useCase: "outcome-snapshot", includeResolved: true, asOf: "2026-01-31" });
  assert.match(current.jql, /project = SPACE/);
  assert.doesNotMatch(current.jql, /component != Toolbox/);
  assert.equal(historical.historicalReleaseState, "SOURCE_INJECTED_REQUIRED");
  assert.match(historical.jql, /updated <=/);
});

test("Project Q can request a SPACE use case without assembling JQL", async () => {
  let received;
  const source = createJiraSource({ searchPage: async (request) => { received = request; return { issues: [raw("SPACE-REQUEST", [released], "P1", { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [] })], isLast: true }; } });
  const response = await requestStumbleGuysIssues({ context: "LIVE" }, source);
  assert.match(received.jql, /project = SPACE/);
  assert.equal(response.capabilityVersion, "stumble-guys-space.v35");
  assert.deepEqual(response.issues.map((issue) => issue.source.issueKey), ["SPACE-REQUEST"]);
});

test("SPACE player-facing labels are normalized only after eligibility and LIVE classification", () => {
  const eligible = { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [] };
  for (const label of ["cs", "cs-cm", "cs-sm", "cscm"]) {
    const output = translateStumbleGuysIssue(raw(`SPACE-${label}`, [released], "P1", { ...eligible, labels: [label] }));
    assert.equal(output.classifications.playerFacing.normalized, "PLAYER_FACING");
    assert.deepEqual(output.classifications.playerFacing.matchedLabels, [label]);
  }
  const mixed = translateStumbleGuysIssue(raw("SPACE-LABEL-MIXED", [released], "P1", { ...eligible, labels: [" other ", " CS-CM "] }));
  assert.equal(mixed.classifications.playerFacing.normalized, "PLAYER_FACING");
  assert.deepEqual(mixed.classifications.playerFacing.originalLabels, [" other ", " CS-CM "]);
  assert.deepEqual(mixed.classifications.playerFacing.matchedLabels, [" CS-CM "]);
  const noMatch = translateStumbleGuysIssue(raw("SPACE-LABEL-NONE", [released], "P1", { ...eligible, labels: ["support"] }));
  assert.equal(noMatch.classifications.playerFacing.normalized, "NOT_PLAYER_FACING");
  const unavailable = translateStumbleGuysIssue(raw("SPACE-LABEL-MISSING", [released], "P1", eligible));
  assert.equal(unavailable.classifications.playerFacing.normalized, "UNKNOWN");
  assert.deepEqual(unavailable.classifications.playerFacing.originalLabels, []);
  const dev = translateStumbleGuysIssue(raw("SPACE-LABEL-DEV", [unreleased], "P1", { ...eligible, labels: ["cs"] }));
  assert.equal(dev.classifications.playerFacing.normalized, "NOT_PLAYER_FACING");
  const unclassifiedMixed = translateStumbleGuysIssue(raw("SPACE-LABEL-MIXED-STATE", [released, unreleased], "P1", { ...eligible, labels: ["cs"] }));
  assert.equal(unclassifiedMixed.environment, "LIVE");
  assert.equal(unclassifiedMixed.classifications.playerFacing.normalized, "PLAYER_FACING");
});

const observation = (version, date, releasedState, timestamp = `${date}T12:00:00.000Z`) => ({
  snapshot_timestamp_utc: timestamp, snapshot_date: date, project_key: "SPACE", version_id: version.id, version_name: version.name,
  released: releasedState, archived: false, release_date: null, description: null, query_definition_version: "snapshot.v1",
});

test("historical exact Affects Version states determine DEV, LIVE, and UNKNOWN", () => {
  const eligible = { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [] };
  const records = [observation(released, "2026-01-10", true), observation(unreleased, "2026-01-10", false)];
  const options = { asOf: "2026-01-10", historicalVersionStates: records };
  assert.equal(translateStumbleGuysIssue(raw("SPACE-HIST-LIVE", [{ ...released, released: false }], "P1", eligible), { ...options, historicalVersionStates: [records[0]] }).environment, "LIVE");
  assert.equal(translateStumbleGuysIssue(raw("SPACE-HIST-DEV", [{ ...unreleased, released: true }], "P1", eligible), { ...options, historicalVersionStates: [records[1]] }).environment, "DEV");
  const mixed = translateStumbleGuysIssue(raw("SPACE-HIST-MIXED", [released, unreleased], "P1", eligible), options);
  assert.equal(mixed.environment, "LIVE");
  assert.equal(mixed.releaseContext.affectsVersions[0].provenance, "exact");
  assert.equal(mixed.releaseContext.affectsVersions[0].observedSnapshotDate, "2026-01-10");
  assert.equal(mixed.releaseContext.affectsVersions[0].sourceObservation.version_id, released.id);
});

test("exact historical requests never use future observations or current Jira state", () => {
  const issue = raw("SPACE-HIST-UNKNOWN", [released], "P1", { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [] });
  const output = translateStumbleGuysIssue(issue, { asOf: "2026-01-10", historicalVersionStates: [observation(released, "2026-01-11", false)] });
  assert.equal(output.environment, "UNKNOWN");
  assert.equal(output.releaseContext.affectsVersions[0].released, null);
  assert.equal(output.releaseContext.affectsVersions[0].state, "UNAVAILABLE");
});

test("explicit last-known historical mode returns its provenance", () => {
  const output = translateStumbleGuysIssue(raw("SPACE-HIST-LAST", [released], "P1", { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [] }), {
    asOf: "2026-01-10", historicalMode: "last-known", historicalVersionStates: [observation(released, "2026-01-08", true)],
  });
  assert.equal(output.environment, "LIVE");
  assert.equal(output.releaseContext.releaseState, "HISTORICAL_LAST_KNOWN");
  assert.equal(output.releaseContext.affectsVersions[0].provenance, "last-known");
  assert.equal(output.releaseContext.affectsVersions[0].observedSnapshotDate, "2026-01-08");
});

test("release catalog translates current, archived, and missing SPACE release evidence", () => {
  const catalog = requestStumbleGuysReleases({ context: "LIVE", sourceVersions: [
    { ...released, archived: false, releaseDate: "2026-01-05" },
    { ...unreleased, archived: false },
    { id: "old", name: "old", released: true, archived: true },
    { id: "unknown", name: "unknown" },
  ], lockdownDates: [{ version_id: released.id, lockdown_date: "2025-12-20", source: "approved-release-calendar" }] });
  assert.equal(catalog.releases.length, 1);
  assert.equal(catalog.releases[0].historicalState.state, "CURRENT");
  assert.equal(catalog.releases[0].lockdownDate, "2025-12-20");
  assert.deepEqual(catalog.ineligibleReleases.map((release) => release.id).sort(), ["43695", "old"]);
  assert.equal(catalog.unclassifiedReleases[0].id, "unknown");
});

test("release catalog exact and last-known history preserve snapshot provenance", () => {
  const sourceVersions = [{ ...released, released: false }];
  const historical = [observation(released, "2026-01-10", true)];
  const exact = requestStumbleGuysReleases({ context: "LIVE", asOf: "2026-01-10", sourceVersions, historicalVersionStates: historical });
  assert.equal(exact.releases[0].historicalState.state, "EXACT");
  assert.equal(exact.releases[0].historicalState.observedSnapshotDate, "2026-01-10");
  const unavailable = requestStumbleGuysReleases({ context: "LIVE", asOf: "2026-01-09", sourceVersions, historicalVersionStates: historical });
  assert.equal(unavailable.unclassifiedReleases[0].historicalState.state, "UNAVAILABLE");
  const lastKnown = requestStumbleGuysReleases({ context: "LIVE", asOf: "2026-01-11", historicalMode: "last-known", sourceVersions, historicalVersionStates: historical });
  assert.equal(lastKnown.releases[0].historicalState.state, "LAST_KNOWN");
});

/* Historical leakage-decision fixtures were superseded by milestone subsets.
test.skip("superseded leakage decision contract", () => {
  const eligible = { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], labels: ["cs"], ...legacyLive, customfield_16528: { value: "Pre-Live (Live Ops)" }, created: "2026-01-06T00:00:00Z" };
  const backtracking = { ...eligible, labels: [" BackTracking "] };
  const historicalVersionStates = [{ ...observation(released, "2026-01-10", true), release_date: "2026-01-05" }, observation(unreleased, "2026-01-10", false)];
  const response = requestStumbleGuysReleaseIssues({ releaseId: released.id, context: "LIVE", asOf: "2026-01-10", sourceVersions: [{ ...released, archived: false, releaseDate: "2026-01-05" }], historicalVersionStates, lockdownDates: [{ version_id: released.id, lockdown_date: "2025-12-20" }], sourceIssues: [
    raw("SPACE-MEMBER", [released], "P1", { ...eligible, fixVersions: [unreleased] }),
    raw("SPACE-BACKTRACK", [released], "P1", backtracking),
    raw("SPACE-NO-LABELS", [released], "P1", { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], customfield_16528: { value: "Pre-Live (Live Ops)" } }),
  ] });
  assert.equal(response.issues[0].releaseMembership.matchesAffectedVersion, true);
  assert.equal(response.issues[0].releaseMembership.matchesFixVersion, false);
  assert.equal(response.issues[0].leakage.numerator, "EXCLUDED");
  assert.equal(response.issues[0].leakage.denominator, "EXCLUDED");
  assert.equal(response.issues[0].leakage.policyStatus, "APPROVED");
  assert.match(response.issues[0].leakage.policyEvidence[0].observedValue.version, /live-leakage/);
  assert.equal(response.issues[0].leakage.numeratorWindow.startDate, "2026-01-05");
  assert.equal(response.issues[0].leakage.denominatorWindow.startDate, null);
  assert.equal(response.issues[1].leakage.numerator, "EXCLUDED");
  assert.equal(response.issues[2].leakage.numerator, "UNKNOWN");
  assert.equal(Object.hasOwn(response.issues[0], "kpi"), false);
});

test.skip("superseded DEV leakage decision contract", () => {
  const response = requestStumbleGuysReleaseIssues({
    releaseId: unreleased.id, context: "DEV", sourceVersions: [{ ...unreleased, archived: false }],
    sourceIssues: [raw("SPACE-DEV-WINDOW", [unreleased], "P2", { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], labels: ["cs"], customfield_16528: { value: "Development" }, created: "2026-02-03T00:00:00Z" })],
  });
  assert.equal(response.issues[0].leakage.numerator, "UNKNOWN");
  assert.equal(response.issues[0].leakage.policyStatus, "MISSING_EVIDENCE");
  assert.equal(response.issues[0].leakage.numeratorWindow.context, "DEV");
});

test.skip("superseded leakage timing model", () => {
  const sourceVersions = [{ ...released, released: true, archived: false, releaseDate: "2026-01-05" }];
  const historicalVersionStates = [{ ...observation(released, "2026-01-10", true), release_date: "2026-01-05" }];
  const fields = { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], labels: ["cs"], ...legacyLive, customfield_16528: { value: "Development" } };
  const response = requestStumbleGuysReleaseIssues({ releaseId: released.id, context: "LIVE", asOf: "2026-01-10", sourceVersions, historicalVersionStates, sourceIssues: [
    raw("SPACE-EARLY", [released], "P2", { ...fields, created: "2026-01-04T00:00:00Z" }),
    raw("SPACE-AFTER-RELEASE", [released], "P2", { ...fields, created: "2026-01-07T00:00:00Z" }),
    raw("SPACE-TOOLBOX-LEAKAGE", [released], "P2", { ...fields, components: [{ name: "Toolbox" }], created: "2026-01-07T00:00:00Z" }),
  ] });
  assert.equal(response.issues[0].leakage.numerator, "EXCLUDED");
  assert.equal(response.issues[0].leakage.denominator, "INCLUDED");
  assert.equal(response.issues[1].leakage.numerator, "INCLUDED");
  assert.equal(response.issues[1].leakage.denominator, "EXCLUDED");
  assert.equal(response.issues[1].leakage.numeratorWindow.provenance, "READER_LIVE_TIMING_MODEL");
  assert.equal(response.issues[2].leakage.numerator, "EXCLUDED");
});

test.skip("superseded leakage discovery policy", () => {
  const sourceVersions = [{ ...released, released: true, archived: false, releaseDate: "2026-01-05" }];
  const historicalVersionStates = [{ ...observation(released, "2026-01-10", true), release_date: "2026-01-05" }];
  const fields = (discovery, created, environment = "LIVE") => ({ project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], labels: ["cs"], created, customfield_10657: { value: environment }, customfield_16528: discovery === null ? null : { value: discovery } });
  const response = requestStumbleGuysReleaseIssues({ releaseId: released.id, context: "LIVE", asOf: "2026-01-10", sourceVersions, historicalVersionStates, sourceIssues: [
    raw("SPACE-DEVELOPMENT", [released], "P1", fields("Development", "2026-01-07T00:00:00Z")),
    raw("SPACE-RELEASE-TRAIN", [released], "P1", fields("Release Train", "2026-01-07T00:00:00Z")),
    raw("SPACE-PRE-LIVE", [released], "P1", fields("Pre-Live (Live Ops)", "2026-01-07T00:00:00Z")),
    raw("SPACE-LIVE", [released], "P1", fields("Live", "2026-01-07T00:00:00Z")),
    raw("SPACE-MISSING", [released], "P1", fields(null, "2026-01-07T00:00:00Z")),
    raw("SPACE-MONITORING", [released], "P1", fields("Monitoring", "2026-01-07T00:00:00Z")),
    raw("SPACE-UNMAPPED", [released], "P1", fields("External Beta", "2026-01-07T00:00:00Z")),
    raw("SPACE-PRELIVE-DENOM", [released], "P1", fields("Pre-Live (Live Ops)", "2026-01-04T00:00:00Z")),
  ] });
  assert.deepEqual(response.issues.slice(0, 4).map((issue) => issue.leakage.numerator), ["INCLUDED", "INCLUDED", "EXCLUDED", "INCLUDED"]);
  assert.equal(response.issues[4].leakage.numerator, "INCLUDED");
  assert.equal(response.issues[5].leakage.numerator, "INCLUDED");
  assert.equal(response.issues[6].leakage.numerator, "INCLUDED");
  assert.equal(response.issues[7].leakage.numerator, "EXCLUDED");
  assert.equal(response.issues[7].leakage.denominator, "INCLUDED");
});

test.skip("superseded leakage environment policy", () => {
  const sourceVersions = [{ ...released, released: true, archived: false, releaseDate: "2026-01-05" }];
  const historicalVersionStates = [{ ...observation(released, "2026-01-10", true), release_date: "2026-01-05" }];
  const fields = (created, extra = {}) => ({ project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], labels: [], created, ...legacyLive, ...extra });
  const response = requestStumbleGuysReleaseIssues({ releaseId: released.id, context: "LIVE", asOf: "2026-01-10", sourceVersions, historicalVersionStates, sourceIssues: [
    raw("SPACE-BLANK-NUMERATOR", [released], "P1", fields("2026-01-06T00:00:00Z", { customfield_16528: null })),
    raw("SPACE-BLANK-DENOMINATOR", [released], "P1", fields("2026-01-04T00:00:00Z", { customfield_16528: null })),
    raw("SPACE-RELEASE-DATE-OVERLAP", [released], "P1", fields("2026-01-05T00:00:00Z", { customfield_16528: null })),
    raw("SPACE-PRELIVE-OVERLAP", [released], "P1", fields("2026-01-05T00:00:00Z", { customfield_16528: { value: "Pre-Live (Live Ops)" } })),
    raw("SPACE-NONLIVE-ENV", [released], "P1", fields("2026-01-05T00:00:00Z", { customfield_10657: { value: "STAGE" } })),
    raw("SPACE-TOOLBOX-EXCLUDED", [released], "P1", fields("2026-01-05T00:00:00Z", { components: [{ name: "Toolbox" }] })),
    raw("SPACE-BACKTRACKING-EXCLUDED", [released], "P1", fields("2026-01-05T00:00:00Z", { labels: [" BackTracking "] })),
    raw("SPACE-WRONG-AFFECTS", [unreleased], "P1", fields("2026-01-05T00:00:00Z", { fixVersions: [released] })),
    raw("SPACE-ARCHIVED-EXCLUDED", [released], "P1", fields("2026-01-05T00:00:00Z", { status: { name: "Archived", statusCategory: { name: "Done" } } })),
  ] });
  const byKey = Object.fromEntries(response.issues.map((issue) => [issue.source.issueKey, issue.leakage]));
  assert.equal(byKey["SPACE-BLANK-NUMERATOR"].numerator, "INCLUDED");
  assert.equal(byKey["SPACE-BLANK-DENOMINATOR"].denominator, "INCLUDED");
  assert.equal(byKey["SPACE-RELEASE-DATE-OVERLAP"].numerator, "INCLUDED");
  assert.equal(byKey["SPACE-RELEASE-DATE-OVERLAP"].denominator, "INCLUDED");
  assert.equal(byKey["SPACE-PRELIVE-OVERLAP"].numerator, "EXCLUDED");
  assert.equal(byKey["SPACE-PRELIVE-OVERLAP"].denominator, "INCLUDED");
  assert.equal(byKey["SPACE-NONLIVE-ENV"].numerator, "EXCLUDED");
  assert.equal(byKey["SPACE-NONLIVE-ENV"].denominator, "INCLUDED");
  for (const key of ["SPACE-TOOLBOX-EXCLUDED", "SPACE-BACKTRACKING-EXCLUDED", "SPACE-WRONG-AFFECTS", "SPACE-ARCHIVED-EXCLUDED"]) assert.equal(byKey[key].numerator, "EXCLUDED");
  assert.match(byKey["SPACE-NONLIVE-ENV"].numeratorReasons[0], /legacy LIVE-environment/);
  assert.equal(Object.hasOwn(byKey["SPACE-RELEASE-DATE-OVERLAP"], "rate"), false);
});

*/

test("legacy LIVE condition recognizes Jira's Environment(multi-select) field shape", () => {
  const output = translateStumbleGuysIssue(raw("SPACE-ENV-MULTI", [released], "P1", {
    project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], labels: [],
    customFields: { "Environment(multi-select)": { value: [{ value: "TEST" }, { value: "LIVE" }] } },
  }));
  assert.deepEqual(output.releaseContext.legacyLiveEnvironment.original, ["TEST", "LIVE"]);
  assert.equal(output.releaseContext.legacyLiveEnvironment.normalized, "LIVE");
});

test("source-backed release milestone subsets own Jira request, boundaries, and exclusions", async () => {
  const sourceVersions = [{ ...released, archived: false, releaseDate: "2026-01-05" }];
  const historicalVersionStates = [{ ...observation(released, "2026-01-10", true), release_date: "2026-01-05" }, observation(unreleased, "2026-01-10", false)];
  const base = (created, extra = {}) => ({ project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], labels: [], created, ...extra });
  const sourceIssues = [
    raw("SPACE-DEV-COHORT", [released], "P1", base("2026-01-02T12:00:00Z")),
    raw("SPACE-RT-COHORT", [released], "P1", base("2026-01-03T00:00:00Z", { customfield_16528: { value: "Pre-Live (Live Ops)" }, customfield_10657: { value: "STAGE" } })),
    raw("SPACE-RT-MIXED", [released, unreleased], "P1", base("2026-01-03T12:00:00Z")),
    raw("SPACE-RT-UNKNOWN-ENV", [released, { id: "missing", name: "missing" }], "P1", base("2026-01-04T12:00:00Z")),
    raw("SPACE-LIVE-BOUNDARY", [released], "P1", base("2026-01-05T00:00:00Z")),
    raw("SPACE-LIVE-UNMAPPED", [released], "P1", base("2026-01-08T00:00:00Z", { customfield_16528: { value: "Monitoring" } })),
    raw("SPACE-BACKTRACK", [released], "P1", base("2026-01-04T00:00:00Z", { labels: [" BackTracking "] })),
    raw("SPACE-TOOLBOX", [released], "P1", base("2026-01-04T00:00:00Z", { components: [{ name: "Toolbox" }] })),
    raw("SPACE-WRONG-VERSION", [unreleased], "P1", base("2026-01-04T00:00:00Z")),
  ];
  const calls = [];
  const source = createJiraSource({
    searchPage: async (request) => { calls.push(request); return { issues: sourceIssues, isLast: true }; },
    fetchVersions: async () => sourceVersions,
    fetchLockdownDates: async () => [{ version_id: released.id, lockdown_date: "2026-01-03", source: "approved-release-calendar" }],
  });
  const options = { game: "stumble-guys", releaseId: released.id, asOf: "2026-01-10", historicalVersionStates };
  const dev = await requestReleaseIssueSubset({ ...options, cohort: "DEV_DEFECTS" }, source);
  const rt = await requestReleaseIssueSubset({ ...options, cohort: "RT_DEFECTS" }, source);
  const live = await requestReleaseIssueSubset({ ...options, cohort: "POST_RELEASE_DEFECTS" }, source);
  assert.equal(dev.availability, "AVAILABLE");
  assert.deepEqual(dev.includedIssueKeys, ["SPACE-DEV-COHORT"]);
  assert.deepEqual(rt.includedIssueKeys, ["SPACE-RT-COHORT", "SPACE-RT-MIXED", "SPACE-RT-UNKNOWN-ENV"]);
  assert.deepEqual(rt.issues.map((issue) => issue.environment), ["LIVE", "LIVE", "LIVE"]);
  assert.deepEqual(live.includedIssueKeys, ["SPACE-LIVE-BOUNDARY", "SPACE-LIVE-UNMAPPED"]);
  assert.equal(live.issues[0].releaseContext.discovery.normalized, "UNKNOWN");
  assert.equal(live.issues[0].releaseContext.legacyLiveEnvironment.normalized, "UNKNOWN");
  assert.match(calls[0].jql, /affectedVersion = "0\.103"/);
  assert.equal(live.evidence.boundaryRule.expression, "releaseDate <= created <= asOf");
  assert.ok(live.excludedIssues.some((issue) => issue.key === "SPACE-BACKTRACK"));
  assert.ok(live.excludedIssues.some((issue) => issue.key === "SPACE-TOOLBOX"));
  assert.ok(live.excludedIssues.some((issue) => issue.key === "SPACE-WRONG-VERSION"));
  assert.equal(Object.hasOwn(live, "numerator"), false);
  assert.equal(Object.hasOwn(live, "denominator"), false);
});

test("release subsets preserve exact and last-known provenance and fail closed when release evidence is unavailable", async () => {
  const source = createJiraSource({
    searchPage: async () => ({ issues: [], isLast: true }),
    fetchVersions: async () => [{ ...released, archived: false, releaseDate: "2026-01-05" }],
    fetchLockdownDates: async () => [{ version_id: released.id, lockdown_date: "2026-01-03" }],
  });
  const exact = await requestReleaseIssueSubset({ game: "stumble-guys", releaseId: released.id, cohort: "POST_RELEASE_DEFECTS", asOf: "2026-01-10", historicalVersionStates: [{ ...observation(released, "2026-01-10", true), release_date: "2026-01-05" }] }, source);
  assert.equal(exact.release.historicalState.state, "EXACT");
  const lastKnown = await requestReleaseIssueSubset({ game: "stumble-guys", releaseId: released.id, cohort: "POST_RELEASE_DEFECTS", asOf: "2026-01-10", historicalMode: "last-known", historicalVersionStates: [{ ...observation(released, "2026-01-08", true), release_date: "2026-01-05" }] }, source);
  assert.equal(lastKnown.release.historicalState.state, "LAST_KNOWN");
  const unavailable = await requestReleaseIssueSubset({ game: "stumble-guys", releaseId: released.id, cohort: "POST_RELEASE_DEFECTS", asOf: "2026-01-10", historicalVersionStates: [{ ...observation(released, "2026-01-11", true), release_date: "2026-01-05" }] }, source);
  assert.equal(unavailable.availability, "UNAVAILABLE");
  assert.match(unavailable.unavailableReasons.join(" "), /Release state is unavailable/);
  const noAsOf = await requestReleaseIssueSubset({ game: "stumble-guys", releaseId: released.id, cohort: "POST_RELEASE_DEFECTS" }, source);
  assert.equal(noAsOf.availability, "UNAVAILABLE");
});

test("pre/post release cohorts do not require lockdown evidence", async () => {
  const source = createJiraSource({
    searchPage: async () => ({ issues: [raw("SPACE-PRE-COHORT", [released], "P1", { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], labels: [], created: "2026-01-04T00:00:00Z" })], isLast: true }),
    fetchVersions: async () => [{ ...released, archived: false, releaseDate: "2026-01-05" }],
  });
  const pre = await requestReleaseIssueSubset({ game: "stumble-guys", releaseId: released.id, cohort: "PRE_RELEASE_DEFECTS" }, source);
  assert.equal(pre.availability, "AVAILABLE");
  assert.deepEqual(pre.includedIssueKeys, ["SPACE-PRE-COHORT"]);
  assert.equal(pre.evidence.boundaryRule.expression, "created < releaseDate");
  const post = await requestReleaseIssueSubset({ game: "stumble-guys", releaseId: released.id, cohort: "POST_RELEASE_DEFECTS", asOf: "2026-01-10" }, source);
  assert.equal(post.availability, "AVAILABLE");
  const dev = await requestReleaseIssueSubset({ game: "stumble-guys", releaseId: released.id, cohort: "DEV_DEFECTS" }, source);
  assert.equal(dev.availability, "UNAVAILABLE");
  assert.match(dev.unavailableReasons.join(" "), /lockdown-date evidence/);
});

test("source-backed issue history returns only the requested context with daily open and event facts", async () => {
  const fields = (created, resolutiondate = null) => ({ project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], labels: [], created, resolutiondate, status: { name: resolutiondate ? "Closed" : "Open", statusCategory: { name: resolutiondate ? "Done" : "To Do" } } });
  const history = [
    { ...observation(released, "2026-01-01", true), release_date: "2026-01-01" },
    { ...observation(released, "2026-01-02", true), release_date: "2026-01-01" },
    observation(unreleased, "2026-01-01", false),
    observation(unreleased, "2026-01-02", false),
  ];
  const requests = [];
  const source = createJiraSource({
    searchPage: async (request) => { requests.push(request); return { issues: [
      raw("SPACE-HISTORY-LIVE", [released], "P1", fields("2026-01-01T10:00:00.000Z", "2026-01-02T10:00:00.000Z")),
      raw("SPACE-HISTORY-DEV", [unreleased], "P2", fields("2026-01-01T10:00:00.000Z")),
    ], isLast: true }; },
    fetchVersions: async () => [{ ...released, archived: false, releaseDate: "2026-01-01" }],
    fetchLockdownDates: async () => [{ version_id: released.id, lockdown_date: "2025-12-20" }],
    fetchHistoricalVersionStates: async () => history,
  });
  const response = await requestIssueHistory({ game: "stumble-guys", context: "LIVE", from: "2026-01-01", to: "2026-01-02", granularity: "day", metrics: ["open", "created", "resolved", "priority", "criticality"], timezone: "Europe/Madrid" }, source);
  assert.equal(response.availability, "AVAILABLE");
  assert.deepEqual(response.points[0].open.includedIssueKeys, ["SPACE-HISTORY-LIVE"]);
  assert.deepEqual(response.points[0].created.includedIssueKeys, ["SPACE-HISTORY-LIVE"]);
  assert.deepEqual(response.points[1].resolved.includedIssueKeys, ["SPACE-HISTORY-LIVE"]);
  assert.equal(response.points[0].open.criticalityCounts.critical, 1);
  assert.doesNotMatch(JSON.stringify(response.points), /SPACE-HISTORY-DEV/);
  assert.match(requests[0].jql, /created < "2026-01-03 00:00"/);
  assert.match(requests[0].jql, /\(resolution IS EMPTY OR resolutiondate >= "2026-01-01 00:00"\)/);
  assert.equal(requests[0].maxResults, 500);
});

test("issue history forwards a bounded page size and keeps only the requested context", async () => {
  const fields = (created, resolutiondate = null) => ({ project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], labels: [], created, resolutiondate, status: { name: resolutiondate ? "Closed" : "Open", statusCategory: { name: resolutiondate ? "Done" : "To Do" } } });
  const history = [observation(released, "2026-01-01", true), observation(unreleased, "2026-01-01", false)];
  const requests = [];
  const source = createJiraSource({
    searchPage: async (request) => { requests.push(request); return { issues: [
      raw("SPACE-OLDER-OPEN", [released], "P1", fields("2025-12-01T00:00:00.000Z")),
      raw("SPACE-RESOLVED-IN-WINDOW", [released], "P2", fields("2025-12-01T00:00:00.000Z", "2026-01-01T12:00:00.000Z")),
      raw("SPACE-DEV-ONLY", [unreleased], "P1", fields("2026-01-01T00:00:00.000Z")),
    ], isLast: true }; },
    fetchVersions: async () => [{ ...released, archived: false, releaseDate: "2026-01-01" }],
    fetchLockdownDates: async () => [],
  });
  const result = await requestIssueHistory({ game: "stumble-guys", context: "LIVE", from: "2026-01-01", to: "2026-01-01", granularity: "day", metrics: ["open", "resolved"], pageSize: 123 }, source);
  assert.equal(requests[0].maxResults, 123);
  assert.match(requests[0].jql, /resolution IS EMPTY OR resolutiondate >= "2026-01-01 00:00"/);
  assert.deepEqual(result.points[0].open.includedIssueKeys, ["SPACE-OLDER-OPEN"]);
  assert.deepEqual(result.points[0].resolved.includedIssueKeys, ["SPACE-RESOLVED-IN-WINDOW"]);
  assert.doesNotMatch(JSON.stringify(result.points), /SPACE-DEV-ONLY/);
});

test("issue facts is aggregate-only unless diagnostic keys are explicitly requested", async () => {
  const source = createJiraSource({
    searchPage: async () => ({ issues: [raw("SPACE-FACT", [released], "P1", { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], labels: [], created: "2026-01-01T00:00:00.000Z" })], isLast: true }),
    fetchVersions: async () => [{ ...released, archived: false, releaseDate: "2026-01-01" }],
    fetchLockdownDates: async () => [],
  });
  const facts = await requestIssueFacts({ game: "stumble-guys", context: "LIVE", from: "2026-01-01", to: "2026-01-01", granularity: "day", metrics: ["open", "priority", "criticality"], includeIssueKeys: false }, source);
  assert.equal(facts.factSet, "issue_facts");
  assert.equal(Object.hasOwn(facts.points[0].open, "includedIssueKeys"), false);
  assert.equal(facts.points[0].open.priorityCounts.P1, 1);
});

test("issue facts ALL selects every eligible issue without environment classification", async () => {
  const base = { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], labels: [], created: "2026-01-01T10:00:00.000Z", status: { name: "Open", statusCategory: { name: "To Do" } } };
  let issueRequests = 0;
  const source = createJiraSource({
    searchPage: async () => { issueRequests += 1; return { issues: [
      raw("SPACE-ALL-DEV", [unreleased], "P1", base),
      raw("SPACE-ALL-LIVE", [released], "P2", { ...base, resolutiondate: "2026-01-01T12:00:00.000Z", status: { name: "Closed", statusCategory: { name: "Done" } } }),
      raw("SPACE-ALL-INELIGIBLE", [released], "P1", { ...base, components: [{ name: "Toolbox" }] }),
    ], isLast: true }; },
    fetchVersions: async () => [{ ...released, archived: false, releaseDate: "2026-01-01" }],
    fetchLockdownDates: async () => [],
  });
  const request = { game: "stumble-guys", context: "ALL", from: "2026-01-01", to: "2026-01-01", granularity: "day", metrics: ["created", "resolved"], includeIssueKeys: false };
  const facts = await requestIssueFacts(request, source);
  assert.equal(issueRequests, 1);
  assert.equal(facts.availability, "AVAILABLE");
  assert.equal(facts.points[0].created.issueCount, 2);
  assert.equal(facts.points[0].resolved.issueCount, 1);
  assert.equal(Object.hasOwn(facts.points[0].created, "includedIssueKeys"), false);
  assert.doesNotMatch(JSON.stringify(facts), /"BOTH"/);

  const unknownSource = createJiraSource({
    searchPage: async () => ({ issues: [raw("SPACE-ALL-UNKNOWN", [], "P1", { ...base, resolutiondate: "2026-01-01T12:00:00.000Z", status: { name: "Closed", statusCategory: { name: "Done" } } })], isLast: true }),
    fetchVersions: async () => [{ ...released, archived: false, releaseDate: "2026-01-01" }],
    fetchLockdownDates: async () => [],
  });
  const unknownFacts = await requestIssueFacts(request, unknownSource);
  assert.equal(unknownFacts.availability, "AVAILABLE");
  assert.equal(unknownFacts.points[0].created.issueCount, 1);
  assert.equal(unknownFacts.points[0].resolved.issueCount, 1);
  assert.equal(unknownFacts.unavailableReasons.length, 0);
});

test("issue facts populate source-backed aggregates, validate Game Areas, and support period totals", async () => {
  const base = { project: { key: "SPACE" }, issuetype: { name: "Bug" }, status: { name: "Open", statusCategory: { name: "To Do" } } };
  const source = createJiraSource({
    searchPage: async () => ({ issues: [
      raw("SPACE-AREA-PLAYER", [released], "P0", { ...base, components: [{ id: "12", name: "Gameplay" }], labels: [" CS "], created: "2025-12-31T10:00:00.000Z" }),
      raw("SPACE-UNASSIGNED-NONPLAYER", [released], "P2", { ...base, components: [], labels: [], created: "2025-12-31T10:00:00.000Z" }),
      raw("SPACE-UNKNOWN-LABELS", [released], "P3", { ...base, components: [], created: "2026-01-01T10:00:00.000Z" }),
      raw("SPACE-RESOLVED", [released, unreleased], "P1", { ...base, components: [], labels: ["cs-sm"], created: "2025-12-31T10:00:00.000Z", resolutiondate: "2026-01-01T12:00:00.000Z", resolution: { name: "Duplicate" }, status: { name: "Closed", statusCategory: { name: "Done" } } }),
      raw("SPACE-UNKNOWN-CONTEXT", [], "P1", { ...base, components: [], labels: [], created: "2025-12-31T10:00:00.000Z" }),
    ], isLast: true }),
    fetchVersions: async () => [{ ...released, archived: false, releaseDate: "2026-01-01" }],
    fetchLockdownDates: async () => [],
    fetchGameAreas: async () => [{ id: "12", name: "Gameplay", status: "ACTIVE" }],
  });
  const request = { game: "stumble-guys", context: "LIVE", from: "2026-01-01", to: "2026-01-01", metrics: ["open", "created", "resolved", "priority", "criticality", "aging", "gameArea", "playerFacing", "resolutionOutcome"], ageBuckets: [{ id: "new", minDays: 0, maxDaysExclusive: 1 }, { id: "aged", minDays: 1 }], includeIssueKeys: true };
  const daily = await requestIssueFacts({ ...request, granularity: "day" }, source);
  assert.equal(daily.availability, "AVAILABLE");
  assert.deepEqual(daily.points[0].open.includedIssueKeys, ["SPACE-AREA-PLAYER", "SPACE-UNASSIGNED-NONPLAYER", "SPACE-UNKNOWN-LABELS"]);
  assert.equal(daily.points[0].open.priorityCounts.P0, 1);
  assert.equal(daily.points[0].open.criticalityCounts.CRITICAL, 1);
  assert.deepEqual(daily.points[0].open.agingBuckets, { new: 1, aged: 2 });
  assert.deepEqual(daily.points[0].open.priorityAgeBucketCounts, {
    P0: { new: 0, aged: 1 }, P1: { new: 0, aged: 0 }, P2: { new: 0, aged: 1 },
    P3: { new: 1, aged: 0 }, SUB0: { new: 0, aged: 0 }, NONE: { new: 0, aged: 0 }, UNKNOWN: { new: 0, aged: 0 },
  });
  assert.equal(daily.points[0].gameAreas.areas[0].id, "stumble-guys:area:12");
  assert.equal(daily.points[0].gameAreas.unassignedIssueCount, 2);
  assert.equal(daily.points[0].playerFacing.playerFacingIssueCount, 1);
  assert.equal(daily.points[0].playerFacing.notPlayerFacingIssueCount, 1);
  assert.equal(daily.points[0].playerFacing.unknownIssueCount, 1);
  assert.deepEqual(daily.points[0].playerFacing.priorityAgeBucketCounts, {
    P0: { new: 0, aged: 1 }, P1: { new: 0, aged: 0 }, P2: { new: 0, aged: 0 },
    P3: { new: 0, aged: 0 }, SUB0: { new: 0, aged: 0 }, NONE: { new: 0, aged: 0 }, UNKNOWN: { new: 0, aged: 0 },
  });
  assert.equal(daily.points[0].resolved.resolutionOutcomeCounts.DUPLICATE, 1);
  assert.equal(daily.excludedIssues.some((issue) => issue.key === "SPACE-UNKNOWN-CONTEXT"), true);

  const filtered = await requestIssueFacts({ ...request, granularity: "period", gameAreaIds: ["stumble-guys:area:12"] }, source);
  assert.equal(filtered.points[0].period.to, "2026-01-01");
  assert.deepEqual(filtered.points[0].open.includedIssueKeys, ["SPACE-AREA-PLAYER"]);
  assert.deepEqual(filtered.points[0].open.priorityAgeBucketCounts.P0, { new: 0, aged: 1 });
  const invalid = await requestIssueFacts({ ...request, granularity: "day", gameAreaIds: ["another-game:area:12"] }, source);
  assert.equal(invalid.availability, "UNAVAILABLE");
  assert.match(invalid.unavailableReasons[0], /Unknown or cross-game/);
});

test("issue facts preserves source-evidence failure as unavailable rather than a zero-valued fact", async () => {
  const source = createJiraSource({
    searchPage: async () => ({ issues: [], isLast: true }),
    fetchVersions: async () => { throw new Error("version transport unavailable"); },
    fetchLockdownDates: async () => [],
  });
  const facts = await requestIssueFacts({ game: "stumble-guys", context: "LIVE", from: "2026-01-01", to: "2026-01-01", granularity: "day", metrics: ["open"] }, source);
  assert.equal(facts.availability, "UNAVAILABLE");
  assert.deepEqual(facts.points, []);
  assert.match(facts.unavailableReasons[0], /Historical source evidence is unavailable/);
});

test("issue facts priority-by-age cross-tabs retain strict DEV/LIVE selection in one bounded source read", async () => {
  const fields = (created, labels = []) => ({ project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], labels, created, status: { name: "Open", statusCategory: { name: "To Do" } } });
  let searchCalls = 0;
  const source = createJiraSource({
    searchPage: async () => { searchCalls += 1; return { issues: [
      raw("SPACE-MATRIX-DEV", [unreleased], "P1", fields("2025-12-29T10:00:00.000Z", ["cs"])),
      raw("SPACE-MATRIX-LIVE", [released], "P2", fields("2025-12-30T10:00:00.000Z")),
      raw("SPACE-MATRIX-MIXED", [released, unreleased], "P9", fields("2025-12-31T10:00:00.000Z", ["cs"])),
      raw("SPACE-MATRIX-UNKNOWN", [], "P0", fields("2025-12-31T10:00:00.000Z")),
    ], isLast: true }; },
    fetchVersions: async () => [{ ...released, archived: false, releaseDate: "2026-01-01" }],
    fetchLockdownDates: async () => [],
  });
  const request = { game: "stumble-guys", from: "2026-01-01", to: "2026-01-01", granularity: "day", metrics: ["open", "aging", "playerFacing"], ageBuckets: [{ id: "fresh", minDays: 0, maxDaysExclusive: 2 }, { id: "old", minDays: 2 }] };
  const live = await requestIssueFacts({ ...request, context: "LIVE" }, source);
  assert.equal(searchCalls, 1);
  assert.equal(live.points[0].open.issueCount, 2);
  assert.deepEqual(live.points[0].open.priorityAgeBucketCounts.P2, { fresh: 0, old: 1 });
  assert.deepEqual(live.points[0].open.priorityAgeBucketCounts.UNKNOWN, { fresh: 1, old: 0 });
  assert.deepEqual(live.points[0].open.priorityAgeBucketCounts.P1, { fresh: 0, old: 0 });
  assert.equal(live.points[0].playerFacing.playerFacingIssueCount, 1);
  assert.deepEqual(live.points[0].playerFacing.priorityAgeBucketCounts.UNKNOWN, { fresh: 1, old: 0 });
  assert.equal(live.excludedIssues.some((issue) => issue.key === "SPACE-MATRIX-UNKNOWN"), true);

  const dev = await requestIssueFacts({ ...request, context: "DEV" }, source);
  assert.equal(dev.points[0].open.issueCount, 1);
  assert.deepEqual(dev.points[0].open.priorityAgeBucketCounts.P1, { fresh: 0, old: 1 });
  assert.deepEqual(dev.points[0].open.priorityAgeBucketCounts.UNKNOWN, { fresh: 0, old: 0 });
  assert.equal(dev.points[0].playerFacing.playerFacingIssueCount, 0);
  assert.equal(dev.points[0].playerFacing.notPlayerFacingIssueCount, 1);
});

test("lifecycle facts use one bounded issue query, paginate changelogs, and return event totals", async () => {
  const base = { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], labels: [], status: { name: "Open", statusCategory: { name: "To Do" } } };
  const calls = { issues: 0, changelogs: [] };
  const histories = {
    "SPACE-LIFE-LIVE": [
      { created: "2026-10-14T22:30:00.000Z", items: [{ field: "status", fromString: "Open", toString: "Closed" }] },
      { created: "2026-10-15T00:30:00.000Z", items: [{ field: "status", fromString: "Closed", toString: "Open" }] },
      { created: "2026-10-15T10:00:00.000Z", items: [{ field: "status", fromString: "Open", toString: "Closed" }] },
      { created: "2026-10-15T16:00:00.000Z", items: [{ field: "status", fromString: "Closed", toString: "Open" }] },
    ],
    "SPACE-LIFE-MIXED": [{ created: "2026-10-15T09:00:00.000Z", items: [{ field: "status", fromString: "Open", toString: "Closed" }] }],
  };
  const source = createJiraSource({
    searchPage: async (request) => { calls.issues += 1; assert.match(request.jql, /updated >= "2026-10-14 00:00"/); assert.match(request.jql, /updated < "2026-10-17 00:00"/); return { issues: [
      raw("SPACE-LIFE-LIVE", [released], "P1", { ...base, created: "2026-10-01T00:00:00.000Z" }),
      raw("SPACE-LIFE-MIXED", [released, unreleased], "P2", { ...base, created: "2026-10-01T00:00:00.000Z" }),
      raw("SPACE-LIFE-DEV", [unreleased], "P2", { ...base, created: "2026-10-01T00:00:00.000Z" }),
      raw("SPACE-LIFE-UNKNOWN", [], "P0", { ...base, created: "2026-10-01T00:00:00.000Z" }),
    ], isLast: true }; },
    fetchIssueChangelog: async ({ issueKey, nextPageToken }) => {
      calls.changelogs.push(`${issueKey}:${nextPageToken ?? "first"}`);
      const values = histories[issueKey] ?? [];
      return issueKey === "SPACE-LIFE-LIVE" && !nextPageToken
        ? { histories: values.slice(0, 2), nextPageToken: "second", isLast: false }
        : { histories: nextPageToken ? values.slice(2) : values, isLast: true };
    },
  });
  const live = await requestLifecycleFacts({ game: "stumble-guys", context: "LIVE", from: "2026-10-14", to: "2026-10-16", granularity: "day", metrics: ["completed", "reopened", "timeToReopen"], includeIssueKeys: true }, source);
  assert.equal(calls.issues, 1);
  assert.deepEqual(calls.changelogs.sort(), ["SPACE-LIFE-LIVE:first", "SPACE-LIFE-LIVE:second", "SPACE-LIFE-MIXED:first"]);
  const fifteenth = live.points.find((point) => point.date === "2026-10-15");
  assert.equal(fifteenth.completed.issueCount, 3);
  assert.equal(fifteenth.reopened.issueCount, 2);
  assert.deepEqual(fifteenth.reopened.timeToReopen, { measuredEventCount: 2, unavailableEventCount: 0, totalHours: 8 });
  assert.equal(live.excludedIssueCounts.unknownContext, 1);
  assert.doesNotMatch(JSON.stringify(live), /rate|average|threshold|health/i);
  const period = await requestLifecycleFacts({ game: "stumble-guys", context: "LIVE", from: "2026-10-14", to: "2026-10-16", granularity: "period", metrics: ["completed", "reopened", "timeToReopen"] }, source);
  assert.equal(period.points[0].completed.issueCount, 3);
  assert.equal(period.points[0].reopened.timeToReopen.totalHours, 8);
  const dev = await requestLifecycleFacts({ game: "stumble-guys", context: "DEV", from: "2026-10-14", to: "2026-10-16", granularity: "day", metrics: ["completed"] }, source);
  assert.equal(dev.excludedIssueCounts.unknownContext, 1);
  assert.equal(dev.points.find((point) => point.date === "2026-10-15").completed.issueCount, 0);
});

test("lifecycle facts fail closed for missing changelog transport and report partial changelog evidence", async () => {
  const base = { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], labels: [], created: "2026-10-01T00:00:00.000Z", status: { name: "Open", statusCategory: { name: "To Do" } } };
  const missing = createJiraSource({ searchPage: async () => ({ issues: [], isLast: true }) });
  const request = { game: "stumble-guys", context: "LIVE", from: "2026-10-14", to: "2026-10-14", granularity: "day", metrics: ["completed", "reopened", "timeToReopen"] };
  const unavailable = await requestLifecycleFacts(request, missing);
  assert.equal(unavailable.availability, "UNAVAILABLE");
  assert.match(unavailable.unavailableReasons[0], /fetchIssueChangelog/);
  const partial = createJiraSource({
    searchPage: async () => ({ issues: [raw("SPACE-LIFE-OK", [released], "P1", base), raw("SPACE-LIFE-NO-COMPLETION", [released], "P1", base), raw("SPACE-LIFE-MISSING", [released], "P1", base)], isLast: true }),
    fetchIssueChangelog: async ({ issueKey }) => {
      if (issueKey === "SPACE-LIFE-MISSING") throw new Error("not authorized for this issue");
      if (issueKey === "SPACE-LIFE-NO-COMPLETION") return { histories: [{ created: "2026-10-14T10:00:00.000Z", items: [{ field: "status", fromString: "Closed", toString: "Open" }] }, { created: null, items: [{ field: "status", fromString: "Open", toString: "Closed" }] }], isLast: true };
      return { histories: [{ created: "2026-10-14T09:00:00.000Z", items: [{ field: "status", fromString: "Open", toString: "Closed" }] }], isLast: true };
    },
  });
  const result = await requestLifecycleFacts(request, partial);
  assert.equal(result.availability, "PARTIALLY_AVAILABLE");
  assert.equal(result.points[0].completed.issueCount, 1);
  assert.deepEqual(result.points[0].reopened.timeToReopen, { measuredEventCount: 0, unavailableEventCount: 1, totalHours: 0, unavailableReasons: ["no valid preceding completion is available"] });
  assert.match(result.unavailableReasons[0], /SPACE-LIFE-MISSING/);
});

test("cycle-time facts return bounded, timezone-aware priority totals without averages", async () => {
  const base = { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], status: { name: "Closed", statusCategory: { name: "Done" } } };
  let issueCalls = 0;
  const source = createJiraSource({
    searchPage: async (request) => { issueCalls += 1; assert.match(request.jql, /resolutiondate >= "2026-10-14 00:00"/); assert.match(request.jql, /resolutiondate < "2026-10-17 00:00"/); assert.equal(request.fields.includes("labels"), false); return { issues: [
      raw("SPACE-CYCLE-FACT-LIVE", [released], "P0", { ...base, created: "2026-10-13T23:30:00.000Z", resolutiondate: "2026-10-14T23:30:00.000Z", changelog: { histories: [{ created: "2026-10-14T10:00:00.000Z", items: [{ field: "status", fromString: "Closed", toString: "Open" }] }] } }),
      raw("SPACE-CYCLE-FACT-MIXED", [released, unreleased], "P1", { ...base, created: "2026-10-14T00:00:00.000Z", resolutiondate: "2026-10-15T10:00:00.000Z" }),
      raw("SPACE-CYCLE-FACT-DEV", [unreleased], "P2", { ...base, created: "2026-10-14T00:00:00.000Z", resolutiondate: "2026-10-15T10:00:00.000Z" }),
      raw("SPACE-CYCLE-FACT-MISSING", [released], "P3", { ...base, created: null, resolutiondate: "2026-10-15T10:00:00.000Z" }),
      raw("SPACE-CYCLE-FACT-ORDER", [released], "P1", { ...base, created: "2026-10-16T10:00:00.000Z", resolutiondate: "2026-10-15T10:00:00.000Z" }),
      raw("SPACE-CYCLE-FACT-INVALID", [released], "P2", { ...base, created: "2026-10-14T00:00:00.000Z", resolutiondate: "not-a-timestamp" }),
      raw("SPACE-CYCLE-FACT-UNKNOWN", [], "P0", { ...base, created: "2026-10-14T00:00:00.000Z", resolutiondate: "2026-10-15T10:00:00.000Z" }),
    ], isLast: true }; },
  });
  const request = { game: "stumble-guys", context: "LIVE", from: "2026-10-14", to: "2026-10-16", granularity: "day", includeIssueKeys: true };
  const daily = await requestCycleTimeFacts(request, source);
  assert.equal(issueCalls, 1);
  assert.equal(daily.availability, "PARTIALLY_AVAILABLE");
  const fifteenth = daily.points.find((point) => point.date === "2026-10-15");
  assert.deepEqual(fifteenth.overall, { measuredIssueCount: 2, unavailableIssueCount: 2, totalHours: 58, measuredIssueKeys: ["SPACE-CYCLE-FACT-LIVE", "SPACE-CYCLE-FACT-MIXED"], unavailableIssueKeys: ["SPACE-CYCLE-FACT-MISSING", "SPACE-CYCLE-FACT-ORDER"] });
  assert.deepEqual(fifteenth.byPriority.P0, { measuredIssueCount: 1, unavailableIssueCount: 0, totalHours: 24, measuredIssueKeys: ["SPACE-CYCLE-FACT-LIVE"], unavailableIssueKeys: [] });
  assert.equal(fifteenth.byPriority.P2.measuredIssueCount, 0);
  assert.equal(fifteenth.byPriority.UNKNOWN.totalHours, 0);
  assert.equal(daily.excludedIssueCounts.unknownContext, 1);
  assert.equal(daily.unassignedUnavailableIssueCount, 1);
  assert.match(daily.unavailableReasons[0], /resolutiondate is invalid/);
  assert.doesNotMatch(JSON.stringify(daily), /average|rate|threshold|rating|health/i);
  const period = await requestCycleTimeFacts({ ...request, granularity: "period", includeIssueKeys: false }, source);
  assert.deepEqual(period.points[0].overall, { measuredIssueCount: 2, unavailableIssueCount: 3, totalHours: 58 });
  const dev = await requestCycleTimeFacts({ ...request, context: "DEV", includeIssueKeys: false }, source);
  assert.equal(dev.points.find((point) => point.date === "2026-10-15").overall.measuredIssueCount, 1);
});

test("cycle-time facts fail closed when the bounded source query is unavailable", async () => {
  const source = createJiraSource({ searchPage: async () => { throw new Error("transport unavailable"); } });
  const result = await requestCycleTimeFacts({ game: "stumble-guys", context: "LIVE", from: "2026-10-14", to: "2026-10-14", granularity: "day" }, source);
  assert.equal(result.availability, "UNAVAILABLE");
  assert.match(result.unavailableReasons[0], /Issue source is unavailable/);
});

test("cycle-time facts ALL returns Reader-defined critical totals without environment filtering", async () => {
  const base = { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], status: { name: "Closed", statusCategory: { name: "Done" } }, resolutiondate: "2026-10-15T10:00:00.000Z" };
  let issueRequests = 0;
  const source = createJiraSource({
    searchPage: async () => { issueRequests += 1; return { issues: [
      raw("SPACE-TTF-LIVE", [released], "P1", { ...base, created: "2026-10-14T10:00:00.000Z" }),
      raw("SPACE-TTF-DEV", [unreleased], "P0", { ...base, created: "2026-10-13T10:00:00.000Z" }),
      raw("SPACE-TTF-UNKNOWN", [], "P1", { ...base, created: "2026-10-14T22:00:00.000Z" }),
      raw("SPACE-TTF-NONCRITICAL", [released], "P2", { ...base, created: "2026-10-14T10:00:00.000Z" }),
      raw("SPACE-TTF-MISSING", [released], "P1", { ...base, created: null }),
      raw("SPACE-TTF-INELIGIBLE", [released], "P1", { ...base, components: [{ name: "Toolbox" }], created: "2026-10-14T10:00:00.000Z" }),
    ], isLast: true }; },
  });
  const request = { game: "stumble-guys", context: "ALL", from: "2026-10-15", to: "2026-10-15", granularity: "period", classificationPerspective: "CURRENT", includeIssueKeys: false };
  const all = await requestCycleTimeFacts(request, source);
  assert.equal(issueRequests, 1);
  assert.deepEqual(all.points[0].critical, { availability: "PARTIALLY_AVAILABLE", measuredIssueCount: 3, unavailableIssueCount: 1, totalHours: 84, unavailableReasons: ["created is unavailable"] });
  assert.equal(Object.hasOwn(all.points[0].critical, "measuredIssueKeys"), false);
  assert.equal(Object.hasOwn(all.points[0].critical, "unavailableIssueKeys"), false);
  assert.equal(all.excludedIssueCounts.unknownContext, 0);
  assert.equal(all.excludedIssueCounts.ineligible, 1);
  assert.equal(all.points[0].critical.totalHours / all.points[0].critical.measuredIssueCount, 28);
  const dev = await requestCycleTimeFacts({ ...request, context: "DEV" }, source);
  assert.equal(dev.points[0].critical.measuredIssueCount, 1);
  const live = await requestCycleTimeFacts({ ...request, context: "LIVE" }, source);
  assert.equal(live.points[0].critical.measuredIssueCount, 1);
});

test("CURRENT issue history does not request historical state, while HISTORICAL fails closed without it", async () => {
  const source = createJiraSource({
    searchPage: async () => ({ issues: [raw("SPACE-HISTORY-UNKNOWN", [released], "P1", { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], labels: [], created: "2026-01-01T00:00:00.000Z" })], isLast: true }),
    fetchVersions: async () => [{ ...released, archived: false, releaseDate: "2026-01-01" }],
    fetchLockdownDates: async () => [{ version_id: released.id, lockdown_date: "2025-12-20" }],
  });
  const current = await requestIssueHistory({ game: "stumble-guys", context: "LIVE", from: "2026-01-01", to: "2026-01-01", granularity: "day", metrics: ["open"] }, source);
  assert.equal(current.availability, "AVAILABLE");
  assert.equal(current.classificationPerspective, "CURRENT");
  assert.match(current.evidence.contextPolicy, /Current Reader/);
  const historical = await requestIssueHistory({ game: "stumble-guys", context: "LIVE", from: "2026-01-01", to: "2026-01-01", granularity: "day", metrics: ["open"], classificationPerspective: "HISTORICAL" }, source);
  assert.equal(historical.availability, "UNAVAILABLE");
  assert.match(historical.unavailableReasons[0], /Historical source evidence/);
});

test("cycle time uses calendar elapsed time from Jira created to final resolutiondate", () => {
  const issue = translateStumbleGuysIssue(raw("SPACE-CYCLE", [released], "P1", {
    project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [],
    created: "2026-10-01T10:00:00.000Z", resolutiondate: "2026-10-03T04:30:00.000Z",
    status: { name: "Closed", statusCategory: { name: "Done" } },
  }));
  assert.deepEqual(issue.lifecycle.cycleTime, {
    state: "AVAILABLE", measurement: "created_to_final_resolution", valueHours: 42.5, valueDays: 1.77,
    startedAt: "2026-10-01T10:00:00.000Z", endedAt: "2026-10-03T04:30:00.000Z", reason: null,
    evidence: issue.lifecycle.cycleTime.evidence,
  });
  assert.equal(isNormalizedIssue(issue), true);
});

test("cycle time preserves specific unavailable reasons and uses final resolution after a reopen", () => {
  const base = { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [] };
  const unresolved = translateStumbleGuysIssue(raw("SPACE-CYCLE-OPEN", [released], "P1", base));
  const missingCreated = translateStumbleGuysIssue(raw("SPACE-CYCLE-NO-CREATED", [released], "P1", { ...base, created: null, resolutiondate: "2026-10-03T04:30:00.000Z" }));
  const invalidOrder = translateStumbleGuysIssue(raw("SPACE-CYCLE-ORDER", [released], "P1", { ...base, created: "2026-10-04T00:00:00.000Z", resolutiondate: "2026-10-03T00:00:00.000Z" }));
  const reopenedFinallyResolved = translateStumbleGuysIssue(raw("SPACE-CYCLE-REOPENED", [released], "P1", { ...base, created: "2026-10-01T00:00:00.000Z", resolutiondate: "2026-10-05T00:00:00.000Z", changelog: { histories: [{ created: "2026-10-02T00:00:00.000Z", items: [{ field: "status", fromString: "Closed", toString: "Open" }] }] } }));
  assert.equal(unresolved.lifecycle.cycleTime.state, "UNAVAILABLE");
  assert.match(unresolved.lifecycle.cycleTime.reason, /unresolved/);
  assert.equal(missingCreated.lifecycle.cycleTime.reason, "created is unavailable");
  assert.equal(invalidOrder.lifecycle.cycleTime.reason, "resolutiondate is earlier than created");
  assert.equal(reopenedFinallyResolved.lifecycle.cycleTime.valueHours, 96);
});

test("cycle-time average supports strict LIVE and DEV selections, excludes unavailable values, and supports source-backed requests", async () => {
  const fields = (created, resolutiondate) => ({ project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], created, resolutiondate, status: { name: "Closed", statusCategory: { name: "Done" } } });
  const live = translateStumbleGuysIssue(raw("SPACE-CYCLE-LIVE", [released], "P1", fields("2026-10-01T00:00:00.000Z", "2026-10-02T00:00:00.000Z")));
  const mixed = translateStumbleGuysIssue(raw("SPACE-CYCLE-MIXED", [released, unreleased], "P1", fields("2026-10-01T00:00:00.000Z", "2026-10-03T00:00:00.000Z")));
  const unavailable = translateStumbleGuysIssue(raw("SPACE-CYCLE-UNAVAILABLE", [released], "P1", { ...fields("2026-10-01T00:00:00.000Z", null), status: { name: "Open", statusCategory: { name: "To Do" } } }));
  const dev = translateStumbleGuysIssue(raw("SPACE-CYCLE-DEV", [unreleased], "P1", fields("2026-10-01T00:00:00.000Z", "2026-10-04T00:00:00.000Z")));
  const summary = summarizeAverageCycleTime({ game: "stumble-guys", context: "LIVE", issues: [live, mixed, unavailable, dev], from: "2026-10-01", to: "2026-10-03" });
  assert.deepEqual(summary.includedIssueKeys, ["SPACE-CYCLE-LIVE", "SPACE-CYCLE-MIXED"]);
  assert.equal(summary.eligibleIssueCount, 3);
  assert.equal(summary.measuredIssueCount, 2);
  assert.equal(summary.unavailableIssueCount, 1);
  assert.equal(summary.averageHours, 36);
  assert.match(summary.excludedIssues[0].reason, /unresolved/);
  const devSummary = summarizeAverageCycleTime({ game: "stumble-guys", context: "DEV", issues: [live, mixed, unavailable, dev] });
  assert.deepEqual(devSummary.includedIssueKeys, ["SPACE-CYCLE-DEV"]);
  assert.equal(devSummary.eligibleIssueCount, 1);
  assert.equal(devSummary.measuredIssueCount, 1);
  assert.equal(devSummary.averageHours, 72);
  const source = createJiraSource({ searchPage: async () => ({ issues: [raw("SPACE-CYCLE-SOURCE", [released], "P1", fields("2026-10-01T00:00:00.000Z", "2026-10-02T12:00:00.000Z"))], isLast: true }) });
  const sourced = await requestAverageCycleTime({ game: "stumble-guys", context: "LIVE" }, source);
  assert.equal(sourced.measuredIssueCount, 1);
  assert.equal(sourced.averageHours, 36);
  const devSource = createJiraSource({ searchPage: async () => ({ issues: [raw("SPACE-CYCLE-DEV-SOURCE", [unreleased], "P1", fields("2026-10-01T00:00:00.000Z", "2026-10-02T12:00:00.000Z"))], isLast: true }) });
  const sourcedDev = await requestAverageCycleTime({ game: "stumble-guys", context: "DEV" }, devSource);
  assert.equal(sourcedDev.measuredIssueCount, 1);
  assert.equal(sourcedDev.averageHours, 36);
});

test("game-agnostic cycle-time request owns one-sided and two-sided resolutiondate JQL windows", async () => {
  const fields = { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], created: "2026-10-01T00:00:00.000Z", resolutiondate: "2026-10-02T00:00:00.000Z", status: { name: "Closed", statusCategory: { name: "Done" } } };
  const requests = [];
  const source = createJiraSource({ searchPage: async (request) => { requests.push(request); return { issues: [raw("SPACE-GENERIC-CYCLE", [released], "P1", fields)], isLast: true }; } });
  const fromOnly = await requestAverageCycleTime({ game: "stumble-guys", context: "LIVE", from: "2026-10-01" }, source);
  assert.equal(fromOnly.game, "stumble-guys");
  assert.match(requests[0].jql, /resolutiondate >= "2026-10-01 00:00"/);
  assert.doesNotMatch(requests[0].jql, /resolutiondate <=/);
  await requestAverageCycleTime({ game: "stumble-guys", context: "LIVE", to: "2026-10-02" }, source);
  assert.doesNotMatch(requests[1].jql, /resolutiondate >=/);
  assert.match(requests[1].jql, /resolutiondate < "2026-10-03 00:00"/);
  const bounded = await requestAverageCycleTime({ game: "stumble-guys", context: "LIVE", from: "2026-10-01", to: "2026-10-02" }, source);
  assert.match(requests[2].jql, /resolutiondate >= "2026-10-01 00:00"/);
  assert.match(requests[2].jql, /resolutiondate < "2026-10-03 00:00"/);
  assert.equal(bounded.measuredIssueCount, 1);
  const direct = summarizeAverageCycleTime({ game: "stumble-guys", context: "LIVE", issues: [translateStumbleGuysIssue(raw("SPACE-OUTSIDE", [released], "P1", { ...fields, resolutiondate: "2026-10-04T00:00:00.000Z" }))], to: "2026-10-02" });
  assert.equal(direct.measuredIssueCount, 0);
  assert.equal(direct.excludedIssues[0].reason, "resolutiondate is outside the requested date window");
});

test("generic cycle-time selection excludes UNKNOWN without a game-specific public wrapper", async () => {
  const fields = { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], created: "2026-10-01T00:00:00.000Z", resolutiondate: "2026-10-02T00:00:00.000Z", status: { name: "Closed", statusCategory: { name: "Done" } } };
  const unknown = translateStumbleGuysIssue(raw("SPACE-CYCLE-UNKNOWN", [], "P1", fields));
  const live = translateStumbleGuysIssue(raw("SPACE-CYCLE-LIVE-WRAPPER", [released], "P1", fields));
  const direct = summarizeAverageCycleTime({ game: "stumble-guys", context: "LIVE", issues: [unknown, live] });
  assert.deepEqual(direct.includedIssueKeys, ["SPACE-CYCLE-LIVE-WRAPPER"]);
  const source = createJiraSource({ searchPage: async () => ({ issues: [raw("SPACE-CYCLE-GENERIC", [released], "P1", fields)], isLast: true }) });
  const response = await requestAverageCycleTime({ game: "stumble-guys", context: "LIVE" }, source);
  assert.equal(response.game, "stumble-guys");
  assert.equal(response.measuredIssueCount, 1);
});

test("reporting windows use Madrid local midnights and preserve daylight-saving UTC provenance", () => {
  const winter = resolveReportingWindow({ startDate: "2026-01-15", endDate: "2026-01-15", timezone: "Europe/Madrid", asOfDate: "2026-01-16", extractionTimestamp: "2026-01-16T12:00:00.000Z" });
  assert.equal(winter.startInclusive, "2026-01-14T23:00:00.000Z");
  assert.equal(winter.endExclusive, "2026-01-15T23:00:00.000Z");
  const summer = resolveReportingWindow({ startDate: "2026-07-15", endDate: "2026-07-15", timezone: "Europe/Madrid", asOfDate: "2026-07-16", extractionTimestamp: "2026-07-16T12:00:00.000Z" });
  assert.equal(summer.startInclusive, "2026-07-14T22:00:00.000Z");
  assert.equal(summer.endExclusive, "2026-07-15T22:00:00.000Z");
  const dst = resolveReportingWindow({ startDate: "2026-03-29", endDate: "2026-03-29", timezone: "Europe/Madrid", asOfDate: "2026-03-30", extractionTimestamp: "2026-03-30T12:00:00.000Z" });
  assert.equal(dst.startInclusive, "2026-03-28T23:00:00.000Z");
  assert.equal(dst.endExclusive, "2026-03-29T22:00:00.000Z");
  assert.equal(dst.timezone, "Europe/Madrid");
});

test("cycle-time results record reproducible Madrid reporting provenance", () => {
  const fields = { project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], created: "2026-03-28T20:00:00.000Z", resolutiondate: "2026-03-29T21:00:00.000Z", status: { name: "Closed", statusCategory: { name: "Done" } } };
  const result = summarizeAverageCycleTime({ game: "stumble-guys", context: "LIVE", issues: [translateStumbleGuysIssue(raw("SPACE-TZ", [released], "P1", fields))], from: "2026-03-29", to: "2026-03-29", timezone: "Europe/Madrid", asOfDate: "2026-03-30", extractionTimestamp: "2026-03-30T12:00:00.000Z" });
  assert.deepEqual(result.timeBoundary, { timezone: "Europe/Madrid", asOfDate: "2026-03-30", startDate: "2026-03-29", endDate: "2026-03-29", startInclusive: "2026-03-28T23:00:00.000Z", endExclusive: "2026-03-29T22:00:00.000Z", endExclusiveDate: "2026-03-30", extractionTimestamp: "2026-03-30T12:00:00.000Z" });
  assert.equal(result.measuredIssueCount, 1);
});
