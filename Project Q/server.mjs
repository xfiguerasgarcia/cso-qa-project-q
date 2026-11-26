import http from "node:http";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  getReaderIssues,
  getReaderIssueFacts,
  getReaderCycleTimeFacts,
  getReaderLifecycleFacts,
  getReaderGameAreas,
  getReaderPriorityDimensions,
  getReaderReleases,
  getReaderReleaseIssueSubset,
  getReaderSourceStatus,
} from "./reader-gateway.mjs";
import {
  adaptReaderAgingPoint,
  adaptReaderCreatedResolvedPoint,
  adaptReaderCycleTimePoint,
  adaptReaderFixQualityPoints,
  adaptReaderGameAreas,
  adaptReaderPriorityAgingPoint,
  adaptReaderPriorityPoint,
  adaptReaderResolutionOutcomePoints,
} from "./reader-fact-dashboard-adapters.mjs";
import { createReaderHealthCardContext } from "./reader-health-card-context.mjs";
import {
  getReaderUnsupportedDashboardReason,
  resolveReaderDashboardRoute,
} from "./reader-dashboard-routing.mjs";
import {
  createReaderGameAreaDimensions,
  createReaderReleaseMarkers,
  getReaderGameAreaDisplayName,
} from "./reader-display-dimensions.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, "public");
const dataDir = path.join(publicDir, "data");
const snapshotDir = path.join(__dirname, "data");
const snapshotFile = path.join(snapshotDir, "open_bug_snapshots.json");
const releaseFile = path.join(snapshotDir, "release_versions.json");
const createdResolvedFile = path.join(snapshotDir, "created_resolved_snapshots.json");
const livePriorityFile = path.join(snapshotDir, "live_priority_snapshots.json");
const ageDistributionFile = path.join(snapshotDir, "age_distribution_snapshots.json");
const priorityAgeFile = path.join(snapshotDir, "priority_age_snapshots.json");
const resolutionSpeedFile = path.join(snapshotDir, "resolution_speed_snapshots.json");
const componentHotspotFile = path.join(snapshotDir, "component_hotspot_snapshots.json");
const fixQualityFile = path.join(snapshotDir, "fix_quality_snapshots.json");
const leakageRiskFile = path.join(snapshotDir, "leakage_risk_snapshots.json");
const resolutionOutcomeFile = path.join(snapshotDir, "resolution_outcome_snapshots.json");
const playerFacingFile = path.join(snapshotDir, "player_facing_defect_concentration_snapshots.json");
const spaceLiveDevSnapshotFile = path.join(snapshotDir, "space_live_dev_snapshots.json");
const diceReleaseCalendarFile = path.join(snapshotDir, "dice_release_calendar.json");
const scrabbleReleaseCalendarFile = path.join(snapshotDir, "scrabble_release_calendar.json");
const scrabble2ReleaseCalendarFile = path.join(snapshotDir, "scrabble_2_release_calendar.json");
const wofReleaseCalendarFile = path.join(snapshotDir, "wof_release_calendar.json");
const diceFeatureGlossaryFile = path.join(snapshotDir, "dice_feature_glossary.json");
const componentHotspotSnapshotVersion = 2;
const diceFeatureHotspotSnapshotVersion = 3;
const scrabbleGoReaderLeakageRiskSnapshotVersion = "scrabble-go-reader-leakage-risk-v1";
const scrabble2ReaderLeakageRiskSnapshotVersion = "scrabble-2-reader-leakage-risk-v1";
const wofReaderLeakageRiskSnapshotVersion = "wheel-of-fortune-reader-leakage-risk-v1";
const spaceProjectKey = "SPACE";
const diceProjectKey = "DICEPROJ";
const scrabbleProjectKey = "SCR";
const scrabble2ScopeKey = "SCR2";
const wofProjectKey = "WOF";
const spaceLiveDevQueryDefinitionVersion = "space-live-dev-v1-2026-08-04";
const spaceReaderOpenDefectSnapshotVersion = "space-reader-open-defect-v5-2026-11-05";
const diceLiveDevQueryDefinitionVersion = "dice-live-dev-v3-2026-09-18";
const dicePriorityDefinitionVersion = "dice-priority-v1-2026-09-15";
const scrabbleLiveDevQueryDefinitionVersion = "scr-live-dev-v2-2026-09-21";
const scrabblePriorityDefinitionVersion = "scr-priority-v2-2026-09-18";
const scrabbleResolutionOutcomeDefinitionVersion = "scr-resolution-outcome-v1-2026-09-18";
const diceResolutionOutcomeDefinitionVersion = "dice-resolution-outcome-v1-2026-09-18";
const diceFixQualityDefinitionVersion = "dice-fix-quality-v1-2026-09-21";
const scrabbleFixQualityDefinitionVersion = "scr-fix-quality-v1-2026-09-21";
const wofLiveDevQueryDefinitionVersion = "wof-live-dev-v4-2026-10-01";
const wofPriorityDefinitionVersion = "wof-priority-v1-2026-10-01";
const wofResolutionOutcomeDefinitionVersion = "wof-resolution-outcome-v1-2026-10-01";
const wofFixQualityDefinitionVersion = "wof-fix-quality-v1-2026-10-01";
const diceAsanaReleasesProjectId = "1209554880845130";
const diceFeatureGlossaryConfluencePageId = "484180997";
const scrabbleConfluenceReleasesPageId = "101555866";
const wofConfluenceBuildsPageId = "669255125";
const spaceLeakageRiskSnapshotVersion = "space-leakage-risk-v1-2026-08-04";
const spaceReaderLeakageRiskSnapshotVersion = "space-reader-leakage-risk-v3-2026-11-05";
const diceLeakageRiskSnapshotVersion = "dice-leakage-risk-v2-2026-09-18";
const diceReaderLeakageRiskSnapshotVersion = "dice-reader-leakage-risk-v1-2026-11-06";
const scrabbleLeakageRiskSnapshotVersion = "scr-leakage-risk-v1-2026-09-18";
const wofLeakageRiskSnapshotVersion = "wof-leakage-risk-v1-2026-10-01";
const spacePlayerFacingDefinitionVersion = "space-player-facing-v1-2026-08-05";
const structuredDataRequiredMessage = "Structured data input is required. Please reach out to the CSO team for more information";
const cache = new Map();
const backfillTasks = new Map();
const diceReleaseContextCache = new Map();
const scrabbleReleaseCalendarCache = new Map();
const diceFeatureGlossaryCache = new Map();
const scrabbleClassificationReleaseNames = new Map();
let wofReleaseCalendarCache = null;
let wofReleaseContext = null;
let wofLeakageSelectionCache = null;
const leakageDenominatorCache = new Map();
let diceJiraVersionsCache = null;
let diceReleaseCalendarCache = null;
let diceJiraVersionsTask = null;
let diceReleaseCalendarTask = null;
let snapshotWriteQueue = Promise.resolve();
let createdResolvedWriteQueue = Promise.resolve();
let livePriorityWriteQueue = Promise.resolve();
let ageDistributionWriteQueue = Promise.resolve();
let priorityAgeWriteQueue = Promise.resolve();
let resolutionSpeedWriteQueue = Promise.resolve();
let componentHotspotWriteQueue = Promise.resolve();
let fixQualityWriteQueue = Promise.resolve();
let leakageRiskWriteQueue = Promise.resolve();
let resolutionOutcomeWriteQueue = Promise.resolve();
let playerFacingWriteQueue = Promise.resolve();
let spaceLiveDevWriteQueue = Promise.resolve();
const defaultTrendMonths = 1;
const dayMs = 24 * 60 * 60 * 1000;
const releaseCacheMs = 24 * 60 * 60 * 1000;
const backfillBatchSize = 8;
const minimumLeakageSampleSize = 20;
const priorityBuckets = [
  { key: "none", label: "None", className: "none" },
  { key: "p3", label: "P3", className: "p3" },
  { key: "p2", label: "P2", className: "p2" },
  { key: "p1", label: "P1", className: "p1" },
  { key: "p0", label: "P0", className: "p0" },
];
const dicePriorityBuckets = [
  { key: "none", label: "None", className: "none" },
  { key: "trivial", label: "Trivial", className: "trivial" },
  { key: "p3", label: "Minor", className: "p3" },
  { key: "p2", label: "Major", className: "p2" },
  { key: "p1", label: "Critical", className: "p1" },
  { key: "p0", label: "Blocker", className: "p0" },
];
const scrabblePriorityBuckets = [
  { key: "none", label: "None", className: "none" },
  { key: "p3", label: "P3 / Minor", jiraPriority: "P3 / Minor", className: "p3" },
  { key: "p2", label: "P2 / Normal", jiraPriority: "P2 / Normal", className: "p2" },
  { key: "p1", label: "P1 / Important", jiraPriority: "P1 / Important", className: "p1" },
  { key: "blocker", label: "Blocker", jiraPriority: "Blocker", className: "blocker" },
  { key: "p0", label: "P0 / Critical", jiraPriority: "P0 / Critical", className: "p0" },
];
const wofPriorityBuckets = [
  { key: "none", label: "None", className: "none" },
  { key: "trivial", label: "Trivial", jiraPriority: "Trivial", className: "trivial" },
  { key: "p3", label: "Minor", jiraPriority: "Minor", className: "p3" },
  { key: "p2", label: "Major / Medium", jiraPriorities: ["Major", "Medium"], className: "p2" },
  { key: "p1", label: "Critical", jiraPriority: "Critical", className: "p1" },
  { key: "p0", label: "Blocker", jiraPriority: "Blocker", className: "p0" },
];
const ageBuckets = [
  { key: "d180Plus", label: "180d+" },
  { key: "d90To180", label: "90-180d" },
  { key: "d30To90", label: "30-90d" },
  { key: "lt30", label: "<30d" },
];
// These are display bucket definitions owned by Project Q. Reader receives
// them as requested factual buckets and returns counts; it does not score or
// rate the result.
const readerAgeBucketDefinitions = [
  { id: "lt30", minDays: 0, maxDaysExclusive: 30 },
  { id: "d30To90", minDays: 30, maxDaysExclusive: 90 },
  { id: "d90To180", minDays: 90, maxDaysExclusive: 180 },
  { id: "d180Plus", minDays: 180 },
];
const readerPlayerFacingAgeBucketDefinitions = [
  { id: "lt3", minDays: 0, maxDaysExclusive: 3 },
  { id: "d3To7", minDays: 3, maxDaysExclusive: 7 },
  { id: "d7To30", minDays: 7, maxDaysExclusive: 30 },
  { id: "gt30", minDays: 30 },
];
const priorityAgeBuckets = [
  { key: "lt30", label: "<30d" },
  { key: "d30To90", label: "30-90d" },
  { key: "d90To180", label: "90-180d" },
  { key: "d180Plus", label: "180d+" },
];
const priorityAgePriorities = [
  { key: "p0", label: "P0 / Blocker", shortLabel: "P0", jiraPriority: "P0", className: "p0" },
  { key: "p1", label: "P1 / Critical", shortLabel: "P1", jiraPriority: "P1", className: "p1" },
  { key: "p2", label: "P2 / Major", shortLabel: "P2", jiraPriority: "P2", className: "p2" },
  { key: "p3", label: "P3 / Minor", shortLabel: "P3", jiraPriority: "P3", className: "p3" },
];
const dicePriorityAgePriorities = [
  { key: "p0", label: "Blocker", shortLabel: "Blocker", jiraPriority: "Blocker", className: "p0" },
  { key: "p1", label: "Critical", shortLabel: "Critical", jiraPriority: "Critical", className: "p1" },
  { key: "p2", label: "Major", shortLabel: "Major", jiraPriority: "Major", className: "p2" },
  { key: "p3", label: "Minor", shortLabel: "Minor", jiraPriority: "Minor", className: "p3" },
  { key: "trivial", label: "Trivial", shortLabel: "Trivial", jiraPriority: "Trivial", className: "trivial" },
];
const scrabblePriorityAgePriorities = [
  { key: "p0", label: "P0 / Critical", shortLabel: "P0", jiraPriority: "P0 / Critical", className: "p0" },
  { key: "blocker", label: "Blocker", shortLabel: "Blocker", jiraPriority: "Blocker", className: "blocker" },
  { key: "p1", label: "P1 / Important", shortLabel: "P1", jiraPriority: "P1 / Important", className: "p1" },
  { key: "p2", label: "P2 / Normal", shortLabel: "P2", jiraPriority: "P2 / Normal", className: "p2" },
  { key: "p3", label: "P3 / Minor", shortLabel: "P3", jiraPriority: "P3 / Minor", className: "p3" },
];
const wofPriorityAgePriorities = [
  { key: "p0", label: "Blocker", shortLabel: "Blocker", jiraPriority: "Blocker", className: "p0" },
  { key: "p1", label: "Critical", shortLabel: "Critical", jiraPriority: "Critical", className: "p1" },
  { key: "p2", label: "Major / Medium", shortLabel: "Major / Medium", jiraPriorities: ["Major", "Medium"], className: "p2" },
  { key: "p3", label: "Minor", shortLabel: "Minor", jiraPriority: "Minor", className: "p3" },
  { key: "trivial", label: "Trivial", shortLabel: "Trivial", jiraPriority: "Trivial", className: "trivial" },
];
const cyclePriorityBuckets = [
  { key: "p0", label: "P0", className: "p0" },
  { key: "p1", label: "P1", className: "p1" },
  { key: "p2", label: "P2", className: "p2" },
  { key: "p3", label: "P3", className: "p3" },
];
const diceCyclePriorityBuckets = [
  { key: "p0", label: "Blocker", className: "p0" },
  { key: "p1", label: "Critical", className: "p1" },
  { key: "p2", label: "Major", className: "p2" },
  { key: "p3", label: "Minor", className: "p3" },
  { key: "trivial", label: "Trivial", className: "trivial" },
];
const scrabbleCyclePriorityBuckets = [
  { key: "p0", label: "P0 / Critical", className: "p0" },
  { key: "blocker", label: "Blocker", className: "blocker" },
  { key: "p1", label: "P1 / Important", className: "p1" },
  { key: "p2", label: "P2 / Normal", className: "p2" },
  { key: "p3", label: "P3 / Minor", className: "p3" },
];
const wofCyclePriorityBuckets = [
  { key: "p0", label: "Blocker", className: "p0" },
  { key: "p1", label: "Critical", className: "p1" },
  { key: "p2", label: "Major / Medium", className: "p2" },
  { key: "p3", label: "Minor", className: "p3" },
  { key: "trivial", label: "Trivial", className: "trivial" },
];
const leakagePriorityBuckets = [
  { key: "p0", label: "P0" },
  { key: "p1", label: "P1" },
  { key: "p2", label: "P2" },
  { key: "p3", label: "P3" },
];
const leakageAgeBuckets = [
  { key: "lt3", label: "<3d" },
  { key: "d3To7", label: "3d-7d" },
  { key: "d7To30", label: "7d-30d" },
  { key: "gt30", label: ">30d" },
];
const playerFacingLabels = ["cs", "cs-cm", "cs-sm", "cscm"];
const resolutionOutcomeBuckets = [
  { key: "done", label: "Done", className: "p3" },
  { key: "wontFix", label: "Won't Fix", className: "p1" },
  { key: "byDesign", label: "By Design", className: "p2" },
  { key: "duplicate", label: "Duplicate", className: "p0" },
  { key: "other", label: "Other", className: "none" },
];
const spaceResolutionOutcomeDefinitionVersion = "space-resolution-outcome-v2-2026-08-04";
const fixQualityCompletedStatuses = ["Done", "Closed", "Resolved"];
const fixQualityReopenedStatuses = ["Open", "In Progress", "Reopened"];
const spaceFixQualityDefinitionVersion = "space-fix-quality-v4-2026-09-21";
const spaceFixQualityCompletedStatuses = ["Ready for QA", "Done", "Closed"];
const spaceFixQualityReopenedStatuses = ["In Progress", "In PR Review", "Blocked", "Need More Info"];
const diceFixQualityCompletedStatuses = [
  "Done",
  "Closed",
  "Resolved",
  "N/A",
  "Cancelled",
  "DEPRECATED (JIRA 2.0)",
  "Closed Invalid",
];
const diceFixQualityReopenedStatuses = ["Open", "In Progress", "Reopened"];
const scrabbleFixQualityCompletedStatuses = ["Closed"];
const scrabbleFixQualityReopenedStatuses = ["Open"];
const wofFixQualityCompletedStatuses = ["Closed"];
const wofFixQualityReopenedStatuses = ["Verify"];
// Use Jira's stable field identifier: the historical display name is no longer
// accepted by the current JQL parser, while this is the same field/rule.
const spaceEnvironmentField = "cf[10657]";
const spaceInScopeJql = [
  "project = SPACE",
  "AND issuetype = Bug",
  "AND resolution = Unresolved",
  "AND status != Archived",
  'AND (component != "Toolbox" OR component IS EMPTY)',
].join("\n");
const spaceLiveJql = [
  spaceInScopeJql,
  "AND affectedVersion IN releasedVersions(SPACE)",
  "AND (",
  `      ${spaceEnvironmentField}`,
  '        IN choiceOption("LIVE", "STAGE", "BETA", "TEST")',
  `   OR ${spaceEnvironmentField} IS EMPTY`,
  ")",
].join("\n");
const spaceDevJql = [
  spaceInScopeJql,
  "AND (",
  "      affectedVersion NOT IN releasedVersions(SPACE)",
  "   OR affectedVersion IS EMPTY",
  `   OR ${spaceEnvironmentField}`,
  '        NOT IN choiceOption("LIVE", "STAGE", "BETA", "TEST")',
  ")",
].join("\n");
const spaceBlankEnvironmentJql = `${spaceInScopeJql}\nAND ${spaceEnvironmentField} IS EMPTY`;
const spaceBlankAffectedVersionJql = `${spaceInScopeJql}\nAND affectedVersion IS EMPTY`;
const scrabbleGoProductClause = '("Scrabble Version[Dropdown]" = "Scrabble 1.0" OR "Scrabble Version[Dropdown]" = "Scrabble 1.x")';
const scrabble2ProductClause = '"Scrabble Version[Dropdown]" = "Scrabble 2.0"';
const spaceKnownDataCaveats = [
  {
    date: "2026-08-04",
    category: "unreleased-shipped-version",
    message: "0.101 (Red Velvet) shipped 2026-07-30 but is still flagged UNRELEASED in Jira at time of writing. Its bugs are currently counted as DEV. Expected impact approximately 50 bugs.",
  },
  {
    date: "2026-08-04",
    category: "cancelled-released-versions",
    message: "Cancelled versions that may still carry released: true: 0.96.5, 0.97.7, 0.99.5, 0.100.5, 0.94.5. If flagged Released, their bugs are counted LIVE.",
  },
];

await loadEnvFile(path.join(__dirname, ".env.local"));
configureReaderSharedSourceEnvironment();
await refreshOptionalReleaseContexts("startup");

const data = await loadProjectData();
const server = http.createServer(handleRequest);
const initialPort = Number(process.env.PORT || 3000);
const host = process.env.HOST || "127.0.0.1";
let apiRequestSequence = 0;

listen(initialPort);
startDailySnapshotJob();

async function handleRequest(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);

  try {
    if (url.pathname.startsWith("/api/")) {
      await handleApi(url, res);
      return;
    }

    await serveStatic(url, res);
  } catch (error) {
    if (url.pathname.startsWith("/api/")) {
      sendJson(res, 500, {
        error: "Project Q could not complete the request.",
        detail: error.message,
      });
      return;
    }

    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Project Q could not load this page.");
  }
}

async function handleApi(url, res) {
  if (url.pathname === "/api/config") {
    sendJson(res, 200, {
      games: data.games.map(({ jiraSourceProjectKey, ...game }) => ({
        ...game,
        jiraProjectKey: jiraSourceProjectKey || game.jiraProjectKey,
      })),
      kpis: data.kpis,
      settings: {
        appearance: ["light", "dark", "system"],
        refreshRate: ["manual", "15_minutes", "30_minutes", "60_minutes"],
      },
      dataSource: getDataSourceLabel(),
    });
    return;
  }

  if (url.pathname === "/api/health") {
    const game = findGame(url.searchParams.get("gameId"));
    const mode = normalizeMode(url.searchParams.get("mode"));
    const refresh = url.searchParams.get("refresh") === "1";
    assertReaderReady(game);
    const result = await logApiOperation(
      `health game=${game.id} mode=${mode}${refresh ? " refresh" : ""}`,
      () => getKpiResult({ game, mode, kpiId: "total_open_bugs", refresh }),
    );
    sendJson(res, 200, result);
    return;
  }

  if (url.pathname === "/api/dashboard") {
    const game = findGame(url.searchParams.get("gameId"));
    const kpiId = normalizeDashboardKpiId(url.searchParams.get("kpiId"));
    const mode = normalizeMode(url.searchParams.get("mode"));
    const refresh = url.searchParams.get("refresh") === "1";
    const view = normalizeDashboardView(url.searchParams.get("view"));
    const rangeInMonths = normalizeRangeInMonths(url.searchParams.get("rangeInMonths"));
    const snapshotDate = normalizeDateKey(url.searchParams.get("snapshotDate"));
    const selectedReleaseName = normalizeOptionalText(url.searchParams.get("releaseName"));
    assertReaderReady(game);
    const result = await logApiOperation(
      `dashboard game=${game.id} kpi=${kpiId} mode=${mode} view=${view} range=${rangeInMonths}m${refresh ? " refresh" : ""}`,
      () => getDashboardResult({
        game,
        mode,
        kpiId,
        refresh,
        view,
        rangeInMonths,
        snapshotDate,
        selectedReleaseName,
      }),
    );

    sendJson(res, 200, result);
    return;
  }

  if (url.pathname === "/api/dashboard-progress") {
    const game = findGame(url.searchParams.get("gameId"));
    const kpiId = normalizeDashboardKpiId(url.searchParams.get("kpiId"));
    const mode = normalizeMode(url.searchParams.get("mode"));
    const view = normalizeDashboardView(url.searchParams.get("view"));
    const rangeInMonths = normalizeRangeInMonths(url.searchParams.get("rangeInMonths"));
    const selectedReleaseName = normalizeOptionalText(url.searchParams.get("releaseName"));
    assertReaderReady(game);
    const result = await getDashboardProgress({ game, mode, kpiId, view, rangeInMonths, selectedReleaseName });
    sendJson(res, 200, result);
    return;
  }

  sendJson(res, 404, { error: "Unknown Project Q API route." });
}

async function getDashboardResult({ game, mode, kpiId, refresh, view, rangeInMonths, snapshotDate, selectedReleaseName }) {
  kpiId = normalizeDashboardKpiId(kpiId);
  const cacheKey = `${game.id}:${mode}:${kpiId}:dashboard:${view}:${rangeInMonths}:${snapshotDate}:${selectedReleaseName || ""}`;
  const cached = cache.get(cacheKey);
  const now = Date.now();

  const readerUnavailableReason = getReaderUnavailableDashboardReason(game, kpiId, mode);
  if (readerUnavailableReason) {
    return buildReaderUnavailableDashboardResult({
      game,
      mode,
      kpiId,
      view,
      rangeInMonths,
      snapshotDate,
      message: readerUnavailableReason,
    });
  }

  if (
    view === "trend"
    && !refresh
    && cached
    && cached.expiresAt > now
    && hasCompleteDashboardTrendData(cached.result, rangeInMonths)
  ) {
    return {
      ...cached.result,
      cacheStatus: "cached",
    };
  }

  if (view === "trend" && cached && !hasCompleteDashboardTrendData(cached.result, rangeInMonths)) {
    cache.delete(cacheKey);
  }

  if (kpiId === "overall_aging") {
    return getOverallAgingDashboardResult({
      game,
      mode,
      kpiId,
      refresh,
      view,
      rangeInMonths,
      snapshotDate,
      cacheKey,
      now,
    });
  }

  if (kpiId === "critical_aging") {
    return getCriticalAgingDashboardResult({
      game,
      mode,
      kpiId,
      refresh,
      view,
      rangeInMonths,
      snapshotDate,
      cacheKey,
      now,
    });
  }

  if (kpiId === "bug_risk") {
    return getBugRiskDashboardResult({
      game,
      kpiId,
      refresh,
      view,
      rangeInMonths,
      snapshotDate,
      cacheKey,
      now,
    });
  }

  if (kpiId === "hotspot_concentration") {
    return getHotspotConcentrationDashboardResult({
      game,
      kpiId,
      refresh,
      view,
      rangeInMonths,
      snapshotDate,
      cacheKey,
      now,
    });
  }

  if (kpiId === "resolution_speed") {
    return getResolutionSpeedDashboardResult({
      game,
      mode,
      kpiId,
      refresh,
      view,
      rangeInMonths,
      snapshotDate,
      cacheKey,
      now,
    });
  }

  if (kpiId === "fix_quality") {
    return getFixQualityDashboardResult({
      game,
      mode,
      kpiId,
      refresh,
      view,
      rangeInMonths,
      snapshotDate,
      cacheKey,
      now,
    });
  }

  if (kpiId === "resolution_outcome") {
    return getResolutionOutcomeDashboardResult({
      game,
      mode,
      kpiId,
      refresh,
      view,
      rangeInMonths,
      snapshotDate,
      cacheKey,
      now,
    });
  }

  if (kpiId === "leakage_risk") {
    return getLeakageRiskDashboardResult({
      game,
      mode,
      kpiId,
      refresh,
      view,
      rangeInMonths,
      snapshotDate,
      selectedReleaseName,
      cacheKey,
      now,
    });
  }

  if (kpiId === "player_facing_defect_concentration") {
    return getPlayerFacingDashboardResult({
      game,
      mode,
      kpiId,
      refresh,
      view,
      rangeInMonths,
      snapshotDate,
      cacheKey,
      now,
    });
  }

  const kpi = data.kpis.find((item) => item.id === kpiId);
  const thresholds = data.thresholds[kpiId];

  if (!kpi || !thresholds) {
    throw new Error(`Missing KPI configuration for ${kpiId}.`);
  }

  const dashboardData = await getOpenBugDashboardData({
    game,
    mode,
    view,
    rangeInMonths,
    snapshotDate,
  });
  const latestPoint = dashboardData.latestPoint;
  const currentValue = latestPoint?.value ?? 0;
  const rating = rateValue(currentValue, thresholds);
  const oneLiner = getStaticOneLiner(kpiId, rating);
  const totalBugCount = view === "snapshot"
    ? dashboardData.snapshotValue
    : currentValue;
  const jql = isReaderActive(game)
    ? null
    : getOpenBugDashboardJql({
      projectKey: game.jiraSourceProjectKey || game.jiraProjectKey,
      mode,
      view,
      snapshotDate,
      snapshotAvailable: dashboardData.snapshotAvailable,
    });
  const releaseMarkers = view === "trend"
    ? isReaderActive(game)
      ? await getReaderReleaseMarkers(game, rangeInMonths)
      : await getReleaseMarkers(game.jiraProjectKey, rangeInMonths, refresh)
    : [];
  const liveDevDataPoints = view === "trend"
    ? await getOpenBugLiveDevTrend(game, rangeInMonths)
    : [];
  const liveDevSnapshot = view === "snapshot"
    ? await getOpenBugLiveDevSnapshot(game, snapshotDate)
    : null;
  const createdResolvedDataPoints = view === "trend"
    ? await getCreatedResolvedTrend(game, mode, rangeInMonths)
    : [];
  const createdResolvedSnapshot = view === "snapshot"
    ? await getCreatedResolvedSnapshot(game, mode, snapshotDate)
    : null;
  const priorityDataPoints = view === "trend"
    ? await getPriorityTrend(game, mode, rangeInMonths)
    : [];
  const prioritySnapshot = view === "snapshot"
    ? await getPrioritySnapshot(game, mode, snapshotDate)
    : null;
  const result = {
    gameId: game.id,
    gameName: game.displayName,
    mode,
    kpiId,
    dashboardTitle: "Open Defect Load",
    kpiName: kpi.displayName,
    chartTitle: "Total Open Bugs",
    view,
    dataPoints: dashboardData.dataPoints,
    snapshotDate,
    snapshotValue: dashboardData.snapshotValue,
    snapshotAvailable: dashboardData.snapshotAvailable,
    currentValue,
    totalBugCount,
    rating,
    oneLiner,
    rangeInMonths,
    rangeStartDate: getRangeStartDateKey(rangeInMonths),
    rangeEndDate: getDateKey(),
    lastUpdated: latestPoint?.date || getDateKey(),
    source: dashboardData.source,
    projectKey: normalizeProjectKey(game.jiraProjectKey),
    cacheStatus: "fresh",
    trendAvailable: dashboardData.dataPoints.length > 1,
    releaseMarkers,
    liveDevDataPoints,
    liveDevSnapshot,
    createdResolvedDataPoints,
    createdResolvedSnapshot,
    priorityDataPoints,
    prioritySnapshot,
    priorityBuckets: getPriorityBucketsForProject(game.jiraProjectKey),
    jiraIssueSearchUrl: jql ? buildJiraSearchUrl(jql) : null,
  };

  if (view === "trend" && !hasCompleteDashboardTrendData(result, rangeInMonths)) {
    throw new Error(getDashboardTrendIncompleteMessage(result, rangeInMonths));
  }

  if (view === "trend") {
    cache.set(cacheKey, {
      result,
      expiresAt: now + getCacheDurationMs(),
    });
  }

  return result;
}

async function getOverallAgingDashboardResult({ game, mode, kpiId, refresh, view, rangeInMonths, snapshotDate, cacheKey, now }) {
  const releaseMarkers = view === "trend"
    ? isReaderActive(game)
      ? await getReaderReleaseMarkers(game, rangeInMonths)
      : await getReleaseMarkers(game.jiraProjectKey, rangeInMonths, refresh)
    : [];
  const ageDistributionDataPoints = view === "trend"
    ? await getAgeDistributionTrend(game, mode, rangeInMonths)
    : [];
  const ageDistributionSnapshot = view === "snapshot"
    ? await getAgeDistributionSnapshot(game, mode, snapshotDate)
    : null;
  const priorityAgeDataPoints = view === "trend"
    ? await getPriorityAgeTrend(game, mode, rangeInMonths)
    : [];
  const priorityAgeSnapshot = view === "snapshot"
    ? await getPriorityAgeSnapshot(game, mode, snapshotDate)
    : null;
  const latestAgePoint = view === "trend" ? ageDistributionDataPoints.at(-1) : ageDistributionSnapshot;
  const totalBugCount = getBucketTotal(latestAgePoint, ageBuckets);
  const result = {
    gameId: game.id,
    gameName: game.displayName,
    mode,
    kpiId,
    dashboardTitle: "Overall Aging",
    kpiName: "Overall Aging",
    chartTitle: "Overall Aging",
    view,
    rangeInMonths,
    rangeStartDate: getRangeStartDateKey(rangeInMonths),
    rangeEndDate: getDateKey(),
    snapshotDate,
    totalBugCount,
    currentValue: totalBugCount,
    lastUpdated: latestAgePoint?.date || getDateKey(),
    source: isReaderActive(game) ? "JIRA / Project Reader" : shouldUseLiveJira() ? "JIRA" : "Demo",
    cacheStatus: "fresh",
    releaseMarkers,
    ageDistributionDataPoints,
    ageDistributionSnapshot,
    priorityAgeDataPoints,
    priorityAgeSnapshot,
    priorityAgePriorities: getPriorityAgePrioritiesForProject(game.jiraProjectKey),
    dataPoints: [],
    liveDevDataPoints: [],
    createdResolvedDataPoints: [],
  };

  if (view === "trend" && !hasCompleteDashboardTrendData(result, rangeInMonths)) {
    throw new Error(getDashboardTrendIncompleteMessage(result, rangeInMonths));
  }

  if (view === "trend") {
    cache.set(cacheKey, {
      result,
      expiresAt: now + getCacheDurationMs(),
    });
  }

  return result;
}

async function getCriticalAgingDashboardResult({ game, mode, kpiId, refresh, view, rangeInMonths, snapshotDate, cacheKey, now }) {
  const releaseMarkers = view === "trend"
    ? isReaderActive(game)
      ? await getReaderReleaseMarkers(game, rangeInMonths)
      : await getReleaseMarkers(game.jiraProjectKey, rangeInMonths, refresh)
    : [];
  const priorityAgeDataPoints = view === "trend"
    ? await getPriorityAgeTrend(game, mode, rangeInMonths)
    : [];
  const priorityAgeSnapshot = view === "snapshot"
    ? await getPriorityAgeSnapshot(game, mode, snapshotDate)
    : null;
  const ageDistributionDataPoints = view === "trend"
    ? priorityAgeDataPoints.map((point) => buildCriticalAgeDistributionPoint(point, game.jiraProjectKey))
    : [];
  const ageDistributionSnapshot = view === "snapshot"
    ? buildCriticalAgeDistributionSnapshot(priorityAgeSnapshot, snapshotDate, game.jiraProjectKey)
    : null;
  const latestAgePoint = view === "trend" ? ageDistributionDataPoints.at(-1) : ageDistributionSnapshot;
  const totalBugCount = getBucketTotal(latestAgePoint, ageBuckets);
  const result = {
    gameId: game.id,
    gameName: game.displayName,
    mode,
    kpiId,
    dashboardTitle: "Critical Aging",
    kpiName: "Critical Aging",
    chartTitle: "Critical Aging",
    view,
    rangeInMonths,
    rangeStartDate: getRangeStartDateKey(rangeInMonths),
    rangeEndDate: getDateKey(),
    snapshotDate,
    totalBugCount,
    currentValue: totalBugCount,
    lastUpdated: latestAgePoint?.date || getDateKey(),
    source: isReaderActive(game) ? "JIRA / Project Reader" : shouldUseLiveJira() ? "JIRA" : "Demo",
    cacheStatus: "fresh",
    releaseMarkers,
    ageDistributionDataPoints,
    ageDistributionSnapshot,
    priorityAgeDataPoints,
    priorityAgeSnapshot,
    priorityAgePriorities: getPriorityAgePrioritiesForProject(game.jiraProjectKey),
    dataPoints: [],
    liveDevDataPoints: [],
    createdResolvedDataPoints: [],
  };

  if (view === "trend" && !hasCompleteDashboardTrendData(result, rangeInMonths)) {
    throw new Error(getDashboardTrendIncompleteMessage(result, rangeInMonths));
  }

  if (view === "trend") {
    cache.set(cacheKey, {
      result,
      expiresAt: now + getCacheDurationMs(),
    });
  }

  return result;
}

async function getBugRiskDashboardResult({ game, kpiId, refresh, view, rangeInMonths, snapshotDate, cacheKey, now }) {
  const mode = "LIVE";
  const releaseMarkers = view === "trend"
    ? isReaderActive(game)
      ? await getReaderReleaseMarkers(game, rangeInMonths)
      : await getReleaseMarkers(game.jiraProjectKey, rangeInMonths, refresh)
    : [];
  const priorityDataPoints = view === "trend"
    ? await getPriorityTrend(game, mode, rangeInMonths)
    : [];
  const prioritySnapshot = view === "snapshot"
    ? await getPrioritySnapshot(game, mode, snapshotDate)
    : null;
  const latestPoint = view === "trend" ? priorityDataPoints.at(-1) : prioritySnapshot;
  const projectPriorityBuckets = getPriorityBucketsForProject(game.jiraProjectKey);
  const usesReaderCriticality = isReaderActive(game);
  const totalBugCount = getBucketTotal(latestPoint, projectPriorityBuckets);
  const highPriorityCount = usesReaderCriticality
    ? Number(latestPoint?.critical) || 0
    : getPriorityBugRiskCriticalCount(latestPoint, game.jiraProjectKey);
  const currentValue = Number.isFinite(totalBugCount) && totalBugCount > 0
    ? roundNumber((highPriorityCount / totalBugCount) * 100, 1)
    : null;
  const result = {
    gameId: game.id,
    gameName: game.displayName,
    mode,
    kpiId,
    dashboardTitle: "Bug Risk",
    kpiName: "Bug Risk",
    chartTitle: "Bug Risk",
    view,
    rangeInMonths,
    rangeStartDate: getRangeStartDateKey(rangeInMonths),
    rangeEndDate: getDateKey(),
    snapshotDate,
    totalBugCount,
    highPriorityCount,
    currentValue,
    lastUpdated: latestPoint?.date || getDateKey(),
    source: isReaderActive(game) ? "JIRA / Project Reader" : shouldUseLiveJira() ? "JIRA" : "Demo",
    cacheStatus: "fresh",
    releaseMarkers,
    priorityDataPoints,
    prioritySnapshot,
    priorityBuckets: projectPriorityBuckets,
    usesReaderCriticality,
    bugRiskGroups: usesReaderCriticality ? {
      criticalLabel: "Critical",
      nonCriticalLabel: "Non-critical",
    } : isDiceProject(game.jiraProjectKey) || isWofProject(game.jiraProjectKey) ? {
      criticalLabel: "Blocker + Critical",
      nonCriticalLabel: isWofProject(game.jiraProjectKey)
        ? "Major + Medium + Minor + Trivial"
        : "Major + Minor + Trivial",
    } : isScrabbleProject(game.jiraProjectKey) ? {
      criticalLabel: "P0 + Blocker + P1",
      nonCriticalLabel: "P2 + P3",
    } : {
      criticalLabel: "Critical (P0/P1)",
      nonCriticalLabel: "Non-critical (P2/P3)",
    },
    dataPoints: [],
    liveDevDataPoints: [],
    createdResolvedDataPoints: [],
  };

  if (view === "trend" && !hasCompleteDashboardTrendData(result, rangeInMonths)) {
    throw new Error(getDashboardTrendIncompleteMessage(result, rangeInMonths));
  }

  if (view === "trend") {
    cache.set(cacheKey, {
      result,
      expiresAt: now + getCacheDurationMs(),
    });
  }

  return result;
}

async function getHotspotConcentrationDashboardResult({ game, kpiId, refresh, view, rangeInMonths, snapshotDate, cacheKey, now }) {
  const mode = "LIVE";
  const releaseMarkers = view === "trend"
    ? isReaderActive(game)
      ? await getReaderReleaseMarkers(game, rangeInMonths)
      : await getReleaseMarkers(game.jiraProjectKey, rangeInMonths, refresh)
    : [];
  const componentDataPoints = view === "trend"
    ? await getComponentHotspotTrend(game, rangeInMonths)
    : [];
  const componentSnapshot = view === "snapshot"
    ? await getComponentHotspotSnapshot(game, snapshotDate)
    : null;
  const latestPoint = view === "trend" ? componentDataPoints.at(-1) : componentSnapshot;
  const totalBugCount = Number(latestPoint?.total);
  const result = {
    gameId: game.id,
    gameName: game.displayName,
    mode,
    kpiId,
    dashboardTitle: "Hotspot Concentration",
    kpiName: "Hotspot Concentration",
    chartTitle: "Hotspot Concentration",
    view,
    rangeInMonths,
    rangeStartDate: getRangeStartDateKey(rangeInMonths),
    rangeEndDate: getDateKey(),
    snapshotDate,
    totalBugCount: Number.isFinite(totalBugCount) ? totalBugCount : null,
    currentValue: Number.isFinite(totalBugCount) ? totalBugCount : null,
    lastUpdated: latestPoint?.date || getDateKey(),
    source: isReaderActive(game) ? "JIRA / Project Reader" : shouldUseLiveJira() ? "JIRA" : "Demo",
    cacheStatus: "fresh",
    releaseMarkers,
    componentDataPoints,
    componentSnapshot,
    priorityBuckets: getPriorityBucketsForProject(game.jiraProjectKey),
    hotspotDimensionLabel: isDiceProject(game.jiraProjectKey) ? "Feature" : "Component",
    dataPoints: [],
    liveDevDataPoints: [],
    createdResolvedDataPoints: [],
    priorityDataPoints: [],
  };

  if (view === "trend" && !hasCompleteDashboardTrendData(result, rangeInMonths)) {
    throw new Error(getDashboardTrendIncompleteMessage(result, rangeInMonths));
  }

  if (view === "trend") {
    cache.set(cacheKey, {
      result,
      expiresAt: now + getCacheDurationMs(),
    });
  }

  return result;
}

async function getResolutionSpeedDashboardResult({ game, mode, kpiId, refresh, view, rangeInMonths, snapshotDate, cacheKey, now }) {
  const releaseMarkers = view === "trend"
    ? isReaderActive(game)
      ? await getReaderReleaseMarkers(game, rangeInMonths)
      : await getReleaseMarkers(game.jiraProjectKey, rangeInMonths, refresh)
    : [];
  const cycleTimeDataPoints = view === "trend"
    ? await getResolutionSpeedTrend(game, mode, rangeInMonths)
    : [];
  const cycleTimePriorityDataPoints = view === "trend"
    ? cycleTimeDataPoints
    : [];
  const cycleTimeSnapshot = view === "snapshot"
    ? await getResolutionSpeedSnapshot(game, mode, snapshotDate)
    : null;
  const latestCyclePoint = view === "trend" ? cycleTimeDataPoints.at(-1) : cycleTimeSnapshot;
  const currentValue = isFiniteMetricValue(latestCyclePoint?.overall)
    ? Number(latestCyclePoint.overall)
    : null;
  const result = {
    gameId: game.id,
    gameName: game.displayName,
    mode,
    kpiId,
    dashboardTitle: "Resolution Speed",
    kpiName: "Resolution Speed",
    chartTitle: "Resolution Speed",
    view,
    rangeInMonths,
    rangeStartDate: getRangeStartDateKey(rangeInMonths),
    rangeEndDate: getDateKey(),
    snapshotDate,
    currentValue,
    lastUpdated: latestCyclePoint?.date || getDateKey(),
    source: isReaderActive(game) ? "JIRA / Project Reader" : shouldUseLiveJira() ? "JIRA" : "Demo",
    cacheStatus: "fresh",
    releaseMarkers,
    cycleTimeDataPoints,
    cycleTimePriorityDataPoints,
    cycleTimeSnapshot,
    cyclePriorityBuckets: getCyclePriorityBucketsForProject(game.jiraProjectKey),
    dataPoints: [],
    liveDevDataPoints: [],
    createdResolvedDataPoints: [],
    priorityDataPoints: [],
  };

  if (view === "trend" && !hasCompleteDashboardTrendData(result, rangeInMonths)) {
    throw new Error(getDashboardTrendIncompleteMessage(result, rangeInMonths));
  }

  if (view === "trend") {
    cache.set(cacheKey, {
      result,
      expiresAt: now + getCacheDurationMs(),
    });
  }

  return result;
}

async function getFixQualityDashboardResult({ game, mode, kpiId, refresh, view, rangeInMonths, snapshotDate, cacheKey, now }) {
  const isTrend = view === "trend";
  const fixQualityDataPoints = isTrend
    ? shouldUseLiveJira()
      ? await getFixQualityTrend(game, mode, rangeInMonths)
      : buildMockFixQualityTrend(game, mode, rangeInMonths)
    : [];
  const fixQualitySnapshot = isTrend
    ? null
    : shouldUseLiveJira()
      ? await getFixQualitySnapshot(game, mode, snapshotDate)
      : buildMockFixQualityTrend(game, mode, 1).at(-1);
  const latestPoint = isTrend
    ? fixQualityDataPoints.at(-1)
    : fixQualitySnapshot;
  const result = {
    gameId: game.id,
    gameName: game.displayName,
    mode,
    kpiId,
    dashboardTitle: "Fix Quality",
    kpiName: "Fix Quality",
    chartTitle: "Fix Quality",
    view,
    rangeInMonths,
    rangeStartDate: getRangeStartDateKey(rangeInMonths),
    rangeEndDate: getDateKey(),
    snapshotDate,
    currentValue: latestPoint?.reopenedRatePct ?? null,
    totalBugCount: latestPoint?.reopenedCount ?? null,
    lastUpdated: latestPoint?.date || getDateKey(),
    source: isReaderActive(game) ? "JIRA / Project Reader" : shouldUseLiveJira() ? "JIRA" : "Demo",
    cacheStatus: "fresh",
    releaseMarkers: isTrend
      ? isReaderActive(game)
        ? await getReaderReleaseMarkers(game, rangeInMonths)
        : await getReleaseMarkers(game.jiraProjectKey, rangeInMonths, refresh)
      : [],
    fixQualityDataPoints,
    fixQualitySnapshot: fixQualitySnapshot ? {
      ...fixQualitySnapshot,
      available: Boolean(fixQualitySnapshot.date),
    } : {
      date: snapshotDate,
      available: false,
    },
    dataPoints: [],
    liveDevDataPoints: [],
    createdResolvedDataPoints: [],
    priorityDataPoints: [],
  };

  if (isTrend && !hasCompleteDashboardTrendData(result, rangeInMonths)) {
    throw new Error(getDashboardTrendIncompleteMessage(result, rangeInMonths));
  }

  if (isTrend) {
    cache.set(cacheKey, {
      result,
      expiresAt: now + getCacheDurationMs(),
    });
  }

  return result;
}

async function getResolutionOutcomeDashboardResult({ game, mode, kpiId, refresh, view, rangeInMonths, snapshotDate, cacheKey, now }) {
  if ((!isSpaceProject(game.jiraProjectKey) && !isDiceProject(game.jiraProjectKey) && !isScrabbleProject(game.jiraProjectKey) && !isWofProject(game.jiraProjectKey)) || normalizeMode(mode) !== "DEV") {
    throw new Error("Resolution Outcome Health is currently available only for supported DEV projects.");
  }

  const isTrend = view === "trend";
  const resolutionOutcomeDataPoints = isTrend
    ? shouldUseLiveJira()
      ? await getResolutionOutcomeTrend(game, rangeInMonths)
      : buildMockResolutionOutcomeTrend(game, rangeInMonths)
    : [];
  const resolutionOutcomeSnapshot = isTrend
    ? null
    : shouldUseLiveJira()
      ? await getResolutionOutcomeSnapshot(game, snapshotDate)
      : buildMockResolutionOutcomeTrend(game, 1).at(-1);
  const latestPoint = isTrend
    ? resolutionOutcomeDataPoints.at(-1)
    : resolutionOutcomeSnapshot;
  const totalResolved = getResolutionOutcomeTotal(latestPoint);
  const doneCount = Number(latestPoint?.done);
  const currentValue = Number.isFinite(doneCount) && totalResolved > 0
    ? roundNumber((doneCount / totalResolved) * 100, 1)
    : null;
  const result = {
    gameId: game.id,
    gameName: game.displayName,
    mode: "DEV",
    kpiId,
    dashboardTitle: "Resolution Outcome Health",
    kpiName: "Resolution Outcome Health",
    chartTitle: "Resolution Outcome Health",
    view,
    rangeInMonths,
    rangeStartDate: getRangeStartDateKey(rangeInMonths),
    rangeEndDate: getDateKey(),
    snapshotDate,
    currentValue,
    totalBugCount: totalResolved,
    lastUpdated: latestPoint?.date || getDateKey(),
    source: isReaderActive(game) ? "JIRA / Project Reader" : shouldUseLiveJira() ? "JIRA" : "Demo",
    cacheStatus: "fresh",
    releaseMarkers: isTrend
      ? isReaderActive(game)
        ? await getReaderReleaseMarkers(game, rangeInMonths)
        : await getReleaseMarkers(game.jiraProjectKey, rangeInMonths, refresh)
      : [],
    resolutionOutcomeBuckets,
    resolutionOutcomeDataPoints,
    resolutionOutcomeSnapshot: resolutionOutcomeSnapshot ? {
      ...resolutionOutcomeSnapshot,
      available: Boolean(resolutionOutcomeSnapshot.date),
    } : {
      date: snapshotDate,
      available: false,
    },
    dataPoints: [],
    liveDevDataPoints: [],
    createdResolvedDataPoints: [],
    priorityDataPoints: [],
  };

  if (isTrend && !hasCompleteDashboardTrendData(result, rangeInMonths)) {
    throw new Error(getDashboardTrendIncompleteMessage(result, rangeInMonths));
  }

  if (isTrend) {
    cache.set(cacheKey, {
      result,
      expiresAt: now + getCacheDurationMs(),
    });
  }

  return result;
}

async function getLeakageRiskDashboardResult({ game, mode, kpiId, refresh, view, rangeInMonths, snapshotDate, selectedReleaseName, cacheKey, now }) {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const normalizedMode = normalizeMode(mode);
  const supported = (
    (isSpaceProject(projectKey) && normalizedMode === "LIVE")
    || isDiceProject(projectKey)
    || isScrabbleProject(projectKey)
    || (isWofProject(projectKey) && normalizedMode === "LIVE")
  );
  if (!supported) {
    throw new Error("Leakage Risk is not available for this project and environment.");
  }

  const releaseOptions = await getLeakageReleaseOptions(projectKey, normalizedMode, refresh, game);
  const selectedRelease = (isDiceProject(projectKey) || isScrabbleProject(projectKey) || isWofProject(projectKey)) && !selectedReleaseName
    ? isWofProject(projectKey) && !isReaderActive(game)
      ? await selectWofLeakageReleaseWithSufficientSample(releaseOptions)
      : await selectDiceLeakageReleaseWithSufficientSample(releaseOptions, normalizedMode)
    : selectLeakageRelease(releaseOptions, selectedReleaseName, normalizedMode);

  if (!selectedRelease) {
    // Reader mode must remain self-contained.  A missing Reader release
    // cohort is a factual availability result, never a reason to switch this
    // panel back to Project Q's historical Jira path.
    if (isReaderActive(game)) {
      const releaseRequirement = normalizedMode === "DEV"
        ? "a dated release lockdown"
        : "a dated released version";
      return buildReaderUnavailableDashboardResult({
        game,
        mode: normalizedMode,
        kpiId,
        view,
        rangeInMonths,
        snapshotDate,
        message: `Project Reader could not provide ${releaseRequirement} for a ${game.displayName} leakage cohort.`,
      });
    }
    throw new Error(normalizedMode === "DEV"
      ? "Leakage Risk needs a release with a lockdown date and matching Jira version."
      : "Leakage Risk needs at least one released version with a release date and matching Jira version.");
  }

  const isTrend = view === "trend";
  const leakageSnapshots = isTrend
    ? await getLeakageRiskTrend(selectedRelease, rangeInMonths)
    : [];
  const leakageSnapshot = isTrend
    ? null
    : await getLeakageRiskSnapshot(selectedRelease, snapshotDate);
  const latestSnapshot = isTrend ? leakageSnapshots.at(-1) : leakageSnapshot;
  const totalBugCount = Number(latestSnapshot?.issues?.length);
  const denominatorCount = Number(latestSnapshot?.denominatorCount ?? selectedRelease.denominatorCount);
  const currentValue = Number.isFinite(totalBugCount) && Number.isFinite(denominatorCount) && denominatorCount > 0
    ? roundNumber((totalBugCount / denominatorCount) * 100, 1)
    : null;
  const range = getLeakageRiskDateRange(selectedRelease, rangeInMonths);
  const releaseMarkers = isTrend ? getLeakageReleaseMarkers(releaseOptions, range) : [];
  const result = {
    gameId: game.id,
    gameName: game.displayName,
    mode: normalizedMode,
    kpiId,
    dashboardTitle: "Leakage Risk",
    kpiName: "Leakage Risk",
    chartTitle: "Leakage Risk",
    view,
    rangeInMonths,
    rangeStartDate: range.startDate,
    rangeEndDate: range.endDate,
    snapshotDate,
    currentValue,
    totalBugCount: Number.isFinite(totalBugCount) ? totalBugCount : null,
    denominatorCount: Number.isFinite(denominatorCount) ? denominatorCount : null,
    minimumSampleSize: isDiceProject(projectKey) || isScrabbleProject(projectKey) || isWofProject(projectKey) ? minimumLeakageSampleSize : null,
    sampleSufficient: (!isDiceProject(projectKey) && !isScrabbleProject(projectKey) && !isWofProject(projectKey)) || denominatorCount >= minimumLeakageSampleSize,
    lastUpdated: latestSnapshot?.date || getDateKey(),
    source: isReaderActive(game)
      ? "JIRA / Project Reader"
      : shouldUseLiveJira() ? "JIRA" : "Demo",
    cacheStatus: "fresh",
    releaseMarkers,
    selectedRelease,
    releaseOptions,
    priorityBuckets: getPriorityBucketsForProject(projectKey).filter((bucket) => bucket.key !== "none").reverse(),
    leakageSnapshots,
    leakageSnapshot: leakageSnapshot ? {
      ...leakageSnapshot,
      available: Boolean(leakageSnapshot.date),
    } : {
      date: snapshotDate,
      available: false,
    },
    dataPoints: [],
    liveDevDataPoints: [],
    createdResolvedDataPoints: [],
    priorityDataPoints: [],
  };

  if (isTrend && !hasCompleteDashboardTrendData(result, rangeInMonths)) {
    throw new Error(getDashboardTrendIncompleteMessage(result, rangeInMonths));
  }

  if (isTrend) {
    cache.set(cacheKey, {
      result,
      expiresAt: now + getCacheDurationMs(),
    });
  }

  return result;
}

async function getPlayerFacingDashboardResult({ game, mode, kpiId, refresh, view, rangeInMonths, snapshotDate, cacheKey, now }) {
  if (!isSpaceProject(game.jiraProjectKey) || normalizeMode(mode) !== "LIVE") {
    throw new Error("Player-Facing Defect Concentration is currently available only for Stumble Guys LIVE.");
  }

  const isTrend = view === "trend";
  const playerFacingDataPoints = isTrend
    ? shouldUseLiveJira()
      ? await getPlayerFacingTrend(game, rangeInMonths)
      : buildMockPlayerFacingTrend(game, rangeInMonths)
    : [];
  const playerFacingSnapshot = isTrend
    ? null
    : shouldUseLiveJira()
      ? await getPlayerFacingSnapshot(game, snapshotDate)
      : buildMockPlayerFacingTrend(game, 1).at(-1);
  const latestSnapshot = isTrend ? playerFacingDataPoints.at(-1) : playerFacingSnapshot;
  const counts = getPlayerFacingSnapshotCounts(latestSnapshot);
  const currentValue = Number.isFinite(counts.totalOpen) && counts.totalOpen > 0
    ? roundNumber((counts.playerFacingOpen / counts.totalOpen) * 100, 1)
    : null;
  const result = {
    gameId: game.id,
    gameName: game.displayName,
    mode: "LIVE",
    kpiId,
    dashboardTitle: "Player-Facing Defect Concentration",
    kpiName: "Player-Facing Defect Concentration",
    chartTitle: "Player-Facing Defect Concentration",
    view,
    rangeInMonths,
    rangeStartDate: getRangeStartDateKey(rangeInMonths),
    rangeEndDate: getDateKey(),
    snapshotDate,
    currentValue,
    totalBugCount: counts.playerFacingOpen,
    totalOpenBugCount: counts.totalOpen,
    lastUpdated: latestSnapshot?.date || getDateKey(),
    source: isStumbleGuysReaderActive(game) ? "JIRA / Project Reader" : shouldUseLiveJira() ? "JIRA" : "Demo",
    cacheStatus: "fresh",
    releaseMarkers: isTrend
      ? isStumbleGuysReaderActive(game)
        ? await getStumbleGuysReaderReleaseMarkers(rangeInMonths)
        : await getReleaseMarkers(game.jiraProjectKey, rangeInMonths, refresh)
      : [],
    playerFacingLabels,
    playerFacingDataPoints,
    playerFacingSnapshot: playerFacingSnapshot ? {
      ...playerFacingSnapshot,
      available: Boolean(playerFacingSnapshot.date),
    } : {
      date: snapshotDate,
      available: false,
    },
    dataPoints: [],
    liveDevDataPoints: [],
    createdResolvedDataPoints: [],
    priorityDataPoints: [],
  };

  if (isTrend && !hasCompleteDashboardTrendData(result, rangeInMonths)) {
    throw new Error(getDashboardTrendIncompleteMessage(result, rangeInMonths));
  }

  if (isTrend) {
    cache.set(cacheKey, {
      result,
      expiresAt: now + getCacheDurationMs(),
    });
  }

  return result;
}

async function getDashboardProgress({ game, mode, kpiId, view, rangeInMonths, selectedReleaseName }) {
  if (view !== "trend" || !shouldUseLiveJira()) {
    return {
      status: "complete",
      percent: 100,
      covered: 0,
      expected: 0,
      message: "All chart data loaded.",
      items: [],
    };
  }

  // Reader dashboards are calculated from source-backed facts on request.
  // Legacy snapshot-store coverage is not relevant and must not be used as a
  // hidden fallback or a misleading loading prerequisite.
  if (isReaderActive(game)) {
    return {
      status: "complete",
      percent: 100,
      covered: 0,
      expected: 0,
      message: "Project Reader chart data loaded.",
      items: [],
    };
  }

  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const expectedDates = getDateKeysInRange(rangeInMonths);
  const [store, createdResolvedStore, livePriorityStore, ageDistributionStore, priorityAgeStore, resolutionSpeedStore, componentHotspotStore, fixQualityStore, resolutionOutcomeStore, playerFacingStore] = await Promise.all([
    readSnapshotStore(),
    readCreatedResolvedStore(),
    readLivePriorityStore(),
    readAgeDistributionStore(),
    readPriorityAgeStore(),
    readResolutionSpeedStore(),
    readComponentHotspotStore(),
    readFixQualityStore(),
    readResolutionOutcomeStore(),
    readPlayerFacingStore(),
  ]);
  let items;

  if (isStumbleGuysReaderActive(game) && (kpiId === "total_open_bugs" || kpiId === "bug_risk")) {
    const currentKey = getStumbleGuysReaderOpenDefectSnapshotKey(mode);
    const liveKey = getStumbleGuysReaderOpenDefectSnapshotKey("LIVE");
    const devKey = getStumbleGuysReaderOpenDefectSnapshotKey("DEV");
    if (kpiId === "bug_risk") {
      items = [
        getPriorityCoverageItem(livePriorityStore, liveKey, expectedDates, {
          id: "bug-risk-priority",
          label: "Reader Bug Risk priority history",
          panel: "r1c1/r1c2/r2c1",
        }),
      ];
    } else {
      items = [
        getSnapshotCoverageItem(store, currentKey, expectedDates, {
          id: "total", label: "Reader Total Open Bugs", panel: "r1c1",
        }),
        getSnapshotCoverageItem(store, liveKey, expectedDates, {
          id: "live", label: "Reader Live split", panel: "r1c2",
        }),
        getSnapshotCoverageItem(store, devKey, expectedDates, {
          id: "development", label: "Reader Development split", panel: "r1c2",
        }),
        getCreatedResolvedCoverageItem(createdResolvedStore, currentKey, expectedDates, {
          id: "created-resolved", label: "Reader Created vs Resolved", panel: "r2c1",
        }),
        getPriorityCoverageItem(livePriorityStore, currentKey, expectedDates, {
          id: "priority", label: "Reader Bugs by Priority", panel: "r2c2",
        }),
      ];
    }
  } else if (kpiId === "overall_aging") {
    items = [
      getAgeDistributionCoverageItem(ageDistributionStore, getModeSnapshotKey(projectKey, mode), expectedDates, {
        id: "age-distribution",
        label: "Bugs by Age Distribution",
        panel: "r1c1",
      }),
      getPriorityAgeCoverageItem(priorityAgeStore, getPrioritySnapshotKey(projectKey, mode), expectedDates, {
        id: "priority-age",
        label: "Open Bugs by Priority and Age",
        panel: "r1c2",
      }),
    ];
  } else if (kpiId === "critical_aging") {
    items = [
      getPriorityAgeCoverageItem(priorityAgeStore, getPrioritySnapshotKey(projectKey, mode), expectedDates, {
        id: "critical-aging",
        label: "Critical Aging",
        panel: "r1c1/r1c2",
      }),
    ];
  } else if (kpiId === "bug_risk") {
    items = [
      getPriorityCoverageItem(livePriorityStore, getPrioritySnapshotKey(projectKey, "LIVE"), expectedDates, {
        id: "bug-risk-priority",
        label: "Bug Risk priority history",
        panel: "r1c1/r1c2/r2c1",
      }),
    ];
  } else if (kpiId === "hotspot_concentration") {
    const hotspotDimension = isDiceProject(projectKey) ? "Feature" : "Component";
    items = [
      getComponentHotspotCoverageItem(componentHotspotStore, getPrioritySnapshotKey(projectKey, "LIVE"), expectedDates, {
        id: "component-hotspots",
        label: `${hotspotDimension} hotspot history`,
        panel: "r1c1/r1c2/r2c1",
      }),
    ];
  } else if (kpiId === "resolution_speed") {
    items = [
      getResolutionSpeedCoverageItem(resolutionSpeedStore, getPrioritySnapshotKey(projectKey, mode), expectedDates, {
        id: "resolution-speed",
        label: "Resolution Speed",
        panel: "r1c1/r1c2",
      }),
    ];
  } else if (kpiId === "fix_quality") {
    items = [
      getFixQualityCoverageItem(fixQualityStore, getFixQualitySnapshotKey(projectKey, mode), expectedDates, {
        id: "fix-quality",
        label: "Fix Quality",
        panel: "r1c1/r1c2",
      }),
    ];
  } else if (kpiId === "resolution_outcome" && (isSpaceProject(projectKey) || isDiceProject(projectKey) || isScrabbleProject(projectKey) || isWofProject(projectKey)) && normalizeMode(mode) === "DEV") {
    items = [
      getResolutionOutcomeCoverageItem(resolutionOutcomeStore, getResolutionOutcomeSnapshotKey(projectKey), expectedDates, {
        id: "resolution-outcome",
        label: "Resolution Outcome Health",
        panel: "r1c1/r1c2",
      }),
    ];
  } else if (
    kpiId === "leakage_risk"
    && ((isSpaceProject(projectKey) && normalizeMode(mode) === "LIVE") || isDiceProject(projectKey) || isScrabbleProject(projectKey) || (isWofProject(projectKey) && normalizeMode(mode) === "LIVE"))
  ) {
    const releaseOptions = await getLeakageReleaseOptions(projectKey, mode, false, game);
    const selectedRelease = selectLeakageRelease(releaseOptions, selectedReleaseName, mode);
    const leakageRiskStore = await readLeakageRiskStore();
    const leakageExpectedDates = selectedRelease
      ? getLeakageRiskDateKeys(selectedRelease, rangeInMonths)
      : [];
    items = [
      getLeakageRiskCoverageItem(leakageRiskStore, selectedRelease, leakageExpectedDates, {
        id: "leakage-risk",
        label: "Leakage Risk",
        panel: "r1c1/r1c2",
      }),
    ];
  } else if (kpiId === "player_facing_defect_concentration" && isSpaceProject(projectKey) && normalizeMode(mode) === "LIVE") {
    items = [
      getPlayerFacingCoverageItem(playerFacingStore, getPlayerFacingSnapshotKey(projectKey), expectedDates, {
        id: "player-facing",
        label: "Player-Facing Defect Concentration",
        panel: "r1c1/r1c2",
      }),
    ];
  } else {
    const priorityItem = getPriorityCoverageItem(livePriorityStore, getPrioritySnapshotKey(projectKey, mode), expectedDates, {
      id: "priority",
      label: "Bugs by Priority",
      panel: "r2c2",
    });
    items = [
      getSnapshotCoverageItem(store, getModeSnapshotKey(projectKey, mode), expectedDates, {
        id: "total",
        label: "Total Open Bugs",
        panel: "r1c1",
      }),
      getSnapshotCoverageItem(store, getModeSnapshotKey(projectKey, "LIVE"), expectedDates, {
        id: "live",
        label: "Live split",
        panel: "r1c2",
      }),
      getSnapshotCoverageItem(store, getModeSnapshotKey(projectKey, "DEV"), expectedDates, {
        id: "development",
        label: "Development split",
        panel: "r1c2",
      }),
      getCreatedResolvedCoverageItem(createdResolvedStore, getCreatedResolvedSnapshotKey(projectKey, mode), expectedDates, {
        id: "created-resolved",
        label: "Created vs Resolved",
        panel: "r2c1",
      }),
      priorityItem,
    ];
  }
  const expected = items.reduce((sum, item) => sum + item.expected, 0);
  const covered = items.reduce((sum, item) => sum + item.covered, 0);
  const percent = expected ? Math.round((covered / expected) * 100) : 100;
  const activeItem = getMostIncompleteCoverageItem(items);

  return {
    status: activeItem ? "loading" : "complete",
    percent,
    covered,
    expected,
    message: activeItem ? formatProgressMessage(activeItem) : "All chart data loaded.",
    items,
  };
}

async function getOpenBugDashboardData({ game, mode, view, rangeInMonths, snapshotDate }) {
  if (view === "snapshot") {
    return getOpenBugSnapshotDashboardData(game, mode, snapshotDate);
  }

  const trend = await getOpenBugTrend(game, mode, rangeInMonths);
  return {
    ...trend,
    latestPoint: trend.dataPoints.at(-1),
    snapshotValue: null,
    snapshotAvailable: false,
  };
}

function getOpenBugDashboardJql({ projectKey, mode, view, snapshotDate, snapshotAvailable }) {
  if (isSpaceProject(projectKey)) {
    return view === "snapshot"
      ? snapshotAvailable ? buildHistoricalOpenBugsModeJql(projectKey, snapshotDate, mode) : null
      : buildSpaceLiveDevJql(mode);
  }

  if (isDiceProject(projectKey)) {
    const releaseContext = getCachedDiceReleaseContext(projectKey, view === "snapshot" ? snapshotDate : getDateKey());
    if (!releaseContext || normalizeMode(mode) !== "LIVE") {
      return null;
    }
    return view === "snapshot"
      ? snapshotAvailable
        ? [
          buildDiceHistoricalOpenBugsJql(projectKey, snapshotDate),
          buildDiceModeClassificationClause(mode, releaseContext),
        ].join(" AND ")
        : null
      : buildDiceOpenBugsModeJql(projectKey, mode, releaseContext);
  }

  if (isWofProject(projectKey)) {
    return view === "snapshot"
      ? snapshotAvailable ? buildHistoricalOpenBugsModeJql(projectKey, snapshotDate, mode) : null
      : buildWofOpenBugsModeJql(mode);
  }

  return view === "snapshot"
    ? snapshotAvailable ? buildHistoricalOpenBugsModeJql(projectKey, snapshotDate, mode) : null
    : buildSnapshotOpenBugsModeJql(projectKey, mode);
}

async function getOpenBugSnapshotDashboardData(game, mode, snapshotDate) {
  if (!shouldUseLiveDataForGame(game)) {
    const currentValue = getMockOpenBugCount(game, mode);
    return {
      source: "Demo",
      dataPoints: [],
      latestPoint: {
        date: getDateKey(),
        value: currentValue,
      },
      snapshotValue: currentValue,
      snapshotAvailable: true,
    };
  }

  const readerRoute = getReaderDashboardRoute(game, "open-defect-load", mode);
  if (readerRoute?.provider === "stumble-guys") {
    return getStumbleGuysReaderOpenBugSnapshotDashboardData(mode, snapshotDate);
  }

  if (readerRoute?.provider === "dice-with-buddies") {
    return getDiceWithBuddiesReaderOpenBugSnapshotDashboardData(mode, snapshotDate);
  }
  if (isScrabbleReaderProvider(readerRoute)) {
    return getScrabbleGoReaderOpenBugSnapshotDashboardData(mode, snapshotDate, readerRoute.provider);
  }

  if (isSpaceProject(game.jiraProjectKey)) {
    assertSuccessfulSpaceLiveDevRun(await ensureSpaceLiveDevDailySnapshot());
  }

  await ensureModeSnapshotDate(game, mode, snapshotDate);
  const snapshotKey = getModeSnapshotKey(game.jiraProjectKey, mode);
  const [snapshot, latestSnapshot] = await Promise.all([
    getSnapshot(snapshotKey, snapshotDate),
    getLatestSnapshot(snapshotKey),
  ]);

  return {
    source: "JIRA",
    dataPoints: [],
    latestPoint: latestSnapshot ? {
      date: latestSnapshot.date,
      value: latestSnapshot.count,
    } : null,
    snapshotValue: snapshot?.count ?? null,
    snapshotAvailable: Boolean(snapshot),
  };
}

async function getOpenBugTrend(game, mode, rangeInMonths) {
  if (!shouldUseLiveDataForGame(game)) {
    const currentValue = getMockOpenBugCount(game, mode);
    return {
      source: "Demo",
      dataPoints: buildMockTrend(game, mode, currentValue, rangeInMonths),
    };
  }

  const readerRoute = getReaderDashboardRoute(game, "open-defect-load", mode);
  if (readerRoute?.provider === "stumble-guys") {
    return getStumbleGuysReaderOpenBugTrend(mode, rangeInMonths);
  }

  if (readerRoute?.provider === "dice-with-buddies") {
    return getDiceWithBuddiesReaderOpenBugTrend(mode, rangeInMonths);
  }
  if (isScrabbleReaderProvider(readerRoute)) {
    return getScrabbleGoReaderOpenBugTrend(mode, rangeInMonths, readerRoute.provider);
  }

  if (isSpaceProject(game.jiraProjectKey)) {
    assertSuccessfulSpaceLiveDevRun(await ensureSpaceLiveDevDailySnapshot());
  }

  await ensureModeSnapshotHistory(game, mode, rangeInMonths);
  const snapshots = await getSnapshots(getModeSnapshotKey(game.jiraProjectKey, mode), rangeInMonths);
  return {
    source: "JIRA",
    dataPoints: snapshots.map((snapshot) => ({
      date: snapshot.date,
      value: snapshot.count,
    })),
  };
}

async function getKpiResult({ game, mode, kpiId, refresh }) {
  const cacheKey = `${game.id}:${mode}:${kpiId}`;
  const cached = cache.get(cacheKey);
  const now = Date.now();

  if (!refresh && cached && cached.expiresAt > now) {
    return {
      ...cached.result,
      cacheStatus: "cached",
    };
  }

  const kpi = data.kpis.find((item) => item.id === kpiId);
  const thresholds = data.thresholds[kpiId];

  if (!kpi || !thresholds) {
    throw new Error(`Missing KPI configuration for ${kpiId}.`);
  }

  const jiraResult = await getOpenBugCount(game, mode);
  const healthCards = await getHealthCardScores(game, mode, jiraResult);
  const openDefectScore = healthCards?.total_open_bugs;
  const rating = openDefectScore?.available === false
    ? null
    : openDefectScore?.rating || rateValue(jiraResult.value, thresholds);
  const oneLiner = openDefectScore?.oneLiner || getStaticOneLiner(kpiId, rating);
  const lastUpdated = new Date().toISOString();
  const result = {
    gameId: game.id,
    gameName: game.displayName,
    mode,
    kpiId,
    kpiName: kpi.displayName,
    value: jiraResult.value,
    rating,
    oneLiner,
    thresholds: formatThresholds(thresholds),
    lastUpdated,
    source: jiraResult.source,
    cacheStatus: "fresh",
    healthCards,
    scoringUnavailable: openDefectScore?.available === false,
    unavailableMessage: openDefectScore?.message || "Data not available",
    unavailableType: openDefectScore?.unavailableType || null,
    unavailableDetail: openDefectScore?.unavailableDetail || null,
  };

  cache.set(cacheKey, {
    result,
    expiresAt: now + getCacheDurationMs(),
  });

  return result;
}

async function getOpenBugCount(game, mode) {
  const dataSource = (process.env.PROJECT_Q_DATA_SOURCE || "auto").toLowerCase();
  const canUseJira = hasJiraCredentials();

  if (dataSource === "mock" || dataSource === "demo") {
    return {
      value: getMockOpenBugCount(game, mode),
      source: "Demo",
    };
  }

  if (isReaderActive(game)) {
    const readerGame = getReaderGameId(game);
    const response = await logHealthStage(`Reader open issues (${normalizeMode(mode)})`, () => (
      getReaderIssues({ game: readerGame, context: normalizeMode(mode) })
    ));
    return {
      value: response.issues.length,
      source: "JIRA / Project Reader",
      issues: response.issues,
      unclassifiedIssues: response.unclassifiedIssues,
    };
  }

  if (!canUseJira && dataSource === "auto") {
    return {
      value: getMockOpenBugCount(game, mode),
      source: "Demo",
    };
  }

  if (!canUseJira) {
    throw new Error("Live Jira mode requires JIRA_BASE_URL and JIRA_TOKEN.");
  }

  if (isSpaceProject(game.jiraProjectKey)) {
    assertSuccessfulSpaceLiveDevRun(await ensureSpaceLiveDevDailySnapshot());
    const latestSnapshot = await getLatestSpaceLiveDevSuccessfulSnapshot();
    if (!latestSnapshot) {
      throw new Error("SPACE LIVE/DEV counts are unavailable because the latest classification run did not reconcile.");
    }

    return {
      value: getSpaceModeCount(latestSnapshot, mode),
      source: "JIRA",
    };
  }

  if (isDiceProject(game.jiraProjectKey)) {
    const today = getDateKey();
    const scoringStartDate = getDateKey(new Date(parseDateKey(today).getTime() - 29 * dayMs));
    const [issues, recentIssues, leakageRiskLatest] = await Promise.all([
      queryDiceIssuesByMode(
        game.jiraProjectKey,
        mode,
        buildDiceInScopeOpenBugsJql(game.jiraProjectKey),
        ["priority", "created"],
        today,
      ),
      queryDiceIssuesByMode(
        game.jiraProjectKey,
        mode,
        [
          `project = "${escapeJqlString(normalizeProjectKey(game.jiraProjectKey))}"`,
          'issuetype = "Bug"',
          "status != Archived",
          `(created >= "${scoringStartDate} 00:00" OR resolutiondate >= "${scoringStartDate} 00:00")`,
        ].join(" AND "),
        ["priority", "created", "resolution", "resolutiondate"],
        today,
      ),
      getDiceLeakageRiskScoringSnapshot(mode),
    ]);
    const scoringIssuesByKey = new Map([...issues, ...recentIssues].map((issue) => [issue.key, issue]));
    return {
      value: issues.length,
      source: "JIRA",
      issues,
      scoringIssues: [...scoringIssuesByKey.values()],
      leakageRiskLatest,
    };
  }

  if (isScrabbleProject(game.jiraProjectKey)) {
    const today = getDateKey();
    const scoringStartDate = getDateKey(new Date(parseDateKey(today).getTime() - 29 * dayMs));
    const [issues, recentIssues, leakageRiskLatest] = await Promise.all([
      queryJiraIssues(buildScrabbleOpenBugsModeJql(game.jiraProjectKey, mode), ["priority", "created"], 100),
      queryJiraIssues([
        "project = SCR",
        getScrabbleProductClause(game.jiraProjectKey),
        "issuetype = Bug",
        `(created >= "${scoringStartDate} 00:00" OR resolutiondate >= "${scoringStartDate} 00:00")`,
        buildScrabbleModeClassificationClause(mode, game.jiraProjectKey),
      ].join(" AND "), ["priority", "created", "resolution", "resolutiondate"], 100),
      getScrabbleLeakageRiskScoringSnapshot(game.jiraProjectKey, mode),
    ]);
    const scoringIssuesByKey = new Map([...issues, ...recentIssues].map((issue) => [issue.key, issue]));
    return {
      value: issues.length,
      source: "JIRA",
      issues,
      scoringIssues: [...scoringIssuesByKey.values()],
      leakageRiskLatest,
    };
  }

  if (isWofProject(game.jiraProjectKey)) {
    const today = getDateKey();
    const scoringStartDate = getDateKey(new Date(parseDateKey(today).getTime() - 29 * dayMs));
    const [issues, recentIssues, leakageRiskLatest] = await Promise.all([
      queryJiraIssues(buildWofOpenBugsModeJql(mode), ["priority", "created"], 100),
      queryJiraIssues([
        buildWofBugScopeJql(),
        `(created >= "${scoringStartDate} 00:00" OR resolutiondate >= "${scoringStartDate} 00:00")`,
        buildWofModeClassificationClause(mode),
      ].join(" AND "), ["priority", "created", "resolution", "resolutiondate"], 100),
      getWofLeakageRiskScoringSnapshot(mode),
    ]);
    const scoringIssuesByKey = new Map([...issues, ...recentIssues].map((issue) => [issue.key, issue]));
    return {
      value: issues.length,
      source: "JIRA",
      issues,
      scoringIssues: [...scoringIssuesByKey.values()],
      leakageRiskLatest,
    };
  }

  const jql = await buildOpenBugsJqlForMode(game, mode);
  return {
    value: await queryJiraCount(jql),
    source: "JIRA",
  };
}

async function getHealthCardScores(game, mode, jiraResult) {
  const projectKey = normalizeProjectKey(game?.jiraProjectKey);
  if ((!isSpaceProject(projectKey) && !isDiceProject(projectKey) && !isScrabbleProject(projectKey) && !isWofProject(projectKey)) || !shouldUseLiveJira()) {
    return null;
  }

  const normalizedMode = normalizeMode(mode);
  const context = isDiceProject(projectKey)
    ? await buildDiceHealthScoreContext(game, normalizedMode, jiraResult)
    : isScrabbleProject(projectKey)
      ? await buildScrabbleHealthScoreContext(game, normalizedMode, jiraResult)
      : isWofProject(projectKey)
        ? await buildWofHealthScoreContext(game, normalizedMode, jiraResult)
      : await buildSpaceHealthScoreContext(game, normalizedMode, jiraResult);
  const scores = {
    total_open_bugs: scoreOpenDefectLoadCard(context),
    critical_aging: await scoreCriticalAgingCard(context),
    overall_aging: await scoreOverallAgingCard(context),
    resolution_speed: scoreResolutionSpeedCard(context),
  };

  // Reader supplies current open-issue classification and criticality. Do not
  // combine it with SPACE snapshots created under Project Q's older rule.
  const readerRoute = getReaderDashboardRoute(game, "open-defect-load", normalizedMode);
  if (readerRoute?.provider === "stumble-guys") {
    if (normalizedMode === "DEV") {
      scores.fix_quality = scoreFixQualityCard(context);
      scores.leakage_risk = healthCardUnavailable(
        getReaderUnavailableDashboardReason(game, "leakage_risk", normalizedMode)
          || "Leakage Risk is not available for Stumble Guys DEV until Project Reader publishes an approved DEV policy.",
      );
      scores.resolution_outcome = scoreResolutionOutcomeCard(context);
    } else {
      scores.bug_risk = scoreBugRiskCard(context);
      scores.hotspot_concentration = scoreHotspotConcentrationCard(context);
      scores.leakage_risk = scoreLeakageRiskCard(context);
      scores.player_facing_defect_concentration = scorePlayerFacingCard(context);
    }
    return formatHealthCardScores(scores);
  }

  if (readerRoute?.provider === "dice-with-buddies") {
    if (normalizedMode === "DEV") {
      scores.fix_quality = scoreFixQualityCard(context);
      scores.leakage_risk = scoreLeakageRiskCard(context);
      scores.resolution_outcome = scoreResolutionOutcomeCard(context);
    } else {
      scores.bug_risk = scoreBugRiskCard(context);
      scores.hotspot_concentration = scoreHotspotConcentrationCard(context);
      scores.leakage_risk = scoreLeakageRiskCard(context);
      scores.player_facing_defect_concentration = healthCardUnavailable(
        getReaderUnavailableDashboardReason(game, "player_facing_defect_concentration", normalizedMode)
          || "Project Reader does not provide Dice with Buddies player-facing facts.",
      );
    }
    return formatHealthCardScores(scores);
  }

  if (isScrabbleReaderProvider(readerRoute)) {
    if (normalizedMode === "DEV") {
      scores.fix_quality = scoreFixQualityCard(context);
      const leakageUnavailableReason = getReaderUnavailableDashboardReason(game, "leakage_risk", normalizedMode);
      scores.leakage_risk = leakageUnavailableReason
        ? healthCardUnavailable(leakageUnavailableReason)
        : scoreLeakageRiskCard(context);
      scores.resolution_outcome = scoreResolutionOutcomeCard(context);
    } else {
      scores.bug_risk = scoreBugRiskCard(context);
      scores.hotspot_concentration = healthCardUnavailable(
        getReaderUnavailableDashboardReason(game, "hotspot_concentration", normalizedMode)
          || `Project Reader does not provide ${game.displayName} Game Area facts.`,
      );
      scores.leakage_risk = scoreLeakageRiskCard(context);
      scores.player_facing_defect_concentration = healthCardUnavailable(
        getReaderUnavailableDashboardReason(game, "player_facing_defect_concentration", normalizedMode)
          || `Project Reader does not provide ${game.displayName} player-facing facts.`,
      );
    }
    return formatHealthCardScores(scores);
  }

  if (normalizedMode === "DEV") {
    scores.fix_quality = scoreFixQualityCard(context);
    scores.leakage_risk = isDiceProject(projectKey) || isScrabbleProject(projectKey)
      ? scoreLeakageRiskCard(context)
      : healthCardUnavailable("Data not available");
    scores.resolution_outcome = scoreResolutionOutcomeCard(context);
  } else {
    scores.bug_risk = scoreBugRiskCard(context);
    scores.hotspot_concentration = isScrabbleProject(projectKey) || isWofProject(projectKey)
      ? healthCardUnavailable("Data not available")
      : scoreHotspotConcentrationCard(context);
    scores.leakage_risk = scoreLeakageRiskCard(context);
    scores.player_facing_defect_concentration = isDiceProject(projectKey) || isScrabbleProject(projectKey) || isWofProject(projectKey)
      ? healthCardUnavailable("Data not available")
      : scorePlayerFacingCard(context);
  }

  return formatHealthCardScores(scores);
}

function formatHealthCardScores(scores) {
  return Object.fromEntries(Object.entries(scores || {}).map(([kpiId, score]) => [
    kpiId,
    {
      available: score?.available !== false,
      rating: score?.rating || null,
      message: score?.message || null,
      unavailableType: score?.unavailableType || null,
      unavailableDetail: score?.unavailableDetail || null,
      oneLiner: appendLeakageFallbackContext(kpiId, score, buildHealthCardOneLiner(kpiId, score)),
    },
  ]));
}

function appendLeakageFallbackContext(kpiId, score, oneLiner) {
  if (kpiId !== "leakage_risk" || !score?.sampleFallbackFrom || !score?.releaseName) {
    return oneLiner;
  }

  return `${oneLiner} Based on ${score.releaseName}; ${score.sampleFallbackFrom} is below the ${minimumLeakageSampleSize}-defect sample minimum.`;
}

function buildHealthCardOneLiner(kpiId, score) {
  if (!score || score.available === false) {
    return score?.message || "Data not available";
  }

  const panels = Array.isArray(score.panels)
    ? score.panels.filter((panel) => panel?.available && panel.label)
    : [];
  if (!panels.length) {
    return getStaticOneLiner(kpiId, score.rating);
  }

  const riskDrivers = panels
    .filter((panel) => panel.severity > 0)
    .sort(compareHealthPanelDrivers);
  const healthyDriver = panels
    .filter((panel) => panel.severity === 0)
    .sort((left, right) => right.weight - left.weight)[0];

  if (!riskDrivers.length) {
    const driver = healthyDriver || [...panels].sort((left, right) => right.weight - left.weight)[0];
    return `${score.rating} because ${formatHealthPanelValue(driver)} is within target.`;
  }

  if (score.rating === "Green") {
    const driverText = riskDrivers.slice(0, 1).map(formatHealthPanelSummary).join("");
    const offsetText = healthyDriver ? `, while ${healthyDriver.label} is healthy` : "";
    return `Green overall; watch ${driverText}${offsetText}.`;
  }

  const driverText = riskDrivers.slice(0, 2).map(formatHealthPanelSummary).join(" and ");
  const offsetText = healthyDriver && healthyDriver.weight >= 25
    ? `; ${healthyDriver.label} is healthy`
    : "";
  return `${score.rating} mainly driven by ${driverText}${offsetText}.`;
}

function compareHealthPanelDrivers(left, right) {
  const leftImpact = Number(left.severity) * Number(left.weight);
  const rightImpact = Number(right.severity) * Number(right.weight);
  return rightImpact - leftImpact || Number(right.weight) - Number(left.weight);
}

function formatHealthPanelSummary(panel) {
  const value = panel.valueLabel ? ` at ${panel.valueLabel}` : "";
  return `${panel.label}${value} (${severityLabel(panel.severity)})`;
}

function formatHealthPanelValue(panel) {
  return panel?.valueLabel ? `${panel.label} at ${panel.valueLabel}` : panel.label;
}

function severityLabel(severity) {
  return ["green", "yellow", "orange", "red"][Math.max(0, Math.min(3, Number(severity) || 0))] || "green";
}

function formatScoringCount(value, singular = "bug", plural = `${singular}s`) {
  const count = Math.max(0, Math.round(Number(value) || 0));
  return `${count.toLocaleString()} ${count === 1 ? singular : plural}`;
}

function formatScoringNumber(value) {
  const number = Number(value) || 0;
  return Number.isInteger(number) ? number.toLocaleString() : roundNumber(number, 1).toLocaleString();
}

function formatScoringPercent(value) {
  const number = Number(value);
  return `${roundNumber(Number.isFinite(number) ? number : 0, Math.abs(number) < 10 ? 1 : 0)}%`;
}

function formatScoringRatio(value) {
  const number = Number(value);
  return `${roundNumber((Number.isFinite(number) ? number : 0) * 100, 0)}%`;
}

function formatScoringDays(value) {
  if (value === null || value === undefined || value === "") {
    return "no cycle-time data";
  }
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return "no cycle-time data";
  }
  return `${roundNumber(number, number < 10 ? 1 : 0)} days`;
}

function getCriticalPriorityLabel(context) {
  if (isDiceProject(context?.projectKey) || isWofProject(context?.projectKey)) {
    return "Blocker/Critical";
  }
  return isScrabbleProject(context?.projectKey) ? "P0/Blocker/P1" : "P0/P1";
}

function getMediumPriorityLabel(context) {
  if (isDiceProject(context?.projectKey)) {
    return "Major";
  }
  if (isWofProject(context?.projectKey)) {
    return "Major / Medium";
  }
  return isScrabbleProject(context?.projectKey) ? "P2 / Normal" : "P2";
}

function getHighestPriorityLabel(context) {
  if (isDiceProject(context?.projectKey) || isWofProject(context?.projectKey)) {
    return "Blocker";
  }
  return isScrabbleProject(context?.projectKey) ? "P0 / Critical" : "P0";
}

function getCriticalPriorityKeys(projectKey = "") {
  return isScrabbleSnapshotKey(projectKey) ? ["p0", "blocker", "p1"] : ["p0", "p1"];
}

function getCriticalPriorityJiraNames(projectKey = "") {
  if (isScrabbleSnapshotKey(projectKey)) {
    return ["P0 / Critical", "Blocker", "P1 / Important"];
  }
  return isWofSnapshotKey(projectKey) ? ["Blocker", "Critical"] : ["P0", "P1"];
}

function averageFinite(values) {
  const finiteValues = values.map(Number).filter(Number.isFinite);
  return finiteValues.length
    ? finiteValues.reduce((sum, value) => sum + value, 0) / finiteValues.length
    : null;
}

async function buildSpaceHealthScoreContext(game, mode, jiraResult) {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const readerIssues = isStumbleGuysReaderActive(game) && String(jiraResult?.source || "").includes("Project Reader")
    ? (Array.isArray(jiraResult?.issues) ? jiraResult.issues : [])
    : null;

  if (Array.isArray(readerIssues)) {
    const cycleTimeWindowStart = getDateKey(new Date(Date.now() - 30 * dayMs));
    const [readerResolvedIssues, readerCycleTimeFacts, leakageRiskLatest, readerLifecycleFacts] = await Promise.all([
      // Reader supplies the resolved issue set for both environments. Project Q
      // only derives the cycle-time averages and applies its existing thresholds.
      ["DEV", "LIVE"].includes(mode)
        ? logHealthStage(`Reader resolved issues (${mode}, 30 days)`, () => (
          getReaderIssues({
            game: "stumble-guys",
            context: mode,
            useCase: "outcome-snapshot",
            includeResolved: true,
            resolvedSince: `${getDateKey(new Date(Date.now() - 30 * dayMs))} 00:00`,
          }).then((response) => response.issues)
        ))
        : Promise.resolve([]),
      ["DEV", "LIVE"].includes(mode)
        ? logHealthStage(`Reader cycle time (${mode}, 30 days)`, () => (
          getReaderCycleTimeFacts({
            game: "stumble-guys",
            context: mode,
            from: cycleTimeWindowStart,
            to: getDateKey(),
            granularity: "period",
          })
        ))
        : Promise.resolve(null),
      mode === "LIVE"
        ? logHealthStage("Reader leakage snapshot", () => getStumbleGuysReaderLeakageRiskScoringSnapshot())
        : Promise.resolve(null),
      mode === "DEV"
        ? logHealthStage("Reader lifecycle facts (DEV, 30 days)", () => (
          getReaderLifecycleFacts({
            game: "stumble-guys",
            context: "DEV",
            from: cycleTimeWindowStart,
            to: getDateKey(),
          })
        ))
        : Promise.resolve(null),
    ]);
    return createReaderHealthCardContext({
      game,
      projectKey,
      mode,
      today: getDateKey(),
      openBugCount: jiraResult?.value,
      readerIssues,
      // Project Reader's normalized priority output is consumed directly;
      // Project Q retains the scoring thresholds and formulas.
      priorityLatest: buildReaderPrioritySnapshot(readerIssues),
      createdResolved: [],
      ageDistributionLatest: null,
      priorityAgeLatest: null,
      resolutionSpeedLatest: readerCycleTimeFacts?.points?.[0]
        ? buildReaderCycleTimeFactSnapshot(readerCycleTimeFacts.points[0], getDateKey())
        : null,
      fixQuality: mode === "DEV"
        ? (assertAvailableStumbleGuysReaderLifecycleFacts(readerLifecycleFacts, "DEV"), buildReaderFixQualityFactSnapshots(readerLifecycleFacts.points))
        : [],
      resolutionOutcome: mode === "DEV"
        ? buildReaderResolutionOutcomeSnapshots(readerResolvedIssues)
        : [],
      componentHotspotLatest: mode === "LIVE"
        ? buildReaderComponentHotspotSnapshot(getDateKey(), readerIssues)
        : null,
      leakageRiskLatest,
      playerFacingLatest: mode === "LIVE"
        ? buildReaderPlayerFacingSnapshot(readerIssues)
        : null,
      facts: {
        resolvedIssues: readerResolvedIssues,
        cycleTime: readerCycleTimeFacts,
        lifecycle: readerLifecycleFacts,
      },
    });
  }

  const [
    createdResolved,
    priority,
    ageDistribution,
    priorityAge,
    resolutionSpeed,
    fixQuality,
    resolutionOutcome,
    componentHotspot,
    leakageRisk,
    playerFacing,
  ] = await Promise.all([
    getCreatedResolvedSnapshots(projectKey, mode, 1),
    getPrioritySnapshots(projectKey, mode, 1),
    getAgeDistributionSnapshots(projectKey, mode, 1),
    getPriorityAgeSnapshots(projectKey, mode, 1),
    getResolutionSpeedSnapshots(projectKey, mode, 1),
    mode === "DEV" ? getFixQualitySnapshots(projectKey, mode, 1) : Promise.resolve([]),
    mode === "DEV" ? getResolutionOutcomeSnapshots(projectKey, 1) : Promise.resolve([]),
    mode === "LIVE" ? getComponentHotspotSnapshots(projectKey, 1) : Promise.resolve([]),
    mode === "LIVE" ? getLatestLeakageRiskScoringSnapshot() : Promise.resolve(null),
    mode === "LIVE" ? getLatestPlayerFacingScoringSnapshot(projectKey) : Promise.resolve(null),
  ]);

  return {
    game,
    projectKey,
    mode,
    today: getDateKey(),
    openBugCount: Math.max(0, Math.round(Number(jiraResult?.value) || 0)),
    readerIssues: null,
    createdResolved,
    priorityLatest: latestSnapshot(priority),
    ageDistributionLatest: latestSnapshot(ageDistribution),
    priorityAgeLatest: latestSnapshot(priorityAge),
    resolutionSpeedLatest: latestUsefulSnapshot(resolutionSpeed, hasAnyCycleTimeValue),
    fixQuality,
    resolutionOutcome,
    componentHotspotLatest: latestSnapshot(componentHotspot),
    leakageRiskLatest: leakageRisk,
    playerFacingLatest: playerFacing,
  };
}

async function buildDiceReaderHealthScoreContext(game, mode, jiraResult) {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const today = getDateKey();
  const startDate = getDateKey(new Date(parseDateKey(today).getTime() - 29 * dayMs));
  const readerIssues = Array.isArray(jiraResult?.issues) ? jiraResult.issues : [];

  const [history, cycleFacts, lifecycleFacts, componentHotspotLatest, leakageRiskLatest] = await Promise.all([
    getDiceWithBuddiesReaderHistory(mode, startDate, today, {
      metrics: ["created", "resolved", "priority", "criticality", "resolutionOutcome"],
    }),
    getReaderCycleTimeFacts({
      game: "dice-with-buddies",
      context: mode,
      from: startDate,
      to: today,
      granularity: "period",
    }),
    mode === "DEV"
      ? getReaderLifecycleFacts({
        game: "dice-with-buddies",
        context: "DEV",
        from: startDate,
        to: today,
      })
      : Promise.resolve(null),
    mode === "LIVE" ? getComponentHotspotSnapshot(game, today) : Promise.resolve(null),
    mode === "LIVE" ? getDiceLeakageRiskScoringSnapshot("LIVE") : Promise.resolve(null),
  ]);
  assertAvailableDiceReaderHistory(history, mode);
  assertAvailableDiceReaderHistory(cycleFacts, mode);
  if (lifecycleFacts) assertAvailableDiceReaderHistory(lifecycleFacts, "DEV");

  const cyclePoint = cycleFacts.points?.[0] || { date: today };
  return createReaderHealthCardContext({
    game,
    projectKey,
    mode,
    today,
    openBugCount: jiraResult?.value,
    // Reader owns the issue scope, DEV/LIVE classification, priority,
    // criticality, and Jira timestamps. Q only applies its scoring formula.
    readerIssues,
    openIssues: [],
    createdResolved: (history.points || []).map(adaptReaderCreatedResolvedPoint),
    priorityLatest: buildDiceReaderPrioritySnapshot(readerIssues, today),
    ageDistributionLatest: null,
    priorityAgeLatest: null,
    resolutionSpeedLatest: buildDiceWithBuddiesReaderCycleTimePoint(cyclePoint),
    fixQuality: lifecycleFacts ? buildReaderFixQualityFactSnapshots(lifecycleFacts.points) : [],
    resolutionOutcome: mode === "DEV" ? buildReaderResolutionOutcomeFactSnapshots(history.points) : [],
    componentHotspotLatest,
    leakageRiskLatest,
    playerFacingLatest: null,
    facts: {
      history,
      cycleTime: cycleFacts,
      lifecycle: lifecycleFacts,
    },
  });
}

function buildDiceReaderPrioritySnapshot(issues, date = getDateKey()) {
  const snapshot = {
    date,
    none: 0,
    trivial: 0,
    p3: 0,
    p2: 0,
    p1: 0,
    p0: 0,
    critical: 0,
    nonCritical: 0,
    unknownCriticality: 0,
  };
  const priorityKeys = {
    BLOCKER: "p0",
    CRITICAL: "p1",
    MAJOR: "p2",
    MINOR: "p3",
    TRIVIAL: "trivial",
  };
  for (const issue of issues || []) {
    const priorityKey = priorityKeys[issue?.priority?.id] || "none";
    snapshot[priorityKey] += 1;
    if (issue?.priority?.criticality === "CRITICAL") snapshot.critical += 1;
    else if (issue?.priority?.criticality === "NON_CRITICAL") snapshot.nonCritical += 1;
    else snapshot.unknownCriticality += 1;
  }
  return snapshot;
}

async function buildDiceHealthScoreContext(game, mode, jiraResult) {
  if (isReaderActive(game)) {
    return buildDiceReaderHealthScoreContext(game, mode, jiraResult);
  }

  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const today = getDateKey();
  const startDate = getDateKey(new Date(parseDateKey(today).getTime() - 29 * dayMs));
  const leakageRiskLatest = Object.hasOwn(jiraResult || {}, "leakageRiskLatest")
    ? jiraResult.leakageRiskLatest
    : await getDiceLeakageRiskScoringSnapshot(mode);
  const openIssues = Array.isArray(jiraResult?.issues)
    ? jiraResult.issues
    : await queryDiceIssuesByMode(
      projectKey,
      mode,
      buildDiceInScopeOpenBugsJql(projectKey),
      ["priority", "created"],
      today,
    );
  const scoringIssues = Array.isArray(jiraResult?.scoringIssues) ? jiraResult.scoringIssues : openIssues;
  const createdIssues = scoringIssues.filter((issue) => {
    const createdDate = normalizeStoredDateKey(String(issue?.fields?.created || "").slice(0, 10));
    return createdDate && createdDate >= startDate && createdDate <= today;
  });
  const resolvedIssues = scoringIssues.filter((issue) => {
    const resolutionDate = normalizeStoredDateKey(String(issue?.fields?.resolutiondate || "").slice(0, 10));
    return resolutionDate && resolutionDate >= startDate && resolutionDate <= today;
  });
  const priorityLatest = {
    date: today,
    ...Object.fromEntries(dicePriorityBuckets.map((bucket) => [bucket.key, 0])),
  };
  for (const issue of openIssues) {
    const priorityKey = normalizePriorityKey(issue?.fields?.priority?.name, projectKey) || "none";
    priorityLatest[priorityKey] = (priorityLatest[priorityKey] || 0) + 1;
  }
  const resolutionOutcomeLatest = buildResolutionOutcomeSnapshotFromIssues(
    today,
    resolvedIssues.map(normalizeResolutionOutcomeIssueFromJira).filter(Boolean),
  );
  const fixQuality = mode === "DEV"
    ? await getFixQualitySnapshots(projectKey, mode, 1)
    : [];
  const componentHotspot = mode === "LIVE"
    ? await getComponentHotspotSnapshots(projectKey, 1)
    : [];

  return {
    game,
    projectKey,
    mode,
    today,
    openBugCount: openIssues.length,
    openIssues,
    createdResolved: [{
      date: today,
      created: createdIssues.length,
      resolved: resolvedIssues.length,
    }],
    priorityLatest,
    ageDistributionLatest: null,
    priorityAgeLatest: null,
    resolutionSpeedLatest: buildResolutionSpeedSnapshotFromIssues(today, resolvedIssues, projectKey),
    fixQuality,
    resolutionOutcome: [
      {
        date: getDateKey(new Date(parseDateKey(today).getTime() - 30 * dayMs)),
        ...Object.fromEntries(resolutionOutcomeBuckets.map((bucket) => [bucket.key, 0])),
        total: 0,
      },
      resolutionOutcomeLatest,
    ],
    componentHotspotLatest: latestSnapshot(componentHotspot),
    leakageRiskLatest,
    playerFacingLatest: null,
  };
}

async function buildScrabbleHealthScoreContext(game, mode, jiraResult) {
  if (isReaderActive(game)) {
    return buildScrabbleGoReaderHealthScoreContext(game, mode, jiraResult, getReaderGameId(game));
  }
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const today = getDateKey();
  const startDate = getDateKey(new Date(parseDateKey(today).getTime() - 29 * dayMs));
  const openIssues = Array.isArray(jiraResult?.issues) ? jiraResult.issues : [];
  const scoringIssues = Array.isArray(jiraResult?.scoringIssues) ? jiraResult.scoringIssues : openIssues;
  const createdIssues = scoringIssues.filter((issue) => {
    const createdDate = normalizeStoredDateKey(String(issue?.fields?.created || "").slice(0, 10));
    return createdDate && createdDate >= startDate && createdDate <= today;
  });
  const resolvedIssues = scoringIssues.filter((issue) => {
    const resolutionDate = normalizeStoredDateKey(String(issue?.fields?.resolutiondate || "").slice(0, 10));
    return resolutionDate && resolutionDate >= startDate && resolutionDate <= today;
  });
  const priorityLatest = {
    date: today,
    ...Object.fromEntries(scrabblePriorityBuckets.map((bucket) => [bucket.key, 0])),
  };
  for (const issue of openIssues) {
    const priorityKey = normalizePriorityKey(issue?.fields?.priority?.name, projectKey) || "none";
    priorityLatest[priorityKey] = (priorityLatest[priorityKey] || 0) + 1;
  }
  const resolutionOutcomeLatest = buildResolutionOutcomeSnapshotFromIssues(
    today,
    resolvedIssues.map(normalizeResolutionOutcomeIssueFromJira).filter(Boolean),
  );
  const fixQuality = mode === "DEV"
    ? await getFixQualitySnapshots(projectKey, mode, 1)
    : [];

  return {
    game,
    projectKey,
    mode,
    today,
    openBugCount: openIssues.length,
    openIssues,
    createdResolved: [{ date: today, created: createdIssues.length, resolved: resolvedIssues.length }],
    priorityLatest,
    ageDistributionLatest: null,
    priorityAgeLatest: null,
    resolutionSpeedLatest: buildResolutionSpeedSnapshotFromIssues(today, resolvedIssues, projectKey),
    fixQuality,
    resolutionOutcome: [
      {
        date: getDateKey(new Date(parseDateKey(today).getTime() - 30 * dayMs)),
        ...Object.fromEntries(resolutionOutcomeBuckets.map((bucket) => [bucket.key, 0])),
        total: 0,
      },
      resolutionOutcomeLatest,
    ],
    componentHotspotLatest: null,
    leakageRiskLatest: jiraResult?.leakageRiskLatest || null,
    playerFacingLatest: null,
  };
}

async function buildScrabbleGoReaderHealthScoreContext(game, mode, jiraResult, readerGame = "scrabble-go") {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const readerConfig = getSharedReaderFactualConfig(readerGame);
  const today = getDateKey();
  const startDate = getDateKey(new Date(parseDateKey(today).getTime() - 29 * dayMs));
  const readerIssues = Array.isArray(jiraResult?.issues) ? jiraResult.issues : [];
  const [history, cycleFacts, lifecycleFacts, leakageRiskLatest] = await Promise.all([
    getScrabbleGoReaderHistory(mode, startDate, today, {
      metrics: ["created", "resolved", "priority", "criticality", "resolutionOutcome"],
    }, readerGame),
    getReaderCycleTimeFacts({
      game: readerGame, context: mode, from: startDate, to: today, granularity: "period",
    }),
    mode === "DEV"
      ? getReaderLifecycleFacts({ game: readerGame, context: "DEV", from: startDate, to: today })
      : Promise.resolve(null),
    getScrabbleGoReaderLeakageRiskScoringSnapshot(mode, readerGame, projectKey),
  ]);
  assertAvailableScrabbleGoReaderFacts(cycleFacts, mode, readerGame);
  if (lifecycleFacts) assertAvailableScrabbleGoReaderFacts(lifecycleFacts, "DEV", readerGame);

  const priorityLatest = {
    date: today,
    ...Object.fromEntries(readerConfig.priorityBuckets.map((bucket) => [bucket.key, 0])),
    critical: 0,
    nonCritical: 0,
    unknownCriticality: 0,
  };
  for (const issue of readerIssues) {
    const key = Object.entries(readerConfig.priorityIds)
      .find(([, readerPriority]) => (
        (Array.isArray(readerPriority) ? readerPriority : [readerPriority])
          .includes(issue?.priority?.original)
      ))?.[0] || "none";
    priorityLatest[key] += 1;
    if (issue?.priority?.criticality === "CRITICAL") priorityLatest.critical += 1;
    else if (issue?.priority?.criticality === "NON_CRITICAL") priorityLatest.nonCritical += 1;
    else priorityLatest.unknownCriticality += 1;
  }

  return createReaderHealthCardContext({
    game,
    projectKey,
    mode,
    today,
    openBugCount: jiraResult?.value,
    readerIssues,
    createdResolved: (history.points || []).map(adaptReaderCreatedResolvedPoint),
    priorityLatest,
    resolutionSpeedLatest: buildScrabbleGoReaderCycleTimePoint(cycleFacts.points?.[0] || { date: today }, readerGame),
    fixQuality: lifecycleFacts ? buildReaderFixQualityFactSnapshots(lifecycleFacts.points) : [],
    resolutionOutcome: mode === "DEV" ? buildReaderResolutionOutcomeFactSnapshots(history.points) : [],
    componentHotspotLatest: null,
    leakageRiskLatest,
    playerFacingLatest: null,
    facts: { history, cycleTime: cycleFacts, lifecycle: lifecycleFacts },
  });
}

async function buildWofHealthScoreContext(game, mode, jiraResult) {
  if (isReaderActive(game)) {
    return buildScrabbleGoReaderHealthScoreContext(game, mode, jiraResult, "wheel-of-fortune");
  }
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const today = getDateKey();
  const startDate = getDateKey(new Date(parseDateKey(today).getTime() - 29 * dayMs));
  const openIssues = Array.isArray(jiraResult?.issues) ? jiraResult.issues : [];
  const scoringIssues = Array.isArray(jiraResult?.scoringIssues) ? jiraResult.scoringIssues : openIssues;
  const createdIssues = scoringIssues.filter((issue) => {
    const createdDate = normalizeStoredDateKey(String(issue?.fields?.created || "").slice(0, 10));
    return createdDate && createdDate >= startDate && createdDate <= today;
  });
  const resolvedIssues = scoringIssues.filter((issue) => {
    const resolutionDate = normalizeStoredDateKey(String(issue?.fields?.resolutiondate || "").slice(0, 10));
    return resolutionDate && resolutionDate >= startDate && resolutionDate <= today;
  });
  const priorityLatest = {
    date: today,
    ...Object.fromEntries(wofPriorityBuckets.map((bucket) => [bucket.key, 0])),
  };
  for (const issue of openIssues) {
    const priorityKey = normalizePriorityKey(issue?.fields?.priority?.name, projectKey) || "none";
    priorityLatest[priorityKey] = (priorityLatest[priorityKey] || 0) + 1;
  }
  const resolutionOutcomeLatest = buildResolutionOutcomeSnapshotFromIssues(
    today,
    resolvedIssues.map(normalizeResolutionOutcomeIssueFromJira).filter(Boolean),
  );
  const fixQuality = mode === "DEV"
    ? await getFixQualitySnapshots(projectKey, mode, 1)
    : [];

  return {
    game,
    projectKey,
    mode,
    today,
    openBugCount: openIssues.length,
    openIssues,
    createdResolved: [{ date: today, created: createdIssues.length, resolved: resolvedIssues.length }],
    priorityLatest,
    ageDistributionLatest: null,
    priorityAgeLatest: null,
    resolutionSpeedLatest: buildResolutionSpeedSnapshotFromIssues(today, resolvedIssues, projectKey),
    fixQuality,
    resolutionOutcome: [
      {
        date: getDateKey(new Date(parseDateKey(today).getTime() - 30 * dayMs)),
        ...Object.fromEntries(resolutionOutcomeBuckets.map((bucket) => [bucket.key, 0])),
        total: 0,
      },
      resolutionOutcomeLatest,
    ],
    componentHotspotLatest: null,
    leakageRiskLatest: jiraResult?.leakageRiskLatest || null,
    playerFacingLatest: null,
  };
}

function scoreOpenDefectLoadCard(context) {
  const priority = context.priorityLatest;
  const createdResolvedWindow = getRollingWindow(context.createdResolved, 30);
  const created = sumFields(createdResolvedWindow, "created");
  const resolved = sumFields(createdResolvedWindow, "resolved");
  const total = context.openBugCount;
  const p0 = Number(priority?.p0) || 0;
  const p1 = Number(priority?.p1) || 0;
  const blocker = Number(priority?.blocker) || 0;
  const highPriority = p1 + blocker;
  const createdResolvedRatio = created > 0 ? resolved / created : null;
  const p0p1Share = total > 0 ? ((p0 + highPriority) / total) * 100 : 0;

  const totalPanel = weightedPanel(55, severityOpenBugTotal(context.mode, total), {
    label: "Total Open Bugs",
    valueLabel: formatScoringCount(total),
  });
  const createdResolvedPanel = created >= 20
    ? weightedPanel(25, severityCreatedResolvedRatio(createdResolvedRatio), {
      label: "Created vs Resolved",
      valueLabel: `${formatScoringRatio(createdResolvedRatio)} resolved/created`,
    })
    : unavailablePanel(25, `Only ${formatScoringCount(created, "created bug", "created bugs")} found in the last 30 days; 20 are required.`, {
      label: "Created vs Resolved",
      unavailableType: "insufficient_sample",
    });
  const priorityPanel = priority && total >= 20
    ? weightedPanel(20, severityP0P1Share(context.mode, p0, highPriority, total), {
      label: "Bugs by Priority",
      valueLabel: `${formatScoringPercent(p0p1Share)} ${getCriticalPriorityLabel(context)} share`,
    })
    : unavailablePanel(20, priority
      ? `Only ${formatScoringCount(total, "open bug", "open bugs")} available; 20 are required for the priority share.`
      : "Priority data is unavailable.", {
      label: "Bugs by Priority",
      unavailableType: priority ? "insufficient_sample" : "data_unavailable",
    });

  return buildWeightedHealthScore("total_open_bugs", [
    totalPanel,
    createdResolvedPanel,
    priorityPanel,
  ], {
    redSafeguard: totalPanel.severity === 3 && createdResolvedPanel.available && createdResolvedPanel.severity >= 2,
  });
}

async function scoreCriticalAgingCard(context) {
  const limits = context.mode === "LIVE"
    ? { baseline: 30, orange: 90, red: 730 }
    : { baseline: 60, orange: 120, red: 365 };
  const readerIssues = Array.isArray(context.readerIssues) ? context.readerIssues : null;
  const criticalOlderThan = (days) => readerIssues
    ? readerIssues.filter((issue) => (
      issue?.priority?.criticality === "CRITICAL"
      && getReaderIssueAgeDays(issue, context.today) > days
    )).length
    : null;
  const [aboveBaseline, aboveOrange, aboveRed] = readerIssues
    ? [criticalOlderThan(limits.baseline), criticalOlderThan(limits.orange), criticalOlderThan(limits.red)]
    : await Promise.all([
      queryOpenPriorityAgedCount(context, limits.baseline),
      queryOpenPriorityAgedCount(context, limits.orange),
      queryOpenPriorityAgedCount(context, limits.red),
    ]);
  const oldestSeverity = aboveRed > 0 ? 3 : aboveOrange > 0 ? 2 : aboveBaseline > 0 ? 1 : 0;
  const countSeverity = severityCriticalCount(context.mode, aboveBaseline);

  return buildWeightedHealthScore("critical_aging", [
    weightedPanel(55, oldestSeverity, {
      label: "Critical Bugs by Age Distribution",
      valueLabel: aboveBaseline
        ? `${formatScoringCount(aboveBaseline)} ${getCriticalPriorityLabel(context)} older than ${limits.baseline} days`
        : `no ${getCriticalPriorityLabel(context)} older than ${limits.baseline} days`,
    }),
    weightedPanel(45, countSeverity, {
      label: "Critical Open Bugs by Priority and Age",
      valueLabel: formatScoringCount(aboveBaseline, "aged critical bug", "aged critical bugs"),
    }),
  ], {
    redSafeguard: aboveRed > 0,
  });
}

async function scoreOverallAgingCard(context) {
  const total = context.openBugCount;
  if (total <= 0) {
    return healthCardUnavailable("Data not available");
  }

  const agedDays = context.mode === "LIVE" ? 45 : 60;
  const criticalTargetDays = context.mode === "LIVE" ? 3 : 7;
  const readerIssues = Array.isArray(context.readerIssues) ? context.readerIssues : null;
  const [agedOpen, agedCritical] = readerIssues
    ? [
      readerIssues.filter((issue) => getReaderIssueAgeDays(issue, context.today) > agedDays).length,
      readerIssues.filter((issue) => (
        issue?.priority?.criticality === "CRITICAL"
        && getReaderIssueAgeDays(issue, context.today) > criticalTargetDays
      )).length,
    ]
    : await Promise.all([
      queryOpenAgedCount(context, agedDays),
      queryOpenPriorityAgedCount(context, criticalTargetDays),
    ]);
  const agedOpenShare = (agedOpen / total) * 100;
  const agedCriticalShare = (agedCritical / total) * 100;

  const agedThresholds = context.mode === "LIVE" ? [70, 85, 95] : [60, 75, 90];
  const agedPanel = weightedPanel(70, severityStandardShare(agedOpenShare, agedThresholds), {
    label: "Bugs by Age Distribution",
    valueLabel: `${formatScoringPercent(agedOpenShare)} older than ${agedDays} days`,
  });
  const priorityPanel = weightedPanel(30, severityAgedCriticalShare(context.mode, agedCriticalShare), {
    label: "Open Bugs by Priority and Age",
    valueLabel: `${formatScoringPercent(agedCriticalShare)} aged ${getCriticalPriorityLabel(context)} exposure`,
  });

  return buildWeightedHealthScore("overall_aging", [
    agedPanel,
    priorityPanel,
  ], {
    redSafeguard: priorityPanel.severity === 3,
  });
}

function scoreResolutionSpeedCard(context) {
  const snapshot = context.resolutionSpeedLatest;
  if (!snapshot) {
    return healthCardUnavailable("Data not available");
  }

  const overallPanel = isFiniteMetricValue(snapshot.overall)
    ? weightedPanel(30, severityResolutionSpeedOverall(context.mode, Number(snapshot.overall)), {
      label: "Overall Cycle Time",
      valueLabel: formatScoringDays(Number(snapshot.overall)),
    })
    : unavailablePanel(30, "Data not available", {
      label: "Overall Cycle Time",
    });
  const prioritySeverity = severityResolutionSpeedPriority(context.mode, snapshot, context.projectKey);
  const p0p1Average = averageFinite(getCriticalPriorityKeys(context.projectKey).map((key) => snapshot[key]));
  const p2 = isFiniteMetricValue(snapshot.p2) ? Number(snapshot.p2) : null;
  const priorityPanel = Number.isFinite(prioritySeverity)
    ? weightedPanel(70, prioritySeverity, {
      label: "Cycle Time by Priority",
      valueLabel: `${getCriticalPriorityLabel(context)} ${formatScoringDays(p0p1Average)}, ${getMediumPriorityLabel(context)} ${formatScoringDays(p2)}`,
    })
    : unavailablePanel(70, "Data not available", {
      label: "Cycle Time by Priority",
    });

  return buildWeightedHealthScore("resolution_speed", [
    overallPanel,
    priorityPanel,
  ], {
    redSafeguard: priorityPanel.available && priorityPanel.severity === 3,
  });
}

function scoreFixQualityCard(context) {
  const window = getRollingWindow(context.fixQuality, 30);
  const reopened = sumFields(window, "reopenedCount");
  const closed = sumFields(window, "closedCount");
  const analysed = sumFields(window, "reopenedIssuesAnalysedCount");
  const totalReopenHours = window.reduce((sum, snapshot) => {
    const count = Number(snapshot.reopenedIssuesAnalysedCount) || 0;
    const hours = Number(snapshot.averageTimeToReopenHours);
    return Number.isFinite(hours) ? sum + hours * count : sum;
  }, 0);

  const ratePanel = closed >= 20
    ? weightedPanel(75, severityFixQualityReopenedRate((reopened / closed) * 100), {
      label: "Daily Re-opened Defects Rate",
      valueLabel: `${formatScoringPercent((reopened / closed) * 100)} reopened rate`,
    })
    : unavailablePanel(75, `Only ${formatScoringCount(closed, "closure", "closures")} found in the last 30 days; 20 are required.`, {
      label: "Daily Re-opened Defects Rate",
      unavailableType: "insufficient_sample",
    });
  const timePanel = analysed > 0
    ? weightedPanel(25, severityFixQualityTimeToReopen(totalReopenHours / analysed / 24), {
      label: "Time to Re-open",
      valueLabel: formatScoringDays(totalReopenHours / analysed / 24),
    })
    : unavailablePanel(25, "No qualifying reopened issues are available to calculate time to re-open.", {
      label: "Time to Re-open",
      unavailableType: "insufficient_sample",
    });

  return buildWeightedHealthScore("fix_quality", [
    ratePanel,
    timePanel,
  ], {
    redSafeguard: ratePanel.available && ratePanel.severity === 3,
  });
}

function scoreResolutionOutcomeCard(context) {
  const windowDelta = getResolutionOutcomeRollingDelta(context.resolutionOutcome, 30);
  if (!windowDelta || windowDelta.total < 20) {
    const total = Number(windowDelta?.total) || 0;
    return insufficientSampleHealthCard(`Only ${formatScoringCount(total, "resolved bug", "resolved bugs")} found in the last 30 days; 20 are required.`);
  }

  const doneRatio = (windowDelta.done / windowDelta.total) * 100;
  const nonPositive = windowDelta.wontFix + windowDelta.byDesign + windowDelta.other;
  const nonPositiveShare = (nonPositive / windowDelta.total) * 100;
  const donePanel = weightedPanel(70, severityDoneRatio(doneRatio), {
    label: "Resolution Health Ratio",
    valueLabel: `${formatScoringPercent(doneRatio)} Done ratio`,
  });
  const nonPositivePanel = weightedPanel(30, severityNonPositiveOutcomeShare(nonPositiveShare), {
    label: "Resolution Breakdown",
    valueLabel: `${formatScoringPercent(nonPositiveShare)} non-positive outcomes`,
  });

  return buildWeightedHealthScore("resolution_outcome", [
    donePanel,
    nonPositivePanel,
  ], {
    redSafeguard: donePanel.severity === 3 || nonPositivePanel.severity === 3,
  });
}

function scoreBugRiskCard(context) {
  const priority = context.priorityLatest;
  const total = getPriorityTotal(priority, context.projectKey);
  if (!priority || total < 20) {
    return priority
      ? insufficientSampleHealthCard(`Only ${formatScoringCount(total, "open bug", "open bugs")} available; 20 are required.`)
      : healthCardUnavailable("Data not available");
  }

  const p0 = Number(priority.p0) || 0;
  const p1 = Number(priority.p1) || 0;
  const blocker = Number(priority.blocker) || 0;
  const readerCriticality = Array.isArray(context.readerIssues);
  const criticalCount = readerCriticality ? Number(priority.critical) || 0 : p0 + blocker + p1;
  const highPriorityShare = (criticalCount / total) * 100;
  const p0Panel = weightedPanel(40, severityBugRiskP0Count(p0), {
    label: "Critical vs Non-Critical",
    valueLabel: formatScoringCount(
      p0,
      `${getHighestPriorityLabel(context)} bug`,
      `${getHighestPriorityLabel(context)} bugs`,
    ),
  });
  const ratePanel = weightedPanel(60, severityBugRiskP0P1Share(highPriorityShare), {
    label: "High-Priority Bug Rate",
    valueLabel: `${formatScoringPercent(highPriorityShare)} ${readerCriticality ? "critical" : getCriticalPriorityLabel(context)} share`,
  });

  return buildWeightedHealthScore("bug_risk", [
    ratePanel,
    p0Panel,
  ], {
    redSafeguard: p0Panel.severity === 3 || ratePanel.severity === 3,
  });
}

function buildReaderPrioritySnapshot(issues) {
  const snapshot = {
    date: getDateKey(),
    p0: 0,
    p1: 0,
    p2: 0,
    p3: 0,
    none: 0,
    critical: 0,
    nonCritical: 0,
    unknownCriticality: 0,
  };

  for (const issue of issues || []) {
    const criticality = issue?.priority?.criticality;
    const originalPriority = String(issue?.priority?.original || "").trim().toLowerCase();
    if (criticality === "CRITICAL") {
      snapshot.critical += 1;
      // Reader decides whether a priority is critical. Project Q only retains
      // the existing P0 severity sub-threshold when the Reader source value is
      // explicitly P0; every other Reader-critical item is counted as P1.
      snapshot[originalPriority === "p0" ? "p0" : "p1"] += 1;
    } else if (criticality === "NON_CRITICAL") {
      snapshot.nonCritical += 1;
      snapshot[originalPriority === "p2" || originalPriority === "p3" ? originalPriority : "none"] += 1;
    } else {
      snapshot.unknownCriticality += 1;
      snapshot.none += 1;
    }
  }

  return snapshot;
}

function getReaderPriorityKey(issue) {
  const criticality = issue?.priority?.criticality;
  const originalPriority = String(issue?.priority?.original || "").trim().toLowerCase();
  if (criticality === "CRITICAL") return originalPriority === "p0" ? "p0" : "p1";
  if (criticality === "NON_CRITICAL") return originalPriority === "p2" || originalPriority === "p3" ? originalPriority : "none";
  return "none";
}

function getReaderIssueAgeDays(issue, dateKey = getDateKey()) {
  const createdAt = Date.parse(issue?.timestamps?.createdAt || "");
  const asOf = Date.parse(`${normalizeDateKey(dateKey)}T23:59:59.999Z`);
  return Number.isFinite(createdAt) && Number.isFinite(asOf)
    ? Math.max(0, Math.floor((asOf - createdAt) / dayMs))
    : 0;
}

function buildReaderComponentHotspotSnapshot(dateKey, issues) {
  const snapshotMs = parseDateKey(dateKey).getTime() + dayMs - 1;
  const byComponent = new Map();
  for (const issue of issues || []) {
    // Project Reader translates its game-private source (Jira Components for
    // SPACE) into a generic Game Area. Project Q intentionally never reads
    // Components here, so another game can use the same consumer contract.
    const gameArea = issue?.gameArea;
    const name = gameArea?.state === "ASSIGNED" && gameArea.name
      ? gameArea.name
      : "Unassigned";
    if (!byComponent.has(name)) {
      byComponent.set(name, { name, total: 0, none: 0, p0: 0, p1: 0, p2: 0, p3: 0, oldestAgeDays: 0 });
    }
    const record = byComponent.get(name);
    const priorityKey = getReaderPriorityKey(issue);
    record.total += 1;
    record[priorityKey] += 1;
    const createdMs = Date.parse(issue?.timestamps?.createdAt || "");
    if (Number.isFinite(createdMs)) record.oldestAgeDays = Math.max(record.oldestAgeDays, Math.max(0, Math.floor((snapshotMs - createdMs) / dayMs)));
  }
  return normalizeComponentHotspotSnapshot({
    date: dateKey,
    sourceVersion: "project-reader-game-area.v3",
    components: [...byComponent.values()],
  }, spaceProjectKey);
}

function buildReaderPlayerFacingSnapshot(issues) {
  return {
    date: getDateKey(),
    issues: (issues || []).map((issue) => ({
      key: issue?.source?.issueKey || null,
      createdDate: normalizeStoredDateKey(String(issue?.timestamps?.createdAt || "").slice(0, 10)),
      priority: getReaderPriorityKey(issue),
      playerFacing: issue?.classifications?.playerFacing?.normalized === "PLAYER_FACING",
    })),
  };
}

function buildReaderCycleTimeFactSnapshot(point, fallbackDateKey = getDateKey()) {
  // Reader owns final-resolution timestamps and supplies factual totals.
  // Project Q only derives display averages from those authoritative facts.
  return adaptReaderCycleTimePoint(point, { fallbackDate: fallbackDateKey });
}

function buildReaderResolutionOutcomeSnapshots(issues, requestedDates = null) {
  const today = getDateKey();
  const start = getDateKey(new Date(parseDateKey(today).getTime() - 30 * dayMs));
  const dates = Array.isArray(requestedDates) && requestedDates.length
    ? [...new Set(requestedDates.map(normalizeDateKey))].sort()
    : getDateKeysBetween(start, today);
  const buckets = { DONE: "done", WONT_FIX: "wontFix", BY_DESIGN: "byDesign", DUPLICATE: "duplicate", OTHER: "other" };
  return dates.map((date) => {
    const snapshot = { date, done: 0, wontFix: 0, byDesign: 0, duplicate: 0, other: 0 };
    for (const issue of issues || []) {
      const resolvedDate = normalizeStoredDateKey(String(issue?.timestamps?.resolvedAt || "").slice(0, 10));
      const bucket = buckets[issue?.resolutionOutcome?.normalized];
      if (resolvedDate && resolvedDate <= date && bucket) snapshot[bucket] += 1;
    }
    return normalizeResolutionOutcomeSnapshot(snapshot);
  });
}

function buildReaderFixQualityFactSnapshots(points) {
  return adaptReaderFixQualityPoints(points).map((point) => ({
    ...point,
    date: normalizeDateKey(point.date),
  }));
}

function scoreLeakageRiskCard(context) {
  const snapshot = context.leakageRiskLatest;
  const denominator = Number(snapshot?.denominatorCount) || 0;
  const issues = Array.isArray(snapshot?.issues) ? snapshot.issues : [];
  if (!snapshot) {
    return healthCardUnavailable("Data not available");
  }
  if (snapshot.unavailableMessage) {
    return healthCardUnavailable(snapshot.unavailableMessage);
  }
  if (denominator < minimumLeakageSampleSize) {
    return insufficientSampleHealthCard(`Only ${formatScoringCount(denominator, "release defect", "release defects")} available; ${minimumLeakageSampleSize} are required.`);
  }

  const p0Count = issues.filter((issue) => issue.priority === "p0").length;
  const anchorDate = snapshot.anchorDate || snapshot.releaseDate;
  const lateLeakCount = issues.filter((issue) => (
    differenceInDays(issue.createdDate, anchorDate) > 7
  )).length;
  const leakageRate = (issues.length / denominator) * 100;
  const lateLeakShare = issues.length ? (lateLeakCount / issues.length) * 100 : 0;
  const ratePanel = weightedPanel(55, severityLeakageRate(leakageRate), {
    label: "Leakage Rate",
    valueLabel: `${formatScoringPercent(leakageRate)} leakage rate`,
  });
  const latePanel = weightedPanel(25, severityLeakageLateShare(lateLeakShare), {
    label: "Leakage Distribution Trend",
    valueLabel: `${formatScoringPercent(lateLeakShare)} found after 7 days`,
  });
  const p0Panel = weightedPanel(20, severityLeakageP0Count(p0Count), {
    label: "Leakage Distribution Snapshot",
    valueLabel: formatScoringCount(p0Count, "leaked P0", "leaked P0s"),
  });

  return {
    ...buildWeightedHealthScore("leakage_risk", [
      ratePanel,
      latePanel,
      p0Panel,
    ], {
      redSafeguard: ratePanel.severity === 3 || p0Panel.severity === 3 || latePanel.severity === 3,
    }),
    releaseName: snapshot.releaseName || null,
    sampleFallbackFrom: snapshot.sampleFallbackFrom || null,
  };
}

function scoreHotspotConcentrationCard(context) {
  const snapshot = context.componentHotspotLatest;
  const components = Array.isArray(snapshot?.components) ? snapshot.components : [];
  if (!snapshot || !components.length || snapshot.total <= 0) {
    return healthCardUnavailable("Data not available");
  }

  const byCount = [...components].sort((left, right) => right.total - left.total || left.name.localeCompare(right.name));
  const top3Count = byCount.slice(0, 3).reduce((sum, component) => sum + component.total, 0);
  const totalRiskScore = Number(snapshot.totalRiskScore) || 0;
  const topRisk = components[0];
  const dimension = isDiceProject(context.projectKey) ? "Feature" : "Component";
  const dimensionPlural = `${dimension}s`;
  const highestPriorityLabel = isDiceProject(context.projectKey) ? "Blocker" : "P0";
  const topRiskShare = totalRiskScore > 0 ? ((Number(topRisk?.riskScore) || 0) / totalRiskScore) * 100 : null;
  const top3Share = (top3Count / snapshot.total) * 100;
  const concentrationPanel = weightedPanel(55, severityHotspotConcentration(top3Share), {
    label: `Defect Concentration by ${dimension}`,
    valueLabel: `${formatScoringPercent(top3Share)} in top 3 ${dimensionPlural.toLowerCase()}`,
  });
  const riskSharePanel = Number.isFinite(topRiskShare)
    ? weightedPanel(30, severityHotspotConcentration(topRiskShare), {
      label: `Risk Score by ${dimension}`,
      valueLabel: `${formatScoringPercent(topRiskShare)} in top-risk ${dimension.toLowerCase()}`,
    })
    : unavailablePanel(30, "Data not available", {
      label: `Risk Score by ${dimension}`,
    });
  const p0Panel = weightedPanel(15, severityHotspotP0s(Number(topRisk?.p0) || 0), {
    label: `Bug Count by ${dimension}`,
    valueLabel: formatScoringCount(
      Number(topRisk?.p0) || 0,
      `${highestPriorityLabel} in top-risk ${dimension.toLowerCase()}`,
      `${highestPriorityLabel} issues in top-risk ${dimension.toLowerCase()}`,
    ),
  });

  return buildWeightedHealthScore("hotspot_concentration", [
    concentrationPanel,
    riskSharePanel,
    p0Panel,
  ], {
    redSafeguard: concentrationPanel.severity === 3 || riskSharePanel.severity === 3 || p0Panel.severity === 3,
  });
}

function scorePlayerFacingCard(context) {
  const snapshot = context.playerFacingLatest;
  const issues = Array.isArray(snapshot?.issues) ? snapshot.issues : [];
  if (!snapshot) {
    return healthCardUnavailable("Data not available");
  }
  if (issues.length < 20) {
    return insufficientSampleHealthCard(`Only ${formatScoringCount(issues.length, "open LIVE bug", "open LIVE bugs")} available; 20 are required.`);
  }

  const playerFacingIssues = issues.filter((issue) => issue.playerFacing);
  const agedCriticalCount = playerFacingIssues.filter((issue) => (
    ["p0", "p1"].includes(issue.priority)
    && differenceInDays(context.today, issue.createdDate) > 3
  )).length;
  const playerFacingShare = (playerFacingIssues.length / issues.length) * 100;
  const agedCriticalShare = playerFacingIssues.length ? (agedCriticalCount / playerFacingIssues.length) * 100 : 0;
  const sharePanel = weightedPanel(65, severityPlayerFacingShare(playerFacingShare), {
    label: "Player-Facing Share",
    valueLabel: `${formatScoringPercent(playerFacingShare)} CS-labelled share`,
  });
  const agedPanel = playerFacingIssues.length >= 20
    ? weightedPanel(35, severityPlayerFacingAgedCriticalShare(agedCriticalShare), {
      label: "Aging & Priority Breakdown",
      valueLabel: `${formatScoringPercent(agedCriticalShare)} aged P0/P1 share`,
    })
    : unavailablePanel(35, `Only ${formatScoringCount(playerFacingIssues.length, "player-facing bug", "player-facing bugs")} available; 20 are required for the aging breakdown.`, {
      label: "Aging & Priority Breakdown",
      unavailableType: "insufficient_sample",
    });

  return buildWeightedHealthScore("player_facing_defect_concentration", [
    sharePanel,
    agedPanel,
  ], {
    redSafeguard: sharePanel.severity === 3 || agedPanel.severity === 3,
  });
}

async function queryOpenAgedCount(context, olderThanDays) {
  if (Array.isArray(context.readerIssues)) {
    const cutoffDate = getDateKey(new Date(parseDateKey(context.today).getTime() - Number(olderThanDays) * dayMs));
    return context.readerIssues.filter((issue) => {
      const createdDate = normalizeStoredDateKey(String(issue?.timestamps?.createdAt || "").slice(0, 10));
      return createdDate && createdDate <= cutoffDate;
    }).length;
  }

  if (isDiceProject(context.projectKey) || isWofProject(context.projectKey)) {
    const cutoffDate = getDateKey(new Date(parseDateKey(context.today).getTime() - Number(olderThanDays) * dayMs));
    return (context.openIssues || []).filter((issue) => (
      normalizeStoredDateKey(String(issue?.fields?.created || "").slice(0, 10)) <= cutoffDate
    )).length;
  }

  return queryJiraCount(buildHistoricalOpenBugsAgedJql(context.projectKey, context.today, context.mode, olderThanDays));
}

async function queryOpenPriorityAgedCount(context, olderThanDays) {
  if (Array.isArray(context.readerIssues)) {
    const cutoffDate = getDateKey(new Date(parseDateKey(context.today).getTime() - Number(olderThanDays) * dayMs));
    return context.readerIssues.filter((issue) => {
      const createdDate = normalizeStoredDateKey(String(issue?.timestamps?.createdAt || "").slice(0, 10));
      return issue?.priority?.criticality === "CRITICAL" && createdDate && createdDate <= cutoffDate;
    }).length;
  }

  if (isDiceProject(context.projectKey) || isWofProject(context.projectKey)) {
    const cutoffDate = getDateKey(new Date(parseDateKey(context.today).getTime() - Number(olderThanDays) * dayMs));
    return (context.openIssues || []).filter((issue) => {
      const priorityKey = normalizePriorityKey(issue?.fields?.priority?.name, context.projectKey);
      const createdDate = normalizeStoredDateKey(String(issue?.fields?.created || "").slice(0, 10));
      return getCriticalPriorityKeys(context.projectKey).includes(priorityKey) && createdDate && createdDate <= cutoffDate;
    }).length;
  }

  return queryJiraCount(buildHistoricalOpenBugsAgedJql(
    context.projectKey,
    context.today,
    context.mode,
    olderThanDays,
    getCriticalPriorityJiraNames(context.projectKey),
  ));
}

function buildHistoricalOpenBugsAgedJql(projectKey, dateKey, mode, olderThanDays, priorityNames = []) {
  const cutoffDate = getDateKey(new Date(parseDateKey(dateKey).getTime() - Number(olderThanDays) * dayMs));
  const clauses = [
    buildHistoricalOpenBugsModeJql(projectKey, dateKey, mode),
    `created <= "${cutoffDate} 23:59"`,
  ];

  if (priorityNames.length) {
    clauses.push(`priority IN (${priorityNames.map((priority) => `"${escapeJqlString(priority)}"`).join(", ")})`);
  }

  return clauses.join("\nAND ");
}

async function getLatestLeakageRiskScoringSnapshot() {
  const store = await readLeakageRiskStore();
  const releases = Object.values(store.releases || {})
    .map(normalizeLeakageReleaseStore)
    .filter((release) => (
      release
      && release.projectKey === spaceProjectKey
      && release.snapshotVersion === spaceLeakageRiskSnapshotVersion
      && normalizeStoredDateKey(release.releaseDate)
      && Array.isArray(release.snapshots)
      && release.snapshots.length
    ))
    .sort((left, right) => (
      right.releaseDate.localeCompare(left.releaseDate)
      || right.releaseName.localeCompare(left.releaseName, undefined, { numeric: true })
    ));
  const release = releases[0];
  const snapshot = release?.snapshots?.at(-1);
  return snapshot ? {
    ...snapshot,
    releaseDate: release.releaseDate,
    releaseName: release.releaseName,
    denominatorCount: Number(snapshot.denominatorCount ?? release.denominatorCount) || 0,
  } : null;
}

async function getStumbleGuysReaderLeakageRiskScoringSnapshot() {
  const cachedSnapshot = await getLatestStumbleGuysReaderLeakageRiskScoringSnapshot();
  if (cachedSnapshot) {
    return cachedSnapshot;
  }

  const releaseOptions = await getStumbleGuysReaderLeakageReleaseOptions();
  const selectedRelease = selectLeakageRelease(releaseOptions, "", "LIVE");
  if (!selectedRelease) {
    return null;
  }

  try {
    const snapshot = await getLeakageRiskSnapshot(selectedRelease, getDateKey());
    return snapshot?.date ? {
      ...snapshot,
      releaseName: selectedRelease.name,
      releaseDate: selectedRelease.releaseDate,
      anchorDate: selectedRelease.anchorDate,
    } : null;
  } catch (error) {
    // A release cohort can be unavailable (for example, when Reader has no
    // approved lockdown date). That makes this one card unavailable; it must
    // not prevent the rest of the Reader-backed health page from rendering.
    const message = error?.code === "PROJECT_READER_LEAKAGE_UNKNOWN"
      ? `Project Reader needs complete leakage evidence for ${error.issueCount} selected-release issue${error.issueCount === 1 ? "" : "s"}. Leakage Risk is not calculated until that evidence is available.`
      : `Leakage Risk is unavailable: ${error?.message || "Project Reader could not establish the required release evidence."}`;
    return {
      unavailableMessage: message,
      issueKeys: error?.issueKeys || [],
      reasonSummary: error?.reasonSummary || [],
      releaseName: selectedRelease.name,
      releaseDate: selectedRelease.releaseDate,
      anchorDate: selectedRelease.anchorDate,
    };
  }
}

async function getLatestStumbleGuysReaderLeakageRiskScoringSnapshot() {
  const store = await readLeakageRiskStore();
  const release = Object.values(store.releases || {})
    .map(normalizeLeakageReleaseStore)
    .filter((candidate) => (
      candidate
      && candidate.projectKey === spaceProjectKey
      && candidate.snapshotVersion === spaceReaderLeakageRiskSnapshotVersion
      && Array.isArray(candidate.snapshots)
      && candidate.snapshots.length
    ))
    .sort((left, right) => (
      String(right.updatedAt || right.snapshots.at(-1)?.date || "").localeCompare(String(left.updatedAt || left.snapshots.at(-1)?.date || ""))
      || String(right.releaseDate || "").localeCompare(String(left.releaseDate || ""))
    ))
    .at(0);
  const snapshot = release?.snapshots?.at(-1);
  return snapshot ? {
    ...snapshot,
    releaseName: release.releaseName,
    releaseDate: release.releaseDate,
    anchorDate: release.anchorDate || release.releaseDate,
    denominatorCount: Number(snapshot.denominatorCount ?? release.denominatorCount) || 0,
  } : null;
}

async function getDiceLeakageRiskScoringSnapshot(mode) {
  const normalizedMode = normalizeMode(mode);
  const releaseOptions = await getDiceLeakageReleaseOptions(normalizedMode, false);
  const selectedRelease = await selectDiceLeakageReleaseWithSufficientSample(releaseOptions, normalizedMode);
  if (!selectedRelease) {
    return null;
  }

  const snapshot = await getLeakageRiskSnapshot(selectedRelease, getDateKey());
  return snapshot?.available ? {
    ...snapshot,
    releaseName: selectedRelease.name,
    releaseDate: selectedRelease.releaseDate,
    lockdownDate: selectedRelease.lockdownDate,
    anchorDate: getLeakageAnchorDate(selectedRelease),
    denominatorCount: Number(snapshot.denominatorCount) || 0,
    sampleFallbackFrom: selectedRelease.sampleFallbackFrom || null,
  } : null;
}

async function getScrabbleLeakageRiskScoringSnapshot(projectKey, mode) {
  const normalizedMode = normalizeMode(mode);
  const releaseOptions = await getScrabbleLeakageReleaseOptions(projectKey, normalizedMode, false);
  const selectedRelease = await selectDiceLeakageReleaseWithSufficientSample(releaseOptions, normalizedMode);
  if (!selectedRelease) {
    return null;
  }

  const snapshot = await getLeakageRiskSnapshot(selectedRelease, getDateKey());
  return snapshot?.available ? {
    ...snapshot,
    releaseName: selectedRelease.name,
    releaseDate: selectedRelease.releaseDate,
    lockdownDate: selectedRelease.lockdownDate,
    anchorDate: getLeakageAnchorDate(selectedRelease),
    denominatorCount: Number(snapshot.denominatorCount) || 0,
    sampleFallbackFrom: selectedRelease.sampleFallbackFrom || null,
  } : null;
}

async function getWofLeakageRiskScoringSnapshot(mode) {
  if (normalizeMode(mode) !== "LIVE") {
    return null;
  }
  const releaseOptions = await getWofLeakageReleaseOptions(false);
  const selectedRelease = await selectWofLeakageReleaseWithSufficientSample(releaseOptions);
  if (!selectedRelease) {
    return null;
  }

  const snapshot = await getLeakageRiskSnapshot(selectedRelease, getDateKey());
  return snapshot?.available ? {
    ...snapshot,
    releaseName: selectedRelease.name,
    releaseDate: selectedRelease.releaseDate,
    anchorDate: selectedRelease.releaseDate,
    denominatorCount: Number(snapshot.denominatorCount) || 0,
    sampleFallbackFrom: selectedRelease.sampleFallbackFrom || null,
  } : null;
}

async function getLatestPlayerFacingScoringSnapshot(projectKey) {
  const store = await readPlayerFacingStore();
  return getProjectPlayerFacingSnapshots(store, getPlayerFacingSnapshotKey(projectKey)).at(-1) || null;
}

function buildWeightedHealthScore(kpiId, panels, { redSafeguard = false } = {}) {
  const normalizedPanels = (panels || []).filter((panel) => panel && Number(panel.weight) > 0);
  const totalWeight = normalizedPanels.reduce((sum, panel) => sum + panel.weight, 0);
  const availablePanels = normalizedPanels.filter((panel) => panel.available);
  const availableWeight = availablePanels.reduce((sum, panel) => sum + panel.weight, 0);

  if (!totalWeight || availableWeight / totalWeight < 0.6) {
    const insufficientPanels = normalizedPanels.filter((panel) => (
      !panel.available && panel.unavailableType === "insufficient_sample"
    ));
    if (insufficientPanels.length) {
      return insufficientSampleHealthCard(
        [...new Set(insufficientPanels.map((panel) => panel.reason).filter(Boolean))].join(" "),
        { kpiId, availableWeight, totalWeight },
      );
    }
    return healthCardUnavailable("Data not available", {
      kpiId,
      availableWeight,
      totalWeight,
    });
  }

  const weightedScore = availablePanels.reduce((sum, panel) => sum + panel.severity * panel.weight, 0) / availableWeight;
  const hasRedPanel = availablePanels.some((panel) => panel.severity === 3);
  const hasOrangeOrRedPanel = availablePanels.some((panel) => panel.severity >= 2);
  let rating = "Green";

  if (redSafeguard || weightedScore >= 2) {
    rating = "Red";
  } else if (weightedScore >= 1.25 || hasRedPanel) {
    rating = "Orange";
  } else if (weightedScore >= 0.5 || hasOrangeOrRedPanel) {
    rating = "Yellow";
  }

  return {
    kpiId,
    available: true,
    rating,
    score: roundNumber(weightedScore, 2),
    availableWeight,
    totalWeight,
    panels: normalizedPanels,
  };
}

function weightedPanel(weight, severity, meta = {}) {
  const number = Number(severity);
  return {
    ...meta,
    weight,
    severity: Number.isFinite(number) ? Math.max(0, Math.min(3, Math.round(number))) : null,
    available: Number.isFinite(number),
  };
}

function unavailablePanel(weight, reason = "Data not available", meta = {}) {
  return {
    ...meta,
    weight,
    severity: null,
    available: false,
    reason,
    unavailableType: meta.unavailableType || (reason === "Data not available" ? "data_unavailable" : null),
  };
}

function healthCardUnavailable(message = "Data not available", extra = {}) {
  const unavailableType = extra.unavailableType
    || (message === "Insufficient sample" ? "insufficient_sample" : "data_unavailable");
  return {
    ...extra,
    available: false,
    rating: null,
    message,
    unavailableType,
    unavailableDetail: extra.unavailableDetail
      || (unavailableType === "data_unavailable" ? structuredDataRequiredMessage : message),
  };
}

function insufficientSampleHealthCard(detail, extra = {}) {
  return healthCardUnavailable("Insufficient sample", {
    ...extra,
    unavailableType: "insufficient_sample",
    unavailableDetail: detail || "The available sample does not meet the minimum required for a reliable rating.",
  });
}

function latestSnapshot(snapshots) {
  return Array.isArray(snapshots) ? snapshots.at(-1) || null : null;
}

function latestUsefulSnapshot(snapshots, predicate) {
  return Array.isArray(snapshots)
    ? [...snapshots].reverse().find((snapshot) => predicate(snapshot)) || null
    : null;
}

function getRollingWindow(snapshots, days) {
  if (!Array.isArray(snapshots) || !snapshots.length) {
    return [];
  }

  const startDate = getDateKey(new Date(parseDateKey(getDateKey()).getTime() - (Math.max(1, days) - 1) * dayMs));
  return snapshots.filter((snapshot) => snapshot.date >= startDate && snapshot.date <= getDateKey());
}

function sumFields(snapshots, field) {
  return (snapshots || []).reduce((sum, snapshot) => sum + (Number(snapshot?.[field]) || 0), 0);
}

function getPriorityTotal(snapshot, projectKey = "") {
  return getPriorityBucketsForProject(projectKey).reduce(
    (sum, bucket) => sum + (Number(snapshot?.[bucket.key]) || 0),
    0,
  );
}

function getResolutionOutcomeRollingDelta(snapshots, days) {
  if (!Array.isArray(snapshots) || snapshots.length < 2) {
    return null;
  }

  const latest = snapshots.at(-1);
  const startDate = getDateKey(new Date(parseDateKey(getDateKey()).getTime() - Math.max(1, days) * dayMs));
  const baseline = [...snapshots].reverse().find((snapshot) => snapshot.date <= startDate) || snapshots[0];
  const delta = {
    ...Object.fromEntries(resolutionOutcomeBuckets.map((bucket) => [
      bucket.key,
      Math.max(0, (Number(latest[bucket.key]) || 0) - (Number(baseline[bucket.key]) || 0)),
    ])),
  };
  delta.total = resolutionOutcomeBuckets.reduce((sum, bucket) => sum + delta[bucket.key], 0);
  return delta;
}

function severityOpenBugTotal(mode, count) {
  const value = Number(count);
  if (normalizeMode(mode) === "LIVE") {
    return value < 500 ? 0 : value < 650 ? 1 : value <= 800 ? 2 : 3;
  }
  return value < 300 ? 0 : value < 400 ? 1 : value <= 500 ? 2 : 3;
}

function severityCreatedResolvedRatio(ratio) {
  return ratio >= 1.05 ? 0 : ratio >= 0.9 ? 1 : ratio >= 0.75 ? 2 : 3;
}

function severityP0P1Share(mode, p0, p1, total) {
  const share = total > 0 ? ((p0 + p1) / total) * 100 : 0;
  if (normalizeMode(mode) === "LIVE") {
    return p0 >= 3 || share > 30 ? 3 : p0 >= 2 || share >= 21 ? 2 : p0 >= 1 || share >= 11 ? 1 : 0;
  }
  return p0 >= 3 || share >= 15 ? 3 : p0 >= 2 || share >= 10 ? 2 : p0 >= 1 || share >= 5 ? 1 : 0;
}

function severityCriticalCount(mode, count) {
  const value = Number(count) || 0;
  if (normalizeMode(mode) === "LIVE") {
    return value <= 15 ? 0 : value <= 40 ? 1 : value <= 70 ? 2 : 3;
  }
  return value <= 5 ? 0 : value <= 15 ? 1 : value <= 30 ? 2 : 3;
}

function severityStandardShare(percent, [greenMax, yellowMax, orangeMax]) {
  const value = Number(percent) || 0;
  return value < greenMax ? 0 : value < yellowMax ? 1 : value < orangeMax ? 2 : 3;
}

function severityAgedCriticalShare(mode, percent) {
  const value = Number(percent) || 0;
  if (normalizeMode(mode) === "LIVE") {
    return value < 5 ? 0 : value < 10 ? 1 : value < 20 ? 2 : 3;
  }
  return value < 10 ? 0 : value < 20 ? 1 : value < 30 ? 2 : 3;
}

function severityResolutionSpeedOverall(mode, days) {
  const value = Number(days);
  if (normalizeMode(mode) === "LIVE") {
    return value <= 15 ? 0 : value <= 30 ? 1 : value <= 60 ? 2 : 3;
  }
  return value <= 15 ? 0 : value <= 30 ? 1 : value <= 90 ? 2 : 3;
}

function severityResolutionSpeedPriority(mode, snapshot, projectKey = "") {
  const p0p1Values = getCriticalPriorityKeys(projectKey)
    .map((key) => snapshot?.[key])
    .filter(isFiniteMetricValue)
    .map(Number);
  const p0p1Average = p0p1Values.length
    ? p0p1Values.reduce((sum, value) => sum + value, 0) / p0p1Values.length
    : null;
  const p2 = isFiniteMetricValue(snapshot?.p2) ? Number(snapshot.p2) : null;
  const severities = [];

  if (Number.isFinite(p0p1Average)) {
    severities.push(severityResolutionSpeedP0P1(mode, p0p1Average));
  }
  if (Number.isFinite(p2)) {
    severities.push(severityResolutionSpeedP2(mode, p2));
  }

  return severities.length ? Math.max(...severities) : null;
}

function severityResolutionSpeedP0P1(mode, days) {
  const value = Number(days);
  if (normalizeMode(mode) === "LIVE") {
    return value <= 10 ? 0 : value <= 20 ? 1 : value <= 40 ? 2 : 3;
  }
  return value <= 10 ? 0 : value <= 20 ? 1 : value <= 40 ? 2 : 3;
}

function severityResolutionSpeedP2(mode, days) {
  const value = Number(days);
  if (normalizeMode(mode) === "LIVE") {
    return value <= 30 ? 0 : value <= 60 ? 1 : value <= 240 ? 2 : 3;
  }
  return value <= 30 ? 0 : value <= 60 ? 1 : value <= 120 ? 2 : 3;
}

function severityFixQualityReopenedRate(percent) {
  const value = Number(percent) || 0;
  return value < 5 ? 0 : value < 10 ? 1 : value < 15 ? 2 : 3;
}

function severityFixQualityTimeToReopen(days) {
  const value = Number(days);
  return value >= 21 ? 0 : value >= 14 ? 1 : value >= 7 ? 2 : 3;
}

function severityDoneRatio(percent) {
  const value = Number(percent) || 0;
  return value >= 75 ? 0 : value >= 65 ? 1 : value >= 50 ? 2 : 3;
}

function severityNonPositiveOutcomeShare(percent) {
  const value = Number(percent) || 0;
  return value < 15 ? 0 : value < 25 ? 1 : value < 35 ? 2 : 3;
}

function severityBugRiskP0Count(count) {
  const value = Number(count) || 0;
  return value === 0 ? 0 : value === 1 ? 1 : value === 2 ? 2 : 3;
}

function severityBugRiskP0P1Share(percent) {
  const value = Number(percent) || 0;
  return value <= 10 ? 0 : value <= 20 ? 1 : value <= 30 ? 2 : 3;
}

function severityLeakageRate(percent) {
  const value = Number(percent) || 0;
  return value < 3 ? 0 : value < 6 ? 1 : value <= 10 ? 2 : 3;
}

function severityLeakageP0Count(count) {
  const value = Number(count) || 0;
  return value === 0 ? 0 : value === 1 ? 1 : value === 2 ? 2 : 3;
}

function severityLeakageLateShare(percent) {
  const value = Number(percent) || 0;
  return value < 15 ? 0 : value < 30 ? 1 : value < 50 ? 2 : 3;
}

function severityHotspotConcentration(percent) {
  const value = Number(percent) || 0;
  return value < 25 ? 0 : value < 35 ? 1 : value < 50 ? 2 : 3;
}

function severityHotspotP0s(count) {
  const value = Number(count) || 0;
  return value === 0 ? 0 : value === 1 ? 1 : value === 2 ? 2 : 3;
}

function severityPlayerFacingShare(percent) {
  const value = Number(percent) || 0;
  return value < 20 ? 0 : value < 30 ? 1 : value < 40 ? 2 : 3;
}

function severityPlayerFacingAgedCriticalShare(percent) {
  const value = Number(percent) || 0;
  return value <= 0 ? 0 : value < 5 ? 1 : value < 10 ? 2 : 3;
}

function differenceInDays(laterDateKey, earlierDateKey) {
  const later = parseDateKey(normalizeDateKey(laterDateKey));
  const earlier = parseDateKey(normalizeDateKey(earlierDateKey));
  return Math.floor((later.getTime() - earlier.getTime()) / dayMs);
}

async function queryJiraCount(jql) {
  const baseUrl = process.env.JIRA_BASE_URL.replace(/\/+$/, "");
  const response = await fetchWithTimeout(`${baseUrl}/rest/api/3/search/approximate-count`, {
    method: "POST",
    headers: buildJiraHeaders(),
    body: JSON.stringify({ jql }),
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(`Jira returned ${response.status}: ${message.slice(0, 240)}`);
  }

  const payload = await response.json();
  if (typeof payload.count !== "number") {
    throw new Error("Jira count response did not include a numeric count.");
  }

  return payload.count;
}

async function queryJiraIssues(jql, fields, maxResults = 100) {
  const baseUrl = process.env.JIRA_BASE_URL.replace(/\/+$/, "");
  const issues = [];
  let nextPageToken = null;

  do {
    const body = {
      jql,
      fields,
      maxResults,
    };

    if (nextPageToken) {
      body.nextPageToken = nextPageToken;
    }

    const response = await fetchWithTimeout(`${baseUrl}/rest/api/3/search/jql`, {
      method: "POST",
      headers: buildJiraHeaders(),
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const message = await response.text();
      throw new Error(`Jira returned ${response.status}: ${message.slice(0, 240)}`);
    }

    const payload = await response.json();
    const pageIssues = Array.isArray(payload.issues) ? payload.issues : [];
    issues.push(...pageIssues);
    nextPageToken = payload.nextPageToken || null;

    if (!pageIssues.length) {
      break;
    }
  } while (nextPageToken);

  return issues;
}

async function queryJiraSearchPage({ jql, fields, maxResults, nextPageToken }) {
  const baseUrl = process.env.JIRA_BASE_URL.replace(/\/+$/, "");
  const body = { jql, fields, maxResults };
  if (nextPageToken) body.nextPageToken = nextPageToken;

  const response = await fetchWithTimeout(`${baseUrl}/rest/api/3/search/jql`, {
    method: "POST",
    headers: buildJiraHeaders(),
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const message = await response.text();
    const error = new Error(`Jira returned ${response.status}: ${message.slice(0, 240)}`);
    error.status = response.status;
    const retryAfter = Number(response.headers.get("retry-after"));
    if (Number.isFinite(retryAfter) && retryAfter > 0) error.retryAfterMs = retryAfter * 1000;
    throw error;
  }

  const payload = await response.json();
  return {
    issues: Array.isArray(payload.issues) ? payload.issues : [],
    nextPageToken: payload.nextPageToken || null,
    isLast: !payload.nextPageToken,
  };
}

async function queryJiraIssueChangelog(issueKey) {
  const baseUrl = process.env.JIRA_BASE_URL.replace(/\/+$/, "");
  const histories = [];
  let startAt = 0;
  const maxResults = 100;

  while (true) {
    const url = new URL(`${baseUrl}/rest/api/3/issue/${encodeURIComponent(issueKey)}/changelog`);
    url.searchParams.set("startAt", String(startAt));
    url.searchParams.set("maxResults", String(maxResults));
    const response = await fetchWithTimeout(url.toString(), {
      headers: buildJiraHeaders(),
    });

    if (!response.ok) {
      const message = await response.text();
      throw new Error(`Jira changelog returned ${response.status}: ${message.slice(0, 240)}`);
    }

    const payload = await response.json();
    const values = Array.isArray(payload.values) ? payload.values : [];
    histories.push(...values);

    const total = Number(payload.total);
    startAt += values.length || maxResults;
    if (!values.length || !Number.isFinite(total) || startAt >= total) {
      break;
    }
  }

  return histories;
}

// Read-only page transport for Project Reader. Reader owns changelog
// pagination and lifecycle interpretation; Q only forwards Jira pages.
async function queryJiraIssueChangelogPage({ issueKey, pageSize = 100, nextPageToken = null }) {
  const baseUrl = process.env.JIRA_BASE_URL.replace(/\/+$/, "");
  const startAt = Math.max(0, Number.parseInt(nextPageToken || "0", 10) || 0);
  const maxResults = clampInteger(pageSize, 100, 1, 1000);
  const url = new URL(`${baseUrl}/rest/api/3/issue/${encodeURIComponent(issueKey)}/changelog`);
  url.searchParams.set("startAt", String(startAt));
  url.searchParams.set("maxResults", String(maxResults));
  const response = await fetchWithTimeout(url.toString(), { headers: buildJiraHeaders() });
  if (!response.ok) {
    const message = await response.text();
    const error = new Error(`Jira changelog returned ${response.status}: ${message.slice(0, 240)}`);
    error.status = response.status;
    const retryAfter = Number(response.headers.get("retry-after"));
    if (Number.isFinite(retryAfter) && retryAfter > 0) error.retryAfterMs = retryAfter * 1000;
    throw error;
  }
  const payload = await response.json();
  const histories = Array.isArray(payload.values) ? payload.values : [];
  const total = Number(payload.total);
  const nextStartAt = startAt + histories.length;
  const isLast = !histories.length || !Number.isFinite(total) || nextStartAt >= total;
  return {
    histories,
    nextPageToken: isLast ? null : String(nextStartAt),
    isLast,
  };
}

async function getFixQualityReopenDurations(projectKey, issues, dateKey) {
  const durations = [];

  await mapWithConcurrency(issues || [], 3, async (issue) => {
    const issueKey = issue?.key;
    if (!issueKey) {
      return;
    }

    const histories = await queryJiraIssueChangelog(issueKey);
    durations.push(...getFixQualityDurationsFromChangelog(histories, dateKey, projectKey));
  });

  return durations;
}

function getFixQualityDurationsFromChangelog(histories, dateKey, projectKey) {
  const completedStatuses = new Set(getFixQualityCompletedStatuses(projectKey).map(normalizeStatusName));
  const reopenedStatuses = new Set(getFixQualityReopenedStatuses(projectKey).map(normalizeStatusName));
  const dateStart = parseDateKey(dateKey).getTime();
  const dateEnd = dateStart + dayMs - 1;
  let lastCompletedAt = null;
  const durations = [];
  const statusEvents = [];

  for (const history of histories || []) {
    const createdMs = Date.parse(history?.created || "");
    if (!Number.isFinite(createdMs)) {
      continue;
    }

    for (const item of history?.items || []) {
      if (String(item?.field || "").toLowerCase() !== "status") {
        continue;
      }

      statusEvents.push({
        createdMs,
        from: normalizeStatusName(item.fromString),
        to: normalizeStatusName(item.toString),
      });
    }
  }

  statusEvents.sort((left, right) => left.createdMs - right.createdMs);

  for (const event of statusEvents) {
    if (completedStatuses.has(event.to)) {
      lastCompletedAt = event.createdMs;
    }

    if (
      event.createdMs >= dateStart
      && event.createdMs <= dateEnd
      && completedStatuses.has(event.from)
      && reopenedStatuses.has(event.to)
      && Number.isFinite(lastCompletedAt)
      && event.createdMs >= lastCompletedAt
    ) {
      durations.push(roundNumber((event.createdMs - lastCompletedAt) / (60 * 60 * 1000), 2));
    }
  }

  return durations;
}

function normalizeStatusName(value) {
  return String(value || "").trim().toLowerCase();
}

function buildJiraHeaders() {
  const authMode = (process.env.JIRA_AUTH_MODE || "bearer").toLowerCase();
  const headers = {
    "Accept": "application/json",
    "Content-Type": "application/json",
  };

  if (authMode === "basic") {
    if (!process.env.JIRA_EMAIL) {
      throw new Error("Basic Jira auth requires JIRA_EMAIL.");
    }

    headers.Authorization = `Basic ${Buffer.from(`${process.env.JIRA_EMAIL}:${process.env.JIRA_TOKEN}`).toString("base64")}`;
  } else {
    headers.Authorization = `Bearer ${process.env.JIRA_TOKEN}`;
  }

  return headers;
}

function getConfluenceConfig() {
  const configuredBaseUrl = String(process.env.CONFLUENCE_BASE_URL || "").trim();
  const email = String(process.env.CONFLUENCE_EMAIL || process.env.JIRA_EMAIL || "").trim();
  const token = String(process.env.CONFLUENCE_TOKEN || process.env.JIRA_TOKEN || "").trim();

  if (!configuredBaseUrl) {
    throw new Error("Confluence access requires CONFLUENCE_BASE_URL.");
  }

  if (!email || !token) {
    throw new Error("Confluence access requires CONFLUENCE_EMAIL and CONFLUENCE_TOKEN.");
  }

  const siteUrl = configuredBaseUrl.replace(/\/+$/, "");
  const baseUrl = siteUrl.endsWith("/wiki") ? siteUrl : `${siteUrl}/wiki`;
  return { baseUrl, email, token };
}

function buildConfluenceHeaders() {
  const { email, token } = getConfluenceConfig();
  return {
    "Accept": "application/json",
    "Content-Type": "application/json",
    "Authorization": `Basic ${Buffer.from(`${email}:${token}`).toString("base64")}`,
  };
}

async function queryConfluencePage(pageId, bodyFormat = "storage") {
  const normalizedPageId = String(pageId || "").trim();
  if (!/^\d+$/.test(normalizedPageId)) {
    throw new Error("Confluence page ID must be numeric.");
  }

  const allowedBodyFormats = new Set(["storage", "atlas_doc_format", "view"]);
  if (!allowedBodyFormats.has(bodyFormat)) {
    throw new Error("Unsupported Confluence page body format.");
  }

  const { baseUrl } = getConfluenceConfig();
  const url = new URL(`${baseUrl}/api/v2/pages/${normalizedPageId}`);
  url.searchParams.set("body-format", bodyFormat);
  const response = await fetchWithTimeout(url.toString(), {
    headers: buildConfluenceHeaders(),
  }, {
    serviceName: "Confluence",
    timeoutEnvKey: "CONFLUENCE_REQUEST_TIMEOUT_MS",
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(`Confluence returned ${response.status}: ${message.slice(0, 240)}`);
  }

  return response.json();
}

function parseDiceFeatureGlossaryFromStorage(storageHtml) {
  const html = String(storageHtml || "");
  const marker = [...html.matchAll(/<(?:h[1-6]|p)[^>]*>[\s\S]*?<\/(?:h[1-6]|p)>/gi)]
    .find((block) => /^by\s+feature\s*:?$/i.test(decodeHtmlText(block[0])));
  if (!marker) {
    throw new Error('The QA Labels Glossary page has no "By Feature" section.');
  }

  const tableHtml = html.slice(marker.index + marker[0].length).match(/<table\b[^>]*>[\s\S]*?<\/table>/i)?.[0];
  if (!tableHtml) {
    throw new Error('The QA Labels Glossary page has no table after "By Feature".');
  }

  const rows = [...tableHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((row) => (
    [...row[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((cell) => cell[1])
  )).filter((cells) => cells.length);
  if (rows.length < 2) {
    throw new Error("The QA Labels Glossary feature table has no data rows.");
  }

  const headers = rows[0].map((cell) => decodeHtmlText(cell).toLowerCase());
  const featureIndex = headers.findIndex((header) => header === "feature" || header.includes("feature"));
  const labelIndex = headers.findIndex((header) => header === "labels" || header === "label" || header.includes("label"));
  if (featureIndex < 0 || labelIndex < 0) {
    throw new Error('The QA Labels Glossary feature table is missing the "Feature" or "Labels" column.');
  }

  const seenLabels = new Set();
  return rows.slice(1).map((cells) => ({
    feature: decodeHtmlText(cells[featureIndex]),
    label: decodeHtmlText(cells[labelIndex]),
  })).filter(({ feature, label }) => {
    const normalizedLabel = normalizeJiraLabel(label);
    if (!feature || !normalizedLabel || seenLabels.has(normalizedLabel)) {
      return false;
    }
    seenLabels.add(normalizedLabel);
    return true;
  }).map(({ feature, label }) => ({
    feature,
    label,
    normalizedLabel: normalizeJiraLabel(label),
  }));
}

function normalizeJiraLabel(value) {
  return String(value || "").trim().toLowerCase();
}

async function readCachedDiceFeatureGlossary() {
  try {
    const payload = JSON.parse(await readFile(diceFeatureGlossaryFile, "utf8"));
    const features = Array.isArray(payload?.features) ? payload.features.map((entry) => ({
      feature: String(entry?.feature || "").trim(),
      label: String(entry?.label || "").trim(),
      normalizedLabel: normalizeJiraLabel(entry?.label),
    })).filter((entry) => entry.feature && entry.normalizedLabel) : [];
    return features.length ? { updatedAt: String(payload.updatedAt || ""), features } : null;
  } catch {
    return null;
  }
}

async function loadDiceFeatureGlossary(refresh = false) {
  const cacheKey = "dice-features";
  const cached = diceFeatureGlossaryCache.get(cacheKey);
  if (!refresh && cached?.expiresAt > Date.now()) {
    return cached.features;
  }

  const stored = await readCachedDiceFeatureGlossary();
  if (!refresh && stored?.updatedAt && Date.parse(stored.updatedAt) + releaseCacheMs > Date.now()) {
    diceFeatureGlossaryCache.set(cacheKey, {
      features: stored.features,
      expiresAt: Date.parse(stored.updatedAt) + releaseCacheMs,
    });
    return stored.features;
  }

  try {
    const page = await queryConfluencePage(diceFeatureGlossaryConfluencePageId, "storage");
    const features = parseDiceFeatureGlossaryFromStorage(page?.body?.storage?.value);
    if (!features.length) {
      throw new Error("No DICE feature labels were found.");
    }
    const payload = {
      updatedAt: new Date().toISOString(),
      pageId: diceFeatureGlossaryConfluencePageId,
      features: features.map(({ feature, label }) => ({ feature, label })),
    };
    await mkdir(snapshotDir, { recursive: true });
    await writeFile(diceFeatureGlossaryFile, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
    diceFeatureGlossaryCache.set(cacheKey, { features, expiresAt: Date.now() + releaseCacheMs });
    return features;
  } catch (error) {
    if (stored?.features?.length) {
      diceFeatureGlossaryCache.set(cacheKey, {
        features: stored.features,
        expiresAt: Date.now() + Math.min(releaseCacheMs, getCacheDurationMs()),
      });
      return stored.features;
    }
    throw new Error(`DICE feature glossary is unavailable: ${error.message}`);
  }
}

function decodeHtmlText(value) {
  return String(value || "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function extractConfluenceCellDate(cellHtml) {
  const datetime = String(cellHtml || "").match(/\bdatetime=["'](\d{4}-\d{2}-\d{2})["']/i)?.[1];
  if (datetime) {
    return normalizeStoredDateKey(datetime);
  }
  const text = decodeHtmlText(cellHtml);
  const timestamp = Date.parse(text);
  return Number.isFinite(timestamp) ? getDateKey(new Date(timestamp)) : null;
}

function extractLabeledConfluenceDate(cellHtml, labelPattern) {
  const html = String(cellHtml || "");
  const match = new RegExp(`${labelPattern}[\\s\\S]{0,500}?datetime=["'](\\d{4}-\\d{2}-\\d{2})["']`, "i").exec(html);
  return normalizeStoredDateKey(match?.[1]);
}

function getScrabbleProductClause(projectKey) {
  return isScrabble2Project(projectKey) ? scrabble2ProductClause : scrabbleGoProductClause;
}

function getScrabbleProductName(projectKey) {
  return isScrabble2Project(projectKey) ? "Scrabble 2.0" : "ScrabbleGo";
}

function getScrabbleReleaseProductPattern(projectKey) {
  return isScrabble2Project(projectKey) ? /^scrabble\s*\(2\.0\)$/i : /^scrabble\s*go$/i;
}

function getScrabbleReleaseCalendarFile(projectKey) {
  return isScrabble2Project(projectKey) ? scrabble2ReleaseCalendarFile : scrabbleReleaseCalendarFile;
}

function buildScrabbleBugScopeJql(projectKey) {
  return [
    "project = SCR",
    `AND ${getScrabbleProductClause(projectKey)}`,
    "AND issuetype = Bug",
  ].join("\n");
}

function buildScrabbleInScopeOpenBugsJql(projectKey) {
  return `${buildScrabbleBugScopeJql(projectKey)}\nAND statusCategory != Done`;
}

function parseScrabbleReleaseCalendarFromStorage(storageHtml, projectKey) {
  const html = String(storageHtml || "");
  const doneHeading = [...html.matchAll(/<h[1-6][^>]*>[\s\S]*?<\/h[1-6]>/gi)]
    .find((heading) => decodeHtmlText(heading[0]).toLowerCase() === "done");
  const relevantHtml = doneHeading ? html.slice(doneHeading.index + doneHeading[0].length) : html;
  const tableHtml = relevantHtml.match(/<table\b[^>]*>[\s\S]*?<\/table>/i)?.[0];
  if (!tableHtml) {
    throw new Error('The Confluence Releases Info page has no table after the "Done" heading.');
  }

  const rows = [...tableHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((row) => (
    [...row[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((cell) => cell[1])
  )).filter((cells) => cells.length);
  if (rows.length < 2) {
    throw new Error("The Scrabble release table does not contain data rows.");
  }

  const headers = rows[0].map((cell) => decodeHtmlText(cell).toLowerCase());
  const findColumn = (...names) => headers.findIndex((header) => names.some((name) => header.includes(name)));
  const productIndex = findColumn("scrabble version");
  const versionIndex = headers.findIndex((header) => header === "version number");
  const datesIndex = findColumn("dates");
  if ([productIndex, versionIndex, datesIndex].some((index) => index < 0)) {
    throw new Error("The Scrabble release table is missing Scrabble Version, Version Number, or Dates.");
  }

  const productPattern = getScrabbleReleaseProductPattern(projectKey);
  return rows.slice(1).map((cells) => {
    const product = decodeHtmlText(cells[productIndex]);
    const version = decodeHtmlText(cells[versionIndex]).match(/\b\d+(?:\.\d+)+\b/)?.[0] || "";
    return {
      product,
      version,
      name: version ? `Release ${version}` : "",
      lockdownDate: extractLabeledConfluenceDate(cells[datesIndex], "Code\\s*Freeze"),
      releaseDate: extractLabeledConfluenceDate(
        cells[datesIndex],
        "(?:Estimated\\s*Release|Final\\s*Release\\s*Date)",
      ),
    };
  }).filter((release) => (
    productPattern.test(release.product)
    && release.name
    && release.lockdownDate
    && release.releaseDate
  )).sort((left, right) => (
    right.releaseDate.localeCompare(left.releaseDate)
    || compareVersionNames(right.version, left.version)
  ));
}

async function readCachedScrabbleReleaseCalendar(projectKey) {
  try {
    const payload = JSON.parse(await readFile(getScrabbleReleaseCalendarFile(projectKey), "utf8"));
    const releases = Array.isArray(payload?.releases) ? payload.releases.filter((release) => (
      release?.name && normalizeStoredDateKey(release?.releaseDate) && normalizeStoredDateKey(release?.lockdownDate)
    )) : [];
    return releases.length ? { updatedAt: String(payload.updatedAt || ""), releases } : null;
  } catch {
    return null;
  }
}

async function loadScrabbleReleaseCalendar(projectKey, refresh = false) {
  const normalizedProjectKey = normalizeProjectKey(projectKey);
  const cacheKey = normalizedProjectKey;
  const cached = scrabbleReleaseCalendarCache.get(cacheKey);
  if (!refresh && cached?.expiresAt > Date.now()) {
    return cached.releases;
  }
  const stored = await readCachedScrabbleReleaseCalendar(normalizedProjectKey);
  if (!refresh && stored?.updatedAt && Date.parse(stored.updatedAt) + releaseCacheMs > Date.now()) {
    scrabbleReleaseCalendarCache.set(cacheKey, {
      releases: stored.releases,
      expiresAt: Date.parse(stored.updatedAt) + releaseCacheMs,
    });
    return stored.releases;
  }

  try {
    const page = await queryConfluencePage(scrabbleConfluenceReleasesPageId, "storage");
    const releases = parseScrabbleReleaseCalendarFromStorage(page?.body?.storage?.value, normalizedProjectKey);
    if (!releases.length) {
      throw new Error(`No completed ${getScrabbleProductName(normalizedProjectKey)} releases with both dates were found.`);
    }
    const payload = { updatedAt: new Date().toISOString(), pageId: scrabbleConfluenceReleasesPageId, releases };
    await mkdir(snapshotDir, { recursive: true });
    await writeFile(getScrabbleReleaseCalendarFile(normalizedProjectKey), `${JSON.stringify(payload, null, 2)}\n`, "utf8");
    scrabbleReleaseCalendarCache.set(cacheKey, { releases, expiresAt: Date.now() + releaseCacheMs });
    return releases;
  } catch (error) {
    if (stored?.releases?.length) {
      scrabbleReleaseCalendarCache.set(cacheKey, {
        releases: stored.releases,
        expiresAt: Date.now() + Math.min(releaseCacheMs, getCacheDurationMs()),
      });
      return stored.releases;
    }
    throw new Error(`${getScrabbleProductName(normalizedProjectKey)} release information is unavailable: ${error.message}`);
  }
}

async function refreshScrabbleClassificationRelease(projectKey, refresh = false) {
  const normalizedProjectKey = normalizeProjectKey(projectKey);
  const releases = await loadScrabbleReleaseCalendar(normalizedProjectKey, refresh);
  const latestRelease = releases[0];
  if (!latestRelease?.name) {
    throw new Error(`${getScrabbleProductName(normalizedProjectKey)} latest release is unavailable for LIVE/DEV classification.`);
  }
  scrabbleClassificationReleaseNames.set(normalizedProjectKey, latestRelease.name);
  return latestRelease;
}

function parseStrictVersionName(value) {
  const normalized = String(value || "").trim();
  return /^\d+(?:\.\d+)+$/.test(normalized) ? normalized : "";
}

function parseWofReleaseCalendarFromStorage(storageHtml) {
  const tables = [...String(storageHtml || "").matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/gi)]
    .map((match) => match[0]);
  const tableHtml = tables.find((table) => {
    const text = decodeHtmlText(table).toLowerCase();
    return text.includes("branch") && text.includes("live date") && text.includes("status");
  });
  if (!tableHtml) {
    throw new Error("The Wheel of Fortune Builds page does not contain the expected builds table.");
  }

  const rows = [...tableHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((row) => (
    [...row[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((cell) => cell[1])
  )).filter((cells) => cells.length);
  const parsedRows = rows.map((cells) => {
    const version = parseStrictVersionName(decodeHtmlText(cells[0]));
    if (!version) {
      return null;
    }

    const iosStatus = decodeHtmlText(cells[3]).toUpperCase();
    const androidStatus = decodeHtmlText(cells[8]).toUpperCase();
    const iosLiveDate = extractConfluenceCellDate(cells[4]);
    const androidLiveDate = extractConfluenceCellDate(cells[9]);
    const livePlatformDates = [
      iosStatus === "LIVE" ? iosLiveDate : null,
      androidStatus === "LIVE" ? androidLiveDate : null,
    ].filter(Boolean).sort();
    const historicalDates = [iosLiveDate, androidLiveDate].filter(Boolean).sort();
    return {
      name: version,
      version,
      iosStatus,
      androidStatus,
      iosLiveDate,
      androidLiveDate,
      isProduction: livePlatformDates.length > 0,
      productionDate: livePlatformDates[0] || null,
      releaseDate: historicalDates[0] || null,
    };
  }).filter(Boolean);

  const latestProduction = parsedRows
    .filter((release) => release.isProduction && release.productionDate)
    .sort((left, right) => compareVersionNames(right.version, left.version))[0];
  if (!latestProduction) {
    throw new Error('No Wheel of Fortune build has a platform Status of "LIVE" and a Live Date.');
  }

  const releasesByVersion = new Map();
  for (const release of parsedRows) {
    if (!release.releaseDate || compareVersionNames(release.version, latestProduction.version) > 0) {
      continue;
    }
    const current = releasesByVersion.get(release.version);
    if (!current || release.releaseDate > current.releaseDate) {
      releasesByVersion.set(release.version, release);
    }
  }

  return {
    latestProductionVersion: latestProduction.version,
    latestProductionReleaseDate: latestProduction.productionDate,
    releases: [...releasesByVersion.values()].map((release) => ({
      ...release,
      releaseDate: release.version === latestProduction.version
        ? latestProduction.productionDate
        : release.releaseDate,
    })).sort((left, right) => (
      compareVersionNames(right.version, left.version)
      || right.releaseDate.localeCompare(left.releaseDate)
    )),
  };
}

async function readCachedWofReleaseCalendar() {
  try {
    const payload = JSON.parse(await readFile(wofReleaseCalendarFile, "utf8"));
    const latestProductionVersion = parseStrictVersionName(payload?.latestProductionVersion);
    const latestProductionReleaseDate = normalizeStoredDateKey(payload?.latestProductionReleaseDate);
    const releases = Array.isArray(payload?.releases) ? payload.releases.filter((release) => (
      parseStrictVersionName(release?.version || release?.name) && normalizeStoredDateKey(release?.releaseDate)
    )) : [];
    return latestProductionVersion && latestProductionReleaseDate && releases.length ? {
      updatedAt: String(payload.updatedAt || ""),
      latestProductionVersion,
      latestProductionReleaseDate,
      releases,
    } : null;
  } catch {
    return null;
  }
}

async function loadWofReleaseCalendar(refresh = false) {
  if (!refresh && wofReleaseCalendarCache?.expiresAt > Date.now()) {
    return wofReleaseCalendarCache.calendar;
  }

  const stored = await readCachedWofReleaseCalendar();
  if (!refresh && stored?.updatedAt && Date.parse(stored.updatedAt) + releaseCacheMs > Date.now()) {
    const calendar = {
      latestProductionVersion: stored.latestProductionVersion,
      latestProductionReleaseDate: stored.latestProductionReleaseDate,
      releases: stored.releases,
    };
    wofReleaseCalendarCache = { calendar, expiresAt: Date.parse(stored.updatedAt) + releaseCacheMs };
    return calendar;
  }

  try {
    const page = await queryConfluencePage(wofConfluenceBuildsPageId, "storage");
    const calendar = parseWofReleaseCalendarFromStorage(page?.body?.storage?.value);
    const payload = {
      updatedAt: new Date().toISOString(),
      pageId: wofConfluenceBuildsPageId,
      ...calendar,
    };
    await mkdir(snapshotDir, { recursive: true });
    await writeFile(wofReleaseCalendarFile, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
    wofReleaseCalendarCache = { calendar, expiresAt: Date.now() + releaseCacheMs };
    return calendar;
  } catch (error) {
    if (stored) {
      const calendar = {
        latestProductionVersion: stored.latestProductionVersion,
        latestProductionReleaseDate: stored.latestProductionReleaseDate,
        releases: stored.releases,
      };
      wofReleaseCalendarCache = {
        calendar,
        expiresAt: Date.now() + Math.min(releaseCacheMs, getCacheDurationMs()),
      };
      return calendar;
    }
    throw new Error(`Wheel of Fortune release information is unavailable: ${error.message}`);
  }
}

async function refreshWofReleaseContext(refresh = false) {
  if (refresh) {
    wofLeakageSelectionCache = null;
  }
  const [calendar, jiraVersions] = await Promise.all([
    loadWofReleaseCalendar(refresh),
    queryJiraProjectVersions(wofProjectKey),
  ]);
  const latestVersion = calendar.latestProductionVersion;
  const numericVersionNames = [...new Set(jiraVersions
    .map((version) => parseStrictVersionName(version?.name))
    .filter(Boolean))];
  if (!numericVersionNames.includes(latestVersion)) {
    throw new Error(`Wheel of Fortune production version ${latestVersion} is not present in Jira.`);
  }

  wofReleaseContext = {
    latestVersion,
    releaseDate: calendar.latestProductionReleaseDate,
    liveVersionNames: numericVersionNames.filter((name) => compareVersionNames(name, latestVersion) <= 0),
    devVersionNames: numericVersionNames.filter((name) => compareVersionNames(name, latestVersion) > 0),
  };
  return wofReleaseContext;
}

function getWofReleaseContext() {
  if (!wofReleaseContext) {
    throw new Error("Wheel of Fortune release context is unavailable.");
  }
  return wofReleaseContext;
}

async function queryJiraProjectVersions(projectKey) {
  const baseUrl = process.env.JIRA_BASE_URL.replace(/\/+$/, "");
  const response = await fetchWithTimeout(`${baseUrl}/rest/api/3/project/${encodeURIComponent(projectKey)}/versions`, {
    headers: buildJiraHeaders(),
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(`Jira versions returned ${response.status}: ${message.slice(0, 240)}`);
  }

  const payload = await response.json();
  if (!Array.isArray(payload)) {
    throw new Error("Jira versions response was not a list.");
  }

  return payload;
}

async function queryJiraProjectGameAreas(projectKey) {
  const baseUrl = process.env.JIRA_BASE_URL.replace(/\/+$/, "");
  const response = await fetchWithTimeout(`${baseUrl}/rest/api/3/project/${encodeURIComponent(projectKey)}/components`, {
    headers: buildJiraHeaders(),
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(`Jira components returned ${response.status}: ${message.slice(0, 240)}`);
  }

  const payload = await response.json();
  if (!Array.isArray(payload)) {
    throw new Error("Jira components response was not a list.");
  }

  // This is transport data only. Reader decides how SPACE maps the entries
  // to generic Game Areas and consumers receive no component-specific API.
  return payload.map((component) => ({
    id: component?.id == null ? null : String(component.id),
    name: String(component?.name || "").trim() || null,
    status: component?.archived ? "INACTIVE" : "ACTIVE",
  })).filter((component) => component.name);
}

function hasAsanaCredentials() {
  return Boolean(String(process.env.ASANA_TOKEN || "").trim());
}

function buildAsanaHeaders() {
  const token = String(process.env.ASANA_TOKEN || "").trim();
  if (!token) {
    throw new Error("Asana access requires ASANA_TOKEN.");
  }

  return {
    "Accept": "application/json",
    "Authorization": `Bearer ${token}`,
  };
}

async function queryAsanaCollection(pathname) {
  const configuredBaseUrl = String(process.env.ASANA_BASE_URL || "https://app.asana.com/api/1.0").replace(/\/+$/, "");
  const values = [];
  let url = pathname.startsWith("http") ? pathname : `${configuredBaseUrl}${pathname}`;

  while (url) {
    const response = await fetchWithTimeout(url, {
      headers: buildAsanaHeaders(),
    }, {
      serviceName: "Asana",
      timeoutEnvKey: "ASANA_REQUEST_TIMEOUT_MS",
    });

    if (!response.ok) {
      const message = await response.text();
      throw new Error(`Asana returned ${response.status}: ${message.slice(0, 240)}`);
    }

    const payload = await response.json();
    values.push(...(Array.isArray(payload?.data) ? payload.data : []));
    url = String(payload?.next_page?.uri || "").trim() || null;
  }

  return values;
}

function extractDiceReleaseVersionName(value) {
  return String(value || "").match(/\b(\d+(?:\.\d+)+)\b/)?.[1] || "";
}

function compareVersionNames(left, right) {
  const leftParts = String(left || "").split(".").map(Number);
  const rightParts = String(right || "").split(".").map(Number);
  const length = Math.max(leftParts.length, rightParts.length);

  for (let index = 0; index < length; index += 1) {
    const difference = (leftParts[index] || 0) - (rightParts[index] || 0);
    if (difference) {
      return difference;
    }
  }

  return String(left || "").localeCompare(String(right || ""), undefined, { numeric: true });
}

function sortDiceReleaseCalendar(releases) {
  return [...(releases || [])].sort((left, right) => (
    String(left.releaseDate || "").localeCompare(String(right.releaseDate || ""))
    || compareVersionNames(left.name, right.name)
  ));
}

async function readCachedDiceReleaseCalendar() {
  try {
    const payload = JSON.parse(await readFile(diceReleaseCalendarFile, "utf8"));
    const releases = sortDiceReleaseCalendar(payload?.releases).filter((release) => (
      release?.name && normalizeStoredDateKey(release?.releaseDate)
    ));
    return releases.length ? {
      updatedAt: String(payload?.updatedAt || ""),
      releases,
    } : null;
  } catch {
    return null;
  }
}

async function fetchDiceReleaseCalendarFromAsana() {
  const projectId = String(process.env.ASANA_DICE_RELEASES_PROJECT_ID || diceAsanaReleasesProjectId).trim();
  const tasks = await queryAsanaCollection(
    `/projects/${encodeURIComponent(projectId)}/tasks?limit=100&opt_fields=name`,
  );
  const releaseTasks = tasks.filter((task) => /^\s*RELEASE\b/i.test(String(task?.name || "")));
  const releaseRows = await mapWithConcurrency(releaseTasks, 3, async (task) => {
    const name = extractDiceReleaseVersionName(task?.name);
    if (!name) {
      return null;
    }

    const subtasks = await queryAsanaCollection(
      `/tasks/${encodeURIComponent(task.gid)}/subtasks?limit=100&opt_fields=name,start_on,due_on,completed`,
    );
    const rolloutDates = subtasks
      .filter((subtask) => /^(client|full)\s+rollout$/i.test(String(subtask?.name || "").trim()))
      .map((subtask) => normalizeStoredDateKey(subtask?.due_on))
      .filter(Boolean)
      .sort();
    const createBuildDate = subtasks
      .filter((subtask) => /^create\s+build$/i.test(String(subtask?.name || "").trim()))
      .map((subtask) => normalizeStoredDateKey(subtask?.due_on) || normalizeStoredDateKey(subtask?.start_on))
      .filter(Boolean)
      .sort()
      .at(-1);
    const condensedSweepStart = subtasks
      .filter((subtask) => /^condensed\s+sweep\s+production$/i.test(String(subtask?.name || "").trim()))
      .map((subtask) => normalizeStoredDateKey(subtask?.start_on))
      .filter(Boolean)
      .sort()
      .at(-1);

    return rolloutDates.length ? {
      name,
      releaseDate: rolloutDates.at(-1),
      lockdownDate: createBuildDate || condensedSweepStart || null,
      asanaTaskId: String(task.gid || ""),
    } : null;
  });
  const releases = sortDiceReleaseCalendar(releaseRows.filter(Boolean));

  if (!releases.length) {
    throw new Error("The Dice Asana Releases project has no release blocks with Client Rollout or Full Rollout due dates.");
  }

  const payload = {
    updatedAt: new Date().toISOString(),
    projectId,
    releases,
  };
  await mkdir(snapshotDir, { recursive: true });
  await writeFile(diceReleaseCalendarFile, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  return payload;
}

async function loadDiceReleaseCalendar(refresh = false) {
  const now = Date.now();
  if (!refresh && diceReleaseCalendarCache?.expiresAt > now) {
    return diceReleaseCalendarCache.releases;
  }

  const stored = await readCachedDiceReleaseCalendar();
  if (!refresh && stored?.updatedAt && Date.parse(stored.updatedAt) + releaseCacheMs > now) {
    diceReleaseCalendarCache = {
      releases: stored.releases,
      expiresAt: Date.parse(stored.updatedAt) + releaseCacheMs,
    };
    return stored.releases;
  }

  try {
    if (!hasAsanaCredentials()) {
      throw new Error("ASANA_TOKEN is not configured.");
    }
    const fetched = await fetchDiceReleaseCalendarFromAsana();
    diceReleaseCalendarCache = {
      releases: fetched.releases,
      expiresAt: now + releaseCacheMs,
    };
    return fetched.releases;
  } catch (error) {
    if (stored?.releases?.length) {
      diceReleaseCalendarCache = {
        releases: stored.releases,
        expiresAt: now + Math.min(releaseCacheMs, getCacheDurationMs()),
      };
      return stored.releases;
    }
    throw new Error(`DICE release information is unavailable: ${error.message}`);
  }
}

async function getDiceReleaseCalendar(refresh = false) {
  if (diceReleaseCalendarTask) {
    return diceReleaseCalendarTask;
  }

  diceReleaseCalendarTask = loadDiceReleaseCalendar(refresh).finally(() => {
    diceReleaseCalendarTask = null;
  });
  return diceReleaseCalendarTask;
}

async function getDiceJiraVersions(projectKey, refresh = false) {
  const now = Date.now();
  if (!refresh && diceJiraVersionsCache?.expiresAt > now) {
    return diceJiraVersionsCache.versions;
  }

  if (diceJiraVersionsTask) {
    return diceJiraVersionsTask;
  }

  diceJiraVersionsTask = queryJiraProjectVersions(projectKey).then((versions) => {
    diceJiraVersionsCache = {
      versions,
      expiresAt: now + releaseCacheMs,
    };
    return versions;
  }).finally(() => {
    diceJiraVersionsTask = null;
  });
  return diceJiraVersionsTask;
}

async function getDiceReleaseContext(projectKey, dateKey = getDateKey()) {
  const normalizedProjectKey = normalizeProjectKey(projectKey);
  if (!isDiceProject(normalizedProjectKey)) {
    throw new Error("DICE live/dev release context is only available for DICEPROJ.");
  }

  const normalizedDateKey = normalizeDateKey(dateKey);
  const cacheKey = `${normalizedProjectKey}:${normalizedDateKey}`;
  const cached = diceReleaseContextCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.context;
  }

  const [versions, releaseCalendar] = await Promise.all([
    getDiceJiraVersions(normalizedProjectKey),
    getDiceReleaseCalendar(),
  ]);
  const versionByName = new Map(versions.map((version) => [String(version?.name || "").trim(), version]));
  const eligibleReleases = releaseCalendar
    .filter((release) => release.releaseDate <= normalizedDateKey && versionByName.has(release.name))
    .sort((left, right) => (
      right.releaseDate.localeCompare(left.releaseDate)
      || compareVersionNames(right.name, left.name)
    ));
  const selectedRelease = eligibleReleases[0];
  const releasedVersions = versions
    .map((version, index) => ({
      id: String(version?.id || ""),
      name: String(version?.name || "").trim(),
      releaseDate: normalizeStoredDateKey(version?.releaseDate),
      released: version?.released === true,
      sequence: index,
    }))
    .filter((version) => version.released && version.name);

  const latestReleased = selectedRelease
    ? {
      ...versionByName.get(selectedRelease.name),
      id: String(versionByName.get(selectedRelease.name)?.id || ""),
      name: selectedRelease.name,
      releaseDate: selectedRelease.releaseDate,
      lockdownDate: selectedRelease.lockdownDate,
      source: "asana-jira-match",
    }
    : [...releasedVersions].sort((left, right) => (
      String(right.releaseDate || "").localeCompare(String(left.releaseDate || ""))
      || right.sequence - left.sequence
      || right.name.localeCompare(left.name)
    ))[0];
  if (!latestReleased?.name) {
    throw new Error(`DICEPROJ has no Jira version available for LIVE/DEV classification on ${normalizedDateKey}.`);
  }
  const versionRankById = new Map(versions.map((version, index) => [String(version?.id || ""), index]));
  const latestReleasedRank = versionRankById.get(latestReleased.id);

  const context = {
    latestReleasedVersionName: latestReleased.name,
    latestReleasedVersionId: latestReleased.id,
    latestReleasedDate: latestReleased.releaseDate,
    lockdownDate: latestReleased.lockdownDate || null,
    latestReleasedRank,
    versionRankById,
    effectiveDate: normalizedDateKey,
    source: latestReleased.source || "jira-release-fallback",
  };

  diceReleaseContextCache.set(cacheKey, {
    context,
    expiresAt: Date.now() + releaseCacheMs,
  });
  return context;
}

function getCachedDiceReleaseContext(projectKey, dateKey = getDateKey()) {
  const cached = diceReleaseContextCache.get(`${normalizeProjectKey(projectKey)}:${normalizeDateKey(dateKey)}`);
  return cached && cached.expiresAt > Date.now() ? cached.context : null;
}

function isDiceLiveIssue(issue, releaseContext) {
  const fixVersions = Array.isArray(issue?.fields?.fixVersions) ? issue.fields.fixVersions : [];
  const affectedVersions = Array.isArray(issue?.fields?.versions) ? issue.fields.versions : [];

  const latestRank = releaseContext?.latestReleasedRank;
  const rankById = releaseContext?.versionRankById;
  if (!Number.isFinite(latestRank) || !(rankById instanceof Map)) {
    return false;
  }

  const hasLaterFixVersion = !fixVersions.length || fixVersions.some((version) => {
    const versionRank = rankById.get(String(version?.id || ""));
    return Number.isFinite(versionRank) && versionRank > latestRank;
  });
  const affectsCurrentOrEarlierVersion = !affectedVersions.length || affectedVersions.some((version) => {
    const versionRank = rankById.get(String(version?.id || ""));
    return Number.isFinite(versionRank) && versionRank <= latestRank;
  });

  return hasLaterFixVersion && affectsCurrentOrEarlierVersion;
}

function filterDiceIssuesByMode(issues, mode, releaseContext) {
  const normalizedMode = normalizeMode(mode);
  return (issues || []).filter((issue) => {
    const live = isDiceLiveIssue(issue, releaseContext);
    return normalizedMode === "LIVE" ? live : !live;
  });
}

async function queryDiceIssuesByMode(projectKey, mode, jql, fields = [], dateKey = getDateKey()) {
  const releaseContext = await getDiceReleaseContext(projectKey, dateKey);
  const requestedFields = [...new Set(["fixVersions", "versions", ...fields])];
  const orderByIndex = String(jql).toUpperCase().lastIndexOf(" ORDER BY ");
  const classificationClause = buildDiceModeClassificationClause(mode, releaseContext);
  const classifiedJql = orderByIndex >= 0
    ? `${String(jql).slice(0, orderByIndex)} AND ${classificationClause}${String(jql).slice(orderByIndex)}`
    : `${jql} AND ${classificationClause}`;
  const issues = await queryJiraIssues(classifiedJql, requestedFields, 500);
  return filterDiceIssuesByMode(issues, mode, releaseContext);
}

async function fetchWithTimeout(url, options = {}, settings = {}) {
  const serviceName = settings.serviceName || "Jira";
  const timeoutEnvKey = settings.timeoutEnvKey || "JIRA_REQUEST_TIMEOUT_MS";
  const timeoutMs = clampInteger(process.env[timeoutEnvKey], 45000, 5000, 180000);
  const controller = new AbortController();
  const timeout = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error(`${serviceName} request timed out after ${Math.round(timeoutMs / 1000)} seconds.`);
    }

    throw new Error(`${serviceName} request failed before receiving a response. ${formatErrorWithCause(error)}`);
  } finally {
    clearTimeout(timeout);
  }
}

function formatErrorWithCause(error) {
  const message = error?.message || String(error);
  const cause = error?.cause;

  if (!cause || typeof cause !== "object") {
    return message;
  }

  const details = [];
  for (const field of ["code", "errno", "syscall", "hostname", "host", "port"]) {
    if (cause[field]) {
      details.push(`${field}: ${cause[field]}`);
    }
  }

  if (cause.message && cause.message !== message) {
    details.push(`message: ${cause.message}`);
  }

  return details.length
    ? `${message} (underlying network cause: ${details.join(", ")})`
    : message;
}

function buildOpenBugsJql(game, mode) {
  if (isSpaceProject(game.jiraProjectKey)) {
    return buildSpaceLiveDevJql(mode);
  }

  if (isScrabbleProject(game.jiraProjectKey)) {
    return buildScrabbleOpenBugsModeJql(game.jiraProjectKey, mode);
  }

  if (isWofProject(game.jiraProjectKey)) {
    return buildWofOpenBugsModeJql(mode);
  }

  const template = [
    `JIRA_OPEN_BUGS_${normalizeEnvKey(game.id)}_${mode}_JQL_TEMPLATE`,
    `JIRA_OPEN_BUGS_${normalizeEnvKey(game.jiraProjectKey)}_${mode}_JQL_TEMPLATE`,
    `JIRA_OPEN_BUGS_${normalizeEnvKey(game.internalName)}_${mode}_JQL_TEMPLATE`,
    `JIRA_OPEN_BUGS_${mode}_JQL_TEMPLATE`,
    "JIRA_OPEN_BUGS_JQL_TEMPLATE",
  ].map((key) => process.env[key]).find(Boolean)
    || 'project = "{projectKey}" AND issuetype = "Bug" AND status != Archived AND statusCategory != Done';

  const jql = template
    .replaceAll("{projectKey}", game.jiraProjectKey)
    .replaceAll("{gameId}", game.id)
    .replaceAll("{internalName}", game.internalName)
    .replaceAll("{displayName}", game.displayName)
    .replaceAll("{mode}", mode);

  return enforceConfiguredProjectKey(jql, game.jiraProjectKey);
}

async function buildOpenBugsJqlForMode(game, mode) {
  return buildOpenBugsJql(game, mode);
}

function buildSpaceLiveDevJql(mode) {
  return normalizeMode(mode) === "LIVE" ? spaceLiveJql : spaceDevJql;
}

function buildSpaceModeClassificationClause(mode) {
  return normalizeMode(mode) === "LIVE"
    ? [
      "affectedVersion IN releasedVersions(SPACE)",
      "AND (",
      `      ${spaceEnvironmentField}`,
      '        IN choiceOption("LIVE", "STAGE", "BETA", "TEST")',
      `   OR ${spaceEnvironmentField} IS EMPTY`,
      ")",
    ].join("\n")
    : [
      "(",
      "      affectedVersion NOT IN releasedVersions(SPACE)",
      "   OR affectedVersion IS EMPTY",
      `   OR ${spaceEnvironmentField}`,
      '        NOT IN choiceOption("LIVE", "STAGE", "BETA", "TEST")',
      ")",
    ].join("\n");
}

function buildScrabbleModeClassificationClause(mode, projectKey = scrabbleProjectKey) {
  const normalizedProjectKey = normalizeProjectKey(projectKey);
  const classificationReleaseName = scrabbleClassificationReleaseNames.get(normalizedProjectKey);
  if (!classificationReleaseName) {
    throw new Error(`${getScrabbleProductName(normalizedProjectKey)} latest release is unavailable for LIVE/DEV classification.`);
  }

  const releaseName = escapeJqlString(classificationReleaseName);
  return normalizeMode(mode) === "LIVE"
    ? `affectedVersion <= "${releaseName}"`
    : `(affectedVersion > "${releaseName}" OR affectedVersion IS EMPTY)`;
}

function buildScrabbleOpenBugsModeJql(projectKey, mode) {
  return `${buildScrabbleInScopeOpenBugsJql(projectKey)}\nAND ${buildScrabbleModeClassificationClause(mode, projectKey)}`;
}

function buildWofBugScopeJql() {
  return `project = "${wofProjectKey}" AND issuetype = Bug`;
}

function buildWofInScopeOpenBugsJql() {
  return `${buildWofBugScopeJql()} AND statusCategory != Done`;
}

function buildJqlVersionInClause(fieldName, values) {
  const names = [...new Set((values || []).map(String).map((value) => value.trim()).filter(Boolean))];
  return names.length
    ? `${fieldName} IN (${names.map((name) => `"${escapeJqlString(name)}"`).join(", ")})`
    : "affectedVersion IS EMPTY AND affectedVersion IS NOT EMPTY";
}

function buildWofModeClassificationClause(mode) {
  const context = getWofReleaseContext();
  const liveClause = buildJqlVersionInClause("affectedVersion", context.liveVersionNames);
  if (normalizeMode(mode) === "LIVE") {
    return liveClause;
  }

  const devClause = buildJqlVersionInClause("affectedVersion", context.devVersionNames);
  return `(${devClause}) AND affectedVersion NOT IN (${context.liveVersionNames
    .map((name) => `"${escapeJqlString(name)}"`)
    .join(", ")})`;
}

function buildWofOpenBugsModeJql(mode) {
  return `${buildWofInScopeOpenBugsJql()} AND ${buildWofModeClassificationClause(mode)}`;
}

function buildWofHistoricalOpenBugsJql(dateKey) {
  const normalizedDateKey = normalizeDateKey(dateKey);
  if (normalizedDateKey === getDateKey()) {
    return buildWofInScopeOpenBugsJql();
  }
  const dateTime = `${normalizedDateKey} 23:59`;
  return [
    buildWofBugScopeJql(),
    "statusCategory != Done",
    `created <= "${dateTime}"`,
    `(resolutiondate IS EMPTY OR resolutiondate > "${dateTime}")`,
  ].join(" AND ");
}

function buildScrabbleHistoricalOpenBugsJql(projectKey, dateKey) {
  const dateTime = `${normalizeDateKey(dateKey)} 23:59`;
  return [
    "project = SCR",
    `AND ${getScrabbleProductClause(projectKey)}`,
    "AND issuetype = Bug",
    `AND created <= "${dateTime}"`,
    `AND (resolutiondate IS EMPTY OR resolutiondate > "${dateTime}")`,
  ].join("\n");
}

function buildDiceInScopeOpenBugsJql(projectKey) {
  return [
    `project = "${escapeJqlString(normalizeProjectKey(projectKey))}"`,
    'issuetype = "Bug"',
    "resolution = Unresolved",
    "status != Archived",
  ].join(" AND ");
}

function buildDiceHistoricalOpenBugsJql(projectKey, dateKey) {
  const dateTime = `${normalizeDateKey(dateKey)} 23:59`;
  return [
    `project = "${escapeJqlString(normalizeProjectKey(projectKey))}"`,
    'issuetype = "Bug"',
    `created <= "${dateTime}"`,
    "status != Archived",
    `(resolutiondate IS EMPTY OR resolutiondate > "${dateTime}")`,
  ].join(" AND ");
}

function buildDiceCreatedBugsJql(projectKey, dateKey) {
  const dayStart = `${normalizeDateKey(dateKey)} 00:00`;
  const dayEnd = `${normalizeDateKey(dateKey)} 23:59`;
  return [
    `project = "${escapeJqlString(normalizeProjectKey(projectKey))}"`,
    'issuetype = "Bug"',
    "status != Archived",
    `created >= "${dayStart}"`,
    `created <= "${dayEnd}"`,
  ].join(" AND ");
}

function buildDiceResolvedBugsJql(projectKey, dateKey) {
  const dayStart = `${normalizeDateKey(dateKey)} 00:00`;
  const dayEnd = `${normalizeDateKey(dateKey)} 23:59`;
  return [
    `project = "${escapeJqlString(normalizeProjectKey(projectKey))}"`,
    'issuetype = "Bug"',
    "status != Archived",
    `resolutiondate >= "${dayStart}"`,
    `resolutiondate <= "${dayEnd}"`,
  ].join(" AND ");
}

function buildDiceFixQualityBaseJql(projectKey) {
  return [
    `project = "${escapeJqlString(normalizeProjectKey(projectKey))}"`,
    "issuetype = Bug",
    'status != "Archived"',
  ].join(" AND ");
}

function buildDiceModeClassificationClause(mode, releaseContext) {
  const latestReleasedVersionName = releaseContext?.latestReleasedVersionName;
  if (!latestReleasedVersionName) {
    throw new Error("DICEPROJ latest released version is unavailable.");
  }

  const versionName = escapeJqlString(latestReleasedVersionName);
  const liveClause = [
    `((fixVersion > "${versionName}" OR fixVersion IS EMPTY)`,
    `AND (affectedVersion <= "${versionName}" OR affectedVersion IS EMPTY))`,
  ].join(" ");
  return normalizeMode(mode) === "LIVE"
    ? liveClause
    : `((fixVersion <= "${versionName}" AND fixVersion IS NOT EMPTY) OR (affectedVersion > "${versionName}" AND affectedVersion IS NOT EMPTY))`;
}

function buildDiceOpenBugsModeJql(projectKey, mode, releaseContext) {
  return [
    buildDiceInScopeOpenBugsJql(projectKey),
    buildDiceModeClassificationClause(mode, releaseContext),
  ].join(" AND ");
}

async function buildHistoricalOpenBugsModeJqlForProject(projectKey, dateKey, mode) {
  const normalizedProjectKey = normalizeProjectKey(projectKey);
  if (isDiceProject(normalizedProjectKey)) {
    const releaseContext = await getDiceReleaseContext(normalizedProjectKey, dateKey);
    return [
      buildDiceHistoricalOpenBugsJql(normalizedProjectKey, dateKey),
      buildDiceModeClassificationClause(mode, releaseContext),
    ].join(" AND ");
  }

  return buildHistoricalOpenBugsModeJql(normalizedProjectKey, dateKey, mode);
}

async function queryHistoricalOpenBugModeCount(projectKey, dateKey, mode) {
  if (isDiceProject(projectKey)) {
    const issues = await queryDiceIssuesByMode(
      projectKey,
      mode,
      buildDiceHistoricalOpenBugsJql(projectKey, dateKey),
      [],
      dateKey,
    );
    return issues.length;
  }

  if (isWofProject(projectKey)) {
    const issues = await queryJiraIssues(
      buildHistoricalOpenBugsModeJql(projectKey, dateKey, mode),
      [],
      100,
    );
    return issues.length;
  }

  return queryJiraCount(await buildHistoricalOpenBugsModeJqlForProject(projectKey, dateKey, mode));
}

function enforceConfiguredProjectKey(jql, projectKey) {
  const projectClause = `project = "${escapeJqlString(normalizeProjectKey(projectKey))}"`;
  const projectClausePattern = /\bproject\s*(?:=|in)\s*(?:\([^)]*\)|"[^"]+"|'[^']+'|[A-Z0-9][A-Z0-9_-]*)/i;

  if (projectClausePattern.test(jql)) {
    return jql.replace(projectClausePattern, projectClause);
  }

  return `${projectClause} AND (${jql})`;
}

function buildSnapshotOpenBugsJql(projectKey) {
  if (isSpaceProject(projectKey)) {
    return spaceInScopeJql;
  }

  if (isDiceProject(projectKey)) {
    return buildDiceInScopeOpenBugsJql(projectKey);
  }

  if (isScrabbleProject(projectKey)) {
    return buildScrabbleInScopeOpenBugsJql(projectKey);
  }

  if (isWofProject(projectKey)) {
    return buildWofInScopeOpenBugsJql();
  }

  return `project = "${escapeJqlString(projectKey)}" AND issuetype = "Bug" AND status != Archived AND statusCategory != Done`;
}

function buildSnapshotOpenBugsModeJql(projectKey, mode) {
  if (isSpaceProject(projectKey)) {
    return buildSpaceLiveDevJql(mode);
  }

  if (isDiceProject(projectKey)) {
    const releaseContext = getCachedDiceReleaseContext(projectKey);
    if (releaseContext) {
      return buildDiceOpenBugsModeJql(projectKey, mode, releaseContext);
    }
  }

  if (isScrabbleProject(projectKey)) {
    return buildScrabbleOpenBugsModeJql(projectKey, mode);
  }

  if (isWofProject(projectKey)) {
    return buildWofOpenBugsModeJql(mode);
  }

  const fixVersionClause = normalizeMode(mode) === "LIVE"
    ? "fixVersion IN releasedVersions()"
    : "fixVersion IN unreleasedVersions()";
  return `${buildSnapshotOpenBugsJql(projectKey)} AND ${fixVersionClause}`;
}

function buildHistoricalOpenBugsJql(projectKey, dateKey) {
  if (isSpaceProject(projectKey)) {
    return buildHistoricalSpaceOpenBugsJql(dateKey);
  }

  if (isDiceProject(projectKey)) {
    return buildDiceHistoricalOpenBugsJql(projectKey, dateKey);
  }

  if (isScrabbleProject(projectKey)) {
    return buildScrabbleHistoricalOpenBugsJql(projectKey, dateKey);
  }

  if (isWofProject(projectKey)) {
    return buildWofHistoricalOpenBugsJql(dateKey);
  }

  const dateTime = `${dateKey} 23:59`;
  return `project = "${escapeJqlString(projectKey)}" AND issuetype = "Bug" AND created <= "${dateTime}" AND status != Archived AND (resolutiondate IS EMPTY OR resolutiondate > "${dateTime}")`;
}

function buildHistoricalOpenBugsModeJql(projectKey, dateKey, mode) {
  if (isSpaceProject(projectKey)) {
    return `${buildHistoricalSpaceOpenBugsJql(dateKey)}\nAND ${buildSpaceModeClassificationClause(mode)}`;
  }

  if (isScrabbleProject(projectKey)) {
    return `${buildScrabbleHistoricalOpenBugsJql(projectKey, dateKey)}\nAND ${buildScrabbleModeClassificationClause(mode, projectKey)}`;
  }

  if (isWofProject(projectKey)) {
    return `${buildWofHistoricalOpenBugsJql(dateKey)} AND ${buildWofModeClassificationClause(mode)}`;
  }

  const fixVersionClause = normalizeMode(mode) === "LIVE"
    ? "fixVersion IN releasedVersions()"
    : "fixVersion IN unreleasedVersions()";
  return `${buildHistoricalOpenBugsJql(projectKey, dateKey)} AND ${fixVersionClause}`;
}

function buildHistoricalPlayerFacingTotalJql(projectKey, dateKey) {
  if (!isSpaceProject(projectKey)) {
    throw new Error("Player-Facing Defect Concentration is currently scoped only to SPACE.");
  }

  return buildHistoricalOpenBugsModeJql(projectKey, dateKey, "LIVE");
}

function buildHistoricalPlayerFacingJql(projectKey, dateKey) {
  return [
    buildHistoricalPlayerFacingTotalJql(projectKey, dateKey),
    buildPlayerFacingLabelClause(),
  ].join("\nAND ");
}

function buildPlayerFacingLabelClause() {
  return `labels in (${playerFacingLabels.map((label) => `"${escapeJqlString(label)}"`).join(", ")})`;
}

function buildHistoricalSpaceOpenBugsJql(dateKey) {
  const dateTime = `${dateKey} 23:59`;
  return [
    "project = SPACE",
    "AND issuetype = Bug",
    `AND created <= "${dateTime}"`,
    "AND status != Archived",
    'AND (component != "Toolbox" OR component IS EMPTY)',
    `AND (resolutiondate IS EMPTY OR resolutiondate > "${dateTime}")`,
  ].join("\n");
}

function buildHistoricalPriorityJql(projectKey, dateKey, mode, priorityKey) {
  const buckets = getPriorityBucketsForProject(projectKey);
  const priority = buckets.find((item) => item.key === priorityKey);
  const priorityClause = priorityKey === "none"
    ? isScrabbleProject(projectKey) || isWofProject(projectKey)
      ? `(priority IS EMPTY OR priority NOT IN (${buckets
        .filter((bucket) => bucket.key !== "none")
        .flatMap((bucket) => bucket.jiraPriorities || [bucket.jiraPriority])
        .map((name) => `"${escapeJqlString(name)}"`)
        .join(", ")}))`
      : "priority IS EMPTY"
    : priority?.jiraPriorities?.length
      ? `priority IN (${priority.jiraPriorities.map((name) => `"${escapeJqlString(name)}"`).join(", ")})`
      : `priority = "${escapeJqlString(priority?.jiraPriority || priority?.label || String(priorityKey).toUpperCase())}"`;
  return `${buildHistoricalOpenBugsModeJql(projectKey, dateKey, mode)} AND ${priorityClause}`;
}

function buildHistoricalAgeBucketJql(projectKey, dateKey, mode, bucketKey) {
  const bucketClause = buildAgeBucketCreatedClause(dateKey, bucketKey);
  return `${buildHistoricalOpenBugsModeJql(projectKey, dateKey, mode)} AND ${bucketClause}`;
}

function buildHistoricalPriorityAgeJql(projectKey, dateKey, mode, priorityKey, bucketKey) {
  const priority = getPriorityAgePrioritiesForProject(projectKey).find((item) => item.key === priorityKey);
  if (!priority) {
    throw new Error(`Unknown priority bucket ${priorityKey}.`);
  }

  const priorityClause = priority.jiraPriorities?.length
    ? `priority IN (${priority.jiraPriorities.map((name) => `"${escapeJqlString(name)}"`).join(", ")})`
    : `priority = "${escapeJqlString(priority.jiraPriority)}"`;

  if (isSpaceProject(projectKey) || isScrabbleProject(projectKey) || isWofProject(projectKey)) {
    return [
      buildHistoricalOpenBugsModeJql(projectKey, dateKey, mode),
      priorityClause,
      buildAgeBucketCreatedClause(dateKey, bucketKey),
    ].join(" AND ");
  }

  return [
    buildHistoricalOpenBugsModeJql(projectKey, dateKey, mode),
    buildExcludedOpenBugStatusesClause(),
    priorityClause,
    buildAgeBucketCreatedClause(dateKey, bucketKey),
  ].join(" AND ");
}

function buildHistoricalComponentHotspotJql(projectKey, dateKey) {
  if (isSpaceProject(projectKey)) {
    return `${buildHistoricalSpaceOpenBugsJql(dateKey)}\nAND ${buildSpaceModeClassificationClause("LIVE")}`;
  }

  const dateTime = `${dateKey} 23:59`;
  return [
    `project = "${escapeJqlString(projectKey)}"`,
    'issuetype = "Bug"',
    `created <= "${dateTime}"`,
    `(resolutiondate IS EMPTY OR resolutiondate > "${dateTime}")`,
    "fixVersion IN releasedVersions()",
  ].join(" AND ");
}

function buildExcludedOpenBugStatusesClause() {
  const excludedStatuses = [
    "Done",
    "Closed",
    "Resolved",
    "Archived",
    "Invalid",
    "Duplicate",
    "Won't Fix",
  ].map((status) => `"${escapeJqlString(status)}"`).join(", ");
  return `status NOT IN (${excludedStatuses})`;
}

function buildAgeBucketCreatedClause(dateKey, bucketKey) {
  const date30 = `${getDateKey(new Date(parseDateKey(dateKey).getTime() - 30 * dayMs))} 23:59`;
  const date90 = `${getDateKey(new Date(parseDateKey(dateKey).getTime() - 90 * dayMs))} 23:59`;
  const date180 = `${getDateKey(new Date(parseDateKey(dateKey).getTime() - 180 * dayMs))} 23:59`;

  if (bucketKey === "d180Plus") {
    return `created <= "${date180}"`;
  }

  if (bucketKey === "d90To180") {
    return `created > "${date180}" AND created <= "${date90}"`;
  }

  if (bucketKey === "d30To90") {
    return `created > "${date90}" AND created <= "${date30}"`;
  }

  return `created > "${date30}"`;
}

function getAgeBucketKeyFromCreated(createdValue, dateKey) {
  const createdDate = normalizeStoredDateKey(String(createdValue || "").slice(0, 10));
  if (!createdDate) {
    return "";
  }

  const ageInDays = differenceInDays(dateKey, createdDate);
  if (ageInDays >= 180) {
    return "d180Plus";
  }
  if (ageInDays >= 90) {
    return "d90To180";
  }
  if (ageInDays >= 30) {
    return "d30To90";
  }
  return "lt30";
}

function buildCreatedBugsJql(projectKey, dateKey, mode) {
  const dayStart = `${dateKey} 00:00`;
  const dayEnd = `${dateKey} 23:59`;
  if (isSpaceProject(projectKey)) {
    return [
      "project = SPACE",
      "AND issuetype = Bug",
      "AND status != Archived",
      'AND (component != "Toolbox" OR component IS EMPTY)',
      `AND created >= "${dayStart}"`,
      `AND created <= "${dayEnd}"`,
      `AND ${buildSpaceModeClassificationClause(mode)}`,
    ].join("\n");
  }

  if (isScrabbleProject(projectKey)) {
    return [
      "project = SCR",
      getScrabbleProductClause(projectKey),
      "issuetype = Bug",
      `created >= "${dayStart}"`,
      `created <= "${dayEnd}"`,
      buildScrabbleModeClassificationClause(mode, projectKey),
    ].join(" AND ");
  }

  if (isWofProject(projectKey)) {
    return [
      buildWofBugScopeJql(),
      `created >= "${dayStart}"`,
      `created <= "${dayEnd}"`,
      buildWofModeClassificationClause(mode),
    ].join(" AND ");
  }

  return `project = "${escapeJqlString(projectKey)}" AND issuetype = "Bug" AND created >= "${dayStart}" AND created <= "${dayEnd}"`;
}

async function buildCreatedBugsJqlForProject(projectKey, dateKey, mode) {
  if (isDiceProject(projectKey)) {
    const dayStart = `${normalizeDateKey(dateKey)} 00:00`;
    const dayEnd = `${normalizeDateKey(dateKey)} 23:59`;
    const releaseContext = await getDiceReleaseContext(projectKey);
    return [
      `project = "${escapeJqlString(normalizeProjectKey(projectKey))}"`,
      'issuetype = "Bug"',
      "status != Archived",
      `created >= "${dayStart}"`,
      `created <= "${dayEnd}"`,
      buildDiceModeClassificationClause(mode, releaseContext),
    ].join(" AND ");
  }

  return buildCreatedBugsJql(projectKey, dateKey, mode);
}

function buildResolvedBugsJql(projectKey, dateKey, mode) {
  const dayStart = `${dateKey} 00:00`;
  const dayEnd = `${dateKey} 23:59`;
  if (isSpaceProject(projectKey)) {
    return [
      "project = SPACE",
      "AND issuetype = Bug",
      "AND status != Archived",
      'AND (component != "Toolbox" OR component IS EMPTY)',
      `AND resolutiondate >= "${dayStart}"`,
      `AND resolutiondate <= "${dayEnd}"`,
      `AND ${buildSpaceModeClassificationClause(mode)}`,
    ].join("\n");
  }

  if (isScrabbleProject(projectKey)) {
    return [
      "project = SCR",
      getScrabbleProductClause(projectKey),
      "issuetype = Bug",
      `resolutiondate >= "${dayStart}"`,
      `resolutiondate <= "${dayEnd}"`,
      buildScrabbleModeClassificationClause(mode, projectKey),
    ].join(" AND ");
  }

  if (isWofProject(projectKey)) {
    return [
      buildWofBugScopeJql(),
      `resolutiondate >= "${dayStart}"`,
      `resolutiondate <= "${dayEnd}"`,
      buildWofModeClassificationClause(mode),
    ].join(" AND ");
  }

  return `project = "${escapeJqlString(projectKey)}" AND issuetype = "Bug" AND resolutiondate >= "${dayStart}" AND resolutiondate <= "${dayEnd}"`;
}

async function buildResolvedBugsJqlForProject(projectKey, dateKey, mode) {
  if (isDiceProject(projectKey)) {
    const dayStart = `${normalizeDateKey(dateKey)} 00:00`;
    const dayEnd = `${normalizeDateKey(dateKey)} 23:59`;
    const releaseContext = await getDiceReleaseContext(projectKey);
    return [
      `project = "${escapeJqlString(normalizeProjectKey(projectKey))}"`,
      'issuetype = "Bug"',
      "status != Archived",
      `resolutiondate >= "${dayStart}"`,
      `resolutiondate <= "${dayEnd}"`,
      buildDiceModeClassificationClause(mode, releaseContext),
    ].join(" AND ");
  }

  return buildResolvedBugsJql(projectKey, dateKey, mode);
}

function buildResolvedCycleTimeJql(projectKey, dateKey, mode) {
  const dayStart = `${dateKey} 00:00`;
  const dayEnd = `${dateKey} 23:59`;
  if (isSpaceProject(projectKey)) {
    return [
      "project = SPACE",
      "AND issuetype = Bug",
      "AND status != Archived",
      'AND (component != "Toolbox" OR component IS EMPTY)',
      `AND resolutiondate >= "${dayStart}"`,
      `AND resolutiondate <= "${dayEnd}"`,
      `AND ${buildSpaceModeClassificationClause(mode)}`,
    ].join("\n");
  }

  if (isScrabbleProject(projectKey) || isWofProject(projectKey)) {
    return buildResolvedBugsJql(projectKey, dateKey, mode);
  }

  const fixVersionClause = normalizeMode(mode) === "LIVE"
    ? "fixVersion IN releasedVersions()"
    : "fixVersion IN unreleasedVersions()";
  return `project = "${escapeJqlString(projectKey)}" AND issuetype = "Bug" AND status != Archived AND resolutiondate >= "${dayStart}" AND resolutiondate <= "${dayEnd}" AND ${fixVersionClause}`;
}

async function buildResolvedCycleTimeJqlForProject(projectKey, dateKey, mode) {
  if (isDiceProject(projectKey)) {
    return buildResolvedBugsJqlForProject(projectKey, dateKey, mode);
  }

  return buildResolvedCycleTimeJql(projectKey, dateKey, mode);
}

function buildFixQualityClosedJql(projectKey, mode, dateKey) {
  return [
    buildFixQualityBaseJql(projectKey, mode),
    `status CHANGED TO (${formatJqlList(getFixQualityCompletedStatuses(projectKey))}) DURING (${formatJqlDateRange(dateKey)})`,
  ].join(" AND ");
}

function buildFixQualityReopenedJql(projectKey, mode, dateKey) {
  return [
    buildFixQualityBaseJql(projectKey, mode),
    `status CHANGED FROM (${formatJqlList(getFixQualityCompletedStatuses(projectKey))}) TO (${formatJqlList(getFixQualityReopenedStatuses(projectKey))}) DURING (${formatJqlDateRange(dateKey)})`,
  ].join(" AND ");
}

function getFixQualityCompletedStatuses(projectKey) {
  if (isSpaceProject(projectKey)) {
    return spaceFixQualityCompletedStatuses;
  }
  if (isDiceProject(projectKey)) {
    return diceFixQualityCompletedStatuses;
  }
  if (isWofProject(projectKey)) {
    return wofFixQualityCompletedStatuses;
  }
  return isScrabbleProject(projectKey)
    ? scrabbleFixQualityCompletedStatuses
    : fixQualityCompletedStatuses;
}

function getFixQualityReopenedStatuses(projectKey) {
  if (isSpaceProject(projectKey)) {
    return spaceFixQualityReopenedStatuses;
  }
  if (isDiceProject(projectKey)) {
    return diceFixQualityReopenedStatuses;
  }
  if (isWofProject(projectKey)) {
    return wofFixQualityReopenedStatuses;
  }
  return isScrabbleProject(projectKey)
    ? scrabbleFixQualityReopenedStatuses
    : fixQualityReopenedStatuses;
}

function buildFixQualityBaseJql(projectKey, mode) {
  if (isSpaceProject(projectKey)) {
    return [
      "project = SPACE",
      "issuetype = Bug",
      'status != "Archived"',
      '(component != "Toolbox" OR component IS EMPTY)',
      buildSpaceModeClassificationClause(mode),
    ].join(" AND ");
  }

  const fixVersionClause = normalizeMode(mode) === "LIVE"
    ? "fixVersion IN releasedVersions()"
    : "fixVersion IN unreleasedVersions()";
  return `project = "${escapeJqlString(projectKey)}" AND issuetype = "Bug" AND status != Archived AND ${fixVersionClause}`;
}

async function buildFixQualityBaseJqlForProject(projectKey, mode) {
  if (isDiceProject(projectKey)) {
    const releaseContext = await getDiceReleaseContext(projectKey);
    return [
      `project = "${escapeJqlString(normalizeProjectKey(projectKey))}"`,
      "issuetype = Bug",
      'status != "Archived"',
      buildDiceModeClassificationClause(mode, releaseContext),
    ].join(" AND ");
  }

  if (isScrabbleProject(projectKey)) {
    return [
      buildScrabbleBugScopeJql(projectKey),
      'AND status != "Archived"',
      `AND ${buildScrabbleModeClassificationClause(mode, projectKey)}`,
    ].join("\n");
  }

  if (isWofProject(projectKey)) {
    return [
      buildWofBugScopeJql(),
      'status != "Archived"',
      buildWofModeClassificationClause(mode),
    ].join(" AND ");
  }

  return buildFixQualityBaseJql(projectKey, mode);
}

async function buildFixQualityClosedJqlForProject(projectKey, mode, dateKey) {
  return [
    await buildFixQualityBaseJqlForProject(projectKey, mode),
    `status CHANGED TO (${formatJqlList(getFixQualityCompletedStatuses(projectKey))}) DURING (${formatJqlDateRange(dateKey)})`,
  ].join(" AND ");
}

async function buildFixQualityReopenedJqlForProject(projectKey, mode, dateKey) {
  return [
    await buildFixQualityBaseJqlForProject(projectKey, mode),
    `status CHANGED FROM (${formatJqlList(getFixQualityCompletedStatuses(projectKey))}) TO (${formatJqlList(getFixQualityReopenedStatuses(projectKey))}) DURING (${formatJqlDateRange(dateKey)})`,
  ].join(" AND ");
}

function buildResolutionOutcomeResolvedJql(projectKey, dateKey) {
  if (isDiceProject(projectKey)) {
    return [
      `project = "${escapeJqlString(normalizeProjectKey(projectKey))}"`,
      "issuetype = Bug",
      "resolution is not EMPTY",
      `resolutiondate <= "${normalizeDateKey(dateKey)} 23:59"`,
      'status != "Archived"',
    ].join(" AND ");
  }

  if (isScrabbleProject(projectKey)) {
    return [
      "project = SCR",
      getScrabbleProductClause(projectKey),
      "issuetype = Bug",
      "resolution is not EMPTY",
      `resolutiondate <= "${normalizeDateKey(dateKey)} 23:59"`,
      buildScrabbleModeClassificationClause("DEV", projectKey),
    ].join(" AND ");
  }

  if (isWofProject(projectKey)) {
    return [
      buildWofBugScopeJql(),
      "resolution is not EMPTY",
      `resolutiondate <= "${normalizeDateKey(dateKey)} 23:59"`,
      buildWofModeClassificationClause("DEV"),
    ].join(" AND ");
  }

  if (!isSpaceProject(projectKey)) {
    throw new Error("Resolution Outcome Health is currently scoped only to supported DEV projects.");
  }

  return [
    "project = SPACE",
    "issuetype = Bug",
    "resolution is not EMPTY",
    `resolutiondate <= "${normalizeDateKey(dateKey)} 23:59"`,
    'status != "Archived"',
    '(component != "Toolbox" OR component IS EMPTY)',
    buildSpaceModeClassificationClause("DEV"),
  ].join(" AND ");
}

function buildLeakageCandidateJql(selectedRelease, cutoffDateKey) {
  const releaseDate = selectedRelease.releaseDate;
  const cutoffDate = normalizeDateKey(cutoffDateKey);
  const projectKey = normalizeProjectKey(selectedRelease?.projectKey || spaceProjectKey);
  const mode = normalizeMode(selectedRelease?.mode || "LIVE");
  if (isDiceProject(projectKey)) {
    const anchorDate = mode === "DEV" ? selectedRelease.lockdownDate : releaseDate;
    const startDate = getDateKey(new Date(parseDateKey(anchorDate).getTime() + dayMs));
    const endDate = mode === "DEV" && releaseDate < cutoffDate ? releaseDate : cutoffDate;
    return [
      `project = "${escapeJqlString(projectKey)}"`,
      "issuetype = Bug",
      `affectedVersion = "${escapeJqlString(selectedRelease.name)}"`,
      `created >= "${startDate} 00:00"`,
      `created <= "${endDate} 23:59"`,
      'component NOT IN ("Toolbox")',
      "(labels NOT IN (backtracking) OR labels IS EMPTY)",
    ].join(" AND ");
  }

  if (isScrabbleProject(projectKey)) {
    const anchorDate = mode === "DEV" ? selectedRelease.lockdownDate : releaseDate;
    const startDate = getDateKey(new Date(parseDateKey(anchorDate).getTime() + dayMs));
    const endDate = mode === "DEV" && releaseDate < cutoffDate ? releaseDate : cutoffDate;
    return [
      "project = SCR",
      getScrabbleProductClause(projectKey),
      "issuetype = Bug",
      `affectedVersion = "${escapeJqlString(selectedRelease.name)}"`,
      `created >= "${startDate} 00:00"`,
      `created <= "${endDate} 23:59"`,
    ].join(" AND ");
  }

  if (isWofProject(projectKey)) {
    return [
      buildWofBugScopeJql(),
      `affectedVersion = "${escapeJqlString(selectedRelease.name)}"`,
      `created >= "${releaseDate} 00:00"`,
      `created <= "${cutoffDate} 23:59"`,
    ].join(" AND ");
  }

  return [
    "project = SPACE",
    "issuetype = Bug",
    `affectedVersion = "${escapeJqlString(selectedRelease.name)}"`,
    `${spaceEnvironmentField} IN choiceOption("LIVE")`,
    '("Bug found during[Dropdown]" != "Pre-Live (Live Ops)" OR "Bug found during[Dropdown]" IS EMPTY)',
    `created >= "${releaseDate} 00:00"`,
    `created <= "${cutoffDate} 23:59"`,
    'component NOT IN ("Toolbox")',
    "(labels NOT IN (backtracking) OR labels IS EMPTY)",
  ].join(" AND ");
}

function buildLeakageDenominatorJql(selectedRelease) {
  const projectKey = normalizeProjectKey(selectedRelease?.projectKey || spaceProjectKey);
  const mode = normalizeMode(selectedRelease?.mode || "LIVE");
  const denominatorDate = mode === "DEV" && (isDiceProject(projectKey) || isScrabbleProject(projectKey))
    ? selectedRelease.lockdownDate
    : selectedRelease.releaseDate;
  const clauses = [
    isScrabbleProject(projectKey) ? "project = SCR" : `project = "${escapeJqlString(projectKey)}"`,
    "issuetype = Bug",
    `affectedVersion = "${escapeJqlString(selectedRelease.name)}"`,
    `created <= "${denominatorDate} 23:59"`,
  ];
  if (isScrabbleProject(projectKey)) {
    clauses.splice(1, 0, getScrabbleProductClause(projectKey));
  } else if (!isWofProject(projectKey)) {
    clauses.push('component NOT IN ("Toolbox")', "(labels NOT IN (backtracking) OR labels IS EMPTY)");
  }
  return clauses.join(" AND ");
}

function formatJqlList(values) {
  return values.map((value) => `"${escapeJqlString(value)}"`).join(", ");
}

function formatJqlDateRange(dateKey) {
  return `"${dateKey} 00:00", "${dateKey} 23:59"`;
}

function escapeJqlString(value) {
  return String(value || "").replace(/[\\"]/g, "\\$&");
}

function buildJiraSearchUrl(jql) {
  if (!process.env.JIRA_BASE_URL) {
    return null;
  }

  const baseUrl = process.env.JIRA_BASE_URL.replace(/\/+$/, "");
  return `${baseUrl}/issues/?jql=${encodeURIComponent(jql)}`;
}

function hasJiraCredentials() {
  return Boolean(process.env.JIRA_BASE_URL && process.env.JIRA_TOKEN);
}

function shouldUseLiveJira() {
  const dataSource = (process.env.PROJECT_Q_DATA_SOURCE || "auto").toLowerCase();
  if (dataSource === "mock" || dataSource === "demo") {
    return false;
  }

  return hasJiraCredentials();
}

function normalizeEnvKey(value) {
  return String(value || "").toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

function rateValue(value, thresholds) {
  for (const rating of ["green", "yellow", "orange", "red"]) {
    const range = thresholds[rating];
    const min = range.min ?? Number.NEGATIVE_INFINITY;
    const max = range.max ?? Number.POSITIVE_INFINITY;

    if (value >= min && value <= max) {
      return toTitleCase(rating);
    }
  }

  return "Unrated";
}

function getStaticOneLiner(kpiId, rating) {
  if (!rating) {
    return "Data not available";
  }

  return data.aiExamples[`${kpiId}:${rating.toLowerCase()}`]
    || `${rating} status is based on the configured threshold for this KPI.`;
}

function getMockOpenBugCount(game, mode) {
  const baseValues = {
    "1": 742,
    "2": 875,
    "3": 932,
    "4": 1048,
    "5": 812,
  };

  const fallback = 760 + Number(game.id || 0) * 37;
  const liveOffset = mode === "LIVE" ? -28 : 0;
  return Math.max(0, (baseValues[game.id] || fallback) + liveOffset);
}

function buildMockTrend(game, mode, currentValue, rangeInMonths = defaultTrendMonths) {
  const today = new Date();
  const start = addMonths(today, -rangeInMonths);
  const days = Math.max(2, Math.round((today.getTime() - start.getTime()) / dayMs));
  const points = [];
  const seed = Number(game.id || 1) * (mode === "LIVE" ? 7 : 11);
  const amplitude = Math.max(22, Math.round(currentValue * 0.08));

  for (let index = 0; index <= days; index += 1) {
    const date = new Date(start.getTime() + index * dayMs);
    const progress = index / days;
    const wave = Math.round(Math.sin(seed + index / 11) * amplitude);
    const smallerWave = Math.round(Math.cos(seed / 2 + index / 5) * Math.max(6, amplitude / 3));
    const drift = Math.round((progress - 1) * Math.max(30, currentValue * 0.1));
    points.push({
      date: getDateKey(date),
      value: Math.max(0, currentValue + drift + wave + smallerWave),
    });
  }

  points[points.length - 1].value = currentValue;
  return points;
}

async function getOpenBugLiveDevTrend(game, rangeInMonths = defaultTrendMonths) {
  if (!shouldUseLiveDataForGame(game)) {
    const totalCurrentValue = getMockOpenBugCount(game, "DEV");
    const liveCurrentValue = Math.round(totalCurrentValue * 0.72);
    const devCurrentValue = Math.max(0, totalCurrentValue - liveCurrentValue);
    const liveTrend = buildMockTrend(game, "LIVE", liveCurrentValue, rangeInMonths);
    const devTrend = buildMockTrend(game, "DEV", devCurrentValue, rangeInMonths);
    return combineLiveDevTrend(liveTrend, devTrend);
  }

  const readerRoute = getReaderDashboardRoute(game, "open-defect-load", "LIVE");
  if (readerRoute?.provider === "stumble-guys") {
    const [liveTrend, devTrend] = await Promise.all([
      getStumbleGuysReaderOpenBugTrend("LIVE", rangeInMonths),
      getStumbleGuysReaderOpenBugTrend("DEV", rangeInMonths),
    ]);
    return combineLiveDevTrend(liveTrend.dataPoints, devTrend.dataPoints);
  }

  if (readerRoute?.provider === "dice-with-buddies") {
    const [liveTrend, devTrend] = await Promise.all([
      getDiceWithBuddiesReaderOpenBugTrend("LIVE", rangeInMonths),
      getDiceWithBuddiesReaderOpenBugTrend("DEV", rangeInMonths),
    ]);
    return combineLiveDevTrend(liveTrend.dataPoints, devTrend.dataPoints);
  }
  if (isScrabbleReaderProvider(readerRoute)) {
    const [liveTrend, devTrend] = await Promise.all([
      getScrabbleGoReaderOpenBugTrend("LIVE", rangeInMonths, readerRoute.provider),
      getScrabbleGoReaderOpenBugTrend("DEV", rangeInMonths, readerRoute.provider),
    ]);
    return combineLiveDevTrend(liveTrend.dataPoints, devTrend.dataPoints);
  }

  if (isSpaceProject(game.jiraProjectKey)) {
    assertSuccessfulSpaceLiveDevRun(await ensureSpaceLiveDevDailySnapshot());
  }

  await Promise.all([
    ensureModeSnapshotHistory(game, "LIVE", rangeInMonths),
    ensureModeSnapshotHistory(game, "DEV", rangeInMonths),
  ]);

  const [liveSnapshots, devSnapshots] = await Promise.all([
    getSnapshots(getModeSnapshotKey(game.jiraProjectKey, "LIVE"), rangeInMonths),
    getSnapshots(getModeSnapshotKey(game.jiraProjectKey, "DEV"), rangeInMonths),
  ]);

  return combineLiveDevTrend(
    liveSnapshots.map((snapshot) => ({ date: snapshot.date, value: snapshot.count })),
    devSnapshots.map((snapshot) => ({ date: snapshot.date, value: snapshot.count })),
  );
}

async function getOpenBugLiveDevSnapshot(game, snapshotDate) {
  if (!shouldUseLiveDataForGame(game)) {
    const totalCurrentValue = getMockOpenBugCount(game, "DEV");
    const live = Math.round(totalCurrentValue * 0.72);
    const dev = Math.max(0, totalCurrentValue - live);
    return {
      date: normalizeDateKey(snapshotDate),
      live,
      dev,
      available: true,
    };
  }

  const readerRoute = getReaderDashboardRoute(game, "open-defect-load", "LIVE");
  if (readerRoute?.provider === "stumble-guys") {
    const [live, dev] = await Promise.all([
      getStumbleGuysReaderOpenBugSnapshotDashboardData("LIVE", snapshotDate),
      getStumbleGuysReaderOpenBugSnapshotDashboardData("DEV", snapshotDate),
    ]);
    return {
      date: normalizeDateKey(snapshotDate),
      live: live.snapshotValue,
      dev: dev.snapshotValue,
      available: live.snapshotAvailable && dev.snapshotAvailable,
    };
  }

  if (readerRoute?.provider === "dice-with-buddies") {
    const [live, dev] = await Promise.all([
      getDiceWithBuddiesReaderOpenBugSnapshotDashboardData("LIVE", snapshotDate),
      getDiceWithBuddiesReaderOpenBugSnapshotDashboardData("DEV", snapshotDate),
    ]);
    return {
      date: normalizeDateKey(snapshotDate),
      live: live.snapshotValue,
      dev: dev.snapshotValue,
      available: live.snapshotAvailable && dev.snapshotAvailable,
    };
  }
  if (isScrabbleReaderProvider(readerRoute)) {
    const [live, dev] = await Promise.all([
      getScrabbleGoReaderOpenBugSnapshotDashboardData("LIVE", snapshotDate, readerRoute.provider),
      getScrabbleGoReaderOpenBugSnapshotDashboardData("DEV", snapshotDate, readerRoute.provider),
    ]);
    return { date: normalizeDateKey(snapshotDate), live: live.snapshotValue, dev: dev.snapshotValue, available: live.snapshotAvailable && dev.snapshotAvailable };
  }

  if (isSpaceProject(game.jiraProjectKey)) {
    assertSuccessfulSpaceLiveDevRun(await ensureSpaceLiveDevDailySnapshot());
  }

  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  if (isScrabbleProject(projectKey) || isWofProject(projectKey)) {
    await Promise.all([
      ensureModeSnapshotDate(game, "LIVE", snapshotDate),
      ensureModeSnapshotDate(game, "DEV", snapshotDate),
    ]);
  }
  const [liveSnapshot, devSnapshot] = await Promise.all([
    getSnapshot(getModeSnapshotKey(projectKey, "LIVE"), snapshotDate),
    getSnapshot(getModeSnapshotKey(projectKey, "DEV"), snapshotDate),
  ]);

  const live = liveSnapshot?.count;
  const dev = devSnapshot?.count;

  return {
    date: normalizeDateKey(snapshotDate),
    live: Number.isFinite(Number(live)) ? Number(live) : null,
    dev: Number.isFinite(Number(dev)) ? Number(dev) : null,
    available: Number.isFinite(Number(live)) && Number.isFinite(Number(dev)),
  };
}

async function getCreatedResolvedTrend(game, mode, rangeInMonths = defaultTrendMonths) {
  if (!shouldUseLiveDataForGame(game)) {
    return buildMockCreatedResolvedTrend(game, rangeInMonths);
  }

  const readerRoute = getReaderDashboardRoute(game, "created-resolved", mode);
  if (readerRoute?.provider === "stumble-guys") {
    return getStumbleGuysReaderCreatedResolvedTrend(mode, rangeInMonths);
  }
  if (readerRoute?.provider === "dice-with-buddies") {
    return getDiceWithBuddiesReaderCreatedResolvedTrend(mode, rangeInMonths);
  }
  if (isScrabbleReaderProvider(readerRoute)) return getScrabbleGoReaderCreatedResolvedTrend(mode, rangeInMonths, readerRoute.provider);

  await ensureCreatedResolvedHistory(game, mode, rangeInMonths);
  const snapshots = await getCreatedResolvedSnapshots(game.jiraProjectKey, mode, rangeInMonths);

  return snapshots.map((snapshot) => ({
    date: snapshot.date,
    created: snapshot.created,
    resolved: snapshot.resolved,
  }));
}

async function getCreatedResolvedSnapshot(game, mode, snapshotDate) {
  if (!shouldUseLiveDataForGame(game)) {
    const mockPoint = buildMockCreatedResolvedTrend(game, 1).at(-1);
    return {
      date: normalizeDateKey(snapshotDate),
      created: mockPoint.created,
      resolved: mockPoint.resolved,
      available: true,
    };
  }

  const readerRoute = getReaderDashboardRoute(game, "created-resolved", mode);
  if (readerRoute?.provider === "stumble-guys") {
    return getStumbleGuysReaderCreatedResolvedSnapshot(mode, snapshotDate);
  }
  if (readerRoute?.provider === "dice-with-buddies") {
    return getDiceWithBuddiesReaderCreatedResolvedSnapshot(mode, snapshotDate);
  }
  if (isScrabbleReaderProvider(readerRoute)) return getScrabbleGoReaderCreatedResolvedSnapshot(mode, snapshotDate, readerRoute.provider);

  await ensureCreatedResolvedDate(game, mode, snapshotDate);
  const snapshot = await getCreatedResolvedSnapshotRecord(game.jiraProjectKey, mode, snapshotDate);

  return {
    date: normalizeDateKey(snapshotDate),
    created: snapshot?.created ?? null,
    resolved: snapshot?.resolved ?? null,
    available: Boolean(snapshot),
  };
}

async function getPriorityTrend(game, mode, rangeInMonths = defaultTrendMonths) {
  if (!shouldUseLiveDataForGame(game)) {
    return buildMockPriorityTrend(game, mode, rangeInMonths);
  }

  const readerRoute = getReaderDashboardRoute(game, "priority", mode);
  if (readerRoute?.provider === "stumble-guys") {
    return getStumbleGuysReaderPriorityTrend(mode, rangeInMonths);
  }
  if (readerRoute?.provider === "dice-with-buddies") {
    return getDiceWithBuddiesReaderPriorityTrend(mode, rangeInMonths);
  }
  if (isScrabbleReaderProvider(readerRoute)) return getScrabbleGoReaderPriorityTrend(mode, rangeInMonths, readerRoute.provider);

  await ensurePriorityHistory(game, mode, rangeInMonths);
  return getPrioritySnapshots(game.jiraProjectKey, mode, rangeInMonths);
}

async function getPrioritySnapshot(game, mode, snapshotDate) {
  if (!shouldUseLiveDataForGame(game)) {
    const mockPoint = buildMockPriorityTrend(game, mode, 1).at(-1);
    return {
      ...mockPoint,
      available: true,
    };
  }

  const readerRoute = getReaderDashboardRoute(game, "priority", mode);
  if (readerRoute?.provider === "stumble-guys") {
    return getStumbleGuysReaderPrioritySnapshot(mode, snapshotDate);
  }
  if (readerRoute?.provider === "dice-with-buddies") {
    return getDiceWithBuddiesReaderPrioritySnapshot(mode, snapshotDate);
  }
  if (isScrabbleReaderProvider(readerRoute)) return getScrabbleGoReaderPrioritySnapshot(mode, snapshotDate, readerRoute.provider);

  await ensurePriorityDate(game, mode, snapshotDate);
  const snapshot = await getPrioritySnapshotRecord(game.jiraProjectKey, mode, snapshotDate);

  return snapshot ? {
    ...snapshot,
    available: true,
  } : {
    date: normalizeDateKey(snapshotDate),
    available: false,
  };
}

// Reader-backed Open Defect Load history. These keys deliberately differ from
// SPACE's legacy snapshot series: a Reader-mode chart can never read or fill
// from snapshots calculated with Project Q's former DEV/LIVE rule.
function getStumbleGuysReaderOpenDefectSnapshotKey(mode) {
  return `${spaceProjectKey}:${normalizeMode(mode)}:${spaceReaderOpenDefectSnapshotVersion.toUpperCase()}`;
}

async function getStumbleGuysReaderOpenBugSnapshot(mode, dateKey) {
  const date = normalizeDateKey(dateKey);
  const facts = await getStumbleGuysReaderHistory(mode, date, date, { metrics: ["open"] });
  assertAvailableStumbleGuysReaderHistory(facts, mode);
  return { date, count: Number(facts.points?.[0]?.open?.issueCount) || 0 };
}

async function getStumbleGuysReaderHistory(context, from, to, {
  metrics = ["open", "created", "resolved", "priority", "criticality"],
  ageBuckets: requestedAgeBuckets = [],
  gameAreaIds = null,
} = {}) {
  return getReaderHistory("stumble-guys", context, from, to, {
    metrics,
    ageBuckets: requestedAgeBuckets,
    gameAreaIds,
  });
}

async function getReaderHistory(readerGame, context, from, to, {
  metrics = ["open", "created", "resolved", "priority", "criticality"],
  ageBuckets = [],
  gameAreaIds = null,
} = {}) {
  return getReaderIssueFacts({
    game: readerGame,
    context: normalizeMode(context),
    from: normalizeDateKey(from),
    to: normalizeDateKey(to),
    classificationPerspective: "CURRENT",
    // The Reader result is an aggregate-only factual series. Project Q uses
    // its counts to draw charts but never rebuilds the Jira scope.
    metrics,
    ageBuckets,
    gameAreaIds,
  });
}

async function getDiceWithBuddiesReaderHistory(context, from, to, options = {}) {
  const request = () => getReaderHistory("dice-with-buddies", context, from, to, options);
  const response = await request();
  // Keep the configured Reader source authoritative. A single retry covers a
  // transient Jira transport failure without consulting Project Q's legacy
  // query path; persistent failures remain explicit to the user.
  if (
    response?.availability === "UNAVAILABLE"
    && response?.unavailableReasons?.some((reason) => /fetch failed/i.test(String(reason)))
  ) {
    return request();
  }
  return response;
}

function getDiceWithBuddiesReaderPriorityDimensions() {
  const catalog = getReaderPriorityDimensions("dice-with-buddies");
  if (catalog.availability !== "AVAILABLE") throw new Error(catalog.unavailableReasons?.[0] || "Project Reader Dice priority catalog is unavailable.");
  return catalog.dimensions;
}

function assertAvailableDiceReaderHistory(response, context) {
  if (response?.availability === "AVAILABLE") return;
  const reason = response?.unavailableReasons?.[0] || "no factual response";
  if (/\b401\b/.test(reason)) {
    throw new Error(
      "Project Reader could not authorize Dice with Buddies Jira access (401). "
        + "Verify the shared JIRA_EMAIL and JIRA_API_TOKEN values, then restart Project Q."
    );
  }
  throw new Error(`Project Reader ${normalizeMode(context)} Dice history is unavailable: ${reason}`);
}

async function getDiceWithBuddiesReaderOpenBugTrend(mode, rangeInMonths) {
  const dates = getDateKeysInRange(rangeInMonths);
  const facts = await getDiceWithBuddiesReaderHistory(mode, dates[0], dates.at(-1), { metrics: ["open"] });
  assertAvailableDiceReaderHistory(facts, mode);
  return { source: "JIRA / Project Reader", dataPoints: facts.points.map((point) => ({ date: point.date, value: Number(point.open?.issueCount) || 0 })) };
}

async function getDiceWithBuddiesReaderOpenBugSnapshotDashboardData(mode, snapshotDate) {
  const date = normalizeDateKey(snapshotDate);
  const facts = await getDiceWithBuddiesReaderHistory(mode, date, date, { metrics: ["open"] });
  assertAvailableDiceReaderHistory(facts, mode);
  const value = Number(facts.points?.[0]?.open?.issueCount) || 0;
  return {
    source: "JIRA / Project Reader",
    dataPoints: [],
    latestPoint: { date, value },
    snapshotValue: value,
    snapshotAvailable: true,
  };
}

async function getDiceWithBuddiesReaderCreatedResolvedTrend(mode, rangeInMonths) {
  const dates = getDateKeysInRange(rangeInMonths);
  const facts = await getDiceWithBuddiesReaderHistory(mode, dates[0], dates.at(-1), { metrics: ["created", "resolved"] });
  assertAvailableDiceReaderHistory(facts, mode);
  return facts.points.map(adaptReaderCreatedResolvedPoint);
}

async function getDiceWithBuddiesReaderCreatedResolvedSnapshot(mode, dateKey) {
  const date = normalizeDateKey(dateKey);
  const facts = await getDiceWithBuddiesReaderHistory(mode, date, date, { metrics: ["created", "resolved"] });
  assertAvailableDiceReaderHistory(facts, mode);
  return { ...adaptReaderCreatedResolvedPoint(facts.points?.[0], { fallbackDate: date }), available: true };
}

function buildDiceWithBuddiesReaderPriorityPoint(point) {
  return {
    ...adaptReaderPriorityPoint(point, {
      priorityIdsByDashboardKey: {
        trivial: "TRIVIAL", p3: "MINOR", p2: "MAJOR", p1: "CRITICAL", p0: "BLOCKER",
      },
    }),
    date: normalizeDateKey(point?.date),
  };
}

async function getDiceWithBuddiesReaderPriorityTrend(mode, rangeInMonths) {
  const dates = getDateKeysInRange(rangeInMonths);
  const facts = await getDiceWithBuddiesReaderHistory(mode, dates[0], dates.at(-1), { metrics: ["open", "priority", "criticality"] });
  assertAvailableDiceReaderHistory(facts, mode);
  return facts.points.map(buildDiceWithBuddiesReaderPriorityPoint);
}

async function getDiceWithBuddiesReaderPrioritySnapshot(mode, dateKey) {
  const date = normalizeDateKey(dateKey);
  const facts = await getDiceWithBuddiesReaderHistory(mode, date, date, { metrics: ["open", "priority", "criticality"] });
  assertAvailableDiceReaderHistory(facts, mode);
  return { ...buildDiceWithBuddiesReaderPriorityPoint(facts.points?.[0] || { date }), available: true };
}

function buildDiceWithBuddiesReaderAgePoint(point) {
  return {
    ...adaptReaderAgingPoint(point, { bucketKeys: ageBuckets.map((bucket) => bucket.key) }),
    date: normalizeDateKey(point?.date),
  };
}

function buildDiceWithBuddiesReaderPriorityAgePoint(point) {
  const readerIds = { p0: "BLOCKER", p1: "CRITICAL", p2: "MAJOR", p3: "MINOR", trivial: "TRIVIAL" };
  return {
    ...adaptReaderPriorityAgingPoint(point, {
      dashboardPriorities: dicePriorityAgePriorities.map((priority) => priority.key),
      priorityIdsByDashboardKey: readerIds,
      bucketKeys: priorityAgeBuckets.map((bucket) => bucket.key),
    }),
    date: normalizeDateKey(point?.date),
  };
}

function buildDiceWithBuddiesReaderGameAreaPoint(point, dimensions = null) {
  return normalizeComponentHotspotSnapshot(adaptReaderGameAreas(point, {
    sourceField: "gameArea",
    sourceVersion: "project-reader-game-area-facts.v1",
    priorityIdsByDashboardKey: {
      p0: "BLOCKER", p1: "CRITICAL", p2: "MAJOR", p3: "MINOR", trivial: "TRIVIAL",
    },
    displayNameFor: (area) => getReaderGameAreaDisplayName(dimensions, area),
  }), diceProjectKey);
}

async function getDiceWithBuddiesReaderAgeDistributionTrend(mode, rangeInMonths) {
  const dates = getDateKeysInRange(rangeInMonths);
  const facts = await getDiceWithBuddiesReaderHistory(mode, dates[0], dates.at(-1), { metrics: ["open", "aging"], ageBuckets: readerAgeBucketDefinitions });
  assertAvailableDiceReaderHistory(facts, mode);
  return facts.points.map(buildDiceWithBuddiesReaderAgePoint);
}

async function getDiceWithBuddiesReaderAgeDistributionSnapshot(mode, dateKey) {
  const date = normalizeDateKey(dateKey);
  const facts = await getDiceWithBuddiesReaderHistory(mode, date, date, { metrics: ["open", "aging"], ageBuckets: readerAgeBucketDefinitions });
  assertAvailableDiceReaderHistory(facts, mode);
  return { ...buildDiceWithBuddiesReaderAgePoint(facts.points?.[0] || { date }), available: true };
}

async function getDiceWithBuddiesReaderPriorityAgeTrend(mode, rangeInMonths) {
  const dates = getDateKeysInRange(rangeInMonths);
  const facts = await getDiceWithBuddiesReaderHistory(mode, dates[0], dates.at(-1), { metrics: ["open", "priority", "aging"], ageBuckets: readerAgeBucketDefinitions });
  assertAvailableDiceReaderHistory(facts, mode);
  return buildPriorityAgeRiskTrend(facts.points.map(buildDiceWithBuddiesReaderPriorityAgePoint), dates, diceProjectKey);
}

async function getDiceWithBuddiesReaderPriorityAgeSnapshot(mode, dateKey) {
  const date = normalizeDateKey(dateKey);
  const facts = await getDiceWithBuddiesReaderHistory(mode, date, date, { metrics: ["open", "priority", "aging"], ageBuckets: readerAgeBucketDefinitions });
  assertAvailableDiceReaderHistory(facts, mode);
  return { ...buildDiceWithBuddiesReaderPriorityAgePoint(facts.points?.[0] || { date }), available: true };
}

function buildDiceWithBuddiesReaderCycleTimePoint(point) {
  return adaptReaderCycleTimePoint(point, {
    priorityIdsByDashboardKey: {
      p0: "BLOCKER", p1: "CRITICAL", p2: "MAJOR", p3: "MINOR", trivial: "TRIVIAL",
    },
  });
}

async function getDiceWithBuddiesReaderResolutionSpeedTrend(mode, rangeInMonths) {
  const dates = getDateKeysInRange(rangeInMonths);
  const facts = await getReaderCycleTimeFacts({ game: "dice-with-buddies", context: mode, from: dates[0], to: dates.at(-1), granularity: "day" });
  assertAvailableDiceReaderHistory(facts, mode);
  return facts.points.map(buildDiceWithBuddiesReaderCycleTimePoint);
}

async function getDiceWithBuddiesReaderResolutionSpeedSnapshot(mode, dateKey) {
  const date = normalizeDateKey(dateKey);
  const facts = await getReaderCycleTimeFacts({ game: "dice-with-buddies", context: mode, from: date, to: date, granularity: "day" });
  assertAvailableDiceReaderHistory(facts, mode);
  return { ...buildDiceWithBuddiesReaderCycleTimePoint(facts.points?.[0] || { date }), available: true };
}

async function getDiceWithBuddiesReaderFixQualityTrend(mode, rangeInMonths) {
  const dates = getDateKeysInRange(rangeInMonths);
  const facts = await getReaderLifecycleFacts({ game: "dice-with-buddies", context: mode, from: dates[0], to: dates.at(-1) });
  assertAvailableDiceReaderHistory(facts, mode);
  return buildReaderFixQualityFactSnapshots(facts.points);
}

async function getDiceWithBuddiesReaderFixQualitySnapshot(mode, dateKey) {
  const date = normalizeDateKey(dateKey);
  const facts = await getReaderLifecycleFacts({ game: "dice-with-buddies", context: mode, from: date, to: date });
  assertAvailableDiceReaderHistory(facts, mode);
  const snapshot = buildReaderFixQualityFactSnapshots(facts.points)[0];
  return snapshot ? { ...snapshot, available: true } : { date, available: false };
}

async function getDiceWithBuddiesReaderResolutionOutcomeTrend(rangeInMonths) {
  const dates = getDateKeysInRange(rangeInMonths);
  const facts = await getDiceWithBuddiesReaderHistory("DEV", dates[0], dates.at(-1), { metrics: ["resolved", "resolutionOutcome"] });
  assertAvailableDiceReaderHistory(facts, "DEV");
  return buildReaderResolutionOutcomeFactSnapshots(facts.points);
}

async function getDiceWithBuddiesReaderResolutionOutcomeSnapshot(dateKey) {
  const date = normalizeDateKey(dateKey);
  const facts = await getDiceWithBuddiesReaderHistory("DEV", date, date, { metrics: ["resolved", "resolutionOutcome"] });
  assertAvailableDiceReaderHistory(facts, "DEV");
  const snapshot = buildReaderResolutionOutcomeFactSnapshots(facts.points)[0];
  return snapshot ? { ...snapshot, available: true } : { date, available: false };
}

// Scrabble GO and Scrabble 2.0 use the same gateway and factual adapters.
// Their Reader priority values are Jira display names because Reader has not
// published a separate Scrabble priority-dimension catalog; that remains a
// Reader fact, not a Project Q Jira mapping.
const scrabbleGoReaderPriorityIds = Object.freeze({
  p0: "P0 / Critical",
  blocker: "Blocker",
  p1: "P1 / Important",
  p2: "P2 / Normal",
  p3: "P3 / Minor",
});

// These are UI bucket mappings, not Jira interpretation. Reader publishes the
// original priority value; Project Q groups those Reader facts into the
// existing dashboard series.
const wheelOfFortuneReaderPriorityIds = Object.freeze({
  p0: "Blocker",
  p1: "Critical",
  p2: ["Major", "Medium"],
  p3: "Minor",
  trivial: "Trivial",
});

function getSharedReaderFactualConfig(readerGame) {
  if (readerGame === "wheel-of-fortune") {
    return {
      displayName: "Wheel of Fortune",
      projectKey: wofProjectKey,
      priorityIds: wheelOfFortuneReaderPriorityIds,
      priorityBuckets: wofPriorityBuckets,
      priorityAgePriorities: wofPriorityAgePriorities,
    };
  }
  return {
    displayName: readerGame === "scrabble-2" ? "Scrabble 2.0" : "Scrabble GO",
    projectKey: scrabbleProjectKey,
    priorityIds: scrabbleGoReaderPriorityIds,
    priorityBuckets: scrabblePriorityBuckets,
    priorityAgePriorities: scrabblePriorityAgePriorities,
  };
}

async function getScrabbleGoReaderHistory(context, from, to, options = {}, readerGame = "scrabble-go") {
  const response = await getReaderHistory(readerGame, context, from, to, options);
  assertAvailableScrabbleGoReaderFacts(response, context, readerGame);
  return response;
}

function assertAvailableScrabbleGoReaderFacts(response, context, readerGame = "scrabble-go") {
  if (response?.availability === "AVAILABLE" || response?.availability === "PARTIALLY_AVAILABLE") return;
  const reason = response?.unavailableReasons?.[0] || "no factual response";
  const gameName = getSharedReaderFactualConfig(readerGame).displayName;
  throw new Error(`Project Reader ${normalizeMode(context)} ${gameName} facts are unavailable: ${reason}`);
}

function buildScrabbleGoReaderPriorityPoint(point, readerGame = "scrabble-go") {
  const config = getSharedReaderFactualConfig(readerGame);
  return {
    ...adaptReaderPriorityPoint(point, {
      priorityIdsByDashboardKey: config.priorityIds,
      nonePriorityIds: ["NONE", "UNKNOWN"],
      includeCriticality: true,
    }),
    date: normalizeDateKey(point?.date),
  };
}

function buildScrabbleGoReaderAgePoint(point) {
  return {
    ...adaptReaderAgingPoint(point, { bucketKeys: ageBuckets.map((bucket) => bucket.key) }),
    date: normalizeDateKey(point?.date),
  };
}

function buildScrabbleGoReaderPriorityAgePoint(point, readerGame = "scrabble-go") {
  const config = getSharedReaderFactualConfig(readerGame);
  return {
    ...adaptReaderPriorityAgingPoint(point, {
      dashboardPriorities: config.priorityAgePriorities.map((priority) => priority.key),
      priorityIdsByDashboardKey: config.priorityIds,
      bucketKeys: priorityAgeBuckets.map((bucket) => bucket.key),
    }),
    date: normalizeDateKey(point?.date),
  };
}

function buildScrabbleGoReaderCycleTimePoint(point, readerGame = "scrabble-go") {
  const config = getSharedReaderFactualConfig(readerGame);
  return adaptReaderCycleTimePoint(point, { priorityIdsByDashboardKey: config.priorityIds });
}

async function getScrabbleGoReaderOpenBugTrend(mode, rangeInMonths, readerGame = "scrabble-go") {
  const dates = getDateKeysInRange(rangeInMonths);
  const facts = await getScrabbleGoReaderHistory(mode, dates[0], dates.at(-1), { metrics: ["open"] }, readerGame);
  return { source: "JIRA / Project Reader", dataPoints: facts.points.map((point) => ({ date: point.date, value: Number(point.open?.issueCount) || 0 })) };
}

async function getScrabbleGoReaderOpenBugSnapshotDashboardData(mode, snapshotDate, readerGame = "scrabble-go") {
  const date = normalizeDateKey(snapshotDate);
  const facts = await getScrabbleGoReaderHistory(mode, date, date, { metrics: ["open"] }, readerGame);
  const value = Number(facts.points?.[0]?.open?.issueCount) || 0;
  return { source: "JIRA / Project Reader", dataPoints: [], latestPoint: { date, value }, snapshotValue: value, snapshotAvailable: true };
}

async function getScrabbleGoReaderCreatedResolvedTrend(mode, rangeInMonths, readerGame = "scrabble-go") {
  const dates = getDateKeysInRange(rangeInMonths);
  const facts = await getScrabbleGoReaderHistory(mode, dates[0], dates.at(-1), { metrics: ["created", "resolved"] }, readerGame);
  return facts.points.map(adaptReaderCreatedResolvedPoint);
}

async function getScrabbleGoReaderCreatedResolvedSnapshot(mode, snapshotDate, readerGame = "scrabble-go") {
  const date = normalizeDateKey(snapshotDate);
  const facts = await getScrabbleGoReaderHistory(mode, date, date, { metrics: ["created", "resolved"] }, readerGame);
  return { ...adaptReaderCreatedResolvedPoint(facts.points?.[0], { fallbackDate: date }), available: true };
}

async function getScrabbleGoReaderPriorityTrend(mode, rangeInMonths, readerGame = "scrabble-go") {
  const dates = getDateKeysInRange(rangeInMonths);
  const facts = await getScrabbleGoReaderHistory(mode, dates[0], dates.at(-1), { metrics: ["open", "priority", "criticality"] }, readerGame);
  return facts.points.map((point) => buildScrabbleGoReaderPriorityPoint(point, readerGame));
}

async function getScrabbleGoReaderPrioritySnapshot(mode, snapshotDate, readerGame = "scrabble-go") {
  const date = normalizeDateKey(snapshotDate);
  const facts = await getScrabbleGoReaderHistory(mode, date, date, { metrics: ["open", "priority", "criticality"] }, readerGame);
  return { ...buildScrabbleGoReaderPriorityPoint(facts.points?.[0] || { date }, readerGame), available: true };
}

async function getScrabbleGoReaderAgeDistributionTrend(mode, rangeInMonths, readerGame = "scrabble-go") {
  const dates = getDateKeysInRange(rangeInMonths);
  const facts = await getScrabbleGoReaderHistory(mode, dates[0], dates.at(-1), { metrics: ["open", "aging"], ageBuckets: readerAgeBucketDefinitions }, readerGame);
  return facts.points.map(buildScrabbleGoReaderAgePoint);
}

async function getScrabbleGoReaderAgeDistributionSnapshot(mode, snapshotDate, readerGame = "scrabble-go") {
  const date = normalizeDateKey(snapshotDate);
  const facts = await getScrabbleGoReaderHistory(mode, date, date, { metrics: ["open", "aging"], ageBuckets: readerAgeBucketDefinitions }, readerGame);
  return { ...buildScrabbleGoReaderAgePoint(facts.points?.[0] || { date }), available: true };
}

async function getScrabbleGoReaderPriorityAgeTrend(mode, rangeInMonths, readerGame = "scrabble-go") {
  const dates = getDateKeysInRange(rangeInMonths);
  const facts = await getScrabbleGoReaderHistory(mode, dates[0], dates.at(-1), { metrics: ["open", "priority", "aging"], ageBuckets: readerAgeBucketDefinitions }, readerGame);
  return buildPriorityAgeRiskTrend(
    facts.points.map((point) => buildScrabbleGoReaderPriorityAgePoint(point, readerGame)),
    dates,
    getSharedReaderFactualConfig(readerGame).projectKey,
  );
}

async function getScrabbleGoReaderPriorityAgeSnapshot(mode, snapshotDate, readerGame = "scrabble-go") {
  const date = normalizeDateKey(snapshotDate);
  const facts = await getScrabbleGoReaderHistory(mode, date, date, { metrics: ["open", "priority", "aging"], ageBuckets: readerAgeBucketDefinitions }, readerGame);
  return { ...buildScrabbleGoReaderPriorityAgePoint(facts.points?.[0] || { date }, readerGame), available: true };
}

async function getScrabbleGoReaderResolutionSpeedTrend(mode, rangeInMonths, readerGame = "scrabble-go") {
  const dates = getDateKeysInRange(rangeInMonths);
  const facts = await getReaderCycleTimeFacts({ game: readerGame, context: mode, from: dates[0], to: dates.at(-1), granularity: "day" });
  assertAvailableScrabbleGoReaderFacts(facts, mode, readerGame);
  return facts.points.map((point) => buildScrabbleGoReaderCycleTimePoint(point, readerGame));
}

async function getScrabbleGoReaderResolutionSpeedSnapshot(mode, snapshotDate, readerGame = "scrabble-go") {
  const date = normalizeDateKey(snapshotDate);
  const facts = await getReaderCycleTimeFacts({ game: readerGame, context: mode, from: date, to: date, granularity: "day" });
  assertAvailableScrabbleGoReaderFacts(facts, mode, readerGame);
  return { ...buildScrabbleGoReaderCycleTimePoint(facts.points?.[0] || { date }, readerGame), available: true };
}

async function getScrabbleGoReaderFixQualityTrend(mode, rangeInMonths, readerGame = "scrabble-go") {
  const dates = getDateKeysInRange(rangeInMonths);
  const facts = await getReaderLifecycleFacts({ game: readerGame, context: mode, from: dates[0], to: dates.at(-1) });
  assertAvailableScrabbleGoReaderFacts(facts, mode, readerGame);
  return buildReaderFixQualityFactSnapshots(facts.points);
}

async function getScrabbleGoReaderFixQualitySnapshot(mode, snapshotDate, readerGame = "scrabble-go") {
  const date = normalizeDateKey(snapshotDate);
  const facts = await getReaderLifecycleFacts({ game: readerGame, context: mode, from: date, to: date });
  assertAvailableScrabbleGoReaderFacts(facts, mode, readerGame);
  const snapshot = buildReaderFixQualityFactSnapshots(facts.points)[0];
  return snapshot ? { ...snapshot, available: true } : { date, available: false };
}

async function getScrabbleGoReaderResolutionOutcomeTrend(rangeInMonths, readerGame = "scrabble-go") {
  const dates = getDateKeysInRange(rangeInMonths);
  const facts = await getScrabbleGoReaderHistory("DEV", dates[0], dates.at(-1), { metrics: ["resolved", "resolutionOutcome"] }, readerGame);
  return buildReaderResolutionOutcomeFactSnapshots(facts.points);
}

async function getScrabbleGoReaderResolutionOutcomeSnapshot(snapshotDate, readerGame = "scrabble-go") {
  const date = normalizeDateKey(snapshotDate);
  const facts = await getScrabbleGoReaderHistory("DEV", date, date, { metrics: ["resolved", "resolutionOutcome"] }, readerGame);
  const snapshot = buildReaderResolutionOutcomeFactSnapshots(facts.points)[0];
  return snapshot ? { ...snapshot, available: true } : { date, available: false };
}

function assertAvailableStumbleGuysReaderHistory(response, context) {
  const unavailable = (response?.points || []).filter((point) => point.availability !== "AVAILABLE");
  if (response?.availability === "UNAVAILABLE" || unavailable.length) {
    const reason = response?.unavailableReasons?.[0]
      || unavailable[0]?.unavailableReasons?.[0]
      || "Project Reader did not provide complete historical context evidence.";
    throw new Error(`Project Reader ${normalizeMode(context)} issue history is unavailable: ${reason}`);
  }
}

function assertAvailableStumbleGuysReaderLifecycleFacts(response, context) {
  if (response?.availability === "AVAILABLE") return;
  const reason = response?.unavailableReasons?.[0]
    || response?.points?.find((point) => point?.availability !== "AVAILABLE")?.unavailableReasons?.[0]
    || "Project Reader did not provide complete lifecycle evidence.";
  throw new Error(`Project Reader ${normalizeMode(context)} lifecycle facts are unavailable: ${reason}`);
}

function assertAvailableStumbleGuysReaderCycleTimeFacts(response, context) {
  if (response?.availability !== "UNAVAILABLE") return;
  const reason = response?.unavailableReasons?.[0]
    || "Project Reader did not provide cycle-time facts.";
  throw new Error(`Project Reader ${normalizeMode(context)} cycle-time facts are unavailable: ${reason}`);
}

function buildStumbleGuysReaderHistoryPrioritySnapshot(point) {
  return {
    ...adaptReaderPriorityPoint(point, {
      priorityIdsByDashboardKey: Object.fromEntries(priorityBuckets.map((bucket) => [
        bucket.key,
        bucket.key.toUpperCase(),
      ])),
      nonePriorityIds: [],
      includeCriticality: true,
    }),
    date: normalizeDateKey(point?.date),
  };
}

async function ensureStumbleGuysReaderOpenDefectHistory(mode, rangeInMonths) {
  const normalizedMode = normalizeMode(mode);
  const dates = getDateKeysInRange(rangeInMonths);
  const rangeStart = dates[0];
  const rangeEnd = dates.at(-1);
  const taskKey = `SPACE:READER:OPEN_DEFECT:${normalizedMode}:${rangeStart}:${rangeEnd}`;
  if (backfillTasks.has(taskKey)) return backfillTasks.get(taskKey);

  const task = (async () => {
    const [snapshotStore, createdResolvedStore, priorityStore] = await Promise.all([
      readSnapshotStore(),
      readCreatedResolvedStore(),
      readLivePriorityStore(),
    ]);
    const snapshotKey = getStumbleGuysReaderOpenDefectSnapshotKey(normalizedMode);
    const existing = {
      open: new Set(getProjectSnapshots(snapshotStore, snapshotKey).map((snapshot) => snapshot.date)),
      createdResolved: new Set(getProjectCreatedResolvedSnapshots(createdResolvedStore, snapshotKey).map((snapshot) => snapshot.date)),
      priority: new Set(getProjectLivePrioritySnapshots(priorityStore, snapshotKey).map((snapshot) => snapshot.date)),
    };
    const needsBackfill = dates.some((date) => (
      !existing.open.has(date)
      || !existing.createdResolved.has(date)
      || !existing.priority.has(date)
    ));
    if (!needsBackfill) return;

    // Fetch only the environment selected by the caller. Reader owns the
    // context filtering, so there is no reason to load the opposite context.
    const history = await getStumbleGuysReaderHistory(normalizedMode, rangeStart, rangeEnd);
    assertAvailableStumbleGuysReaderHistory(history, normalizedMode);
    const output = { open: [], createdResolved: [], priority: [] };

    for (const date of dates) {
      if (existing.open.has(date) && existing.createdResolved.has(date) && existing.priority.has(date)) continue;
      const point = history.points?.find((candidate) => candidate.date === date);
      if (!point || point.availability !== "AVAILABLE") {
        throw new Error(`Project Reader ${normalizedMode} issue history did not return an available point for ${date}.`);
      }
      if (!existing.open.has(date)) output.open.push({ date, count: Number(point.open?.issueCount) || 0 });
      if (!existing.priority.has(date)) output.priority.push(buildStumbleGuysReaderHistoryPrioritySnapshot(point));
      if (!existing.createdResolved.has(date)) {
        output.createdResolved.push({
          date,
          created: Number(point.created?.issueCount) || 0,
          resolved: Number(point.resolved?.issueCount) || 0,
        });
      }
    }

    await Promise.all([
      output.open.length ? writeSnapshotBatch(snapshotKey, output.open) : null,
      output.createdResolved.length ? writeCreatedResolvedBatch(snapshotKey, output.createdResolved) : null,
      output.priority.length ? writeLivePriorityBatch(snapshotKey, output.priority) : null,
    ].filter(Boolean));
  })().finally(() => backfillTasks.delete(taskKey));
  backfillTasks.set(taskKey, task);
  return task;
}

async function ensureStumbleGuysReaderOpenBugHistory(mode, rangeInMonths) {
  await ensureStumbleGuysReaderOpenDefectHistory(mode, rangeInMonths);
}

async function ensureStumbleGuysReaderOpenBugDate(mode, dateKey) {
  const snapshotKey = getStumbleGuysReaderOpenDefectSnapshotKey(mode);
  if (await getSnapshot(snapshotKey, dateKey)) return;
  await writeSnapshotBatch(snapshotKey, [await getStumbleGuysReaderOpenBugSnapshot(mode, dateKey)]);
}

async function getStumbleGuysReaderOpenBugTrend(mode, rangeInMonths) {
  await ensureStumbleGuysReaderOpenBugHistory(mode, rangeInMonths);
  const snapshots = await getSnapshots(getStumbleGuysReaderOpenDefectSnapshotKey(mode), rangeInMonths);
  return {
    source: "JIRA / Project Reader",
    dataPoints: snapshots.map((snapshot) => ({ date: snapshot.date, value: snapshot.count })),
  };
}

async function getStumbleGuysReaderOpenBugSnapshotDashboardData(mode, snapshotDate) {
  await ensureStumbleGuysReaderOpenBugDate(mode, snapshotDate);
  const snapshotKey = getStumbleGuysReaderOpenDefectSnapshotKey(mode);
  const [snapshot, latest] = await Promise.all([getSnapshot(snapshotKey, snapshotDate), getLatestSnapshot(snapshotKey)]);
  return {
    source: "JIRA / Project Reader",
    dataPoints: [],
    latestPoint: latest ? { date: latest.date, value: latest.count } : null,
    snapshotValue: snapshot?.count ?? null,
    snapshotAvailable: Boolean(snapshot),
  };
}

async function getStumbleGuysReaderReleaseMarkers(rangeInMonths) {
  return getReaderReleaseMarkers({ id: "2" }, rangeInMonths);
}

async function getReaderReleaseMarkers(game, rangeInMonths) {
  const readerGame = getReaderGameId(game);
  if (!readerGame) return [];
  const catalog = await getReaderReleases({ game: readerGame, context: "LIVE", asOf: getDateKey(), historicalMode: "exact" });
  return createReaderReleaseMarkers(catalog, {
    from: getRangeStartDateKey(rangeInMonths),
    to: getDateKey(),
  });
}

async function getReaderGameAreaDimensions(game) {
  const readerGame = getReaderGameId(game);
  if (!readerGame) {
    return { availability: "UNAVAILABLE", byId: new Map(), unavailableReasons: ["This game has no Project Reader identifier."] };
  }
  return createReaderGameAreaDimensions(await getReaderGameAreas({ game: readerGame }));
}

async function getStumbleGuysReaderCreatedResolvedRecord(mode, dateKey) {
  const normalizedDate = normalizeDateKey(dateKey);
  const facts = await getStumbleGuysReaderHistory(mode, normalizedDate, normalizedDate, {
    metrics: ["created", "resolved"],
  });
  assertAvailableStumbleGuysReaderHistory(facts, mode);
  return adaptReaderCreatedResolvedPoint(facts.points?.[0], { fallbackDate: normalizedDate });
}

async function ensureStumbleGuysReaderCreatedResolvedHistory(mode, rangeInMonths) {
  await ensureStumbleGuysReaderOpenDefectHistory(mode, rangeInMonths);
}

async function getStumbleGuysReaderCreatedResolvedTrend(mode, rangeInMonths) {
  await ensureStumbleGuysReaderCreatedResolvedHistory(mode, rangeInMonths);
  const store = await readCreatedResolvedStore();
  return getProjectCreatedResolvedSnapshots(store, getStumbleGuysReaderOpenDefectSnapshotKey(mode))
    .filter((snapshot) => snapshot.date >= getRangeStartDateKey(rangeInMonths))
    .map((snapshot) => ({ date: snapshot.date, created: snapshot.created, resolved: snapshot.resolved }));
}

async function getStumbleGuysReaderCreatedResolvedSnapshot(mode, dateKey) {
  const snapshotKey = getStumbleGuysReaderOpenDefectSnapshotKey(mode);
  const store = await readCreatedResolvedStore();
  let snapshot = getProjectCreatedResolvedSnapshots(store, snapshotKey)
    .find((item) => item.date === normalizeDateKey(dateKey)) || null;
  if (!snapshot) {
    snapshot = await getStumbleGuysReaderCreatedResolvedRecord(mode, dateKey);
    await writeCreatedResolvedBatch(snapshotKey, [snapshot]);
  }
  return { date: normalizeDateKey(dateKey), created: snapshot.created, resolved: snapshot.resolved, available: true };
}

async function getStumbleGuysReaderPriorityRecord(mode, dateKey) {
  const normalizedDate = normalizeDateKey(dateKey);
  const facts = await getStumbleGuysReaderHistory(mode, normalizedDate, normalizedDate, {
    metrics: ["open", "priority", "criticality"],
  });
  assertAvailableStumbleGuysReaderHistory(facts, mode);
  return buildStumbleGuysReaderHistoryPrioritySnapshot(facts.points?.[0] || { date: normalizedDate });
}

async function ensureStumbleGuysReaderPriorityHistory(mode, rangeInMonths) {
  await ensureStumbleGuysReaderOpenDefectHistory(mode, rangeInMonths);
}

async function getStumbleGuysReaderPriorityTrend(mode, rangeInMonths) {
  await ensureStumbleGuysReaderPriorityHistory(mode, rangeInMonths);
  const store = await readLivePriorityStore();
  return getProjectLivePrioritySnapshots(store, getStumbleGuysReaderOpenDefectSnapshotKey(mode))
    .filter((snapshot) => snapshot.date >= getRangeStartDateKey(rangeInMonths));
}

async function getStumbleGuysReaderPrioritySnapshot(mode, dateKey) {
  const snapshotKey = getStumbleGuysReaderOpenDefectSnapshotKey(mode);
  const store = await readLivePriorityStore();
  let snapshot = getProjectLivePrioritySnapshots(store, snapshotKey)
    .find((item) => item.date === normalizeDateKey(dateKey)) || null;
  if (!snapshot) {
    snapshot = await getStumbleGuysReaderPriorityRecord(mode, dateKey);
    await writeLivePriorityBatch(snapshotKey, [snapshot]);
  }
  return { ...snapshot, available: true };
}

async function getStumbleGuysReaderResolutionSpeedTrend(mode, rangeInMonths) {
  const dates = getDateKeysInRange(rangeInMonths);
  const facts = await getReaderCycleTimeFacts({
    game: "stumble-guys",
    context: mode,
    from: dates[0],
    to: dates.at(-1),
    granularity: "day",
  });
  assertAvailableStumbleGuysReaderCycleTimeFacts(facts, mode);
  return facts.points.map((point) => buildReaderCycleTimeFactSnapshot(point));
}

async function getStumbleGuysReaderFixQualityTrend(mode, rangeInMonths) {
  const dates = getDateKeysInRange(rangeInMonths);
  const facts = await getReaderLifecycleFacts({
    game: "stumble-guys",
    context: mode,
    from: dates[0],
    to: dates.at(-1),
  });
  assertAvailableStumbleGuysReaderLifecycleFacts(facts, mode);
  return buildReaderFixQualityFactSnapshots(facts.points);
}

async function getStumbleGuysReaderFixQualitySnapshot(mode, snapshotDate) {
  const date = normalizeDateKey(snapshotDate);
  const facts = await getReaderLifecycleFacts({
    game: "stumble-guys",
    context: mode,
    from: date,
    to: date,
  });
  assertAvailableStumbleGuysReaderLifecycleFacts(facts, mode);
  const [snapshot] = buildReaderFixQualityFactSnapshots(facts.points);
  return snapshot ? { ...snapshot, available: true } : { date, available: false };
}

async function getStumbleGuysReaderResolutionOutcomeTrend(rangeInMonths) {
  const dates = getDateKeysInRange(rangeInMonths);
  const facts = await getStumbleGuysReaderHistory("DEV", dates[0], dates.at(-1), {
    metrics: ["resolved", "resolutionOutcome"],
  });
  assertAvailableStumbleGuysReaderHistory(facts, "DEV");
  return buildReaderResolutionOutcomeFactSnapshots(facts.points);
}

async function getStumbleGuysReaderResolutionOutcomeSnapshot(snapshotDate) {
  const date = normalizeDateKey(snapshotDate);
  const facts = await getStumbleGuysReaderHistory("DEV", date, date, {
    metrics: ["resolved", "resolutionOutcome"],
  });
  assertAvailableStumbleGuysReaderHistory(facts, "DEV");
  const [snapshot] = buildReaderResolutionOutcomeFactSnapshots(facts.points);
  return snapshot ? { ...snapshot, available: true } : { date, available: false };
}

function buildStumbleGuysReaderAgeDistributionSnapshot(date, issues) {
  const snapshot = { date, ...Object.fromEntries(ageBuckets.map((bucket) => [bucket.key, 0])) };
  for (const issue of issues) {
    const key = getAgeBucketKeyFromCreated(issue?.timestamps?.createdAt, date);
    if (key) snapshot[key] += 1;
  }
  return snapshot;
}

function buildStumbleGuysReaderAgeDistributionFactsSnapshot(point) {
  return {
    ...adaptReaderAgingPoint(point, { bucketKeys: ageBuckets.map((bucket) => bucket.key) }),
    date: normalizeDateKey(point?.date),
  };
}

function buildReaderComponentHotspotFactsSnapshot(point, dimensions = null) {
  return normalizeComponentHotspotSnapshot(adaptReaderGameAreas(point, {
    sourceField: "gameAreas",
    sourceVersion: "project-reader-game-area-facts.v4",
    priorityIdsByDashboardKey: { p0: "P0", p1: "P1", p2: "P2", p3: "P3" },
    noneMode: "first",
    displayNameFor: (area) => getReaderGameAreaDisplayName(dimensions, area),
  }), spaceProjectKey);
}

function buildReaderResolutionOutcomeFactSnapshots(points) {
  return adaptReaderResolutionOutcomePoints(points).map(normalizeResolutionOutcomeSnapshot);
}

function buildStumbleGuysReaderPriorityAgeSnapshot(date, issues) {
  const snapshot = { date };
  for (const priority of priorityAgePriorities) {
    snapshot[priority.key] = Object.fromEntries(priorityAgeBuckets.map((bucket) => [bucket.key, 0]));
  }
  for (const issue of issues) {
    const priority = getReaderPriorityKey(issue);
    const age = getAgeBucketKeyFromCreated(issue?.timestamps?.createdAt, date);
    if (snapshot[priority] && age) snapshot[priority][age] += 1;
  }
  return snapshot;
}

function buildStumbleGuysReaderPriorityAgeFactsSnapshot(point) {
  return {
    ...adaptReaderPriorityAgingPoint(point, {
      dashboardPriorities: priorityAgePriorities.map((priority) => priority.key),
      priorityIdsByDashboardKey: Object.fromEntries(priorityAgePriorities.map((priority) => [
        priority.key,
        priority.key.toUpperCase(),
      ])),
      bucketKeys: priorityAgeBuckets.map((bucket) => bucket.key),
    }),
    date: normalizeDateKey(point?.date),
  };
}

function buildReaderPlayerFacingFactsSnapshot(point) {
  const playerFacing = point?.playerFacing || {};
  const priorityCounts = playerFacing.priorityCounts || {};
  const priorityAges = playerFacing.priorityAgeBucketCounts || {};
  return {
    date: normalizeDateKey(point?.date),
    totalOpen: Number(point?.open?.issueCount) || 0,
    playerFacingOpen: Number(playerFacing.playerFacingIssueCount) || 0,
    priorityCounts: Object.fromEntries(priorityBuckets
      .filter((bucket) => bucket.key !== "none")
      .map((bucket) => [bucket.key, Number(priorityCounts[bucket.key.toUpperCase()]) || 0])),
    ageBuckets: Object.fromEntries(readerPlayerFacingAgeBucketDefinitions.map((bucket) => [
      bucket.id,
      Object.fromEntries(priorityBuckets
        .filter((priority) => priority.key !== "none")
        .map((priority) => [priority.key, Number(priorityAges?.[priority.key.toUpperCase()]?.[bucket.id]) || 0])),
    ])),
    // This aggregate contract intentionally does not infer an average age.
    issues: [],
    playerFacingIssueIds: [],
  };
}

async function getStumbleGuysReaderAgeDistributionTrend(mode, rangeInMonths) {
  const dates = getDateKeysInRange(rangeInMonths);
  const facts = await getStumbleGuysReaderHistory(mode, dates[0], dates.at(-1), {
    metrics: ["open", "aging"],
    ageBuckets: readerAgeBucketDefinitions,
  });
  assertAvailableStumbleGuysReaderHistory(facts, mode);
  return facts.points.map(buildStumbleGuysReaderAgeDistributionFactsSnapshot);
}

async function getStumbleGuysReaderPriorityAgeTrend(mode, rangeInMonths) {
  const dates = getDateKeysInRange(rangeInMonths);
  const facts = await getStumbleGuysReaderHistory(mode, dates[0], dates.at(-1), {
    metrics: ["open", "priority", "criticality", "aging"],
    ageBuckets: readerAgeBucketDefinitions,
  });
  assertAvailableStumbleGuysReaderHistory(facts, mode);
  const snapshots = facts.points.map(buildStumbleGuysReaderPriorityAgeFactsSnapshot);
  return buildPriorityAgeRiskTrend(snapshots, dates, spaceProjectKey);
}

async function getComponentHotspotTrend(game, rangeInMonths = defaultTrendMonths) {
  if (!shouldUseLiveDataForGame(game)) {
    return buildMockComponentHotspotTrend(game, rangeInMonths);
  }

  const readerRoute = getReaderDashboardRoute(game, "hotspot-concentration", "LIVE");
  if (readerRoute?.provider === "stumble-guys") {
    const dimensions = await getReaderGameAreaDimensions(game);
    if (dimensions.availability !== "AVAILABLE") {
      throw new Error(`Project Reader Game Areas are unavailable: ${dimensions.unavailableReasons[0] || "no approved Game Area catalog"}`);
    }
    const dates = getDateKeysInRange(rangeInMonths);
    const facts = await getStumbleGuysReaderHistory("LIVE", dates[0], dates.at(-1), {
      metrics: ["open", "priority", "criticality", "aging", "gameArea"],
      ageBuckets: readerAgeBucketDefinitions,
    });
    assertAvailableStumbleGuysReaderHistory(facts, "LIVE");
    return facts.points.map((point) => buildReaderComponentHotspotFactsSnapshot(point, dimensions));
  }
  if (readerRoute?.provider === "dice-with-buddies") {
    const dimensions = await getReaderGameAreaDimensions(game);
    if (dimensions.availability !== "AVAILABLE") {
      throw new Error(`Project Reader Game Areas are unavailable: ${dimensions.unavailableReasons[0] || "no approved Game Area catalog"}`);
    }
    const dates = getDateKeysInRange(rangeInMonths);
    const facts = await getDiceWithBuddiesReaderHistory("LIVE", dates[0], dates.at(-1), { metrics: ["open", "priority", "gameArea"] });
    assertAvailableDiceReaderHistory(facts, "LIVE");
    return facts.points.map((point) => buildDiceWithBuddiesReaderGameAreaPoint(point, dimensions));
  }
  if (isReaderActive(game)) {
    throw new Error(
      getReaderUnavailableDashboardReason(game, "hotspot_concentration", "LIVE")
        || "Project Reader does not provide Game Area facts for this game.",
    );
  }

  await ensureComponentHotspotHistory(game, rangeInMonths);
  return getComponentHotspotSnapshots(game.jiraProjectKey, rangeInMonths);
}

async function getComponentHotspotSnapshot(game, snapshotDate) {
  if (!shouldUseLiveDataForGame(game)) {
    return {
      ...buildMockComponentHotspotSnapshot(game, normalizeDateKey(snapshotDate), 30),
      available: true,
    };
  }

  const readerRoute = getReaderDashboardRoute(game, "hotspot-concentration", "LIVE");
  if (readerRoute?.provider === "stumble-guys") {
    const dimensions = await getReaderGameAreaDimensions(game);
    if (dimensions.availability !== "AVAILABLE") {
      throw new Error(`Project Reader Game Areas are unavailable: ${dimensions.unavailableReasons[0] || "no approved Game Area catalog"}`);
    }
    const date = normalizeDateKey(snapshotDate);
    const facts = await getStumbleGuysReaderHistory("LIVE", date, date, {
      metrics: ["open", "priority", "criticality", "aging", "gameArea"],
      ageBuckets: readerAgeBucketDefinitions,
    });
    assertAvailableStumbleGuysReaderHistory(facts, "LIVE");
    const [point] = facts.points;
    return point ? { ...buildReaderComponentHotspotFactsSnapshot(point, dimensions), available: true } : { date, available: false };
  }
  if (readerRoute?.provider === "dice-with-buddies") {
    const dimensions = await getReaderGameAreaDimensions(game);
    if (dimensions.availability !== "AVAILABLE") {
      throw new Error(`Project Reader Game Areas are unavailable: ${dimensions.unavailableReasons[0] || "no approved Game Area catalog"}`);
    }
    const date = normalizeDateKey(snapshotDate);
    const facts = await getDiceWithBuddiesReaderHistory("LIVE", date, date, { metrics: ["open", "priority", "gameArea"] });
    assertAvailableDiceReaderHistory(facts, "LIVE");
    return { ...buildDiceWithBuddiesReaderGameAreaPoint(facts.points?.[0] || { date }, dimensions), available: true };
  }
  if (isReaderActive(game)) {
    return { date: normalizeDateKey(snapshotDate), available: false, components: [] };
  }

  await ensureComponentHotspotDate(game, snapshotDate);
  const snapshot = await getComponentHotspotSnapshotRecord(game.jiraProjectKey, snapshotDate);

  return snapshot ? {
    ...snapshot,
    available: true,
  } : {
    date: normalizeDateKey(snapshotDate),
    available: false,
  };
}

async function getAgeDistributionTrend(game, mode, rangeInMonths = defaultTrendMonths) {
  if (!shouldUseLiveDataForGame(game)) {
    return buildMockAgeDistributionTrend(game, mode, rangeInMonths);
  }

  const readerRoute = getReaderDashboardRoute(game, "aging", mode);
  if (readerRoute?.provider === "stumble-guys") {
    return getStumbleGuysReaderAgeDistributionTrend(mode, rangeInMonths);
  }
  if (readerRoute?.provider === "dice-with-buddies") {
    return getDiceWithBuddiesReaderAgeDistributionTrend(mode, rangeInMonths);
  }
  if (isScrabbleReaderProvider(readerRoute)) return getScrabbleGoReaderAgeDistributionTrend(mode, rangeInMonths, readerRoute.provider);

  await ensureAgeDistributionHistory(game, mode, rangeInMonths);
  return getAgeDistributionSnapshots(game.jiraProjectKey, mode, rangeInMonths);
}

async function getAgeDistributionSnapshot(game, mode, snapshotDate) {
  if (!shouldUseLiveDataForGame(game)) {
    const mockPoint = buildMockAgeDistributionTrend(game, mode, 1).at(-1);
    return {
      ...mockPoint,
      available: true,
    };
  }

  const readerRoute = getReaderDashboardRoute(game, "aging", mode);
  if (readerRoute?.provider === "stumble-guys") {
    const date = normalizeDateKey(snapshotDate);
    const facts = await getStumbleGuysReaderHistory(mode, date, date, {
      metrics: ["open", "aging"],
      ageBuckets: readerAgeBucketDefinitions,
    });
    assertAvailableStumbleGuysReaderHistory(facts, mode);
    const [point] = facts.points;
    return point ? { ...buildStumbleGuysReaderAgeDistributionFactsSnapshot(point), available: true } : { date, available: false };
  }
  if (readerRoute?.provider === "dice-with-buddies") {
    return getDiceWithBuddiesReaderAgeDistributionSnapshot(mode, snapshotDate);
  }
  if (isScrabbleReaderProvider(readerRoute)) return getScrabbleGoReaderAgeDistributionSnapshot(mode, snapshotDate, readerRoute.provider);

  await ensureAgeDistributionDate(game, mode, snapshotDate);
  const snapshot = await getAgeDistributionSnapshotRecord(game.jiraProjectKey, mode, snapshotDate);

  return snapshot ? {
    ...snapshot,
    available: true,
  } : {
    date: normalizeDateKey(snapshotDate),
    available: false,
  };
}

async function getPriorityAgeTrend(game, mode, rangeInMonths = defaultTrendMonths) {
  if (!shouldUseLiveDataForGame(game)) {
    return buildMockPriorityAgeTrend(game, mode, rangeInMonths);
  }

  const readerRoute = getReaderDashboardRoute(game, "priority-aging", mode);
  if (readerRoute?.provider === "stumble-guys") {
    return getStumbleGuysReaderPriorityAgeTrend(mode, rangeInMonths);
  }
  if (readerRoute?.provider === "dice-with-buddies") {
    return getDiceWithBuddiesReaderPriorityAgeTrend(mode, rangeInMonths);
  }
  if (isScrabbleReaderProvider(readerRoute)) return getScrabbleGoReaderPriorityAgeTrend(mode, rangeInMonths, readerRoute.provider);

  await ensurePriorityAgeHistory(game, mode, rangeInMonths);
  const snapshots = await getPriorityAgeSnapshots(game.jiraProjectKey, mode, rangeInMonths);
  return buildPriorityAgeRiskTrend(snapshots, getDateKeysInRange(rangeInMonths), game.jiraProjectKey);
}

async function getPriorityAgeSnapshot(game, mode, snapshotDate) {
  if (!shouldUseLiveDataForGame(game)) {
    const mockPoint = buildMockPriorityAgeSnapshot(game, mode, normalizeDateKey(snapshotDate));
    return {
      ...mockPoint,
      available: true,
    };
  }

  const readerRoute = getReaderDashboardRoute(game, "priority-aging", mode);
  if (readerRoute?.provider === "stumble-guys") {
    const date = normalizeDateKey(snapshotDate);
    const facts = await getStumbleGuysReaderHistory(mode, date, date, {
      metrics: ["open", "priority", "criticality", "aging"],
      ageBuckets: readerAgeBucketDefinitions,
    });
    assertAvailableStumbleGuysReaderHistory(facts, mode);
    const [point] = facts.points;
    return point ? { ...buildStumbleGuysReaderPriorityAgeFactsSnapshot(point), available: true } : { date, available: false };
  }
  if (readerRoute?.provider === "dice-with-buddies") {
    return getDiceWithBuddiesReaderPriorityAgeSnapshot(mode, snapshotDate);
  }
  if (isScrabbleReaderProvider(readerRoute)) return getScrabbleGoReaderPriorityAgeSnapshot(mode, snapshotDate, readerRoute.provider);

  await ensurePriorityAgeDate(game, mode, snapshotDate);
  const snapshot = await getPriorityAgeSnapshotRecord(game.jiraProjectKey, mode, snapshotDate);

  return snapshot ? {
    ...snapshot,
    available: true,
  } : {
    date: normalizeDateKey(snapshotDate),
    available: false,
  };
}

async function getResolutionSpeedTrend(game, mode, rangeInMonths = defaultTrendMonths) {
  if (!shouldUseLiveDataForGame(game)) {
    return buildMockResolutionSpeedTrend(game, mode, rangeInMonths);
  }

  const readerRoute = getReaderDashboardRoute(game, "resolution-speed", mode);
  if (readerRoute?.provider === "stumble-guys") {
    return getStumbleGuysReaderResolutionSpeedTrend(mode, rangeInMonths);
  }
  if (readerRoute?.provider === "dice-with-buddies") {
    return getDiceWithBuddiesReaderResolutionSpeedTrend(mode, rangeInMonths);
  }
  if (isScrabbleReaderProvider(readerRoute)) return getScrabbleGoReaderResolutionSpeedTrend(mode, rangeInMonths, readerRoute.provider);

  await ensureResolutionSpeedHistory(game, mode, rangeInMonths);
  const snapshots = await getResolutionSpeedSnapshots(game.jiraProjectKey, mode, rangeInMonths);
  return interpolateResolutionSpeedSnapshots(snapshots, getDateKeysInRange(rangeInMonths), game.jiraProjectKey);
}

async function getResolutionSpeedSnapshot(game, mode, snapshotDate) {
  if (!shouldUseLiveDataForGame(game)) {
    const mockPoint = buildMockResolutionSpeedTrend(game, mode, 1).at(-1);
    return {
      ...mockPoint,
      available: true,
    };
  }

  const readerRoute = getReaderDashboardRoute(game, "resolution-speed", mode);
  if (readerRoute?.provider === "stumble-guys") {
    const date = normalizeDateKey(snapshotDate);
    const facts = await getReaderCycleTimeFacts({
      game: "stumble-guys",
      context: mode,
      from: date,
      to: date,
      granularity: "day",
    });
    assertAvailableStumbleGuysReaderCycleTimeFacts(facts, mode);
    return { ...buildReaderCycleTimeFactSnapshot(facts.points[0], date), available: true };
  }
  if (readerRoute?.provider === "dice-with-buddies") {
    return getDiceWithBuddiesReaderResolutionSpeedSnapshot(mode, snapshotDate);
  }
  if (isScrabbleReaderProvider(readerRoute)) return getScrabbleGoReaderResolutionSpeedSnapshot(mode, snapshotDate, readerRoute.provider);

  await ensureResolutionSpeedDate(game, mode, snapshotDate);
  const snapshot = await getResolutionSpeedSnapshotRecord(game.jiraProjectKey, mode, snapshotDate);

  return snapshot ? {
    ...snapshot,
    available: hasAnyCycleTimeValue(snapshot, game.jiraProjectKey),
  } : {
    date: normalizeDateKey(snapshotDate),
    available: false,
  };
}

async function getFixQualityTrend(game, mode, rangeInMonths = defaultTrendMonths) {
  if (!shouldUseLiveDataForGame(game)) {
    return buildMockFixQualityTrend(game, mode, rangeInMonths);
  }

  const readerRoute = getReaderDashboardRoute(game, "fix-quality", mode);
  if (readerRoute?.provider === "stumble-guys") {
    return getStumbleGuysReaderFixQualityTrend(mode, rangeInMonths);
  }
  if (readerRoute?.provider === "dice-with-buddies") {
    return getDiceWithBuddiesReaderFixQualityTrend(mode, rangeInMonths);
  }
  if (isScrabbleReaderProvider(readerRoute)) return getScrabbleGoReaderFixQualityTrend(mode, rangeInMonths, readerRoute.provider);

  await ensureFixQualityHistory(game, mode, rangeInMonths);
  return getFixQualitySnapshots(game.jiraProjectKey, mode, rangeInMonths);
}

async function getFixQualitySnapshot(game, mode, snapshotDate) {
  if (!shouldUseLiveDataForGame(game)) {
    const mockPoint = buildMockFixQualityTrend(game, mode, 1).at(-1);
    return {
      ...mockPoint,
      available: true,
    };
  }

  const readerRoute = getReaderDashboardRoute(game, "fix-quality", mode);
  if (readerRoute?.provider === "stumble-guys") {
    return getStumbleGuysReaderFixQualitySnapshot(mode, snapshotDate);
  }
  if (readerRoute?.provider === "dice-with-buddies") {
    return getDiceWithBuddiesReaderFixQualitySnapshot(mode, snapshotDate);
  }
  if (isScrabbleReaderProvider(readerRoute)) return getScrabbleGoReaderFixQualitySnapshot(mode, snapshotDate, readerRoute.provider);

  await ensureFixQualityDate(game, mode, snapshotDate);
  const snapshot = await getFixQualitySnapshotRecord(game.jiraProjectKey, mode, snapshotDate);

  return snapshot ? {
    ...snapshot,
    available: true,
  } : {
    date: normalizeDateKey(snapshotDate),
    available: false,
  };
}

async function getResolutionOutcomeTrend(game, rangeInMonths = defaultTrendMonths) {
  if (!shouldUseLiveDataForGame(game)) {
    return buildMockResolutionOutcomeTrend(game, rangeInMonths);
  }

  const readerRoute = getReaderDashboardRoute(game, "resolution-outcome", "DEV");
  if (readerRoute?.provider === "stumble-guys") {
    return getStumbleGuysReaderResolutionOutcomeTrend(rangeInMonths);
  }
  if (readerRoute?.provider === "dice-with-buddies") {
    return getDiceWithBuddiesReaderResolutionOutcomeTrend(rangeInMonths);
  }
  if (isScrabbleReaderProvider(readerRoute)) return getScrabbleGoReaderResolutionOutcomeTrend(rangeInMonths, readerRoute.provider);

  await ensureResolutionOutcomeHistory(game, rangeInMonths);
  return getResolutionOutcomeSnapshots(game.jiraProjectKey, rangeInMonths);
}

async function getResolutionOutcomeSnapshot(game, snapshotDate) {
  if (!shouldUseLiveDataForGame(game)) {
    const mockPoint = buildMockResolutionOutcomeTrend(game, 1).at(-1);
    return {
      ...mockPoint,
      available: true,
    };
  }

  const readerRoute = getReaderDashboardRoute(game, "resolution-outcome", "DEV");
  if (readerRoute?.provider === "stumble-guys") {
    return getStumbleGuysReaderResolutionOutcomeSnapshot(snapshotDate);
  }
  if (readerRoute?.provider === "dice-with-buddies") {
    return getDiceWithBuddiesReaderResolutionOutcomeSnapshot(snapshotDate);
  }
  if (isScrabbleReaderProvider(readerRoute)) return getScrabbleGoReaderResolutionOutcomeSnapshot(snapshotDate, readerRoute.provider);

  await ensureResolutionOutcomeDate(game, snapshotDate);
  const snapshot = await getResolutionOutcomeSnapshotRecord(game.jiraProjectKey, snapshotDate);

  return snapshot ? {
    ...snapshot,
    available: true,
  } : {
    date: normalizeDateKey(snapshotDate),
    available: false,
  };
}

async function getLeakageRiskTrend(selectedRelease, rangeInMonths = defaultTrendMonths) {
  await ensureLeakageRiskHistory(selectedRelease, rangeInMonths);
  return getLeakageRiskSnapshots(selectedRelease, rangeInMonths);
}

async function getLeakageRiskSnapshot(selectedRelease, snapshotDate) {
  await ensureLeakageRiskDate(selectedRelease, snapshotDate);
  const snapshot = await getLeakageRiskSnapshotRecord(selectedRelease, snapshotDate);

  return snapshot ? {
    ...snapshot,
    available: true,
  } : {
    date: normalizeDateKey(snapshotDate),
    denominatorCount: selectedRelease.denominatorCount ?? 0,
    issues: [],
    available: false,
  };
}

async function getPlayerFacingTrend(game, rangeInMonths = defaultTrendMonths) {
  const readerRoute = getReaderDashboardRoute(game, "player-facing", "LIVE");
  if (readerRoute?.provider === "stumble-guys") {
    const dates = getDateKeysInRange(rangeInMonths);
    const facts = await getStumbleGuysReaderHistory("LIVE", dates[0], dates.at(-1), {
      metrics: ["open", "priority", "aging", "playerFacing"],
      ageBuckets: readerPlayerFacingAgeBucketDefinitions,
    });
    assertAvailableStumbleGuysReaderHistory(facts, "LIVE");
    return facts.points.map(buildReaderPlayerFacingFactsSnapshot);
  }
  if (isReaderActive(game)) {
    throw new Error(
      getReaderUnavailableDashboardReason(game, "player_facing_defect_concentration", "LIVE")
        || "Project Reader does not provide player-facing facts for this game.",
    );
  }
  await ensurePlayerFacingHistory(game, rangeInMonths);
  return getPlayerFacingSnapshots(game.jiraProjectKey, rangeInMonths);
}

async function getPlayerFacingSnapshot(game, snapshotDate) {
  const readerRoute = getReaderDashboardRoute(game, "player-facing", "LIVE");
  if (readerRoute?.provider === "stumble-guys") {
    const date = normalizeDateKey(snapshotDate);
    const facts = await getStumbleGuysReaderHistory("LIVE", date, date, {
      metrics: ["open", "priority", "aging", "playerFacing"],
      ageBuckets: readerPlayerFacingAgeBucketDefinitions,
    });
    assertAvailableStumbleGuysReaderHistory(facts, "LIVE");
    const [point] = facts.points;
    return point ? { ...buildReaderPlayerFacingFactsSnapshot(point), available: true } : {
      date, issues: [], playerFacingIssueIds: [], available: false,
    };
  }
  if (isReaderActive(game)) {
    return { date: normalizeDateKey(snapshotDate), issues: [], playerFacingIssueIds: [], available: false };
  }
  await ensurePlayerFacingDate(game, snapshotDate);
  const snapshot = await getPlayerFacingSnapshotRecord(game.jiraProjectKey, snapshotDate);

  return snapshot ? {
    ...snapshot,
    available: true,
  } : {
    date: normalizeDateKey(snapshotDate),
    issues: [],
    playerFacingIssueIds: [],
    available: false,
  };
}

async function getSpaceLeakageReleaseOptions(refresh = false) {
  if (!shouldUseLiveJira()) {
    return [];
  }

  const store = await readReleaseStore();
  let projectReleases = getProjectReleases(store, spaceProjectKey);

  if (refresh || isReleaseCacheStale(projectReleases.updatedAt)) {
    projectReleases = await fetchProjectReleases(spaceProjectKey);
    store.projects[spaceProjectKey] = projectReleases;
    await writeReleaseStore(store);
  }

  return Object.entries(projectReleases.releasesByDate)
    .flatMap(([releaseDate, releases]) => (
      releases.map((release) => ({
        name: release.name,
        jiraVersionId: release.jiraVersionId,
        releaseDate,
        lockdownDate: null,
        anchorDate: releaseDate,
        projectKey: spaceProjectKey,
        mode: "LIVE",
        snapshotVersion: spaceLeakageRiskSnapshotVersion,
      }))
    ))
    .sort((left, right) => (
      right.releaseDate.localeCompare(left.releaseDate)
      || right.name.localeCompare(left.name, undefined, { numeric: true })
    ));
}

async function getStumbleGuysReaderLeakageReleaseOptions() {
  if ((process.env.PROJECT_Q_DATA_SOURCE || "auto").toLowerCase() === "mock") {
    return [];
  }

  const catalog = await getReaderReleases({
    game: "stumble-guys",
    context: "LIVE",
  });
  const today = getDateKey();

  return catalog.releases
    .filter((release) => normalizeStoredDateKey(release.releaseDate) && release.releaseDate <= today)
    .map((release) => ({
      name: release.name,
      jiraVersionId: String(release.id || ""),
      releaseDate: release.releaseDate,
      lockdownDate: release.lockdownDate || null,
      anchorDate: release.releaseDate,
      projectKey: spaceProjectKey,
      mode: "LIVE",
      snapshotVersion: spaceReaderLeakageRiskSnapshotVersion,
      readerRelease: release,
    }))
    .sort((left, right) => (
      right.releaseDate.localeCompare(left.releaseDate)
      || right.name.localeCompare(left.name, undefined, { numeric: true })
    ));
}

async function getDiceLeakageReleaseOptions(mode, refresh = false) {
  if (!shouldUseLiveJira()) {
    return [];
  }

  const normalizedMode = normalizeMode(mode);
  const [calendar, jiraVersions] = await Promise.all([
    getDiceReleaseCalendar(refresh),
    getDiceJiraVersions(diceProjectKey, refresh),
  ]);
  const jiraVersionByName = new Map(jiraVersions.map((version) => [
    String(version?.name || "").trim(),
    version,
  ]));
  const releasesByName = new Map();

  for (const release of calendar) {
    const jiraVersion = jiraVersionByName.get(release.name);
    const releaseDate = normalizeStoredDateKey(release.releaseDate);
    const lockdownDate = normalizeStoredDateKey(release.lockdownDate);
    if (!jiraVersion || !releaseDate || (normalizedMode === "DEV" && !lockdownDate)) {
      continue;
    }

    const option = {
      name: release.name,
      jiraVersionId: String(jiraVersion.id || ""),
      releaseDate,
      lockdownDate,
      anchorDate: normalizedMode === "DEV" ? lockdownDate : releaseDate,
      projectKey: diceProjectKey,
      mode: normalizedMode,
      snapshotVersion: diceLeakageRiskSnapshotVersion,
    };
    const current = releasesByName.get(option.name);
    if (!current || option.releaseDate > current.releaseDate) {
      releasesByName.set(option.name, option);
    }
  }

  const today = getDateKey();
  return [...releasesByName.values()]
    .filter((release) => normalizedMode === "DEV"
      ? release.lockdownDate <= today
      : release.releaseDate <= today)
    .sort((left, right) => (
      right.releaseDate.localeCompare(left.releaseDate)
      || compareVersionNames(right.name, left.name)
    ));
}

async function getDiceReaderLeakageReleaseOptions(mode) {
  const normalizedMode = normalizeMode(mode);
  const catalog = await getReaderReleases({
    game: "dice-with-buddies",
    context: normalizedMode,
    asOf: getDateKey(),
    historicalMode: "exact",
  });
  const today = getDateKey();

  return (catalog.releases || [])
    .filter((release) => (
      String(release?.id || "").trim()
      && normalizeStoredDateKey(release?.releaseDate)
      && (normalizedMode !== "LIVE" || release.releaseDate <= today)
    ))
    .map((release) => ({
      name: release.name,
      jiraVersionId: String(release.id),
      releaseDate: normalizeStoredDateKey(release.releaseDate),
      lockdownDate: normalizeStoredDateKey(release.lockdownDate),
      anchorDate: normalizedMode === "DEV" ? normalizeStoredDateKey(release.lockdownDate) : normalizeStoredDateKey(release.releaseDate),
      projectKey: diceProjectKey,
      mode: normalizedMode,
      snapshotVersion: diceReaderLeakageRiskSnapshotVersion,
      readerRelease: release,
    }))
    .filter((release) => Boolean(release.anchorDate))
    .sort((left, right) => (
      right.releaseDate.localeCompare(left.releaseDate)
      || right.name.localeCompare(left.name, undefined, { numeric: true })
    ));
}

async function getScrabbleGoReaderLeakageReleaseOptions(mode, readerGame = "scrabble-go", projectKey = scrabbleProjectKey) {
  const normalizedMode = normalizeMode(mode);
  const catalog = await getReaderReleases({
    game: readerGame,
    context: normalizedMode,
    asOf: getDateKey(),
  });
  const today = getDateKey();
  return (catalog.releases || [])
    .map((release) => ({
      name: release.name,
      jiraVersionId: String(release.id || ""),
      releaseDate: normalizeStoredDateKey(release.releaseDate),
      lockdownDate: normalizeStoredDateKey(release.lockdownDate),
      anchorDate: normalizedMode === "DEV"
        ? normalizeStoredDateKey(release.lockdownDate)
        : normalizeStoredDateKey(release.releaseDate),
      projectKey,
      mode: normalizedMode,
      snapshotVersion: readerGame === "wheel-of-fortune"
        ? wofReaderLeakageRiskSnapshotVersion
        : readerGame === "scrabble-2"
          ? scrabble2ReaderLeakageRiskSnapshotVersion
          : scrabbleGoReaderLeakageRiskSnapshotVersion,
      readerGame,
      readerRelease: release,
    }))
    .filter((release) => release.jiraVersionId && release.anchorDate && release.anchorDate <= today)
    .sort((left, right) => right.releaseDate.localeCompare(left.releaseDate) || left.name.localeCompare(right.name, undefined, { numeric: true }));
}

async function getScrabbleGoReaderLeakageRiskScoringSnapshot(mode, readerGame = "scrabble-go", projectKey = scrabbleProjectKey) {
  const normalizedMode = normalizeMode(mode);
  const releases = await getScrabbleGoReaderLeakageReleaseOptions(normalizedMode, readerGame, projectKey);
  const selectedRelease = await selectDiceLeakageReleaseWithSufficientSample(releases, normalizedMode);
  if (!selectedRelease) return null;
  try {
    const snapshot = await getLeakageRiskSnapshot(selectedRelease, getDateKey());
    return snapshot?.date ? {
      ...snapshot,
      releaseName: selectedRelease.name,
      releaseDate: selectedRelease.releaseDate,
      anchorDate: selectedRelease.anchorDate,
      sampleFallbackFrom: selectedRelease.sampleFallbackFrom || null,
    } : null;
  } catch (error) {
    return {
      unavailableMessage: `Leakage Risk is unavailable: ${error?.message || "Project Reader could not establish the required release evidence."}`,
      releaseName: selectedRelease.name,
      releaseDate: selectedRelease.releaseDate,
      anchorDate: selectedRelease.anchorDate,
    };
  }
}

async function getScrabbleLeakageReleaseOptions(projectKey, mode, refresh = false) {
  if (!shouldUseLiveJira()) {
    return [];
  }

  const normalizedProjectKey = normalizeProjectKey(projectKey);
  const normalizedMode = normalizeMode(mode);
  const [calendar, jiraVersions] = await Promise.all([
    loadScrabbleReleaseCalendar(normalizedProjectKey, refresh),
    queryJiraProjectVersions(scrabbleProjectKey),
  ]);
  const jiraVersionByName = new Map(jiraVersions.map((version) => [
    String(version?.name || "").trim(),
    version,
  ]));
  const today = getDateKey();

  return calendar.map((release) => {
    const jiraVersion = jiraVersionByName.get(release.name);
    return jiraVersion ? {
      name: release.name,
      version: release.version,
      jiraVersionId: String(jiraVersion.id || ""),
      releaseDate: release.releaseDate,
      lockdownDate: release.lockdownDate,
      anchorDate: normalizedMode === "DEV" ? release.lockdownDate : release.releaseDate,
      projectKey: normalizedProjectKey,
      mode: normalizedMode,
      snapshotVersion: scrabbleLeakageRiskSnapshotVersion,
    } : null;
  }).filter((release) => (
    release
    && (normalizedMode === "DEV" ? release.lockdownDate <= today : release.releaseDate <= today)
  )).sort((left, right) => (
    right.releaseDate.localeCompare(left.releaseDate)
    || compareVersionNames(right.version, left.version)
  ));
}

async function getWofLeakageReleaseOptions(refresh = false) {
  if (!shouldUseLiveJira()) {
    return [];
  }

  if (refresh) {
    await refreshWofReleaseContext(true);
  }
  const [calendar, jiraVersions] = await Promise.all([
    loadWofReleaseCalendar(refresh),
    queryJiraProjectVersions(wofProjectKey),
  ]);
  const jiraVersionByName = new Map(jiraVersions.map((version) => [
    String(version?.name || "").trim(),
    version,
  ]));
  const today = getDateKey();

  return calendar.releases.map((release) => {
    const jiraVersion = jiraVersionByName.get(release.name);
    return jiraVersion ? {
      name: release.name,
      version: release.version,
      jiraVersionId: String(jiraVersion.id || ""),
      releaseDate: release.releaseDate,
      lockdownDate: null,
      anchorDate: release.releaseDate,
      projectKey: wofProjectKey,
      mode: "LIVE",
      snapshotVersion: wofLeakageRiskSnapshotVersion,
    } : null;
  }).filter((release) => release && release.releaseDate <= today)
    .sort((left, right) => (
      compareVersionNames(right.version, left.version)
      || right.releaseDate.localeCompare(left.releaseDate)
    ));
}

async function getLeakageReleaseOptions(projectKey, mode, refresh = false, game = null) {
  const normalizedProjectKey = normalizeProjectKey(projectKey);
  const normalizedMode = normalizeMode(mode);
  if (isSpaceProject(normalizedProjectKey) && normalizedMode === "LIVE") {
    if (isStumbleGuysReaderSourceActive()) {
      return getStumbleGuysReaderLeakageReleaseOptions();
    }
    return getSpaceLeakageReleaseOptions(refresh);
  }
  if (isDiceProject(normalizedProjectKey)) {
    if (isReaderActive({ id: "4", jiraProjectKey: diceProjectKey })) {
      return getDiceReaderLeakageReleaseOptions(normalizedMode);
    }
    return getDiceLeakageReleaseOptions(normalizedMode, refresh);
  }
  if (isScrabbleProject(normalizedProjectKey)) {
    const scrabbleGame = game || { id: "1", jiraProjectKey: scrabbleProjectKey };
    if (isReaderActive(scrabbleGame)) {
      return getScrabbleGoReaderLeakageReleaseOptions(
        normalizedMode,
        getReaderGameId(scrabbleGame),
        normalizeProjectKey(scrabbleGame.jiraProjectKey),
      );
    }
    return getScrabbleLeakageReleaseOptions(normalizedProjectKey, normalizedMode, refresh);
  }
  if (isWofProject(normalizedProjectKey) && normalizedMode === "LIVE") {
    if (isReaderActive(game || { jiraProjectKey: wofProjectKey })) {
      return getScrabbleGoReaderLeakageReleaseOptions("LIVE", "wheel-of-fortune", wofProjectKey);
    }
    return getWofLeakageReleaseOptions(refresh);
  }
  return [];
}

function selectLeakageRelease(releaseOptions, selectedReleaseName, mode = "LIVE", options = {}) {
  const releases = Array.isArray(releaseOptions) ? releaseOptions : [];
  const requestedName = String(selectedReleaseName || "").trim();
  if (requestedName) {
    return releases.find((release) => release.name === requestedName) || null;
  }

  if (normalizeMode(mode) === "DEV") {
    const today = getDateKey();
    const activeRelease = releases
      .filter((release) => release.lockdownDate <= today && today < release.releaseDate)
      .sort((left, right) => (
        left.releaseDate.localeCompare(right.releaseDate)
        || compareVersionNames(left.name, right.name)
      ))[0];
    if (activeRelease || options.requireActive) {
      return activeRelease || null;
    }
  }

  return releases[0] || null;
}

function getDiceLeakageDefaultCandidates(releaseOptions, mode) {
  const releases = Array.isArray(releaseOptions) ? releaseOptions : [];
  if (normalizeMode(mode) !== "DEV") {
    return releases;
  }

  const today = getDateKey();
  const active = releases
    .filter((release) => release.lockdownDate <= today && today < release.releaseDate)
    .sort((left, right) => (
      left.releaseDate.localeCompare(right.releaseDate)
      || compareVersionNames(left.name, right.name)
    ));
  const activeNames = new Set(active.map((release) => release.name));
  return [
    ...active,
    ...releases.filter((release) => !activeNames.has(release.name)),
  ];
}

async function getLeakageDenominatorCount(selectedRelease) {
  const releaseKey = getLeakageRiskReleaseKey(selectedRelease);
  const store = await readLeakageRiskStore();
  const storedRelease = getLeakageRiskReleaseStore(store, selectedRelease);
  if (storedRelease.snapshots.length) {
    return Number(storedRelease.denominatorCount) || 0;
  }

  if (!leakageDenominatorCache.has(releaseKey)) {
    const request = isReaderBackedLeakageRelease(selectedRelease)
      ? getReaderReleaseIssueSubset({
        game: selectedRelease.readerGame || getReaderGameId({ jiraProjectKey: selectedRelease.projectKey }),
        releaseId: selectedRelease.jiraVersionId,
        cohort: "PRE_RELEASE_DEFECTS",
      }).then((response) => {
        assertAvailableReaderLeakageSubset(response, "PRE_RELEASE_DEFECTS", selectedRelease);
        return response.issues.length;
      })
      : queryJiraCount(buildLeakageDenominatorJql(selectedRelease))
        .then((count) => Math.max(0, Math.round(Number(count) || 0)));
    const task = request
      .catch((error) => {
        leakageDenominatorCache.delete(releaseKey);
        throw error;
      });
    leakageDenominatorCache.set(releaseKey, task);
  }

  return leakageDenominatorCache.get(releaseKey);
}

async function selectDiceLeakageReleaseWithSufficientSample(releaseOptions, mode) {
  const candidates = getDiceLeakageDefaultCandidates(releaseOptions, mode);
  const defaultRelease = selectLeakageRelease(releaseOptions, "", mode);

  for (const candidate of candidates) {
    const denominatorCount = await getLeakageDenominatorCount(candidate);
    if (denominatorCount >= minimumLeakageSampleSize) {
      return {
        ...candidate,
        denominatorCount,
        sampleFallbackFrom: candidate.name === defaultRelease?.name ? null : defaultRelease?.name || null,
      };
    }
  }

  return defaultRelease;
}

async function selectWofLeakageReleaseWithSufficientSample(releaseOptions) {
  const candidates = Array.isArray(releaseOptions) ? releaseOptions : [];
  const defaultRelease = candidates[0] || null;
  if (!defaultRelease) {
    return null;
  }
  if (
    wofLeakageSelectionCache?.expiresAt > Date.now()
    && wofLeakageSelectionCache.defaultReleaseName === defaultRelease.name
  ) {
    return wofLeakageSelectionCache.release;
  }

  const versionClause = buildJqlVersionInClause("affectedVersion", candidates.map((release) => release.name));
  const issues = await queryJiraIssues(
    `${buildWofBugScopeJql()} AND ${versionClause}`,
    ["created", "versions"],
    100,
  );
  const denominatorByRelease = new Map(candidates.map((release) => [release.name, 0]));
  for (const issue of issues) {
    const createdDate = normalizeStoredDateKey(String(issue?.fields?.created || "").slice(0, 10));
    if (!createdDate) {
      continue;
    }
    const issueVersionNames = new Set((issue?.fields?.versions || [])
      .map((version) => String(version?.name || "").trim()));
    for (const release of candidates) {
      if (createdDate <= release.releaseDate && issueVersionNames.has(release.name)) {
        denominatorByRelease.set(release.name, (denominatorByRelease.get(release.name) || 0) + 1);
      }
    }
  }

  for (const release of candidates) {
    const denominatorCount = denominatorByRelease.get(release.name) || 0;
    leakageDenominatorCache.set(getLeakageRiskReleaseKey(release), Promise.resolve(denominatorCount));
    if (denominatorCount >= minimumLeakageSampleSize) {
      const selectedRelease = {
        ...release,
        denominatorCount,
        sampleFallbackFrom: release.name === defaultRelease.name ? null : defaultRelease.name,
      };
      wofLeakageSelectionCache = {
        defaultReleaseName: defaultRelease.name,
        release: selectedRelease,
        expiresAt: Date.now() + getCacheDurationMs(),
      };
      return selectedRelease;
    }
  }

  const selectedRelease = {
    ...defaultRelease,
    denominatorCount: denominatorByRelease.get(defaultRelease.name) || 0,
  };
  wofLeakageSelectionCache = {
    defaultReleaseName: defaultRelease.name,
    release: selectedRelease,
    expiresAt: Date.now() + getCacheDurationMs(),
  };
  return selectedRelease;
}

function getLeakageReleaseMarkers(releaseOptions, range) {
  return (releaseOptions || [])
    .filter((release) => release.releaseDate >= range.startDate && release.releaseDate <= range.endDate)
    .map((release) => ({
      date: release.releaseDate,
      label: release.name,
      versions: [{
        name: release.name,
        jiraVersionId: release.jiraVersionId,
      }],
    }))
    .sort((left, right) => left.date.localeCompare(right.date));
}

async function ensureLeakageRiskHistory(selectedRelease, rangeInMonths = defaultTrendMonths) {
  const releaseKey = getLeakageRiskReleaseKey(selectedRelease);
  const backfillKey = `${releaseKey}:LEAKAGE_RISK:${rangeInMonths}`;

  if (backfillTasks.has(backfillKey)) {
    return backfillTasks.get(backfillKey);
  }

  const task = backfillLeakageRiskHistory(selectedRelease, rangeInMonths).finally(() => {
    backfillTasks.delete(backfillKey);
  });
  backfillTasks.set(backfillKey, task);
  return task;
}

async function ensureLeakageRiskDate(selectedRelease, dateKey) {
  const normalizedDateKey = normalizeDateKey(dateKey);
  const releaseKey = getLeakageRiskReleaseKey(selectedRelease);
  const backfillKey = `${releaseKey}:LEAKAGE_RISK:${normalizedDateKey}`;

  if (backfillTasks.has(backfillKey)) {
    return backfillTasks.get(backfillKey);
  }

  const task = backfillLeakageRiskDates(selectedRelease, [normalizedDateKey]).finally(() => {
    backfillTasks.delete(backfillKey);
  });
  backfillTasks.set(backfillKey, task);
  return task;
}

async function backfillLeakageRiskHistory(selectedRelease, rangeInMonths = defaultTrendMonths) {
  const store = await readLeakageRiskStore();
  const snapshots = getLeakageRiskReleaseSnapshots(store, selectedRelease);
  const existingDates = new Set(snapshots.map((snapshot) => snapshot.date));
  const missingDates = getLeakageRiskDateKeys(selectedRelease, rangeInMonths)
    .filter((dateKey) => !existingDates.has(dateKey));

  if (!missingDates.length) {
    return { written: false, count: 0 };
  }

  return backfillLeakageRiskDates(selectedRelease, missingDates);
}

async function backfillLeakageRiskDates(selectedRelease, missingDates) {
  const anchorDate = getLeakageAnchorDate(selectedRelease);
  const validDates = [...new Set((missingDates || [])
    .map(normalizeDateKey)
    .filter((dateKey) => anchorDate && dateKey >= anchorDate && dateKey <= getDateKey()))]
    .sort();

  if (!validDates.length) {
    return { written: false, count: 0 };
  }

  let writtenCount = 0;
  for (let index = 0; index < validDates.length; index += backfillBatchSize) {
    const batchDates = validDates.slice(index, index + backfillBatchSize);
    const batchSnapshots = await getLeakageRiskBackfillSnapshots(selectedRelease, batchDates);
    await writeLeakageRiskBatch(selectedRelease, batchSnapshots);
    writtenCount += batchSnapshots.length;
  }

  return { written: writtenCount > 0, count: writtenCount };
}

async function getLeakageRiskBackfillSnapshots(selectedRelease, dates) {
  try {
    const sortedDates = [...dates].sort();
    const maxDate = sortedDates.at(-1);
    const projectKey = normalizeProjectKey(selectedRelease?.projectKey || spaceProjectKey);
    const mode = normalizeMode(selectedRelease?.mode || "LIVE");
    if (isSpaceProject(projectKey) && mode === "LIVE" && isStumbleGuysReaderSourceActive()) {
      return getStumbleGuysReaderLeakageRiskBackfillSnapshots(selectedRelease, sortedDates);
    }
    if (isReaderBackedLeakageRelease(selectedRelease)) {
      return getReaderLeakageRiskBackfillSnapshots(
        selectedRelease,
        sortedDates,
        selectedRelease.readerGame || getReaderGameId({ jiraProjectKey: projectKey }),
      );
    }
    const issueFields = ["priority", "created", "resolutiondate"];
    if (isDiceProject(projectKey)) {
      issueFields.push("fixVersions", "versions");
    }
    const [denominatorCount, issues] = await Promise.all([
      queryJiraCount(buildLeakageDenominatorJql(selectedRelease)),
      queryJiraIssues(buildLeakageCandidateJql(selectedRelease, maxDate), issueFields, 500),
    ]);
    const releaseContexts = isDiceProject(projectKey) && mode === "LIVE"
      ? new Map(await Promise.all(sortedDates.map(async (date) => [
        date,
        await getDiceReleaseContext(projectKey, date),
      ])))
      : new Map();

    return sortedDates.map((date) => {
      const dateIssues = issues.filter((issue) => {
        const createdDate = normalizeStoredDateKey(String(issue?.fields?.created || "").slice(0, 10));
        if (!createdDate || createdDate > date) {
          return false;
        }
        return !(isDiceProject(projectKey) && mode === "LIVE")
          || isDiceLiveIssue(issue, releaseContexts.get(date));
      });
      const issueRecords = dateIssues
        .map((issue) => normalizeLeakageIssueFromJira(issue, projectKey))
        .filter(Boolean)
        .sort((left, right) => left.createdDate.localeCompare(right.createdDate) || left.key.localeCompare(right.key));
      return {
        date,
        denominatorCount,
        issues: issueRecords,
      };
    });
  } catch (error) {
    if (error?.code === "PROJECT_READER_LEAKAGE_UNKNOWN") {
      throw error;
    }
    throw new Error(`Jira fetch failed while loading Leakage Risk for ${selectedRelease.name}: ${error.message}`);
  }
}

async function getStumbleGuysReaderLeakageRiskBackfillSnapshots(selectedRelease, dates) {
  const requestSubset = ({ releaseId, cohort, asOf = null }) => getReaderReleaseIssueSubset({
    game: "stumble-guys",
    releaseId,
    cohort,
    asOf,
  });
  const unavailable = (response, subset, date = null) => {
    if (response?.availability === "AVAILABLE") return;
    const reason = response?.unavailableReasons?.[0] || "required release evidence is unavailable.";
    throw new Error(`Project Reader could not provide ${subset} for ${selectedRelease.name}${date ? ` on ${date}` : ""}: ${reason}`);
  };

  // Reader owns release membership, eligibility, and cohort boundaries. Q
  // receives factual pre/post-release cohorts and performs only the KPI
  // arithmetic: POST_RELEASE_DEFECTS / PRE_RELEASE_DEFECTS.
  const preRelease = await requestSubset({
    releaseId: selectedRelease.jiraVersionId,
    cohort: "PRE_RELEASE_DEFECTS",
  });
  unavailable(preRelease, "PRE_RELEASE_DEFECTS");
  const denominatorCount = preRelease.issues.length;

  return Promise.all(dates.map(async (date) => {
    const postRelease = await requestSubset({
      releaseId: selectedRelease.jiraVersionId,
      cohort: "POST_RELEASE_DEFECTS",
      asOf: date,
    });
    unavailable(postRelease, "POST_RELEASE_DEFECTS", date);
    const issues = postRelease.issues
      .map(normalizeLeakageIssueFromReader)
      .filter(Boolean)
      .sort((left, right) => left.createdDate.localeCompare(right.createdDate) || left.key.localeCompare(right.key));
    return { date, denominatorCount, issues };
  }));
}

async function getReaderLeakageRiskBackfillSnapshots(selectedRelease, dates, readerGame) {
  const preRelease = await getReaderReleaseIssueSubset({
    game: readerGame,
    releaseId: selectedRelease.jiraVersionId,
    cohort: "PRE_RELEASE_DEFECTS",
  });
  assertAvailableReaderLeakageSubset(preRelease, "PRE_RELEASE_DEFECTS", selectedRelease);
  const denominatorCount = preRelease.issues.length;

  return Promise.all(dates.map(async (date) => {
    const postRelease = await getReaderReleaseIssueSubset({
      game: readerGame,
      releaseId: selectedRelease.jiraVersionId,
      cohort: "POST_RELEASE_DEFECTS",
      asOf: date,
    });
    assertAvailableReaderLeakageSubset(postRelease, "POST_RELEASE_DEFECTS", selectedRelease, date);
    return {
      date,
      denominatorCount,
      issues: postRelease.issues
        .map(normalizeLeakageIssueFromReader)
        .filter(Boolean)
        .sort((left, right) => left.createdDate.localeCompare(right.createdDate) || left.key.localeCompare(right.key)),
    };
  }));
}

function assertAvailableReaderLeakageSubset(response, cohort, selectedRelease, date = null) {
  if (response?.availability === "AVAILABLE") return;
  const reason = response?.unavailableReasons?.[0] || "required release evidence is unavailable.";
  throw new Error(`Project Reader could not provide ${cohort} for ${selectedRelease.name}${date ? ` on ${date}` : ""}: ${reason}`);
}

async function ensurePlayerFacingHistory(game, rangeInMonths = defaultTrendMonths) {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const snapshotKey = getPlayerFacingSnapshotKey(projectKey);
  const backfillKey = `${snapshotKey}:PLAYER_FACING:${rangeInMonths}`;

  if (backfillTasks.has(backfillKey)) {
    return backfillTasks.get(backfillKey);
  }

  const task = backfillPlayerFacingHistory(projectKey, rangeInMonths).finally(() => {
    backfillTasks.delete(backfillKey);
  });
  backfillTasks.set(backfillKey, task);
  return task;
}

async function ensurePlayerFacingDate(game, dateKey) {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const normalizedDateKey = normalizeDateKey(dateKey);
  const snapshotKey = getPlayerFacingSnapshotKey(projectKey);
  const backfillKey = `${snapshotKey}:PLAYER_FACING:${normalizedDateKey}`;

  if (backfillTasks.has(backfillKey)) {
    return backfillTasks.get(backfillKey);
  }

  const task = backfillPlayerFacingDates(projectKey, [normalizedDateKey]).finally(() => {
    backfillTasks.delete(backfillKey);
  });
  backfillTasks.set(backfillKey, task);
  return task;
}

async function backfillPlayerFacingHistory(projectKey, rangeInMonths = defaultTrendMonths) {
  const snapshotKey = getPlayerFacingSnapshotKey(projectKey);
  const store = await readPlayerFacingStore();
  const snapshots = getProjectPlayerFacingSnapshots(store, snapshotKey);
  const existingDates = new Set(snapshots.map((snapshot) => snapshot.date));
  const missingDates = getDateKeysInRange(rangeInMonths).filter((dateKey) => !existingDates.has(dateKey));

  if (!missingDates.length) {
    return { written: false, count: 0 };
  }

  return backfillPlayerFacingDates(projectKey, missingDates);
}

async function backfillPlayerFacingDates(projectKey, missingDates) {
  const snapshotKey = getPlayerFacingSnapshotKey(projectKey);
  const validDates = [...new Set((missingDates || [])
    .map(normalizeDateKey)
    .filter((dateKey) => dateKey <= getDateKey()))]
    .sort();

  if (!validDates.length) {
    return { written: false, count: 0 };
  }

  let writtenCount = 0;
  for (let index = 0; index < validDates.length; index += backfillBatchSize) {
    const batchDates = validDates.slice(index, index + backfillBatchSize);
    const backfilledSnapshots = await mapWithConcurrency(batchDates, 2, async (dateKey) => (
      getPlayerFacingBackfillSnapshot(projectKey, dateKey)
    ));

    await writePlayerFacingBatch(snapshotKey, backfilledSnapshots);
    writtenCount += backfilledSnapshots.length;
  }

  return { written: writtenCount > 0, count: writtenCount };
}

async function getPlayerFacingBackfillSnapshot(projectKey, dateKey) {
  try {
    const [allIssues, playerFacingIssues] = await Promise.all([
      queryJiraIssues(buildHistoricalPlayerFacingTotalJql(projectKey, dateKey), ["labels", "priority", "created", "resolutiondate"], 100),
      queryJiraIssues(buildHistoricalPlayerFacingJql(projectKey, dateKey), ["labels", "priority", "created", "resolutiondate"], 100),
    ]);
    const playerFacingIssueIds = new Set(playerFacingIssues.map((issue) => String(issue?.id || issue?.key || "").trim()).filter(Boolean));

    return normalizePlayerFacingSnapshot({
      date: dateKey,
      issues: allIssues
        .map((issue) => normalizePlayerFacingIssueFromJira(issue, playerFacingIssueIds))
        .filter(Boolean)
        .sort((left, right) => left.createdDate.localeCompare(right.createdDate) || left.key.localeCompare(right.key)),
      playerFacingIssueIds: [...playerFacingIssueIds].sort(),
    });
  } catch (error) {
    throw new Error(`Jira fetch failed while loading Player-Facing Defect Concentration for ${dateKey}: ${error.message}`);
  }
}

function buildMockPriorityTrend(game, mode, rangeInMonths = defaultTrendMonths) {
  const normalizedMode = normalizeMode(mode);
  const totalTrend = buildMockTrend(game, normalizedMode, getMockOpenBugCount(game, normalizedMode), rangeInMonths);

  return totalTrend.map((point, index) => {
    const total = point.value;
    const p3 = Math.max(0, Math.round(total * (0.42 + Math.sin(index / 14) * 0.03)));
    const p2 = Math.max(0, Math.round(total * (0.34 + Math.cos(index / 17) * 0.03)));
    const p1 = Math.max(0, Math.round(total * 0.08));
    const p0 = Math.max(0, Math.round(total * 0.01));
    const none = Math.max(0, total - p3 - p2 - p1 - p0);

    return {
      date: point.date,
      none,
      p3,
      p2,
      p1,
      p0,
    };
  });
}

function buildMockComponentHotspotTrend(game, rangeInMonths = defaultTrendMonths) {
  const today = new Date();
  const start = addMonths(today, -rangeInMonths);
  const days = Math.max(2, Math.round((today.getTime() - start.getTime()) / dayMs));

  return Array.from({ length: days + 1 }, (_, index) => {
    const date = getDateKey(new Date(start.getTime() + index * dayMs));
    return buildMockComponentHotspotSnapshot(game, date, index);
  });
}

function buildMockComponentHotspotSnapshot(game, dateKey, index = 0) {
  const names = [
    "Gameplay",
    "Matchmaking",
    "Store",
    "Events",
    "Backend",
    "Ads",
    "Progression",
    "Social",
    "LiveOps",
    "Unassigned",
    "Localization",
    "UI",
  ];
  const seed = Number(game.id || 1) * 7;
  const components = names.map((name, componentIndex) => {
    const base = Math.max(2, 42 - componentIndex * 3);
    const wave = Math.round(Math.sin(seed + index / 8 + componentIndex) * Math.max(1, base * 0.18));
    const total = Math.max(0, base + wave + (componentIndex < 3 ? Math.round(index / 12) : -Math.round(index / 35)));
    const p0 = componentIndex < 2 ? Math.max(0, Math.round(total * 0.01)) : 0;
    const p1 = Math.max(0, Math.round(total * (componentIndex < 4 ? 0.08 : 0.03)));
    const p2 = Math.max(0, Math.round(total * (0.28 + (componentIndex % 3) * 0.03)));
    const p3 = Math.max(0, Math.min(total - p0 - p1 - p2, Math.round(total * 0.48)));
    const none = Math.max(0, total - p0 - p1 - p2 - p3);

    return normalizeComponentHotspotComponent({
      name,
      total,
      none,
      p0,
      p1,
      p2,
      p3,
      oldestAgeDays: Math.max(1, Math.round(12 + componentIndex * 9 + index / 3)),
    });
  });

  return normalizeComponentHotspotSnapshot({
    date: dateKey,
    components,
  });
}

function buildMockAgeDistributionTrend(game, mode, rangeInMonths = defaultTrendMonths) {
  const normalizedMode = normalizeMode(mode);
  const totalTrend = buildMockTrend(game, normalizedMode, getMockOpenBugCount(game, normalizedMode), rangeInMonths);

  return totalTrend.map((point, index) => {
    const total = point.value;
    const d180Plus = Math.max(0, Math.round(total * (0.28 + Math.sin(index / 19) * 0.03)));
    const d90To180 = Math.max(0, Math.round(total * (0.27 + Math.cos(index / 17) * 0.03)));
    const d30To90 = Math.max(0, Math.round(total * (0.36 + Math.sin(index / 23) * 0.03)));
    const lt30 = Math.max(0, total - d180Plus - d90To180 - d30To90);

    return {
      date: point.date,
      d180Plus,
      d90To180,
      d30To90,
      lt30,
    };
  });
}

function buildMockPriorityAgeTrend(game, mode, rangeInMonths = defaultTrendMonths) {
  const today = new Date();
  const start = addMonths(today, -rangeInMonths);
  const days = Math.max(2, Math.round((today.getTime() - start.getTime()) / dayMs));
  const snapshots = Array.from({ length: days + 1 }, (_, index) => {
    const date = getDateKey(new Date(start.getTime() + index * dayMs));
    return buildMockPriorityAgeSnapshot(game, mode, date, index);
  });

  return buildPriorityAgeRiskTrend(snapshots, snapshots.map((snapshot) => snapshot.date));
}

function buildMockPriorityAgeSnapshot(game, mode, dateKey, index = 0) {
  const normalizedMode = normalizeMode(mode);
  const seed = Number(game.id || 1) * (normalizedMode === "LIVE" ? 4 : 6);
  const baseByPriority = {
    p0: normalizedMode === "LIVE" ? 2 : 4,
    p1: normalizedMode === "LIVE" ? 7 : 12,
    p2: normalizedMode === "LIVE" ? 24 : 38,
    p3: normalizedMode === "LIVE" ? 42 : 58,
  };
  const snapshot = { date: dateKey };

  for (const [priorityIndex, priority] of priorityAgePriorities.entries()) {
    const base = baseByPriority[priority.key] || 0;
    const wave = Math.max(0, Math.round(Math.sin(seed + index / 9 + priorityIndex) * Math.max(1, base * 0.18)));
    const total = Math.max(0, base + wave - Math.round(index / 45));
    const d180Plus = Math.max(0, Math.round(total * (0.08 + priorityIndex * 0.02)));
    const d90To180 = Math.max(0, Math.round(total * (0.14 + priorityIndex * 0.015)));
    const d30To90 = Math.max(0, Math.round(total * (0.24 + priorityIndex * 0.02)));
    const lt30 = Math.max(0, total - d30To90 - d90To180 - d180Plus);
    snapshot[priority.key] = {
      lt30,
      d30To90,
      d90To180,
      d180Plus,
    };
  }

  return snapshot;
}

function buildMockResolutionSpeedTrend(game, mode, rangeInMonths = defaultTrendMonths) {
  const normalizedMode = normalizeMode(mode);
  const today = new Date();
  const start = addMonths(today, -rangeInMonths);
  const days = Math.max(2, Math.round((today.getTime() - start.getTime()) / dayMs));
  const base = normalizedMode === "LIVE" ? 4.2 : 8.8;
  const seed = Number(game.id || 1) * (normalizedMode === "LIVE" ? 3 : 5);

  return Array.from({ length: days + 1 }, (_, index) => {
    const date = getDateKey(new Date(start.getTime() + index * dayMs));
    const wave = Math.sin(seed + index / 8) * 1.1;
    const drift = Math.cos(seed / 2 + index / 17) * 0.7;
    const overall = roundNumber(Math.max(0.4, base + wave + drift), 1);
    return {
      date,
      overall,
      p0: roundNumber(overall * 1.55, 1),
      p1: roundNumber(overall * 1.28, 1),
      p2: roundNumber(overall * 0.98, 1),
      p3: roundNumber(overall * 0.82, 1),
      available: true,
    };
  });
}

function buildMockFixQualityTrend(game, mode, rangeInMonths = defaultTrendMonths) {
  const normalizedMode = normalizeMode(mode);
  const today = new Date();
  const start = addMonths(today, -rangeInMonths);
  const days = Math.max(2, Math.round((today.getTime() - start.getTime()) / dayMs));
  const seed = Number(game.id || 1) * (normalizedMode === "DEV" ? 3 : 5);

  return Array.from({ length: days + 1 }, (_, index) => {
    const date = getDateKey(new Date(start.getTime() + index * dayMs));
    const closedCount = Math.max(0, Math.round(18 + Math.sin((index + seed) / 8) * 8 + (index % 5)));
    const reopenedCount = Math.max(0, Math.round(closedCount * (0.04 + Math.max(0, Math.cos((index + seed) / 11)) * 0.08)));
    const analysed = reopenedCount ? Math.max(1, reopenedCount - (index % 2)) : 0;

    return {
      date,
      reopenedCount,
      closedCount,
      reopenedRatePct: closedCount ? roundNumber((reopenedCount / closedCount) * 100, 1) : null,
      averageTimeToReopenHours: analysed ? roundNumber(18 + (index % 9) * 7 + Math.sin(index / 6) * 6, 1) : null,
      reopenedIssuesAnalysedCount: analysed,
      available: true,
    };
  });
}

function buildMockResolutionOutcomeTrend(game, rangeInMonths = defaultTrendMonths) {
  const today = new Date();
  const start = addMonths(today, -rangeInMonths);
  const days = Math.max(2, Math.round((today.getTime() - start.getTime()) / dayMs));
  const seed = Number(game.id || 1) * 13;

  return Array.from({ length: days + 1 }, (_, index) => {
    const date = getDateKey(new Date(start.getTime() + index * dayMs));
    const done = Math.max(0, Math.round(1180 + index * 3.2 + Math.sin((index + seed) / 18) * 28));
    const wontFix = Math.max(0, Math.round(72 + index * 0.26 + Math.sin((index + seed) / 21) * 5));
    const byDesign = Math.max(0, Math.round(88 + index * 0.3 + Math.cos((index + seed) / 15) * 6));
    const duplicate = Math.max(0, Math.round(64 + index * 0.22 + Math.cos((index + seed) / 17) * 4));
    const other = Math.max(0, Math.round(52 + index * 0.2 + Math.sin((index + seed) / 13) * 3));

    return normalizeResolutionOutcomeSnapshot({
      date,
      done,
      wontFix,
      byDesign,
      duplicate,
      other,
    });
  });
}

function buildMockPlayerFacingTrend(game, rangeInMonths = defaultTrendMonths) {
  const today = new Date();
  const start = addMonths(today, -rangeInMonths);
  const days = Math.max(2, Math.round((today.getTime() - start.getTime()) / dayMs));
  const seed = Number(game.id || 1) * 9;

  return Array.from({ length: days + 1 }, (_, index) => {
    const date = getDateKey(new Date(start.getTime() + index * dayMs));
    const totalOpen = Math.max(1, Math.round(620 + index * 1.6 + Math.sin((index + seed) / 12) * 34));
    const playerFacingOpen = Math.max(0, Math.round(totalOpen * (0.16 + Math.sin((index + seed) / 18) * 0.025)));
    const p0 = Math.max(0, Math.round(playerFacingOpen * 0.02));
    const p1 = Math.max(0, Math.round(playerFacingOpen * 0.08));
    const p2 = Math.max(0, Math.round(playerFacingOpen * 0.34));
    const p3 = Math.max(0, playerFacingOpen - p0 - p1 - p2);
    const ageBuckets = {
      lt3: splitMockPlayerFacingBucket(Math.round(playerFacingOpen * 0.18), { p0, p1, p2, p3 }, playerFacingOpen),
      d3To7: splitMockPlayerFacingBucket(Math.round(playerFacingOpen * 0.22), { p0, p1, p2, p3 }, playerFacingOpen),
      d7To30: splitMockPlayerFacingBucket(Math.round(playerFacingOpen * 0.38), { p0, p1, p2, p3 }, playerFacingOpen),
      gt30: splitMockPlayerFacingBucket(Math.max(0, playerFacingOpen - Math.round(playerFacingOpen * 0.18) - Math.round(playerFacingOpen * 0.22) - Math.round(playerFacingOpen * 0.38)), { p0, p1, p2, p3 }, playerFacingOpen),
    };

    return {
      date,
      totalOpen,
      playerFacingOpen,
      priorityCounts: { p0, p1, p2, p3 },
      ageBuckets,
      averageAgeDays: roundNumber(9 + Math.max(0, Math.sin((index + seed) / 10)) * 18, 1),
      issues: [],
      playerFacingIssueIds: [],
      available: true,
    };
  });
}

function splitMockPlayerFacingBucket(total, priorities, playerFacingOpen) {
  const denominator = Math.max(1, Number(playerFacingOpen) || 1);
  const p0 = Math.max(0, Math.round(total * ((Number(priorities.p0) || 0) / denominator)));
  const p1 = Math.max(0, Math.round(total * ((Number(priorities.p1) || 0) / denominator)));
  const p2 = Math.max(0, Math.round(total * ((Number(priorities.p2) || 0) / denominator)));
  const p3 = Math.max(0, total - p0 - p1 - p2);
  return { p0, p1, p2, p3 };
}

function getBucketTotal(point, buckets) {
  if (!point) {
    return null;
  }

  const values = buckets.map((bucket) => Number(point[bucket.key]));
  return values.every(Number.isFinite)
    ? values.reduce((sum, value) => sum + value, 0)
    : null;
}

function getResolutionOutcomeTotal(point) {
  if (!point) {
    return null;
  }

  const total = Number(point.total);
  if (Number.isFinite(total)) {
    return total;
  }

  return getBucketTotal(point, resolutionOutcomeBuckets);
}

function getPlayerFacingSnapshotCounts(snapshot) {
  if (!snapshot) {
    return { totalOpen: null, playerFacingOpen: null };
  }

  const compactTotal = Number(snapshot.totalOpen);
  const compactPlayerFacing = Number(snapshot.playerFacingOpen);
  if (Number.isFinite(compactTotal) && Number.isFinite(compactPlayerFacing)) {
    return {
      totalOpen: Math.max(0, Math.round(compactTotal)),
      playerFacingOpen: Math.max(0, Math.round(compactPlayerFacing)),
    };
  }

  const issues = Array.isArray(snapshot.issues) ? snapshot.issues : [];
  return {
    totalOpen: issues.length,
    playerFacingOpen: issues.filter(isPlayerFacingIssueRecord).length,
  };
}

function isPlayerFacingIssueRecord(issue) {
  if (issue?.playerFacing === true) {
    return true;
  }

  return (issue?.labels || []).some((label) => playerFacingLabels.includes(String(label || "").trim().toLowerCase()));
}

function getPriorityBugRiskCriticalCount(point, projectKey = "") {
  return getCriticalPriorityKeys(projectKey)
    .map((key) => Number(point?.[key]) || 0)
    .reduce((sum, value) => sum + value, 0);
}

function buildComponentHotspotSnapshotFromIssues(dateKey, issues, projectKey = "") {
  const includeTrivial = isDiceSnapshotKey(projectKey);
  const snapshotMs = parseDateKey(dateKey).getTime() + dayMs - 1;
  const componentsByName = new Map();

  for (const issue of issues || []) {
    const fields = issue?.fields || {};
    const name = getPrimaryComponentName(fields.components);
    const priorityKey = normalizePriorityKey(fields.priority?.name, projectKey);
    const createdMs = Date.parse(fields.created || "");
    const ageDays = Number.isFinite(createdMs)
      ? Math.max(0, Math.floor((snapshotMs - createdMs) / dayMs))
      : 0;

    if (!componentsByName.has(name)) {
      componentsByName.set(name, {
        name,
        total: 0,
        none: 0,
        p0: 0,
        p1: 0,
        p2: 0,
        p3: 0,
        ...(includeTrivial ? { trivial: 0 } : {}),
        oldestAgeDays: 0,
      });
    }

    const component = componentsByName.get(name);
    component.total += 1;
    if (priorityKey && Object.hasOwn(component, priorityKey)) {
      component[priorityKey] += 1;
    } else {
      component.none += 1;
    }
    component.oldestAgeDays = Math.max(component.oldestAgeDays, ageDays);
  }

  return normalizeComponentHotspotSnapshot({
    date: dateKey,
    sourceVersion: getComponentHotspotSnapshotVersion(projectKey),
    components: [...componentsByName.values()],
  }, projectKey);
}

function buildDiceFeatureHotspotSnapshotFromIssues(dateKey, issues, featureMappings) {
  const normalizedMappings = Array.isArray(featureMappings) ? featureMappings : [];
  const snapshotMs = parseDateKey(dateKey).getTime() + dayMs - 1;
  const featuresByName = new Map();

  for (const issue of issues || []) {
    const fields = issue?.fields || {};
    const issueLabels = new Set((Array.isArray(fields.labels) ? fields.labels : []).map(normalizeJiraLabel).filter(Boolean));
    const matchedFeature = normalizedMappings.find((mapping) => issueLabels.has(mapping.normalizedLabel));
    const name = matchedFeature?.feature || "Unmapped";
    const priorityKey = normalizePriorityKey(fields.priority?.name, diceProjectKey);
    const createdMs = Date.parse(fields.created || "");
    const ageDays = Number.isFinite(createdMs)
      ? Math.max(0, Math.floor((snapshotMs - createdMs) / dayMs))
      : 0;

    if (!featuresByName.has(name)) {
      featuresByName.set(name, {
        name,
        total: 0,
        none: 0,
        p0: 0,
        p1: 0,
        p2: 0,
        p3: 0,
        trivial: 0,
        oldestAgeDays: 0,
      });
    }

    const feature = featuresByName.get(name);
    feature.total += 1;
    if (priorityKey && Object.hasOwn(feature, priorityKey)) {
      feature[priorityKey] += 1;
    } else {
      feature.none += 1;
    }
    feature.oldestAgeDays = Math.max(feature.oldestAgeDays, ageDays);
  }

  return normalizeComponentHotspotSnapshot({
    date: dateKey,
    sourceVersion: diceFeatureHotspotSnapshotVersion,
    components: [...featuresByName.values()],
  }, diceProjectKey);
}

function getComponentHotspotSnapshotVersion(projectKey = "") {
  return isDiceSnapshotKey(projectKey)
    ? diceFeatureHotspotSnapshotVersion
    : componentHotspotSnapshotVersion;
}

function getPrimaryComponentName(components) {
  const primary = Array.isArray(components) ? components[0] : null;
  const name = String(primary?.name || "").trim();
  return name || "Unassigned";
}

function getComponentRiskScore(component) {
  return (
    (Number(component?.p0) || 0) * 16
    + (Number(component?.p1) || 0) * 8
    + (Number(component?.p2) || 0) * 3
    + (Number(component?.p3) || 0)
    + (Number(component?.trivial) || 0) * 0.5
  );
}

function buildCriticalAgeDistributionPoint(point, projectKey = "") {
  const snapshot = point?.breakdown || point;
  return {
    date: String(point?.date || snapshot?.date || ""),
    ...getCriticalAgeDistributionBuckets(snapshot, projectKey),
  };
}

function buildCriticalAgeDistributionSnapshot(snapshot, snapshotDate, projectKey = "") {
  if (!snapshot?.available) {
    return {
      date: normalizeDateKey(snapshotDate),
      available: false,
    };
  }

  return {
    date: String(snapshot.date || normalizeDateKey(snapshotDate)),
    ...getCriticalAgeDistributionBuckets(snapshot, projectKey),
    available: true,
  };
}

function getCriticalAgeDistributionBuckets(snapshot, projectKey = "") {
  return Object.fromEntries(ageBuckets.map((bucket) => [
    bucket.key,
    getCriticalPriorityKeys(projectKey)
      .map((priorityKey) => Number(snapshot?.[priorityKey]?.[bucket.key]) || 0)
      .reduce((sum, value) => sum + value, 0),
  ]));
}

function buildMockCreatedResolvedTrend(game, rangeInMonths = defaultTrendMonths) {
  const today = new Date();
  const start = addMonths(today, -rangeInMonths);
  const days = Math.max(2, Math.round((today.getTime() - start.getTime()) / dayMs));
  const seed = Number(game.id || 1) * 5;
  const points = [];

  for (let index = 0; index <= days; index += 1) {
    const date = new Date(start.getTime() + index * dayMs);
    const created = Math.max(0, Math.round(18 + Math.sin((index + seed) / 6) * 7 + (index % 9)));
    const resolved = Math.max(0, Math.round(16 + Math.cos((index + seed) / 7) * 6 + ((index + 4) % 7)));
    points.push({
      date: getDateKey(date),
      created,
      resolved,
    });
  }

  return points;
}

function combineLiveDevTrend(livePoints, devPoints) {
  const liveByDate = new Map(livePoints.map((point) => [point.date, Number(point.value)]));
  const devByDate = new Map(devPoints.map((point) => [point.date, Number(point.value)]));
  const dates = [...new Set([...liveByDate.keys(), ...devByDate.keys()])].sort();

  return dates
    .map((date) => ({
      date,
      live: liveByDate.get(date),
      dev: devByDate.get(date),
    }))
    .filter((point) => Number.isFinite(point.live) && Number.isFinite(point.dev));
}

function hasCompleteDashboardTrendData(result, rangeInMonths = defaultTrendMonths) {
  return getDashboardTrendResultCoverage(result, rangeInMonths).percent === 100;
}

function getDashboardTrendIncompleteMessage(result, rangeInMonths = defaultTrendMonths) {
  const coverage = getDashboardTrendResultCoverage(result, rangeInMonths);
  const incompleteItem = getMostIncompleteCoverageItem(coverage.items);

  if (!incompleteItem) {
    return "Project Q could not load complete dashboard trend data for the selected window.";
  }

  const missingWindow = incompleteItem.firstMissing === incompleteItem.lastMissing
    ? incompleteItem.firstMissing
    : `${incompleteItem.firstMissing} to ${incompleteItem.lastMissing}`;

  return `Project Q could not load complete dashboard data. Missing ${incompleteItem.label} for ${incompleteItem.panel} (${missingWindow}).`;
}

function getDashboardTrendResultCoverage(result, rangeInMonths = defaultTrendMonths) {
  const expectedDates = getDateKeysInRange(rangeInMonths);
  let items;

  if (result?.kpiId === "overall_aging") {
    items = [
      getPointCoverageItem(result?.ageDistributionDataPoints, expectedDates, ageBuckets.map((bucket) => bucket.key), {
        id: "age-distribution",
        label: "Bugs by Age Distribution",
        panel: "r1c1",
      }),
      getPointCoverageItem(result?.priorityAgeDataPoints, expectedDates, (result?.priorityAgePriorities || priorityAgePriorities).map((priority) => priority.key), {
        id: "priority-age",
        label: "Open Bugs by Priority and Age",
        panel: "r1c2",
      }),
    ];
  } else if (result?.kpiId === "critical_aging") {
    items = [
      getPointCoverageItem(result?.ageDistributionDataPoints, expectedDates, ageBuckets.map((bucket) => bucket.key), {
        id: "critical-age-distribution",
        label: "Critical Bugs by Age Distribution",
        panel: "r1c1",
      }),
      getPointCoverageItem(result?.priorityAgeDataPoints, expectedDates, ["p0", "p1"], {
        id: "critical-priority-age",
        label: "Critical Open Bugs by Priority and Age",
        panel: "r1c2",
      }),
    ];
  } else if (result?.kpiId === "bug_risk") {
    items = [
      getPointCoverageItem(result?.priorityDataPoints, expectedDates, (result?.priorityBuckets || priorityBuckets).map((bucket) => bucket.key), {
        id: "bug-risk-priority",
        label: "Bug Risk priority history",
        panel: "r1c1/r1c2/r2c1",
      }),
    ];
  } else if (result?.kpiId === "hotspot_concentration") {
    const hotspotDimension = result?.hotspotDimensionLabel === "Feature" ? "Feature" : "Component";
    items = [
      getPointRecordCoverageItem(result?.componentDataPoints, expectedDates, {
        id: "component-hotspots",
        label: `${hotspotDimension} hotspot history`,
        panel: "r1c1/r1c2/r2c1",
      }),
    ];
  } else if (result?.kpiId === "resolution_speed") {
    items = [
      getPointRecordCoverageItem(result?.cycleTimeDataPoints, expectedDates, {
        id: "resolution-speed",
        label: "Resolution Speed",
        panel: "r1c1/r1c2",
      }),
    ];
  } else if (result?.kpiId === "fix_quality") {
    items = [
      getPointRecordCoverageItem(result?.fixQualityDataPoints, expectedDates, {
        id: "fix-quality",
        label: "Fix Quality",
        panel: "r1c1/r1c2",
      }),
    ];
  } else if (result?.kpiId === "resolution_outcome") {
    items = [
      getPointCoverageItem(result?.resolutionOutcomeDataPoints, expectedDates, resolutionOutcomeBuckets.map((bucket) => bucket.key), {
        id: "resolution-outcome",
        label: "Resolution Outcome Health",
        panel: "r1c1/r1c2",
      }),
    ];
  } else if (result?.kpiId === "leakage_risk") {
    const leakageExpectedDates = getDateKeysBetween(result?.rangeStartDate, result?.rangeEndDate);
    items = [
      getPointRecordCoverageItem(result?.leakageSnapshots, leakageExpectedDates, {
        id: "leakage-risk",
        label: "Leakage Risk",
        panel: "r1c1/r1c2",
      }),
    ];
  } else if (result?.kpiId === "player_facing_defect_concentration") {
    items = [
      getPointRecordCoverageItem(result?.playerFacingDataPoints, expectedDates, {
        id: "player-facing",
        label: "Player-Facing Defect Concentration",
        panel: "r1c1/r1c2",
      }),
    ];
  } else {
    items = [
      getPointCoverageItem(result?.dataPoints, expectedDates, ["value"], {
        id: "total",
        label: "Total Open Bugs",
        panel: "r1c1",
      }),
      getPointCoverageItem(result?.liveDevDataPoints, expectedDates, ["live"], {
        id: "live",
        label: "Live split",
        panel: "r1c2",
      }),
      getPointCoverageItem(result?.liveDevDataPoints, expectedDates, ["dev"], {
        id: "development",
        label: "Development split",
        panel: "r1c2",
      }),
      getPointCoverageItem(result?.createdResolvedDataPoints, expectedDates, ["created", "resolved"], {
        id: "created-resolved",
        label: "Created vs Resolved",
        panel: "r2c1",
      }),
      getPointCoverageItem(result?.priorityDataPoints, expectedDates, (result?.priorityBuckets || priorityBuckets).map((bucket) => bucket.key), {
        id: "priority",
        label: "Bugs by Priority",
        panel: "r2c2",
      }),
    ];
  }
  const expected = items.reduce((sum, item) => sum + item.expected, 0);
  const covered = items.reduce((sum, item) => sum + item.covered, 0);

  return {
    percent: expected ? Math.round((covered / expected) * 100) : 100,
    covered,
    expected,
    items,
  };
}

function getPointCoverageItem(points, expectedDates, numericFields, meta) {
  const safePoints = Array.isArray(points) ? points : [];
  const pointsByDate = new Map(safePoints.map((point) => [point.date, point]));
  const missingDates = expectedDates.filter((date) => {
    const point = pointsByDate.get(date);
    return !(point && numericFields.every((field) => Number.isFinite(Number(point[field]))));
  });

  return formatCoverageItem(meta, expectedDates, missingDates);
}

function getPointRecordCoverageItem(points, expectedDates, meta) {
  const safePoints = Array.isArray(points) ? points : [];
  const storedDates = new Set(safePoints.map((point) => point.date));
  const missingDates = expectedDates.filter((date) => !storedDates.has(date));

  return formatCoverageItem(meta, expectedDates, missingDates);
}

function getSnapshotCoverageItem(store, snapshotKey, expectedDates, meta) {
  const snapshots = getProjectSnapshots(store, snapshotKey);
  const storedDates = new Set(snapshots.map((snapshot) => snapshot.date));
  const missingDates = expectedDates.filter((date) => !storedDates.has(date));

  return formatCoverageItem(meta, expectedDates, missingDates);
}

function getCreatedResolvedCoverageItem(store, projectKey, expectedDates, meta) {
  const snapshots = getProjectCreatedResolvedSnapshots(store, projectKey);
  const snapshotsByDate = new Map(snapshots.map((snapshot) => [snapshot.date, snapshot]));
  const missingDates = expectedDates.filter((date) => {
    const snapshot = snapshotsByDate.get(date);
    return !(
      snapshot
      && Number.isFinite(Number(snapshot.created))
      && Number.isFinite(Number(snapshot.resolved))
    );
  });

  return formatCoverageItem(meta, expectedDates, missingDates);
}

function getPriorityCoverageItem(store, snapshotKey, expectedDates, meta) {
  const snapshots = getProjectLivePrioritySnapshots(store, snapshotKey);
  const buckets = getPriorityBucketsForProject(snapshotKey);
  const snapshotsByDate = new Map(snapshots.map((snapshot) => [snapshot.date, snapshot]));
  const missingDates = expectedDates.filter((date) => {
    const snapshot = snapshotsByDate.get(date);
    return !(
      snapshot
      && buckets.every((bucket) => Number.isFinite(Number(snapshot[bucket.key])))
    );
  });

  return formatCoverageItem(meta, expectedDates, missingDates);
}

function getComponentHotspotCoverageItem(store, snapshotKey, expectedDates, meta) {
  const snapshots = getProjectComponentHotspotSnapshots(store, snapshotKey);
  const snapshotsByDate = new Map(snapshots.map((snapshot) => [snapshot.date, snapshot]));
  const expectedVersion = getComponentHotspotSnapshotVersion(snapshotKey);
  const missingDates = expectedDates.filter((date) => {
    const snapshot = snapshotsByDate.get(date);
    return !(
      snapshot
      && snapshot.sourceVersion === expectedVersion
      && Number.isFinite(Number(snapshot.total))
      && Number.isFinite(Number(snapshot.totalRiskScore))
      && Array.isArray(snapshot.components)
    );
  });

  return formatCoverageItem(meta, expectedDates, missingDates);
}

function getAgeDistributionCoverageItem(store, snapshotKey, expectedDates, meta) {
  const snapshots = getProjectAgeDistributionSnapshots(store, snapshotKey);
  const snapshotsByDate = new Map(snapshots.map((snapshot) => [snapshot.date, snapshot]));
  const missingDates = expectedDates.filter((date) => {
    const snapshot = snapshotsByDate.get(date);
    return !(
      snapshot
      && ageBuckets.every((bucket) => Number.isFinite(Number(snapshot[bucket.key])))
    );
  });

  return formatCoverageItem(meta, expectedDates, missingDates);
}

function getPriorityAgeCoverageItem(store, snapshotKey, expectedDates, meta) {
  const snapshots = getProjectPriorityAgeSnapshots(store, snapshotKey);
  const storedDates = new Set(snapshots.map((snapshot) => snapshot.date));
  const missingDates = expectedDates.filter((date) => !storedDates.has(date));

  return formatCoverageItem(meta, expectedDates, missingDates);
}

function getResolutionSpeedCoverageItem(store, snapshotKey, expectedDates, meta) {
  const snapshots = getProjectResolutionSpeedSnapshots(store, snapshotKey);
  const storedDates = new Set(snapshots.map((snapshot) => snapshot.date));
  const missingDates = expectedDates.filter((date) => !storedDates.has(date));

  return formatCoverageItem(meta, expectedDates, missingDates);
}

function getFixQualityCoverageItem(store, snapshotKey, expectedDates, meta) {
  const snapshots = getProjectFixQualitySnapshots(store, snapshotKey);
  const storedDates = new Set(snapshots.map((snapshot) => snapshot.date));
  const missingDates = expectedDates.filter((date) => !storedDates.has(date));

  return formatCoverageItem(meta, expectedDates, missingDates);
}

function getResolutionOutcomeCoverageItem(store, snapshotKey, expectedDates, meta) {
  const snapshots = getProjectResolutionOutcomeSnapshots(store, snapshotKey);
  const snapshotsByDate = new Map(snapshots.map((snapshot) => [snapshot.date, snapshot]));
  const missingDates = expectedDates.filter((date) => {
    const snapshot = snapshotsByDate.get(date);
    return !(
      snapshot
      && resolutionOutcomeBuckets.every((bucket) => Number.isFinite(Number(snapshot[bucket.key])))
      && Number.isFinite(Number(snapshot.total))
    );
  });

  return formatCoverageItem(meta, expectedDates, missingDates);
}

function formatCoverageItem(meta, expectedDates, missingDates) {
  return {
    ...meta,
    expected: expectedDates.length,
    covered: Math.max(0, expectedDates.length - missingDates.length),
    missing: missingDates.length,
    firstMissing: missingDates[0] || null,
    lastMissing: missingDates.at(-1) || null,
  };
}

function getMostIncompleteCoverageItem(items) {
  return [...items]
    .filter((item) => item.missing > 0)
    .sort((left, right) => right.missing - left.missing)[0] || null;
}

function formatProgressMessage(item) {
  return `Fetching ${item.label} for ${item.panel} (${item.covered} of ${item.expected} days).`;
}

async function ensureTodaySnapshot(game) {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  if (isSpaceProject(projectKey)) {
    assertSuccessfulSpaceLiveDevRun(await ensureSpaceLiveDevDailySnapshot());
    return { written: false };
  }

  if (isDiceProject(projectKey) || isWofProject(projectKey)) {
    const today = getDateKey();
    await Promise.all(["LIVE", "DEV"].flatMap((mode) => [
      ensureModeSnapshotDate(game, mode, today),
      ensureCreatedResolvedDate(game, mode, today),
      ensurePriorityDate(game, mode, today),
      ensureAgeDistributionDate(game, mode, today),
      ensurePriorityAgeDate(game, mode, today),
      ensureResolutionSpeedDate(game, mode, today),
    ]));
    return { written: true };
  }

  const today = getDateKey();
  const store = await readSnapshotStore();
  const snapshots = getProjectSnapshots(store, projectKey);

  if (snapshots.some((snapshot) => snapshot.date === today)) {
    return { written: false };
  }

  const count = await queryJiraCount(buildSnapshotOpenBugsJql(projectKey));
  return updateSnapshotStore((snapshotStore) => {
    const latestSnapshots = getProjectSnapshots(snapshotStore, projectKey);

    if (latestSnapshots.some((snapshot) => snapshot.date === today)) {
      return { written: false };
    }

    latestSnapshots.push({ date: today, count });
    snapshotStore.snapshots[projectKey] = sortSnapshots(latestSnapshots);
    return { written: true, count };
  });
}

async function ensureSpaceLiveDevDailySnapshot() {
  const today = getDateKey();
  const store = await readSpaceLiveDevStore();
  const hasSuccessfulCurrentRun = store.countSnapshots.some((snapshot) => (
    snapshot.project_key === spaceProjectKey
    && snapshot.snapshot_date === today
    && snapshot.query_definition_version === spaceLiveDevQueryDefinitionVersion
    && snapshot.run_status === "success"
    && snapshot.reconciled === true
  ));

  if (hasSuccessfulCurrentRun) {
    return { written: false };
  }

  return appendSpaceLiveDevSnapshotRun();
}

function assertSuccessfulSpaceLiveDevRun(result) {
  if (result?.runStatus === "failed") {
    throw new Error(result.errorMessage || "SPACE LIVE/DEV classification run failed.");
  }
}

async function appendSpaceLiveDevSnapshotRun() {
  const timestamp = new Date().toISOString();
  const snapshotDate = getDateKey(new Date(timestamp));
  const queryDefinitionVersion = spaceLiveDevQueryDefinitionVersion;
  let liveCount = null;
  let devCount = null;
  let totalInScopeCount = null;
  let blankEnvironmentCount = null;
  let blankAffectedVersionCount = null;
  let versionRows = [];
  let reconciled = false;
  let runStatus = "failed";
  let errorMessage = "";

  try {
    const [live, dev, total, blankEnvironment, blankAffectedVersion, versions] = await Promise.all([
      queryJiraCount(spaceLiveJql),
      queryJiraCount(spaceDevJql),
      queryJiraCount(spaceInScopeJql),
      queryJiraCount(spaceBlankEnvironmentJql),
      queryJiraCount(spaceBlankAffectedVersionJql),
      queryJiraProjectVersions(spaceProjectKey),
    ]);

    liveCount = live;
    devCount = dev;
    totalInScopeCount = total;
    blankEnvironmentCount = blankEnvironment;
    blankAffectedVersionCount = blankAffectedVersion;
    reconciled = liveCount + devCount === totalInScopeCount;
    runStatus = reconciled ? "success" : "failed";
    errorMessage = reconciled
      ? ""
      : `SPACE LIVE/DEV reconciliation failed: LIVE (${liveCount}) + DEV (${devCount}) != TOTAL (${totalInScopeCount}). Discrepancy: ${liveCount + devCount - totalInScopeCount}.`;
    versionRows = versions.map((version) => normalizeSpaceVersionSnapshot(version, timestamp, snapshotDate));
  } catch (error) {
    errorMessage = `SPACE LIVE/DEV snapshot failed: ${formatErrorWithCause(error)}`;
  }

  const discrepancy = Number.isFinite(liveCount) && Number.isFinite(devCount) && Number.isFinite(totalInScopeCount)
    ? liveCount + devCount - totalInScopeCount
    : null;

  const countSnapshot = {
    snapshot_timestamp_utc: timestamp,
    snapshot_date: snapshotDate,
    project_key: spaceProjectKey,
    live_count: liveCount,
    dev_count: devCount,
    total_in_scope_count: totalInScopeCount,
    reconciled,
    discrepancy,
    run_status: runStatus,
    error_message: errorMessage,
    query_definition_version: queryDefinitionVersion,
  };
  const dataQualitySnapshot = {
    snapshot_timestamp_utc: timestamp,
    snapshot_date: snapshotDate,
    project_key: spaceProjectKey,
    blank_environment_count: runStatus === "success" ? blankEnvironmentCount : null,
    blank_affected_version_count: runStatus === "success" ? blankAffectedVersionCount : null,
    run_status: runStatus,
    error_message: errorMessage,
    query_definition_version: queryDefinitionVersion,
  };

  return updateSpaceLiveDevStore((spaceStore) => {
    ensureSpaceLiveDevStoreMetadata(spaceStore);
    spaceStore.countSnapshots.push(countSnapshot);
    spaceStore.dataQualitySnapshots.push(dataQualitySnapshot);
    spaceStore.versionStateSnapshots.push(...versionRows);
    return {
      written: true,
      runStatus,
      reconciled,
      liveCount,
      devCount,
      totalInScopeCount,
      blankEnvironmentCount,
      blankAffectedVersionCount,
      errorMessage,
    };
  });
}

function normalizeSpaceVersionSnapshot(version, timestamp, snapshotDate) {
  return {
    snapshot_timestamp_utc: timestamp,
    snapshot_date: snapshotDate,
    project_key: spaceProjectKey,
    version_id: String(version?.id || ""),
    version_name: String(version?.name || ""),
    released: version?.released === true,
    archived: version?.archived === true,
    release_date: normalizeStoredDateKey(version?.releaseDate) || null,
    description: String(version?.description || ""),
    query_definition_version: spaceLiveDevQueryDefinitionVersion,
  };
}

async function ensureModeSnapshotHistory(game, mode, rangeInMonths = defaultTrendMonths) {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const normalizedMode = normalizeMode(mode);
  const snapshotKey = getModeSnapshotKey(projectKey, normalizedMode);
  const backfillKey = `${snapshotKey}:${rangeInMonths}`;

  if (backfillTasks.has(backfillKey)) {
    return backfillTasks.get(backfillKey);
  }

  const task = backfillModeSnapshotHistory(projectKey, normalizedMode, rangeInMonths).finally(() => {
    backfillTasks.delete(backfillKey);
  });
  backfillTasks.set(backfillKey, task);
  return task;
}

async function ensureModeSnapshotDate(game, mode, dateKey) {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const normalizedMode = normalizeMode(mode);
  const normalizedDateKey = normalizeDateKey(dateKey);
  const snapshotKey = getModeSnapshotKey(projectKey, normalizedMode);
  const backfillKey = `${snapshotKey}:${normalizedDateKey}`;

  if (backfillTasks.has(backfillKey)) {
    return backfillTasks.get(backfillKey);
  }

  const task = backfillSnapshotSeries(snapshotKey, [normalizedDateKey], async (currentDateKey) => (
    queryHistoricalOpenBugModeCount(projectKey, currentDateKey, normalizedMode)
  )).finally(() => {
    backfillTasks.delete(backfillKey);
  });
  backfillTasks.set(backfillKey, task);
  return task;
}

async function backfillModeSnapshotHistory(projectKey, mode, rangeInMonths = defaultTrendMonths) {
  const snapshotKey = getModeSnapshotKey(projectKey, mode);
  const store = await readSnapshotStore();
  const snapshots = getProjectSnapshots(store, snapshotKey);
  const existingDates = new Set(snapshots.map((snapshot) => snapshot.date));
  const missingDates = getDateKeysInRange(rangeInMonths).filter((dateKey) => !existingDates.has(dateKey));

  if (!missingDates.length) {
    return { written: false, count: 0 };
  }

  return backfillSnapshotSeries(snapshotKey, missingDates, async (dateKey) => (
    queryHistoricalOpenBugModeCount(projectKey, dateKey, mode)
  ));
}

function getModeSnapshotKey(projectKey, mode) {
  if (isSpaceProject(projectKey)) {
    return `${spaceProjectKey}:${normalizeMode(mode)}:${spaceLiveDevQueryDefinitionVersion.toUpperCase()}`;
  }

  if (isDiceProject(projectKey)) {
    return `${diceProjectKey}:${normalizeMode(mode)}:${diceLiveDevQueryDefinitionVersion.toUpperCase()}`;
  }

  if (isScrabbleProject(projectKey)) {
    return `${normalizeProjectKey(projectKey)}:${normalizeMode(mode)}:${scrabbleLiveDevQueryDefinitionVersion.toUpperCase()}`;
  }

  if (isWofProject(projectKey)) {
    return `${wofProjectKey}:${normalizeMode(mode)}:${wofLiveDevQueryDefinitionVersion.toUpperCase()}`;
  }

  return `${normalizeProjectKey(projectKey)}:${normalizeMode(mode)}`;
}

function getPrioritySnapshotKey(projectKey, mode) {
  const snapshotKey = getModeSnapshotKey(projectKey, mode);
  if (isDiceProject(projectKey)) {
    return `${snapshotKey}:${dicePriorityDefinitionVersion.toUpperCase()}`;
  }
  if (isWofProject(projectKey)) {
    return `${snapshotKey}:${wofPriorityDefinitionVersion.toUpperCase()}`;
  }
  return isScrabbleProject(projectKey)
    ? `${snapshotKey}:${scrabblePriorityDefinitionVersion.toUpperCase()}`
    : snapshotKey;
}

function getFixQualitySnapshotKey(projectKey, mode) {
  if (isSpaceProject(projectKey)) {
    return `${spaceProjectKey}:${normalizeMode(mode)}:${spaceFixQualityDefinitionVersion.toUpperCase()}`;
  }

  if (isDiceProject(projectKey)) {
    return `${diceProjectKey}:${normalizeMode(mode)}:${diceFixQualityDefinitionVersion.toUpperCase()}`;
  }

  if (isScrabbleProject(projectKey)) {
    return `${getModeSnapshotKey(projectKey, mode)}:${scrabbleFixQualityDefinitionVersion.toUpperCase()}`;
  }

  if (isWofProject(projectKey)) {
    return `${getModeSnapshotKey(projectKey, mode)}:${wofFixQualityDefinitionVersion.toUpperCase()}`;
  }

  return getModeSnapshotKey(projectKey, mode);
}

function getResolutionOutcomeSnapshotKey(projectKey) {
  if (isSpaceProject(projectKey)) {
    return `${spaceProjectKey}:DEV:${spaceResolutionOutcomeDefinitionVersion.toUpperCase()}`;
  }

  if (isDiceProject(projectKey)) {
    return `${getModeSnapshotKey(projectKey, "DEV")}:${diceResolutionOutcomeDefinitionVersion.toUpperCase()}`;
  }

  if (isScrabbleProject(projectKey)) {
    return `${getModeSnapshotKey(projectKey, "DEV")}:${scrabbleResolutionOutcomeDefinitionVersion.toUpperCase()}`;
  }

  if (isWofProject(projectKey)) {
    return `${getModeSnapshotKey(projectKey, "DEV")}:${wofResolutionOutcomeDefinitionVersion.toUpperCase()}`;
  }

  throw new Error("Resolution Outcome Health is currently scoped only to supported DEV projects.");
}

function getPlayerFacingSnapshotKey(projectKey) {
  if (!isSpaceProject(projectKey)) {
    throw new Error("Player-Facing Defect Concentration is currently scoped only to SPACE.");
  }

  return `${spaceProjectKey}:LIVE:${spacePlayerFacingDefinitionVersion.toUpperCase()}`;
}

function getCreatedResolvedSnapshotKey(projectKey, mode) {
  return isSpaceProject(projectKey) || isDiceProject(projectKey) || isScrabbleProject(projectKey) || isWofProject(projectKey)
    ? getModeSnapshotKey(projectKey, mode)
    : normalizeProjectKey(projectKey);
}

async function ensureSnapshotHistory(game, rangeInMonths = defaultTrendMonths) {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const backfillKey = `${projectKey}:${rangeInMonths}`;

  if (backfillTasks.has(backfillKey)) {
    return backfillTasks.get(backfillKey);
  }

  const task = backfillSnapshotHistory(projectKey, rangeInMonths).finally(() => {
    backfillTasks.delete(backfillKey);
  });
  backfillTasks.set(backfillKey, task);
  return task;
}

async function backfillSnapshotHistory(projectKey, rangeInMonths = defaultTrendMonths) {
  const store = await readSnapshotStore();
  const snapshots = getProjectSnapshots(store, projectKey);
  const existingDates = new Set(snapshots.map((snapshot) => snapshot.date));
  const missingDates = getDateKeysInRange(rangeInMonths).filter((dateKey) => !existingDates.has(dateKey));

  if (!missingDates.length) {
    return { written: false, count: 0 };
  }

  return backfillSnapshotSeries(projectKey, missingDates, async (dateKey) => (
    queryJiraCount(buildHistoricalOpenBugsJql(projectKey, dateKey))
  ));
}

async function ensureCreatedResolvedHistory(game, mode, rangeInMonths = defaultTrendMonths) {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const normalizedMode = normalizeMode(mode);
  const snapshotKey = getCreatedResolvedSnapshotKey(projectKey, normalizedMode);
  const backfillKey = `${snapshotKey}:CREATED_RESOLVED:${rangeInMonths}`;

  if (backfillTasks.has(backfillKey)) {
    return backfillTasks.get(backfillKey);
  }

  const task = backfillCreatedResolvedHistory(projectKey, normalizedMode, rangeInMonths).finally(() => {
    backfillTasks.delete(backfillKey);
  });
  backfillTasks.set(backfillKey, task);
  return task;
}

async function ensureCreatedResolvedDate(game, mode, dateKey) {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const normalizedMode = normalizeMode(mode);
  const normalizedDateKey = normalizeDateKey(dateKey);
  const snapshotKey = getCreatedResolvedSnapshotKey(projectKey, normalizedMode);
  const backfillKey = `${snapshotKey}:CREATED_RESOLVED:${normalizedDateKey}`;

  if (backfillTasks.has(backfillKey)) {
    return backfillTasks.get(backfillKey);
  }

  const task = backfillCreatedResolvedDates(projectKey, normalizedMode, [normalizedDateKey]).finally(() => {
    backfillTasks.delete(backfillKey);
  });
  backfillTasks.set(backfillKey, task);
  return task;
}

async function backfillCreatedResolvedHistory(projectKey, mode, rangeInMonths = defaultTrendMonths) {
  const snapshotKey = getCreatedResolvedSnapshotKey(projectKey, mode);
  const store = await readCreatedResolvedStore();
  const snapshots = getProjectCreatedResolvedSnapshots(store, snapshotKey);
  const existingDates = new Set(snapshots.map((snapshot) => snapshot.date));
  const missingDates = getDateKeysInRange(rangeInMonths).filter((dateKey) => !existingDates.has(dateKey));

  if (!missingDates.length) {
    return { written: false, count: 0 };
  }

  return backfillCreatedResolvedDates(projectKey, mode, missingDates);
}

async function backfillCreatedResolvedDates(projectKey, mode, missingDates) {
  const snapshotKey = getCreatedResolvedSnapshotKey(projectKey, mode);
  let writtenCount = 0;

  for (let index = 0; index < missingDates.length; index += backfillBatchSize) {
    const batchDates = missingDates.slice(index, index + backfillBatchSize);
    const backfilledSnapshots = await mapWithConcurrency(batchDates, 4, async (dateKey) => (
      getCreatedResolvedBackfillSnapshot(projectKey, mode, dateKey)
    ));

    await writeCreatedResolvedBatch(snapshotKey, backfilledSnapshots);
    writtenCount += backfilledSnapshots.length;
  }

  return { written: writtenCount > 0, count: writtenCount };
}

async function ensurePriorityHistory(game, mode, rangeInMonths = defaultTrendMonths) {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const normalizedMode = normalizeMode(mode);
  const snapshotKey = getPrioritySnapshotKey(projectKey, normalizedMode);
  const backfillKey = `${snapshotKey}:PRIORITY:${rangeInMonths}`;

  if (backfillTasks.has(backfillKey)) {
    return backfillTasks.get(backfillKey);
  }

  const task = backfillPriorityHistory(projectKey, normalizedMode, rangeInMonths).finally(() => {
    backfillTasks.delete(backfillKey);
  });
  backfillTasks.set(backfillKey, task);
  return task;
}

async function ensurePriorityDate(game, mode, dateKey) {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const normalizedMode = normalizeMode(mode);
  const normalizedDateKey = normalizeDateKey(dateKey);
  const snapshotKey = getPrioritySnapshotKey(projectKey, normalizedMode);
  const backfillKey = `${snapshotKey}:PRIORITY:${normalizedDateKey}`;

  if (backfillTasks.has(backfillKey)) {
    return backfillTasks.get(backfillKey);
  }

  const task = backfillPriorityDates(projectKey, normalizedMode, [normalizedDateKey]).finally(() => {
    backfillTasks.delete(backfillKey);
  });
  backfillTasks.set(backfillKey, task);
  return task;
}

async function backfillPriorityHistory(projectKey, mode, rangeInMonths = defaultTrendMonths) {
  const snapshotKey = getPrioritySnapshotKey(projectKey, mode);
  const store = await readLivePriorityStore();
  const snapshots = getProjectLivePrioritySnapshots(store, snapshotKey);
  const existingDates = new Set(snapshots.map((snapshot) => snapshot.date));
  const missingDates = getDateKeysInRange(rangeInMonths).filter((dateKey) => !existingDates.has(dateKey));

  if (!missingDates.length) {
    return { written: false, count: 0 };
  }

  return backfillPriorityDates(projectKey, mode, missingDates);
}

async function backfillPriorityDates(projectKey, mode, missingDates) {
  const snapshotKey = getPrioritySnapshotKey(projectKey, mode);
  let writtenCount = 0;

  for (let index = 0; index < missingDates.length; index += backfillBatchSize) {
    const batchDates = missingDates.slice(index, index + backfillBatchSize);
    const backfilledSnapshots = await mapWithConcurrency(batchDates, 2, async (dateKey) => (
      getPriorityBackfillSnapshot(projectKey, mode, dateKey)
    ));

    await writeLivePriorityBatch(snapshotKey, backfilledSnapshots);
    writtenCount += backfilledSnapshots.length;
  }

  return { written: writtenCount > 0, count: writtenCount };
}

async function getPriorityBackfillSnapshot(projectKey, mode, dateKey) {
  try {
    const buckets = getPriorityBucketsForProject(projectKey);
    if (isDiceProject(projectKey) || isWofProject(projectKey)) {
      const issues = isDiceProject(projectKey)
        ? await queryDiceIssuesByMode(
          projectKey,
          mode,
          buildDiceHistoricalOpenBugsJql(projectKey, dateKey),
          ["priority"],
          dateKey,
        )
        : await queryJiraIssues(
          buildHistoricalOpenBugsModeJql(projectKey, dateKey, mode),
          ["priority"],
          100,
        );
      const snapshot = {
        date: dateKey,
        ...Object.fromEntries(buckets.map((bucket) => [bucket.key, 0])),
      };
      for (const issue of issues) {
        const priorityKey = normalizePriorityKey(issue?.fields?.priority?.name, projectKey) || "none";
        snapshot[priorityKey] = (snapshot[priorityKey] || 0) + 1;
      }
      return snapshot;
    }

    const counts = await mapWithConcurrency(buckets, 2, async (bucket) => ({
      key: bucket.key,
      count: await queryJiraCount(buildHistoricalPriorityJql(projectKey, dateKey, mode, bucket.key)),
    }));

    return {
      date: dateKey,
      ...Object.fromEntries(counts.map((item) => [item.key, item.count])),
    };
  } catch (error) {
    throw new Error(`Jira fetch failed while loading Bugs by Priority for ${dateKey}: ${error.message}`);
  }
}

async function ensureComponentHotspotHistory(game, rangeInMonths = defaultTrendMonths) {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const snapshotKey = getPrioritySnapshotKey(projectKey, "LIVE");
  const backfillKey = `${snapshotKey}:COMPONENT_HOTSPOT:${rangeInMonths}`;

  if (backfillTasks.has(backfillKey)) {
    return backfillTasks.get(backfillKey);
  }

  const task = backfillComponentHotspotHistory(projectKey, rangeInMonths).finally(() => {
    backfillTasks.delete(backfillKey);
  });
  backfillTasks.set(backfillKey, task);
  return task;
}

async function ensureComponentHotspotDate(game, dateKey) {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const normalizedDateKey = normalizeDateKey(dateKey);
  const snapshotKey = getPrioritySnapshotKey(projectKey, "LIVE");
  const backfillKey = `${snapshotKey}:COMPONENT_HOTSPOT:${normalizedDateKey}`;

  if (backfillTasks.has(backfillKey)) {
    return backfillTasks.get(backfillKey);
  }

  const task = backfillComponentHotspotDates(projectKey, [normalizedDateKey]).finally(() => {
    backfillTasks.delete(backfillKey);
  });
  backfillTasks.set(backfillKey, task);
  return task;
}

async function backfillComponentHotspotHistory(projectKey, rangeInMonths = defaultTrendMonths) {
  const snapshotKey = getPrioritySnapshotKey(projectKey, "LIVE");
  const store = await readComponentHotspotStore();
  const snapshots = getProjectComponentHotspotSnapshots(store, snapshotKey);
  const snapshotsByDate = new Map(snapshots.map((snapshot) => [snapshot.date, snapshot]));
  const missingDates = getDateKeysInRange(rangeInMonths).filter((dateKey) => {
    const snapshot = snapshotsByDate.get(dateKey);
    return !snapshot || snapshot.sourceVersion !== getComponentHotspotSnapshotVersion(projectKey);
  });

  if (!missingDates.length) {
    return { written: false, count: 0 };
  }

  return backfillComponentHotspotDates(projectKey, missingDates);
}

async function backfillComponentHotspotDates(projectKey, missingDates) {
  const snapshotKey = getPrioritySnapshotKey(projectKey, "LIVE");
  let writtenCount = 0;

  for (let index = 0; index < missingDates.length; index += backfillBatchSize) {
    const batchDates = missingDates.slice(index, index + backfillBatchSize);
    const backfilledSnapshots = await mapWithConcurrency(batchDates, 2, async (dateKey) => (
      getComponentHotspotBackfillSnapshot(projectKey, dateKey)
    ));

    await writeComponentHotspotBatch(snapshotKey, backfilledSnapshots);
    writtenCount += backfilledSnapshots.length;
  }

  return { written: writtenCount > 0, count: writtenCount };
}

async function getComponentHotspotBackfillSnapshot(projectKey, dateKey) {
  try {
    if (isDiceProject(projectKey)) {
      const [issues, featureMappings] = await Promise.all([
        queryDiceIssuesByMode(
          projectKey,
          "LIVE",
          buildDiceHistoricalOpenBugsJql(projectKey, dateKey),
          ["labels", "priority", "created", "status"],
          dateKey,
        ),
        loadDiceFeatureGlossary(false),
      ]);
      return buildDiceFeatureHotspotSnapshotFromIssues(dateKey, issues, featureMappings);
    }

    const issues = await queryJiraIssues(
      buildHistoricalComponentHotspotJql(projectKey, dateKey),
      ["components", "priority", "created", "status"],
      100,
    );
    return buildComponentHotspotSnapshotFromIssues(dateKey, issues, projectKey);
  } catch (error) {
    throw new Error(`Jira fetch failed while loading Hotspot Concentration for ${dateKey}: ${error.message}`);
  }
}

async function ensureAgeDistributionHistory(game, mode, rangeInMonths = defaultTrendMonths) {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const normalizedMode = normalizeMode(mode);
  const snapshotKey = getModeSnapshotKey(projectKey, normalizedMode);
  const backfillKey = `${snapshotKey}:AGE_DISTRIBUTION:${rangeInMonths}`;

  if (backfillTasks.has(backfillKey)) {
    return backfillTasks.get(backfillKey);
  }

  const task = backfillAgeDistributionHistory(projectKey, normalizedMode, rangeInMonths).finally(() => {
    backfillTasks.delete(backfillKey);
  });
  backfillTasks.set(backfillKey, task);
  return task;
}

async function ensureAgeDistributionDate(game, mode, dateKey) {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const normalizedMode = normalizeMode(mode);
  const normalizedDateKey = normalizeDateKey(dateKey);
  const snapshotKey = getModeSnapshotKey(projectKey, normalizedMode);
  const backfillKey = `${snapshotKey}:AGE_DISTRIBUTION:${normalizedDateKey}`;

  if (backfillTasks.has(backfillKey)) {
    return backfillTasks.get(backfillKey);
  }

  const task = backfillAgeDistributionDates(projectKey, normalizedMode, [normalizedDateKey]).finally(() => {
    backfillTasks.delete(backfillKey);
  });
  backfillTasks.set(backfillKey, task);
  return task;
}

async function backfillAgeDistributionHistory(projectKey, mode, rangeInMonths = defaultTrendMonths) {
  const snapshotKey = getModeSnapshotKey(projectKey, mode);
  const store = await readAgeDistributionStore();
  const snapshots = getProjectAgeDistributionSnapshots(store, snapshotKey);
  const existingDates = new Set(snapshots.map((snapshot) => snapshot.date));
  const missingDates = getDateKeysInRange(rangeInMonths).filter((dateKey) => !existingDates.has(dateKey));

  if (!missingDates.length) {
    return { written: false, count: 0 };
  }

  return backfillAgeDistributionDates(projectKey, mode, missingDates);
}

async function backfillAgeDistributionDates(projectKey, mode, missingDates) {
  const snapshotKey = getModeSnapshotKey(projectKey, mode);
  let writtenCount = 0;

  for (let index = 0; index < missingDates.length; index += backfillBatchSize) {
    const batchDates = missingDates.slice(index, index + backfillBatchSize);
    const backfilledSnapshots = await mapWithConcurrency(batchDates, 2, async (dateKey) => (
      getAgeDistributionBackfillSnapshot(projectKey, mode, dateKey)
    ));

    await writeAgeDistributionBatch(snapshotKey, backfilledSnapshots);
    writtenCount += backfilledSnapshots.length;
  }

  return { written: writtenCount > 0, count: writtenCount };
}

async function getAgeDistributionBackfillSnapshot(projectKey, mode, dateKey) {
  try {
    if (isDiceProject(projectKey) || isWofProject(projectKey)) {
      const issues = isDiceProject(projectKey)
        ? await queryDiceIssuesByMode(
          projectKey,
          mode,
          buildDiceHistoricalOpenBugsJql(projectKey, dateKey),
          ["created"],
          dateKey,
        )
        : await queryJiraIssues(
          buildHistoricalOpenBugsModeJql(projectKey, dateKey, mode),
          ["created"],
          100,
        );
      const snapshot = {
        date: dateKey,
        ...Object.fromEntries(ageBuckets.map((bucket) => [bucket.key, 0])),
      };
      for (const issue of issues) {
        const bucketKey = getAgeBucketKeyFromCreated(issue?.fields?.created, dateKey);
        if (bucketKey) {
          snapshot[bucketKey] = (snapshot[bucketKey] || 0) + 1;
        }
      }
      return snapshot;
    }

    const counts = await mapWithConcurrency(ageBuckets, 2, async (bucket) => ({
      key: bucket.key,
      count: await queryJiraCount(buildHistoricalAgeBucketJql(projectKey, dateKey, mode, bucket.key)),
    }));

    return {
      date: dateKey,
      ...Object.fromEntries(counts.map((item) => [item.key, item.count])),
    };
  } catch (error) {
    throw new Error(`Jira fetch failed while loading Bugs by Age Distribution for ${dateKey}: ${error.message}`);
  }
}

async function ensurePriorityAgeHistory(game, mode, rangeInMonths = defaultTrendMonths) {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const normalizedMode = normalizeMode(mode);
  const snapshotKey = getPrioritySnapshotKey(projectKey, normalizedMode);
  const backfillKey = `${snapshotKey}:PRIORITY_AGE:${rangeInMonths}`;

  if (backfillTasks.has(backfillKey)) {
    return backfillTasks.get(backfillKey);
  }

  const task = backfillPriorityAgeHistory(projectKey, normalizedMode, rangeInMonths).finally(() => {
    backfillTasks.delete(backfillKey);
  });
  backfillTasks.set(backfillKey, task);
  return task;
}

async function ensurePriorityAgeDate(game, mode, dateKey) {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const normalizedMode = normalizeMode(mode);
  const normalizedDateKey = normalizeDateKey(dateKey);
  const snapshotKey = getPrioritySnapshotKey(projectKey, normalizedMode);
  const backfillKey = `${snapshotKey}:PRIORITY_AGE:${normalizedDateKey}`;

  if (backfillTasks.has(backfillKey)) {
    return backfillTasks.get(backfillKey);
  }

  const task = backfillPriorityAgeDates(projectKey, normalizedMode, [normalizedDateKey]).finally(() => {
    backfillTasks.delete(backfillKey);
  });
  backfillTasks.set(backfillKey, task);
  return task;
}

async function backfillPriorityAgeHistory(projectKey, mode, rangeInMonths = defaultTrendMonths) {
  const snapshotKey = getPrioritySnapshotKey(projectKey, mode);
  const store = await readPriorityAgeStore();
  const snapshots = getProjectPriorityAgeSnapshots(store, snapshotKey);
  const existingDates = new Set(snapshots.map((snapshot) => snapshot.date));
  const missingDates = getDateKeysInRange(rangeInMonths).filter((dateKey) => !existingDates.has(dateKey));

  if (!missingDates.length) {
    return { written: false, count: 0 };
  }

  return backfillPriorityAgeDates(projectKey, mode, missingDates);
}

async function backfillPriorityAgeDates(projectKey, mode, missingDates) {
  const snapshotKey = getPrioritySnapshotKey(projectKey, mode);
  let writtenCount = 0;

  for (let index = 0; index < missingDates.length; index += backfillBatchSize) {
    const batchDates = missingDates.slice(index, index + backfillBatchSize);
    const backfilledSnapshots = await mapWithConcurrency(batchDates, 2, async (dateKey) => (
      getPriorityAgeBackfillSnapshot(projectKey, mode, dateKey)
    ));

    await writePriorityAgeBatch(snapshotKey, backfilledSnapshots);
    writtenCount += backfilledSnapshots.length;
  }

  return { written: writtenCount > 0, count: writtenCount };
}

async function getPriorityAgeBackfillSnapshot(projectKey, mode, dateKey) {
  try {
    const priorities = getPriorityAgePrioritiesForProject(projectKey);
    if (isDiceProject(projectKey) || isWofProject(projectKey)) {
      const issues = isDiceProject(projectKey)
        ? await queryDiceIssuesByMode(
          projectKey,
          mode,
          buildDiceHistoricalOpenBugsJql(projectKey, dateKey),
          ["priority", "created"],
          dateKey,
        )
        : await queryJiraIssues(
          buildHistoricalOpenBugsModeJql(projectKey, dateKey, mode),
          ["priority", "created"],
          100,
        );
      const snapshot = { date: dateKey };
      for (const priority of priorities) {
        snapshot[priority.key] = Object.fromEntries(priorityAgeBuckets.map((bucket) => [bucket.key, 0]));
      }
      for (const issue of issues) {
        const priorityKey = normalizePriorityKey(issue?.fields?.priority?.name, projectKey);
        const bucketKey = getAgeBucketKeyFromCreated(issue?.fields?.created, dateKey);
        if (snapshot[priorityKey] && bucketKey) {
          snapshot[priorityKey][bucketKey] += 1;
        }
      }
      return snapshot;
    }

    const cells = [];
    for (const priority of priorities) {
      for (const bucket of priorityAgeBuckets) {
        cells.push({ priority, bucket });
      }
    }

    const counts = await mapWithConcurrency(cells, 4, async ({ priority, bucket }) => ({
      priorityKey: priority.key,
      bucketKey: bucket.key,
      count: await queryJiraCount(buildHistoricalPriorityAgeJql(projectKey, dateKey, mode, priority.key, bucket.key)),
    }));
    const snapshot = { date: dateKey };

    for (const priority of priorities) {
      snapshot[priority.key] = Object.fromEntries(priorityAgeBuckets.map((bucket) => [bucket.key, 0]));
    }

    for (const item of counts) {
      snapshot[item.priorityKey][item.bucketKey] = item.count;
    }

    return snapshot;
  } catch (error) {
    throw new Error(`Jira fetch failed while loading Open Bugs by Priority and Age for ${dateKey}: ${error.message}`);
  }
}

async function ensureResolutionSpeedHistory(game, mode, rangeInMonths = defaultTrendMonths) {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const normalizedMode = normalizeMode(mode);
  const snapshotKey = getPrioritySnapshotKey(projectKey, normalizedMode);
  const backfillKey = `${snapshotKey}:RESOLUTION_SPEED:${rangeInMonths}`;

  if (backfillTasks.has(backfillKey)) {
    return backfillTasks.get(backfillKey);
  }

  const task = backfillResolutionSpeedHistory(projectKey, normalizedMode, rangeInMonths).finally(() => {
    backfillTasks.delete(backfillKey);
  });
  backfillTasks.set(backfillKey, task);
  return task;
}

async function ensureResolutionSpeedDate(game, mode, dateKey) {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const normalizedMode = normalizeMode(mode);
  const normalizedDateKey = normalizeDateKey(dateKey);
  const snapshotKey = getPrioritySnapshotKey(projectKey, normalizedMode);
  const backfillKey = `${snapshotKey}:RESOLUTION_SPEED:${normalizedDateKey}`;

  if (backfillTasks.has(backfillKey)) {
    return backfillTasks.get(backfillKey);
  }

  const task = backfillResolutionSpeedDates(projectKey, normalizedMode, [normalizedDateKey]).finally(() => {
    backfillTasks.delete(backfillKey);
  });
  backfillTasks.set(backfillKey, task);
  return task;
}

async function ensureFixQualityHistory(game, mode, rangeInMonths = defaultTrendMonths) {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const normalizedMode = normalizeMode(mode);
  const snapshotKey = getFixQualitySnapshotKey(projectKey, normalizedMode);
  const backfillKey = `${snapshotKey}:FIX_QUALITY:${rangeInMonths}`;

  if (backfillTasks.has(backfillKey)) {
    return backfillTasks.get(backfillKey);
  }

  const task = backfillFixQualityHistory(projectKey, normalizedMode, rangeInMonths).finally(() => {
    backfillTasks.delete(backfillKey);
  });
  backfillTasks.set(backfillKey, task);
  return task;
}

async function ensureFixQualityDate(game, mode, dateKey) {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const normalizedMode = normalizeMode(mode);
  const normalizedDateKey = normalizeDateKey(dateKey);
  const snapshotKey = getFixQualitySnapshotKey(projectKey, normalizedMode);
  const backfillKey = `${snapshotKey}:FIX_QUALITY:${normalizedDateKey}`;

  if (backfillTasks.has(backfillKey)) {
    return backfillTasks.get(backfillKey);
  }

  const task = backfillFixQualityDates(projectKey, normalizedMode, [normalizedDateKey]).finally(() => {
    backfillTasks.delete(backfillKey);
  });
  backfillTasks.set(backfillKey, task);
  return task;
}

async function backfillFixQualityHistory(projectKey, mode, rangeInMonths = defaultTrendMonths) {
  const snapshotKey = getFixQualitySnapshotKey(projectKey, mode);
  const store = await readFixQualityStore();
  const snapshots = getProjectFixQualitySnapshots(store, snapshotKey);
  const existingDates = new Set(snapshots.map((snapshot) => snapshot.date));
  const missingDates = getDateKeysInRange(rangeInMonths).filter((dateKey) => !existingDates.has(dateKey));

  if (!missingDates.length) {
    return { written: false, count: 0 };
  }

  return backfillFixQualityDates(projectKey, mode, missingDates);
}

async function backfillFixQualityDates(projectKey, mode, missingDates) {
  const snapshotKey = getFixQualitySnapshotKey(projectKey, mode);
  let writtenCount = 0;

  for (let index = 0; index < missingDates.length; index += backfillBatchSize) {
    const batchDates = missingDates.slice(index, index + backfillBatchSize);
    const backfilledSnapshots = await mapWithConcurrency(batchDates, 2, async (dateKey) => (
      getFixQualityBackfillSnapshot(projectKey, mode, dateKey)
    ));

    await writeFixQualityBatch(snapshotKey, backfilledSnapshots);
    writtenCount += backfilledSnapshots.length;
  }

  return { written: writtenCount > 0, count: writtenCount };
}

async function getFixQualityBackfillSnapshot(projectKey, mode, dateKey) {
  try {
    if (isDiceProject(projectKey)) {
      const closedJql = [
        buildDiceFixQualityBaseJql(projectKey),
        `status CHANGED TO (${formatJqlList(getFixQualityCompletedStatuses(projectKey))}) DURING (${formatJqlDateRange(dateKey)})`,
      ].join(" AND ");
      const reopenedJql = [
        buildDiceFixQualityBaseJql(projectKey),
        `status CHANGED FROM (${formatJqlList(getFixQualityCompletedStatuses(projectKey))}) TO (${formatJqlList(getFixQualityReopenedStatuses(projectKey))}) DURING (${formatJqlDateRange(dateKey)})`,
      ].join(" AND ");
      const [closedIssues, reopenedIssues] = await Promise.all([
        queryDiceIssuesByMode(projectKey, mode, closedJql, ["status"], dateKey),
        queryDiceIssuesByMode(projectKey, mode, reopenedJql, ["status"], dateKey),
      ]);
      const durations = await getFixQualityReopenDurations(projectKey, reopenedIssues, dateKey);
      const reopenedIssuesAnalysedCount = durations.length;
      const averageTimeToReopenHours = reopenedIssuesAnalysedCount
        ? roundNumber(durations.reduce((sum, value) => sum + value, 0) / reopenedIssuesAnalysedCount, 1)
        : null;

      return {
        date: dateKey,
        reopenedCount: reopenedIssues.length,
        closedCount: closedIssues.length,
        reopenedRatePct: closedIssues.length > 0 ? roundNumber((reopenedIssues.length / closedIssues.length) * 100, 1) : null,
        averageTimeToReopenHours,
        reopenedIssuesAnalysedCount,
      };
    }

    const closedJql = await buildFixQualityClosedJqlForProject(projectKey, mode, dateKey);
    const reopenedJql = await buildFixQualityReopenedJqlForProject(projectKey, mode, dateKey);
    const [closedCount, reopenedCount, reopenedIssues] = await Promise.all([
      queryJiraCount(closedJql),
      queryJiraCount(reopenedJql),
      queryJiraIssues(reopenedJql, ["status"], 100),
    ]);
    const durations = await getFixQualityReopenDurations(projectKey, reopenedIssues, dateKey);
    const reopenedIssuesAnalysedCount = durations.length;
    const averageTimeToReopenHours = reopenedIssuesAnalysedCount
      ? roundNumber(durations.reduce((sum, value) => sum + value, 0) / reopenedIssuesAnalysedCount, 1)
      : null;

    return {
      date: dateKey,
      reopenedCount,
      closedCount,
      reopenedRatePct: closedCount > 0 ? roundNumber((reopenedCount / closedCount) * 100, 1) : null,
      averageTimeToReopenHours,
      reopenedIssuesAnalysedCount,
    };
  } catch (error) {
    throw new Error(`Jira fetch failed while loading Fix Quality for ${dateKey}: ${error.message}`);
  }
}

async function ensureResolutionOutcomeHistory(game, rangeInMonths = defaultTrendMonths) {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const snapshotKey = getResolutionOutcomeSnapshotKey(projectKey);
  const backfillKey = `${snapshotKey}:RESOLUTION_OUTCOME:${rangeInMonths}`;

  if (backfillTasks.has(backfillKey)) {
    return backfillTasks.get(backfillKey);
  }

  const task = backfillResolutionOutcomeHistory(projectKey, rangeInMonths).finally(() => {
    backfillTasks.delete(backfillKey);
  });
  backfillTasks.set(backfillKey, task);
  return task;
}

async function ensureResolutionOutcomeDate(game, dateKey) {
  const projectKey = normalizeProjectKey(game.jiraProjectKey);
  const normalizedDateKey = normalizeDateKey(dateKey);
  const snapshotKey = getResolutionOutcomeSnapshotKey(projectKey);
  const backfillKey = `${snapshotKey}:RESOLUTION_OUTCOME:${normalizedDateKey}`;

  if (backfillTasks.has(backfillKey)) {
    return backfillTasks.get(backfillKey);
  }

  const task = backfillResolutionOutcomeDates(projectKey, [normalizedDateKey]).finally(() => {
    backfillTasks.delete(backfillKey);
  });
  backfillTasks.set(backfillKey, task);
  return task;
}

async function backfillResolutionOutcomeHistory(projectKey, rangeInMonths = defaultTrendMonths) {
  const snapshotKey = getResolutionOutcomeSnapshotKey(projectKey);
  const store = await readResolutionOutcomeStore();
  const snapshots = getProjectResolutionOutcomeSnapshots(store, snapshotKey);
  const existingDates = new Set(snapshots.map((snapshot) => snapshot.date));
  const missingDates = getDateKeysInRange(rangeInMonths).filter((dateKey) => !existingDates.has(dateKey));

  if (!missingDates.length) {
    return { written: false, count: 0 };
  }

  return backfillResolutionOutcomeDates(projectKey, missingDates);
}

async function backfillResolutionOutcomeDates(projectKey, missingDates) {
  const snapshotKey = getResolutionOutcomeSnapshotKey(projectKey);
  let writtenCount = 0;

  for (let index = 0; index < missingDates.length; index += backfillBatchSize) {
    const batchDates = missingDates.slice(index, index + backfillBatchSize);
    const backfilledSnapshots = await getResolutionOutcomeBackfillSnapshots(projectKey, batchDates);

    await writeResolutionOutcomeBatch(snapshotKey, backfilledSnapshots);
    writtenCount += backfilledSnapshots.length;
  }

  return { written: writtenCount > 0, count: writtenCount };
}

async function getResolutionOutcomeBackfillSnapshots(projectKey, dates) {
  try {
    const sortedDates = [...dates].sort();
    const maxDate = sortedDates.at(-1);
    const issues = await queryJiraIssues(
      buildResolutionOutcomeResolvedJql(projectKey, maxDate),
      isDiceProject(projectKey)
        ? ["resolution", "resolutiondate", "fixVersions", "versions"]
        : ["resolution", "resolutiondate"],
      100,
    );

    if (isDiceProject(projectKey)) {
      return Promise.all(sortedDates.map(async (date) => {
        const releaseContext = await getDiceReleaseContext(projectKey, date);
        const classifiedIssues = filterDiceIssuesByMode(
          issues.filter((issue) => (
            normalizeStoredDateKey(String(issue?.fields?.resolutiondate || "").slice(0, 10)) <= date
          )),
          "DEV",
          releaseContext,
        );
        const issueRecords = classifiedIssues
          .map(normalizeResolutionOutcomeIssueFromJira)
          .filter(Boolean)
          .sort((left, right) => left.resolutionDate.localeCompare(right.resolutionDate) || left.key.localeCompare(right.key));
        return buildResolutionOutcomeSnapshotFromIssues(date, issueRecords);
      }));
    }

    const issueRecords = issues
      .map(normalizeResolutionOutcomeIssueFromJira)
      .filter(Boolean)
      .sort((left, right) => left.resolutionDate.localeCompare(right.resolutionDate) || left.key.localeCompare(right.key));

    return sortedDates.map((date) => buildResolutionOutcomeSnapshotFromIssues(date, issueRecords));
  } catch (error) {
    throw new Error(`Jira fetch failed while loading Resolution Outcome Health for ${dates[0]} to ${dates.at(-1)}: ${error.message}`);
  }
}

function buildResolutionOutcomeSnapshotFromIssues(dateKey, issueRecords) {
  const snapshot = {
    date: dateKey,
    ...Object.fromEntries(resolutionOutcomeBuckets.map((bucket) => [bucket.key, 0])),
  };

  for (const issue of issueRecords) {
    if (issue.resolutionDate > dateKey) {
      continue;
    }

    snapshot[issue.bucketKey] = (snapshot[issue.bucketKey] || 0) + 1;
  }

  return normalizeResolutionOutcomeSnapshot(snapshot);
}

function normalizeResolutionOutcomeIssueFromJira(issue) {
  const resolutionDate = normalizeStoredDateKey(String(issue?.fields?.resolutiondate || "").slice(0, 10));
  const resolutionName = String(issue?.fields?.resolution?.name || "").trim();
  if (!resolutionDate || !resolutionName) {
    return null;
  }

  return {
    id: String(issue?.id || issue?.key || "").trim(),
    key: String(issue?.key || "").trim(),
    resolutionDate,
    resolutionName,
    bucketKey: getResolutionOutcomeBucketKey(resolutionName),
  };
}

function getResolutionOutcomeBucketKey(resolutionName) {
  const normalized = String(resolutionName || "").trim().toLowerCase().replace(/[’]/g, "'");
  if (["fixed", "done", "verified fixed", "closed", "claimed fixed", "implemented"].includes(normalized)) {
    return "done";
  }
  if (["won't fix", "wont fix", "won't do", "wont do", "declined"].includes(normalized)) {
    return "wontFix";
  }
  if (["not a bug", "by design", "no change required"].includes(normalized)) {
    return "byDesign";
  }
  if (normalized === "duplicate") {
    return "duplicate";
  }
  return "other";
}

async function backfillResolutionSpeedHistory(projectKey, mode, rangeInMonths = defaultTrendMonths) {
  const snapshotKey = getPrioritySnapshotKey(projectKey, mode);
  const store = await readResolutionSpeedStore();
  const snapshots = getProjectResolutionSpeedSnapshots(store, snapshotKey);
  const existingDates = new Set(snapshots.map((snapshot) => snapshot.date));
  const missingDates = getDateKeysInRange(rangeInMonths).filter((dateKey) => !existingDates.has(dateKey));

  if (!missingDates.length) {
    return { written: false, count: 0 };
  }

  return backfillResolutionSpeedDates(projectKey, mode, missingDates);
}

async function backfillResolutionSpeedDates(projectKey, mode, missingDates) {
  const snapshotKey = getPrioritySnapshotKey(projectKey, mode);
  let writtenCount = 0;

  for (let index = 0; index < missingDates.length; index += backfillBatchSize) {
    const batchDates = missingDates.slice(index, index + backfillBatchSize);
    const backfilledSnapshots = await mapWithConcurrency(batchDates, 2, async (dateKey) => (
      getResolutionSpeedBackfillSnapshot(projectKey, mode, dateKey)
    ));

    await writeResolutionSpeedBatch(snapshotKey, backfilledSnapshots);
    writtenCount += backfilledSnapshots.length;
  }

  return { written: writtenCount > 0, count: writtenCount };
}

async function getResolutionSpeedBackfillSnapshot(projectKey, mode, dateKey) {
  try {
    const issues = isDiceProject(projectKey)
      ? await queryDiceIssuesByMode(
        projectKey,
        mode,
        `${buildDiceResolvedBugsJql(projectKey, dateKey)} ORDER BY resolutiondate ASC`,
        ["created", "resolutiondate", "priority"],
        dateKey,
      )
      : await queryJiraIssues(
        `${await buildResolvedCycleTimeJqlForProject(projectKey, dateKey, mode)} ORDER BY resolutiondate ASC`,
        ["created", "resolutiondate", "priority"],
      );
    return buildResolutionSpeedSnapshotFromIssues(dateKey, issues, projectKey);
  } catch (error) {
    throw new Error(`Jira fetch failed while loading Resolution Speed for ${dateKey}: ${error.message}`);
  }
}

function buildResolutionSpeedSnapshotFromIssues(dateKey, issues, projectKey = "") {
  const buckets = getCyclePriorityBucketsForProject(projectKey);
  const groups = {
    overall: [],
    ...Object.fromEntries(buckets.map((bucket) => [bucket.key, []])),
  };

  for (const issue of issues) {
    const createdMs = Date.parse(issue?.fields?.created || "");
    const resolvedMs = Date.parse(issue?.fields?.resolutiondate || "");

    if (!Number.isFinite(createdMs) || !Number.isFinite(resolvedMs) || resolvedMs < createdMs) {
      continue;
    }

    const cycleDays = (resolvedMs - createdMs) / dayMs;
    groups.overall.push(cycleDays);

    const priorityKey = normalizePriorityKey(issue?.fields?.priority?.name, projectKey);
    if (groups[priorityKey]) {
      groups[priorityKey].push(cycleDays);
    }
  }

  return {
    date: dateKey,
    overall: averageCycleDays(groups.overall),
    ...Object.fromEntries(buckets.map((bucket) => [
      bucket.key,
      averageCycleDays(groups[bucket.key]),
    ])),
  };
}

function averageCycleDays(values) {
  if (!values.length) {
    return null;
  }

  const average = values.reduce((sum, value) => sum + value, 0) / values.length;
  return roundNumber(average, 1);
}

function interpolateResolutionSpeedSnapshots(snapshots, expectedDates, projectKey = "") {
  const fields = getResolutionSpeedFields(projectKey);
  const snapshotsByDate = new Map(snapshots.map((snapshot) => [snapshot.date, snapshot]));
  const points = expectedDates.map((date) => {
    const snapshot = snapshotsByDate.get(date) || {};
    return {
      date,
      ...Object.fromEntries(fields.map((field) => [
        field,
        normalizeNullableNumber(snapshot[field]),
      ])),
      stored: snapshotsByDate.has(date),
    };
  });

  for (const field of fields) {
    const interpolatedValues = interpolateNullableValues(points.map((point) => point[field]));
    for (const [index, value] of interpolatedValues.entries()) {
      points[index][field] = value;
    }
  }

  return points;
}

function buildPriorityAgeRiskTrend(snapshots, expectedDates, projectKey = "") {
  const priorities = getPriorityAgePrioritiesForProject(projectKey);
  const snapshotsByDate = new Map(snapshots.map((snapshot) => [snapshot.date, snapshot]));
  const points = expectedDates.map((date) => {
    const snapshot = snapshotsByDate.get(date) || null;
    return {
      date,
      breakdown: snapshot,
      ...Object.fromEntries(priorities.map((priority) => [
        priority.key,
        snapshot ? getPriorityAged30PlusCount(snapshot, priority.key) : null,
      ])),
    };
  });

  for (const priority of priorities) {
    const interpolatedValues = interpolateZeroValues(points.map((point) => point[priority.key]));
    for (const [index, value] of interpolatedValues.entries()) {
      points[index][priority.key] = value;
    }
  }

  return points;
}

function interpolateNullableValues(values) {
  const actualIndexes = values
    .map((value, index) => Number.isFinite(value) ? index : null)
    .filter((index) => index !== null);

  if (!actualIndexes.length) {
    return values;
  }

  return values.map((value, index) => {
    if (Number.isFinite(value)) {
      return value;
    }

    const previousIndex = actualIndexes.filter((actualIndex) => actualIndex < index).at(-1);
    const nextIndex = actualIndexes.find((actualIndex) => actualIndex > index);

    if (previousIndex === undefined && nextIndex === undefined) {
      return null;
    }

    if (previousIndex === undefined) {
      return values[nextIndex];
    }

    if (nextIndex === undefined) {
      return values[previousIndex];
    }

    const previousValue = values[previousIndex];
    const nextValue = values[nextIndex];
    const progress = (index - previousIndex) / (nextIndex - previousIndex);
    return roundNumber(previousValue + (nextValue - previousValue) * progress, 1);
  });
}

function interpolateZeroValues(values) {
  const hasPositiveValue = values.some((value) => Number(value) > 0);
  if (!hasPositiveValue) {
    return values.map((value) => Number.isFinite(Number(value)) ? 0 : null);
  }

  const preparedValues = values.map((value) => {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : null;
  });

  return interpolateNullableValues(preparedValues).map((value) => (
    Number.isFinite(Number(value)) ? Math.round(Number(value)) : null
  ));
}

function normalizePriorityAgeSnapshot(snapshot, projectKey = "") {
  if (!snapshot) {
    return null;
  }

  return {
    date: String(snapshot.date || ""),
    ...Object.fromEntries(getPriorityAgePrioritiesForProject(projectKey).map((priority) => [
      priority.key,
      Object.fromEntries(priorityAgeBuckets.map((bucket) => [
        bucket.key,
        Math.max(0, Math.round(Number(snapshot?.[priority.key]?.[bucket.key]) || 0)),
      ])),
    ])),
  };
}

function normalizeComponentHotspotSnapshot(snapshot, projectKey = "") {
  if (!snapshot) {
    return null;
  }

  const components = Array.isArray(snapshot.components)
    ? snapshot.components.map((component) => normalizeComponentHotspotComponent(component, projectKey))
    : [];
  const total = components
    .map((component) => Number(component.total) || 0)
    .reduce((sum, value) => sum + value, 0);
  const totalRiskScore = components
    .map((component) => Number(component.riskScore) || 0)
    .reduce((sum, value) => sum + value, 0);

  return {
    date: String(snapshot.date || ""),
    sourceVersion: Math.round(Number(snapshot.sourceVersion)) || 1,
    total,
    totalRiskScore,
    components: components.sort((left, right) => (
      right.riskScore - left.riskScore
      || right.total - left.total
      || left.name.localeCompare(right.name)
    )),
  };
}

function normalizeFixQualitySnapshot(snapshot) {
  if (!snapshot) {
    return null;
  }

  const date = String(snapshot.date || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return null;
  }

  return {
    date,
    reopenedCount: Math.max(0, Math.round(Number(snapshot.reopenedCount) || 0)),
    closedCount: Math.max(0, Math.round(Number(snapshot.closedCount) || 0)),
    reopenedRatePct: normalizeNullableNumber(snapshot.reopenedRatePct),
    averageTimeToReopenHours: normalizeNullableNumber(snapshot.averageTimeToReopenHours),
    reopenedIssuesAnalysedCount: Math.max(0, Math.round(Number(snapshot.reopenedIssuesAnalysedCount) || 0)),
  };
}

function normalizeResolutionOutcomeSnapshot(snapshot) {
  if (!snapshot) {
    return null;
  }

  const date = String(snapshot.date || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return null;
  }

  const bucketCounts = Object.fromEntries(resolutionOutcomeBuckets.map((bucket) => [
    bucket.key,
    Math.max(0, Math.round(Number(snapshot[bucket.key]) || 0)),
  ]));
  const total = Object.values(bucketCounts).reduce((sum, value) => sum + value, 0);

  return {
    date,
    ...bucketCounts,
    total,
  };
}

function normalizePlayerFacingSnapshot(snapshot) {
  if (!snapshot) {
    return null;
  }

  const date = String(snapshot.date || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return null;
  }

  return {
    date,
    issues: Array.isArray(snapshot.issues)
      ? snapshot.issues.map(normalizePlayerFacingIssueRecord).filter(Boolean)
      : [],
    playerFacingIssueIds: Array.isArray(snapshot.playerFacingIssueIds)
      ? [...new Set(snapshot.playerFacingIssueIds.map((id) => String(id || "").trim()).filter(Boolean))].sort()
      : [],
  };
}

function normalizeComponentHotspotComponent(component, projectKey = "") {
  const normalized = {
    name: String(component?.name || "Unassigned").trim() || "Unassigned",
    total: Math.max(0, Math.round(Number(component?.total) || 0)),
    none: Math.max(0, Math.round(Number(component?.none) || 0)),
    p0: Math.max(0, Math.round(Number(component?.p0) || 0)),
    p1: Math.max(0, Math.round(Number(component?.p1) || 0)),
    p2: Math.max(0, Math.round(Number(component?.p2) || 0)),
    p3: Math.max(0, Math.round(Number(component?.p3) || 0)),
    ...(isDiceSnapshotKey(projectKey) ? {
      trivial: Math.max(0, Math.round(Number(component?.trivial) || 0)),
    } : {}),
    oldestAgeDays: Math.max(0, Math.round(Number(component?.oldestAgeDays) || 0)),
  };
  normalized.riskScore = getComponentRiskScore(normalized);
  return normalized;
}

function getPriorityAged30PlusCount(snapshot, priorityKey) {
  const priority = snapshot?.[priorityKey] || {};
  return ["d30To90", "d90To180", "d180Plus"]
    .map((bucketKey) => Number(priority[bucketKey]) || 0)
    .reduce((sum, value) => sum + value, 0);
}

function getResolutionSpeedFields(projectKey = "") {
  return ["overall", ...getCyclePriorityBucketsForProject(projectKey).map((bucket) => bucket.key)];
}

function hasAnyCycleTimeValue(snapshot, projectKey = "") {
  return getResolutionSpeedFields(projectKey).some((field) => isFiniteMetricValue(snapshot?.[field]));
}

function isFiniteMetricValue(value) {
  return value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
}

function normalizePriorityKey(value, projectKey = "") {
  const normalized = String(value || "").trim().toLowerCase();
  if (isDiceSnapshotKey(projectKey)) {
    return ({
      blocker: "p0",
      critical: "p1",
      major: "p2",
      minor: "p3",
      trivial: "trivial",
    })[normalized] || "";
  }
  if (isScrabbleSnapshotKey(projectKey)) {
    return ({
      "p0 / critical": "p0",
      blocker: "blocker",
      "p1 / important": "p1",
      "p2 / normal": "p2",
      "p3 / minor": "p3",
    })[normalized] || "";
  }
  if (isWofSnapshotKey(projectKey)) {
    return ({
      blocker: "p0",
      critical: "p1",
      major: "p2",
      medium: "p2",
      minor: "p3",
      trivial: "trivial",
    })[normalized] || "";
  }
  const match = normalized.match(/\bp[0-3]\b/);
  return match ? match[0] : "";
}

function normalizeLeakageIssueFromJira(issue, projectKey = spaceProjectKey) {
  const createdDate = normalizeStoredDateKey(String(issue?.fields?.created || "").slice(0, 10));
  if (!createdDate) {
    return null;
  }

  return normalizeLeakageIssueRecord({
    id: issue?.id,
    key: issue?.key,
    priority: normalizePriorityKey(issue?.fields?.priority?.name, projectKey),
    createdDate,
    resolutionDate: String(issue?.fields?.resolutiondate || "").slice(0, 10),
  });
}

function normalizeLeakageIssueFromReader(issue) {
  const createdDate = normalizeStoredDateKey(String(issue?.timestamps?.createdAt || "").slice(0, 10));
  if (!createdDate) {
    return null;
  }

  return normalizeLeakageIssueRecord({
    id: issue?.source?.issueKey,
    key: issue?.source?.issueKey,
    priority: issue?.priority?.original,
    createdDate,
    resolutionDate: String(issue?.timestamps?.resolvedAt || "").slice(0, 10),
  });
}

function normalizePlayerFacingIssueFromJira(issue, playerFacingIssueIds = new Set()) {
  const createdDate = normalizeStoredDateKey(String(issue?.fields?.created || "").slice(0, 10));
  if (!createdDate) {
    return null;
  }

  const id = String(issue?.id || issue?.key || "").trim();
  return normalizePlayerFacingIssueRecord({
    id,
    key: issue?.key,
    labels: issue?.fields?.labels,
    priority: issue?.fields?.priority?.name,
    createdDate,
    resolutionDate: String(issue?.fields?.resolutiondate || "").slice(0, 10),
    playerFacing: playerFacingIssueIds.has(id),
  });
}

function normalizePlayerFacingIssueRecord(issue) {
  const id = String(issue?.id || issue?.key || "").trim();
  const key = String(issue?.key || "").trim();
  const createdDate = normalizeStoredDateKey(issue?.createdDate);
  if (!id || !createdDate) {
    return null;
  }

  return {
    id,
    key,
    labels: Array.isArray(issue?.labels)
      ? issue.labels.map((label) => String(label || "").trim()).filter(Boolean)
      : [],
    priority: normalizePriorityKey(issue?.priority),
    createdDate,
    resolutionDate: normalizeStoredDateKey(issue?.resolutionDate),
    playerFacing: issue?.playerFacing === true,
  };
}

function getLeakageRiskReleaseKey(selectedRelease) {
  const releaseId = String(selectedRelease?.jiraVersionId || "").trim() || normalizeEnvKey(selectedRelease?.name);
  const projectKey = normalizeProjectKey(selectedRelease?.projectKey || spaceProjectKey);
  const mode = normalizeMode(selectedRelease?.mode || "LIVE");
  const snapshotVersion = String(selectedRelease?.snapshotVersion || (
    isDiceProject(projectKey)
      ? diceLeakageRiskSnapshotVersion
      : isScrabbleProject(projectKey)
        ? scrabbleLeakageRiskSnapshotVersion
        : spaceLeakageRiskSnapshotVersion
  )).toUpperCase();
  return isSpaceProject(projectKey) && mode === "LIVE"
    ? `${spaceProjectKey}:LEAKAGE_RISK:${releaseId}:${snapshotVersion}`
    : `${projectKey}:${mode}:LEAKAGE_RISK:${releaseId}:${snapshotVersion}`;
}

function isReaderBackedLeakageRelease(selectedRelease) {
  return [
    spaceReaderLeakageRiskSnapshotVersion,
    diceReaderLeakageRiskSnapshotVersion,
    scrabbleGoReaderLeakageRiskSnapshotVersion,
    scrabble2ReaderLeakageRiskSnapshotVersion,
    wofReaderLeakageRiskSnapshotVersion,
  ]
    .includes(String(selectedRelease?.snapshotVersion || ""));
}

function getLeakageAnchorDate(selectedRelease) {
  const mode = normalizeMode(selectedRelease?.mode || "LIVE");
  return normalizeStoredDateKey(mode === "DEV" ? selectedRelease?.lockdownDate : selectedRelease?.releaseDate);
}

function getLeakageRiskDateRange(selectedRelease, rangeInMonths = defaultTrendMonths) {
  const startDate = getLeakageAnchorDate(selectedRelease) || getDateKey();
  const start = parseDateKey(startDate);
  const windowEnd = addMonths(start, rangeInMonths);
  const today = parseDateKey(getDateKey());
  let end = windowEnd < today ? windowEnd : today;
  if (normalizeMode(selectedRelease?.mode || "LIVE") === "DEV") {
    const releaseDate = parseDateKey(selectedRelease.releaseDate);
    if (releaseDate < end) {
      end = releaseDate;
    }
  }
  return {
    startDate,
    endDate: getDateKey(end),
  };
}

function getLeakageRiskDateKeys(selectedRelease, rangeInMonths = defaultTrendMonths) {
  const range = getLeakageRiskDateRange(selectedRelease, rangeInMonths);
  const dates = [];
  const end = parseDateKey(range.endDate);

  for (let cursor = parseDateKey(range.startDate); cursor <= end; cursor = new Date(cursor.getTime() + dayMs)) {
    dates.push(getDateKey(cursor));
  }

  return dates;
}

function normalizeNullableNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function roundNumber(value, decimals = 0) {
  const factor = 10 ** decimals;
  return Math.round(Number(value) * factor) / factor;
}

async function getCreatedResolvedBackfillSnapshot(projectKey, mode, dateKey) {
  try {
    if (isDiceProject(projectKey)) {
      const [createdIssues, resolvedIssues] = await Promise.all([
        queryDiceIssuesByMode(projectKey, mode, buildDiceCreatedBugsJql(projectKey, dateKey), [], dateKey),
        queryDiceIssuesByMode(projectKey, mode, buildDiceResolvedBugsJql(projectKey, dateKey), [], dateKey),
      ]);

      return { date: dateKey, created: createdIssues.length, resolved: resolvedIssues.length };
    }

    if (isWofProject(projectKey)) {
      const [createdIssues, resolvedIssues] = await Promise.all([
        queryJiraIssues(await buildCreatedBugsJqlForProject(projectKey, dateKey, mode), [], 100),
        queryJiraIssues(await buildResolvedBugsJqlForProject(projectKey, dateKey, mode), [], 100),
      ]);
      return { date: dateKey, created: createdIssues.length, resolved: resolvedIssues.length };
    }

    const [created, resolved] = await Promise.all([
      queryJiraCount(await buildCreatedBugsJqlForProject(projectKey, dateKey, mode)),
      queryJiraCount(await buildResolvedBugsJqlForProject(projectKey, dateKey, mode)),
    ]);

    return { date: dateKey, created, resolved };
  } catch (error) {
    throw new Error(`Jira fetch failed while loading Created vs Resolved for r2c1 for ${dateKey}: ${error.message}`);
  }
}

async function backfillSnapshotSeries(snapshotKey, missingDates, getCountForDate) {
  let writtenCount = 0;

  for (let index = 0; index < missingDates.length; index += backfillBatchSize) {
    const batchDates = missingDates.slice(index, index + backfillBatchSize);
    const backfilledSnapshots = await mapWithConcurrency(batchDates, 4, async (dateKey) => ({
      date: dateKey,
      count: await getBackfillCount(snapshotKey, dateKey, getCountForDate),
    }));

    await writeSnapshotBatch(snapshotKey, backfilledSnapshots);
    writtenCount += backfilledSnapshots.length;
  }

  return { written: writtenCount > 0, count: writtenCount };
}

async function getBackfillCount(snapshotKey, dateKey, getCountForDate) {
  try {
    return await getCountForDate(dateKey);
  } catch (error) {
    throw new Error(`Jira fetch failed while loading ${formatSnapshotKeyLabel(snapshotKey)} for ${dateKey}: ${error.message}`);
  }
}

function formatSnapshotKeyLabel(snapshotKey) {
  const normalizedSnapshotKey = normalizeProjectKey(snapshotKey);
  const keyParts = normalizedSnapshotKey.split(":");

  if (keyParts.includes("LIVE")) {
    return "Live open bug snapshots";
  }

  if (keyParts.includes("DEV")) {
    return "Development open bug snapshots";
  }

  return "Total Open Bugs for r1c1";
}

async function writeSnapshotBatch(snapshotKey, batchSnapshots) {
  const normalizedSnapshotKey = normalizeProjectKey(snapshotKey);

  return updateSnapshotStore((store) => {
    const snapshots = getProjectSnapshots(store, normalizedSnapshotKey);
    const snapshotsByDate = new Map(snapshots.map((snapshot) => [snapshot.date, snapshot]));

    for (const snapshot of batchSnapshots) {
      snapshotsByDate.set(snapshot.date, snapshot);
    }

    store.snapshots[normalizedSnapshotKey] = sortSnapshots([...snapshotsByDate.values()]);
    return { written: true, count: batchSnapshots.length };
  });
}

async function writeCreatedResolvedBatch(projectKey, batchSnapshots) {
  const normalizedProjectKey = normalizeProjectKey(projectKey);

  return updateCreatedResolvedStore((store) => {
    const snapshots = getProjectCreatedResolvedSnapshots(store, normalizedProjectKey);
    const snapshotsByDate = new Map(snapshots.map((snapshot) => [snapshot.date, snapshot]));

    for (const snapshot of batchSnapshots) {
      snapshotsByDate.set(snapshot.date, snapshot);
    }

    store.snapshots[normalizedProjectKey] = [...snapshotsByDate.values()]
      .sort((left, right) => left.date.localeCompare(right.date));
    return { written: true, count: batchSnapshots.length };
  });
}

async function writeLivePriorityBatch(snapshotKey, batchSnapshots) {
  const normalizedSnapshotKey = normalizeProjectKey(snapshotKey);

  return updateLivePriorityStore((store) => {
    const snapshots = getProjectLivePrioritySnapshots(store, normalizedSnapshotKey);
    const snapshotsByDate = new Map(snapshots.map((snapshot) => [snapshot.date, snapshot]));

    for (const snapshot of batchSnapshots) {
      snapshotsByDate.set(snapshot.date, snapshot);
    }

    store.snapshots[normalizedSnapshotKey] = [...snapshotsByDate.values()]
      .sort((left, right) => left.date.localeCompare(right.date));
    return { written: true, count: batchSnapshots.length };
  });
}

async function writeAgeDistributionBatch(snapshotKey, batchSnapshots) {
  const normalizedSnapshotKey = normalizeProjectKey(snapshotKey);

  return updateAgeDistributionStore((store) => {
    const snapshots = getProjectAgeDistributionSnapshots(store, normalizedSnapshotKey);
    const snapshotsByDate = new Map(snapshots.map((snapshot) => [snapshot.date, snapshot]));

    for (const snapshot of batchSnapshots) {
      snapshotsByDate.set(snapshot.date, snapshot);
    }

    store.snapshots[normalizedSnapshotKey] = [...snapshotsByDate.values()]
      .sort((left, right) => left.date.localeCompare(right.date));
    return { written: true, count: batchSnapshots.length };
  });
}

async function writePriorityAgeBatch(snapshotKey, batchSnapshots) {
  const normalizedSnapshotKey = normalizeProjectKey(snapshotKey);

  return updatePriorityAgeStore((store) => {
    const snapshots = getProjectPriorityAgeSnapshots(store, normalizedSnapshotKey);
    const snapshotsByDate = new Map(snapshots.map((snapshot) => [snapshot.date, snapshot]));

    for (const snapshot of batchSnapshots) {
      snapshotsByDate.set(snapshot.date, normalizePriorityAgeSnapshot(snapshot, normalizedSnapshotKey));
    }

    store.snapshots[normalizedSnapshotKey] = [...snapshotsByDate.values()]
      .sort((left, right) => left.date.localeCompare(right.date));
    return { written: true, count: batchSnapshots.length };
  });
}

async function writeResolutionSpeedBatch(snapshotKey, batchSnapshots) {
  const normalizedSnapshotKey = normalizeProjectKey(snapshotKey);

  return updateResolutionSpeedStore((store) => {
    const snapshots = getProjectResolutionSpeedSnapshots(store, normalizedSnapshotKey);
    const snapshotsByDate = new Map(snapshots.map((snapshot) => [snapshot.date, snapshot]));
    const fields = getResolutionSpeedFields(normalizedSnapshotKey);

    for (const snapshot of batchSnapshots) {
      snapshotsByDate.set(snapshot.date, {
        date: snapshot.date,
        ...Object.fromEntries(fields.map((field) => [
          field,
          normalizeNullableNumber(snapshot[field]),
        ])),
      });
    }

    store.snapshots[normalizedSnapshotKey] = [...snapshotsByDate.values()]
      .sort((left, right) => left.date.localeCompare(right.date));
    return { written: true, count: batchSnapshots.length };
  });
}

async function writeComponentHotspotBatch(snapshotKey, batchSnapshots) {
  const normalizedSnapshotKey = normalizeProjectKey(snapshotKey);

  return updateComponentHotspotStore((store) => {
    const snapshots = getProjectComponentHotspotSnapshots(store, normalizedSnapshotKey);
    const snapshotsByDate = new Map(snapshots.map((snapshot) => [snapshot.date, snapshot]));

    for (const snapshot of batchSnapshots) {
      snapshotsByDate.set(snapshot.date, normalizeComponentHotspotSnapshot(snapshot, normalizedSnapshotKey));
    }

    store.snapshots[normalizedSnapshotKey] = [...snapshotsByDate.values()]
      .sort((left, right) => left.date.localeCompare(right.date));
    return { written: true, count: batchSnapshots.length };
  });
}

async function writeFixQualityBatch(snapshotKey, batchSnapshots) {
  const normalizedSnapshotKey = normalizeProjectKey(snapshotKey);

  return updateFixQualityStore((store) => {
    const snapshots = getProjectFixQualitySnapshots(store, normalizedSnapshotKey);
    const snapshotsByDate = new Map(snapshots.map((snapshot) => [snapshot.date, snapshot]));

    for (const snapshot of batchSnapshots) {
      snapshotsByDate.set(snapshot.date, normalizeFixQualitySnapshot(snapshot));
    }

    store.snapshots[normalizedSnapshotKey] = [...snapshotsByDate.values()]
      .sort((left, right) => left.date.localeCompare(right.date));
    return { written: true, count: batchSnapshots.length };
  });
}

async function writeResolutionOutcomeBatch(snapshotKey, batchSnapshots) {
  const normalizedSnapshotKey = normalizeProjectKey(snapshotKey);

  return updateResolutionOutcomeStore((store) => {
    const snapshots = getProjectResolutionOutcomeSnapshots(store, normalizedSnapshotKey);
    const snapshotsByDate = new Map(snapshots.map((snapshot) => [snapshot.date, snapshot]));

    for (const snapshot of batchSnapshots) {
      snapshotsByDate.set(snapshot.date, normalizeResolutionOutcomeSnapshot(snapshot));
    }

    store.snapshots[normalizedSnapshotKey] = [...snapshotsByDate.values()]
      .sort((left, right) => left.date.localeCompare(right.date));
    return { written: true, count: batchSnapshots.length };
  });
}

async function writePlayerFacingBatch(snapshotKey, batchSnapshots) {
  const normalizedSnapshotKey = normalizeProjectKey(snapshotKey);

  return updatePlayerFacingStore((store) => {
    const snapshots = getProjectPlayerFacingSnapshots(store, normalizedSnapshotKey);
    const snapshotsByDate = new Map(snapshots.map((snapshot) => [snapshot.date, snapshot]));

    for (const snapshot of batchSnapshots) {
      snapshotsByDate.set(snapshot.date, normalizePlayerFacingSnapshot(snapshot));
    }

    store.snapshots[normalizedSnapshotKey] = [...snapshotsByDate.values()]
      .sort((left, right) => left.date.localeCompare(right.date));
    return { written: true, count: batchSnapshots.length };
  });
}

async function writeLeakageRiskBatch(selectedRelease, batchSnapshots) {
  const releaseKey = getLeakageRiskReleaseKey(selectedRelease);

  return updateLeakageRiskStore((store) => {
    const current = getLeakageRiskReleaseStore(store, selectedRelease);
    const snapshotsByDate = new Map(current.snapshots.map((snapshot) => [snapshot.date, snapshot]));

    for (const snapshot of batchSnapshots) {
      snapshotsByDate.set(snapshot.date, normalizeLeakageSnapshot(snapshot));
    }

    const latestDenominator = batchSnapshots
      .map((snapshot) => Number(snapshot.denominatorCount))
      .filter(Number.isFinite)
      .at(-1);

    store.releases[releaseKey] = normalizeLeakageReleaseStore({
      ...current,
      projectKey: selectedRelease.projectKey || spaceProjectKey,
      mode: selectedRelease.mode || "LIVE",
      releaseName: selectedRelease.name,
      jiraVersionId: selectedRelease.jiraVersionId,
      releaseDate: selectedRelease.releaseDate,
      lockdownDate: selectedRelease.lockdownDate || null,
      denominatorCount: Number.isFinite(latestDenominator) ? latestDenominator : current.denominatorCount,
      snapshotVersion: selectedRelease.snapshotVersion || spaceLeakageRiskSnapshotVersion,
      updatedAt: new Date().toISOString(),
      snapshots: [...snapshotsByDate.values()],
    });
    return { written: true, count: batchSnapshots.length };
  });
}

async function updateSnapshotStore(mutator) {
  const task = snapshotWriteQueue.then(async () => {
    const store = await readSnapshotStore();
    const result = await mutator(store);
    await writeSnapshotStore(store);
    return result;
  });

  snapshotWriteQueue = task.catch(() => {});
  return task;
}

async function updateCreatedResolvedStore(mutator) {
  const task = createdResolvedWriteQueue.then(async () => {
    const store = await readCreatedResolvedStore();
    const result = await mutator(store);
    await writeCreatedResolvedStore(store);
    return result;
  });

  createdResolvedWriteQueue = task.catch(() => {});
  return task;
}

async function updateLivePriorityStore(mutator) {
  const task = livePriorityWriteQueue.then(async () => {
    const store = await readLivePriorityStore();
    const result = await mutator(store);
    await writeLivePriorityStore(store);
    return result;
  });

  livePriorityWriteQueue = task.catch(() => {});
  return task;
}

async function updateAgeDistributionStore(mutator) {
  const task = ageDistributionWriteQueue.then(async () => {
    const store = await readAgeDistributionStore();
    const result = await mutator(store);
    await writeAgeDistributionStore(store);
    return result;
  });

  ageDistributionWriteQueue = task.catch(() => {});
  return task;
}

async function updatePriorityAgeStore(mutator) {
  const task = priorityAgeWriteQueue.then(async () => {
    const store = await readPriorityAgeStore();
    const result = await mutator(store);
    await writePriorityAgeStore(store);
    return result;
  });

  priorityAgeWriteQueue = task.catch(() => {});
  return task;
}

async function updateResolutionSpeedStore(mutator) {
  const task = resolutionSpeedWriteQueue.then(async () => {
    const store = await readResolutionSpeedStore();
    const result = await mutator(store);
    await writeResolutionSpeedStore(store);
    return result;
  });

  resolutionSpeedWriteQueue = task.catch(() => {});
  return task;
}

async function updateComponentHotspotStore(mutator) {
  const task = componentHotspotWriteQueue.then(async () => {
    const store = await readComponentHotspotStore();
    const result = await mutator(store);
    await writeComponentHotspotStore(store);
    return result;
  });
  componentHotspotWriteQueue = task.catch(() => {});
  return task;
}

async function updateFixQualityStore(mutator) {
  const task = fixQualityWriteQueue.then(async () => {
    const store = await readFixQualityStore();
    const result = await mutator(store);
    await writeFixQualityStore(store);
    return result;
  });
  fixQualityWriteQueue = task.catch(() => {});
  return task;
}

async function updateResolutionOutcomeStore(mutator) {
  const task = resolutionOutcomeWriteQueue.then(async () => {
    const store = await readResolutionOutcomeStore();
    const result = await mutator(store);
    await writeResolutionOutcomeStore(store);
    return result;
  });
  resolutionOutcomeWriteQueue = task.catch(() => {});
  return task;
}

async function updatePlayerFacingStore(mutator) {
  const task = playerFacingWriteQueue.then(async () => {
    const store = await readPlayerFacingStore();
    const result = await mutator(store);
    await writePlayerFacingStore(store);
    return result;
  });
  playerFacingWriteQueue = task.catch(() => {});
  return task;
}

async function updateLeakageRiskStore(mutator) {
  const task = leakageRiskWriteQueue.then(async () => {
    const store = await readLeakageRiskStore();
    const result = await mutator(store);
    await writeLeakageRiskStore(store);
    return result;
  });
  leakageRiskWriteQueue = task.catch(() => {});
  return task;
}

async function updateSpaceLiveDevStore(mutator) {
  const task = spaceLiveDevWriteQueue.then(async () => {
    const store = await readSpaceLiveDevStore();
    const result = await mutator(store);
    await writeSpaceLiveDevStore(store);
    return result;
  });
  spaceLiveDevWriteQueue = task.catch(() => {});
  return task;
}

async function getSnapshots(projectKey, rangeInMonths = defaultTrendMonths) {
  const normalizedProjectKey = normalizeProjectKey(projectKey);
  const store = await readSnapshotStore();
  const snapshots = getProjectSnapshots(store, normalizedProjectKey);
  const rangeStart = parseDateKey(getRangeStartDateKey(rangeInMonths));
  const rangeEnd = new Date(parseDateKey(getDateKey()).getTime() + dayMs - 1);

  return snapshots.filter((snapshot) => {
    const snapshotDate = parseDateKey(snapshot.date);
    return snapshotDate >= rangeStart && snapshotDate <= rangeEnd;
  });
}

async function getSpaceLiveDevSuccessfulSnapshots(rangeInMonths = defaultTrendMonths) {
  const store = await readSpaceLiveDevStore();
  const rangeStart = parseDateKey(getRangeStartDateKey(rangeInMonths));
  const rangeEnd = new Date(parseDateKey(getDateKey()).getTime() + dayMs - 1);

  return getSpaceLiveDevSuccessfulCountSnapshots(store).filter((snapshot) => {
    const snapshotDate = parseDateKey(snapshot.snapshot_date);
    return snapshotDate >= rangeStart && snapshotDate <= rangeEnd;
  });
}

async function getSpaceLiveDevSuccessfulSnapshot(dateKey) {
  const normalizedDateKey = normalizeDateKey(dateKey);
  const store = await readSpaceLiveDevStore();
  return getSpaceLiveDevSuccessfulCountSnapshots(store)
    .filter((snapshot) => snapshot.snapshot_date === normalizedDateKey)
    .at(-1) || null;
}

async function getLatestSpaceLiveDevSuccessfulSnapshot() {
  const store = await readSpaceLiveDevStore();
  return getSpaceLiveDevSuccessfulCountSnapshots(store).at(-1) || null;
}

function getSpaceLiveDevSuccessfulCountSnapshots(store) {
  return store.countSnapshots
    .filter((snapshot) => (
      snapshot.project_key === spaceProjectKey
      && snapshot.query_definition_version === spaceLiveDevQueryDefinitionVersion
      && snapshot.run_status === "success"
      && snapshot.reconciled === true
      && Number.isFinite(Number(snapshot.live_count))
      && Number.isFinite(Number(snapshot.dev_count))
      && Number.isFinite(Number(snapshot.total_in_scope_count))
    ))
    .sort((left, right) => (
      left.snapshot_timestamp_utc.localeCompare(right.snapshot_timestamp_utc)
    ));
}

function getSpaceModeCount(snapshot, mode) {
  return normalizeMode(mode) === "LIVE" ? snapshot.live_count : snapshot.dev_count;
}

async function getSnapshot(projectKey, dateKey) {
  const normalizedProjectKey = normalizeProjectKey(projectKey);
  const normalizedDateKey = normalizeDateKey(dateKey);
  const store = await readSnapshotStore();
  return getProjectSnapshots(store, normalizedProjectKey)
    .find((snapshot) => snapshot.date === normalizedDateKey) || null;
}

async function getLatestSnapshot(projectKey) {
  const normalizedProjectKey = normalizeProjectKey(projectKey);
  const store = await readSnapshotStore();
  return getProjectSnapshots(store, normalizedProjectKey).at(-1) || null;
}

async function getCreatedResolvedSnapshots(projectKey, mode, rangeInMonths = defaultTrendMonths) {
  const normalizedProjectKey = getCreatedResolvedSnapshotKey(projectKey, mode);
  const store = await readCreatedResolvedStore();
  const snapshots = getProjectCreatedResolvedSnapshots(store, normalizedProjectKey);
  const rangeStart = parseDateKey(getRangeStartDateKey(rangeInMonths));
  const rangeEnd = new Date(parseDateKey(getDateKey()).getTime() + dayMs - 1);

  return snapshots.filter((snapshot) => {
    const snapshotDate = parseDateKey(snapshot.date);
    return snapshotDate >= rangeStart && snapshotDate <= rangeEnd;
  });
}

async function getCreatedResolvedSnapshotRecord(projectKey, mode, dateKey) {
  const normalizedProjectKey = getCreatedResolvedSnapshotKey(projectKey, mode);
  const normalizedDateKey = normalizeDateKey(dateKey);
  const store = await readCreatedResolvedStore();
  return getProjectCreatedResolvedSnapshots(store, normalizedProjectKey)
    .find((snapshot) => snapshot.date === normalizedDateKey) || null;
}

async function getPrioritySnapshots(projectKey, mode, rangeInMonths = defaultTrendMonths) {
  const snapshotKey = getPrioritySnapshotKey(projectKey, mode);
  const store = await readLivePriorityStore();
  const snapshots = getProjectLivePrioritySnapshots(store, snapshotKey);
  const rangeStart = parseDateKey(getRangeStartDateKey(rangeInMonths));
  const rangeEnd = new Date(parseDateKey(getDateKey()).getTime() + dayMs - 1);

  return snapshots.filter((snapshot) => {
    const snapshotDate = parseDateKey(snapshot.date);
    return snapshotDate >= rangeStart && snapshotDate <= rangeEnd;
  });
}

async function getPrioritySnapshotRecord(projectKey, mode, dateKey) {
  const snapshotKey = getPrioritySnapshotKey(projectKey, mode);
  const normalizedDateKey = normalizeDateKey(dateKey);
  const store = await readLivePriorityStore();
  return getProjectLivePrioritySnapshots(store, snapshotKey)
    .find((snapshot) => snapshot.date === normalizedDateKey) || null;
}

async function getComponentHotspotSnapshots(projectKey, rangeInMonths = defaultTrendMonths) {
  const snapshotKey = getPrioritySnapshotKey(projectKey, "LIVE");
  const store = await readComponentHotspotStore();
  const snapshots = getProjectComponentHotspotSnapshots(store, snapshotKey);
  const rangeStart = parseDateKey(getRangeStartDateKey(rangeInMonths));
  const rangeEnd = new Date(parseDateKey(getDateKey()).getTime() + dayMs - 1);

  return snapshots.filter((snapshot) => {
    const snapshotDate = parseDateKey(snapshot.date);
    return snapshotDate >= rangeStart && snapshotDate <= rangeEnd;
  });
}

async function getComponentHotspotSnapshotRecord(projectKey, dateKey) {
  const snapshotKey = getPrioritySnapshotKey(projectKey, "LIVE");
  const normalizedDateKey = normalizeDateKey(dateKey);
  const store = await readComponentHotspotStore();
  return getProjectComponentHotspotSnapshots(store, snapshotKey)
    .find((snapshot) => snapshot.date === normalizedDateKey) || null;
}

async function getAgeDistributionSnapshots(projectKey, mode, rangeInMonths = defaultTrendMonths) {
  const snapshotKey = getModeSnapshotKey(projectKey, mode);
  const store = await readAgeDistributionStore();
  const snapshots = getProjectAgeDistributionSnapshots(store, snapshotKey);
  const rangeStart = parseDateKey(getRangeStartDateKey(rangeInMonths));
  const rangeEnd = new Date(parseDateKey(getDateKey()).getTime() + dayMs - 1);

  return snapshots.filter((snapshot) => {
    const snapshotDate = parseDateKey(snapshot.date);
    return snapshotDate >= rangeStart && snapshotDate <= rangeEnd;
  });
}

async function getAgeDistributionSnapshotRecord(projectKey, mode, dateKey) {
  const snapshotKey = getModeSnapshotKey(projectKey, mode);
  const normalizedDateKey = normalizeDateKey(dateKey);
  const store = await readAgeDistributionStore();
  return getProjectAgeDistributionSnapshots(store, snapshotKey)
    .find((snapshot) => snapshot.date === normalizedDateKey) || null;
}

async function getPriorityAgeSnapshots(projectKey, mode, rangeInMonths = defaultTrendMonths) {
  const snapshotKey = getPrioritySnapshotKey(projectKey, mode);
  const store = await readPriorityAgeStore();
  const snapshots = getProjectPriorityAgeSnapshots(store, snapshotKey);
  const rangeStart = parseDateKey(getRangeStartDateKey(rangeInMonths));
  const rangeEnd = new Date(parseDateKey(getDateKey()).getTime() + dayMs - 1);

  return snapshots.filter((snapshot) => {
    const snapshotDate = parseDateKey(snapshot.date);
    return snapshotDate >= rangeStart && snapshotDate <= rangeEnd;
  });
}

async function getPriorityAgeSnapshotRecord(projectKey, mode, dateKey) {
  const snapshotKey = getPrioritySnapshotKey(projectKey, mode);
  const normalizedDateKey = normalizeDateKey(dateKey);
  const store = await readPriorityAgeStore();
  return getProjectPriorityAgeSnapshots(store, snapshotKey)
    .find((snapshot) => snapshot.date === normalizedDateKey) || null;
}

async function getResolutionSpeedSnapshots(projectKey, mode, rangeInMonths = defaultTrendMonths) {
  const snapshotKey = getPrioritySnapshotKey(projectKey, mode);
  const store = await readResolutionSpeedStore();
  const snapshots = getProjectResolutionSpeedSnapshots(store, snapshotKey);
  const rangeStart = parseDateKey(getRangeStartDateKey(rangeInMonths));
  const rangeEnd = new Date(parseDateKey(getDateKey()).getTime() + dayMs - 1);

  return snapshots.filter((snapshot) => {
    const snapshotDate = parseDateKey(snapshot.date);
    return snapshotDate >= rangeStart && snapshotDate <= rangeEnd;
  });
}

async function getResolutionSpeedSnapshotRecord(projectKey, mode, dateKey) {
  const snapshotKey = getPrioritySnapshotKey(projectKey, mode);
  const normalizedDateKey = normalizeDateKey(dateKey);
  const store = await readResolutionSpeedStore();
  return getProjectResolutionSpeedSnapshots(store, snapshotKey)
    .find((snapshot) => snapshot.date === normalizedDateKey) || null;
}

async function getFixQualitySnapshots(projectKey, mode, rangeInMonths = defaultTrendMonths) {
  const snapshotKey = getFixQualitySnapshotKey(projectKey, mode);
  const store = await readFixQualityStore();
  const snapshots = getProjectFixQualitySnapshots(store, snapshotKey);
  const rangeStart = parseDateKey(getRangeStartDateKey(rangeInMonths));
  const rangeEnd = new Date(parseDateKey(getDateKey()).getTime() + dayMs - 1);

  return snapshots.filter((snapshot) => {
    const snapshotDate = parseDateKey(snapshot.date);
    return snapshotDate >= rangeStart && snapshotDate <= rangeEnd;
  });
}

async function getFixQualitySnapshotRecord(projectKey, mode, dateKey) {
  const snapshotKey = getFixQualitySnapshotKey(projectKey, mode);
  const normalizedDateKey = normalizeDateKey(dateKey);
  const store = await readFixQualityStore();
  return getProjectFixQualitySnapshots(store, snapshotKey)
    .find((snapshot) => snapshot.date === normalizedDateKey) || null;
}

async function getResolutionOutcomeSnapshots(projectKey, rangeInMonths = defaultTrendMonths) {
  const snapshotKey = getResolutionOutcomeSnapshotKey(projectKey);
  const store = await readResolutionOutcomeStore();
  const snapshots = getProjectResolutionOutcomeSnapshots(store, snapshotKey);
  const rangeStart = parseDateKey(getRangeStartDateKey(rangeInMonths));
  const rangeEnd = new Date(parseDateKey(getDateKey()).getTime() + dayMs - 1);

  return snapshots.filter((snapshot) => {
    const snapshotDate = parseDateKey(snapshot.date);
    return snapshotDate >= rangeStart && snapshotDate <= rangeEnd;
  });
}

async function getResolutionOutcomeSnapshotRecord(projectKey, dateKey) {
  const snapshotKey = getResolutionOutcomeSnapshotKey(projectKey);
  const normalizedDateKey = normalizeDateKey(dateKey);
  const store = await readResolutionOutcomeStore();
  return getProjectResolutionOutcomeSnapshots(store, snapshotKey)
    .find((snapshot) => snapshot.date === normalizedDateKey) || null;
}

async function getReleaseMarkers(projectKey, rangeInMonths = defaultTrendMonths, refresh = false) {
  if (!shouldUseLiveJira()) {
    return [];
  }

  const normalizedProjectKey = normalizeProjectKey(projectKey);
  if (isDiceProject(normalizedProjectKey)) {
    const releases = await getDiceReleaseCalendar(refresh);
    const rangeStart = getRangeStartDateKey(rangeInMonths);
    const rangeEnd = getDateKey();
    const releasesByDate = new Map();
    for (const release of releases.filter((item) => item.releaseDate >= rangeStart && item.releaseDate <= rangeEnd)) {
      const dateReleases = releasesByDate.get(release.releaseDate) || [];
      dateReleases.push({ name: release.name, jiraVersionId: "" });
      releasesByDate.set(release.releaseDate, dateReleases);
    }
    return [...releasesByDate.entries()]
      .map(([date, dateReleases]) => ({
        date,
        label: dateReleases
          .sort((left, right) => compareVersionNames(left.name, right.name))
          .map((release) => release.name)
          .join(", "),
        versions: dateReleases,
      }))
      .sort((left, right) => left.date.localeCompare(right.date));
  }

  if (isWofProject(normalizedProjectKey)) {
    if (refresh) {
      await refreshWofReleaseContext(true);
    }
    const calendar = await loadWofReleaseCalendar(refresh);
    const rangeStart = getRangeStartDateKey(rangeInMonths);
    const rangeEnd = getDateKey();
    return calendar.releases
      .filter((release) => release.releaseDate >= rangeStart && release.releaseDate <= rangeEnd)
      .map((release) => ({
        date: release.releaseDate,
        label: release.name,
        versions: [{ name: release.name, jiraVersionId: "" }],
      }))
      .sort((left, right) => left.date.localeCompare(right.date));
  }

  if (isScrabbleProject(normalizedProjectKey)) {
    const releases = await loadScrabbleReleaseCalendar(normalizedProjectKey, refresh);
    const rangeStart = getRangeStartDateKey(rangeInMonths);
    const rangeEnd = getDateKey();
    return releases
      .filter((release) => release.releaseDate >= rangeStart && release.releaseDate <= rangeEnd)
      .map((release) => ({
        date: release.releaseDate,
        label: release.name,
        versions: [{ name: release.name, jiraVersionId: "" }],
      }))
      .sort((left, right) => left.date.localeCompare(right.date));
  }

  const store = await readReleaseStore();
  let projectReleases = getProjectReleases(store, normalizedProjectKey);

  if (refresh || isReleaseCacheStale(projectReleases.updatedAt)) {
    try {
      projectReleases = await fetchProjectReleases(normalizedProjectKey);
      store.projects[normalizedProjectKey] = projectReleases;
      await writeReleaseStore(store);
    } catch (error) {
      console.error(`Project Q could not refresh ${normalizedProjectKey} releases: ${error.message}`);
    }
  }

  return getReleaseMarkersForRange(projectReleases, rangeInMonths);
}

async function fetchProjectReleases(projectKey) {
  const versions = await queryJiraProjectVersions(projectKey);
  const today = getDateKey();
  const releasesByDate = {};

  for (const version of versions) {
    const releaseDate = normalizeStoredDateKey(version.releaseDate);
    const name = String(version.name || "").trim();

    if (version.released !== true || !releaseDate || releaseDate > today || !name) {
      continue;
    }

    if (!releasesByDate[releaseDate]) {
      releasesByDate[releaseDate] = [];
    }

    releasesByDate[releaseDate].push({
      name,
      jiraVersionId: String(version.id || ""),
    });
  }

  for (const releases of Object.values(releasesByDate)) {
    releases.sort((left, right) => left.name.localeCompare(right.name, undefined, { numeric: true }));
  }

  return {
    updatedAt: new Date().toISOString(),
    releasesByDate,
  };
}

async function readReleaseStore() {
  try {
    const text = await readFile(releaseFile, "utf8");
    const store = JSON.parse(text);
    return {
      version: 1,
      projects: store.projects && typeof store.projects === "object" ? store.projects : {},
    };
  } catch (error) {
    if (error.code === "ENOENT") {
      return { version: 1, projects: {} };
    }

    throw new Error(`Could not read local release store: ${error.message}`);
  }
}

async function writeReleaseStore(store) {
  await mkdir(snapshotDir, { recursive: true });
  await writeFile(releaseFile, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

function getProjectReleases(store, projectKey) {
  const normalizedProjectKey = normalizeProjectKey(projectKey);
  const rawProject = store.projects[normalizedProjectKey] || {};
  const rawReleasesByDate = rawProject.releasesByDate && typeof rawProject.releasesByDate === "object"
    ? rawProject.releasesByDate
    : {};
  const releasesByDate = {};

  for (const [dateKey, releases] of Object.entries(rawReleasesByDate)) {
    const normalizedDateKey = normalizeStoredDateKey(dateKey);
    if (!normalizedDateKey || !Array.isArray(releases)) {
      continue;
    }

    const normalizedReleases = releases
      .map((release) => ({
        name: String(release.name || "").trim(),
        jiraVersionId: String(release.jiraVersionId || ""),
      }))
      .filter((release) => release.name);

    if (normalizedReleases.length) {
      releasesByDate[normalizedDateKey] = normalizedReleases;
    }
  }

  return {
    updatedAt: typeof rawProject.updatedAt === "string" ? rawProject.updatedAt : null,
    releasesByDate,
  };
}

function getReleaseMarkersForRange(projectReleases, rangeInMonths = defaultTrendMonths) {
  const rangeStart = getRangeStartDateKey(rangeInMonths);
  const rangeEnd = getDateKey();

  return Object.entries(projectReleases.releasesByDate)
    .filter(([date]) => date >= rangeStart && date <= rangeEnd)
    .map(([date, releases]) => ({
      date,
      label: releases.map((release) => release.name).join(", "),
      versions: releases,
    }))
    .sort((left, right) => left.date.localeCompare(right.date));
}

function isReleaseCacheStale(updatedAt) {
  const updatedAtMs = Date.parse(updatedAt || "");
  return !Number.isFinite(updatedAtMs) || Date.now() - updatedAtMs > releaseCacheMs;
}

async function readSnapshotStore() {
  try {
    const text = await readFile(snapshotFile, "utf8");
    const store = JSON.parse(text);
    return {
      version: 1,
      snapshots: store.snapshots && typeof store.snapshots === "object" ? store.snapshots : {},
    };
  } catch (error) {
    if (error.code === "ENOENT") {
      return { version: 1, snapshots: {} };
    }

    throw new Error(`Could not read local snapshot store: ${error.message}`);
  }
}

async function writeSnapshotStore(store) {
  await mkdir(snapshotDir, { recursive: true });
  await writeFile(snapshotFile, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

async function readCreatedResolvedStore() {
  try {
    const text = await readFile(createdResolvedFile, "utf8");
    const store = JSON.parse(text);
    return {
      version: 1,
      snapshots: store.snapshots && typeof store.snapshots === "object" ? store.snapshots : {},
    };
  } catch (error) {
    if (error.code === "ENOENT") {
      return { version: 1, snapshots: {} };
    }

    throw new Error(`Could not read local created/resolved store: ${error.message}`);
  }
}

async function writeCreatedResolvedStore(store) {
  await mkdir(snapshotDir, { recursive: true });
  await writeFile(createdResolvedFile, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

async function readLivePriorityStore() {
  try {
    const text = await readFile(livePriorityFile, "utf8");
    const store = JSON.parse(text);
    return {
      version: 1,
      snapshots: store.snapshots && typeof store.snapshots === "object" ? store.snapshots : {},
    };
  } catch (error) {
    if (error.code === "ENOENT") {
      return { version: 1, snapshots: {} };
    }

    throw new Error(`Could not read local live priority store: ${error.message}`);
  }
}

async function writeLivePriorityStore(store) {
  await mkdir(snapshotDir, { recursive: true });
  await writeFile(livePriorityFile, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

async function readAgeDistributionStore() {
  try {
    const text = await readFile(ageDistributionFile, "utf8");
    const store = JSON.parse(text);
    return {
      version: 1,
      snapshots: store.snapshots && typeof store.snapshots === "object" ? store.snapshots : {},
    };
  } catch (error) {
    if (error.code === "ENOENT") {
      return { version: 1, snapshots: {} };
    }

    throw new Error(`Could not read local age distribution store: ${error.message}`);
  }
}

async function writeAgeDistributionStore(store) {
  await mkdir(snapshotDir, { recursive: true });
  await writeFile(ageDistributionFile, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

async function readPriorityAgeStore() {
  try {
    const text = await readFile(priorityAgeFile, "utf8");
    const store = JSON.parse(text);
    return {
      version: 1,
      snapshots: store.snapshots && typeof store.snapshots === "object" ? store.snapshots : {},
    };
  } catch (error) {
    if (error.code === "ENOENT") {
      return { version: 1, snapshots: {} };
    }

    throw new Error(`Could not read local priority age store: ${error.message}`);
  }
}

async function writePriorityAgeStore(store) {
  await mkdir(snapshotDir, { recursive: true });
  await writeFile(priorityAgeFile, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

async function readResolutionSpeedStore() {
  try {
    const text = await readFile(resolutionSpeedFile, "utf8");
    const store = JSON.parse(text);
    return {
      version: 1,
      snapshots: store.snapshots && typeof store.snapshots === "object" ? store.snapshots : {},
    };
  } catch (error) {
    if (error.code === "ENOENT") {
      return { version: 1, snapshots: {} };
    }

    throw new Error(`Could not read local resolution speed store: ${error.message}`);
  }
}

async function writeResolutionSpeedStore(store) {
  await mkdir(snapshotDir, { recursive: true });
  await writeFile(resolutionSpeedFile, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

async function readComponentHotspotStore() {
  try {
    const text = await readFile(componentHotspotFile, "utf8");
    const store = JSON.parse(text);
    return {
      version: 1,
      snapshots: store.snapshots && typeof store.snapshots === "object" ? store.snapshots : {},
    };
  } catch (error) {
    if (error.code === "ENOENT") {
      return { version: 1, snapshots: {} };
    }

    throw new Error(`Could not read local component hotspot store: ${error.message}`);
  }
}

async function writeComponentHotspotStore(store) {
  await mkdir(snapshotDir, { recursive: true });
  await writeFile(componentHotspotFile, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

async function readFixQualityStore() {
  try {
    const text = await readFile(fixQualityFile, "utf8");
    const store = JSON.parse(text);
    return {
      version: 1,
      snapshots: store.snapshots && typeof store.snapshots === "object" ? store.snapshots : {},
    };
  } catch (error) {
    if (error.code === "ENOENT") {
      return { version: 1, snapshots: {} };
    }

    throw new Error(`Could not read local fix quality store: ${error.message}`);
  }
}

async function writeFixQualityStore(store) {
  await mkdir(snapshotDir, { recursive: true });
  await writeFile(fixQualityFile, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

async function readResolutionOutcomeStore() {
  try {
    const text = await readFile(resolutionOutcomeFile, "utf8");
    const store = JSON.parse(text);
    return {
      version: 1,
      snapshots: store.snapshots && typeof store.snapshots === "object" ? store.snapshots : {},
    };
  } catch (error) {
    if (error.code === "ENOENT") {
      return { version: 1, snapshots: {} };
    }

    throw new Error(`Could not read local resolution outcome store: ${error.message}`);
  }
}

async function writeResolutionOutcomeStore(store) {
  await mkdir(snapshotDir, { recursive: true });
  await writeFile(resolutionOutcomeFile, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

async function readPlayerFacingStore() {
  try {
    const text = await readFile(playerFacingFile, "utf8");
    const store = JSON.parse(text);
    return {
      version: 1,
      snapshots: store.snapshots && typeof store.snapshots === "object" ? store.snapshots : {},
    };
  } catch (error) {
    if (error.code === "ENOENT") {
      return { version: 1, snapshots: {} };
    }

    throw new Error(`Could not read local player-facing defect concentration store: ${error.message}`);
  }
}

async function writePlayerFacingStore(store) {
  await mkdir(snapshotDir, { recursive: true });
  await writeFile(playerFacingFile, `${JSON.stringify(store, null, 2)}\n`, "utf8");
}

async function readLeakageRiskStore() {
  try {
    const text = await readFile(leakageRiskFile, "utf8");
    return normalizeLeakageRiskStore(JSON.parse(text));
  } catch (error) {
    if (error.code === "ENOENT") {
      return normalizeLeakageRiskStore({});
    }

    throw new Error(`Could not read local leakage risk store: ${error.message}`);
  }
}

async function writeLeakageRiskStore(store) {
  await mkdir(snapshotDir, { recursive: true });
  // Write then atomically replace the snapshot. A health request can otherwise
  // read this large JSON file while another request is midway through writing
  // it, producing a transient JSON parse error.
  const temporaryFile = `${leakageRiskFile}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temporaryFile, `${JSON.stringify(normalizeLeakageRiskStore(store), null, 2)}\n`, "utf8");
  await rename(temporaryFile, leakageRiskFile);
}

function normalizeLeakageRiskStore(store) {
  const releases = store?.releases && typeof store.releases === "object" ? store.releases : {};
  return {
    version: 1,
    releases: Object.fromEntries(Object.entries(releases)
      .map(([releaseKey, releaseStore]) => [releaseKey, normalizeLeakageReleaseStore(releaseStore)])
      .filter(([, releaseStore]) => releaseStore)),
  };
}

function normalizeLeakageReleaseStore(releaseStore) {
  const releaseName = String(releaseStore?.releaseName || "").trim();
  const releaseDate = normalizeStoredDateKey(releaseStore?.releaseDate);
  if (!releaseName || !releaseDate) {
    return null;
  }

  const snapshots = Array.isArray(releaseStore?.snapshots)
    ? releaseStore.snapshots.map(normalizeLeakageSnapshot).filter(Boolean)
    : [];
  const projectKey = String(releaseStore?.projectKey || spaceProjectKey).trim().toUpperCase() || spaceProjectKey;
  const mode = normalizeMode(releaseStore?.mode || "LIVE");

  return {
    projectKey,
    mode,
    releaseName,
    jiraVersionId: String(releaseStore?.jiraVersionId || ""),
    releaseDate,
    lockdownDate: normalizeStoredDateKey(releaseStore?.lockdownDate),
    denominatorCount: Math.max(0, Math.round(Number(releaseStore?.denominatorCount) || 0)),
    snapshotVersion: String(releaseStore?.snapshotVersion || (
      projectKey === diceProjectKey
        ? diceLeakageRiskSnapshotVersion
        : isScrabbleProject(projectKey)
          ? scrabbleLeakageRiskSnapshotVersion
          : spaceLeakageRiskSnapshotVersion
    )),
    updatedAt: typeof releaseStore?.updatedAt === "string" ? releaseStore.updatedAt : null,
    snapshots: snapshots.sort((left, right) => left.date.localeCompare(right.date)),
  };
}

function normalizeLeakageSnapshot(snapshot) {
  const date = normalizeStoredDateKey(snapshot?.date);
  if (!date) {
    return null;
  }

  return {
    date,
    denominatorCount: Math.max(0, Math.round(Number(snapshot?.denominatorCount) || 0)),
    issues: Array.isArray(snapshot?.issues)
      ? snapshot.issues.map(normalizeLeakageIssueRecord).filter(Boolean)
      : [],
  };
}

function normalizeLeakageIssueRecord(issue) {
  const id = String(issue?.id || issue?.key || "").trim();
  const key = String(issue?.key || "").trim();
  const createdDate = normalizeStoredDateKey(issue?.createdDate);
  if (!id || !createdDate) {
    return null;
  }

  const storedPriority = String(issue?.priority || "").trim().toLowerCase();
  return {
    id,
    key,
    priority: ["p0", "blocker", "p1", "p2", "p3", "trivial"].includes(storedPriority)
      ? storedPriority
      : normalizePriorityKey(issue?.priority),
    createdDate,
    resolutionDate: normalizeStoredDateKey(issue?.resolutionDate),
  };
}

async function readSpaceLiveDevStore() {
  try {
    const text = await readFile(spaceLiveDevSnapshotFile, "utf8");
    const store = normalizeSpaceLiveDevStore(JSON.parse(text));
    ensureSpaceLiveDevStoreMetadata(store);
    return store;
  } catch (error) {
    if (error.code === "ENOENT") {
      const store = normalizeSpaceLiveDevStore({});
      ensureSpaceLiveDevStoreMetadata(store);
      return store;
    }

    throw new Error(`Could not read local SPACE live/dev snapshot store: ${error.message}`);
  }
}

async function writeSpaceLiveDevStore(store) {
  await mkdir(snapshotDir, { recursive: true });
  await writeFile(spaceLiveDevSnapshotFile, `${JSON.stringify(normalizeSpaceLiveDevStore(store), null, 2)}\n`, "utf8");
}

function normalizeSpaceLiveDevStore(store) {
  return {
    version: 1,
    projectKey: spaceProjectKey,
    queryDefinitions: Array.isArray(store?.queryDefinitions) ? store.queryDefinitions : [],
    countSnapshots: Array.isArray(store?.countSnapshots)
      ? store.countSnapshots.map(normalizeSpaceCountSnapshot).filter(Boolean)
      : [],
    dataQualitySnapshots: Array.isArray(store?.dataQualitySnapshots)
      ? store.dataQualitySnapshots.map(normalizeSpaceDataQualitySnapshot).filter(Boolean)
      : [],
    versionStateSnapshots: Array.isArray(store?.versionStateSnapshots)
      ? store.versionStateSnapshots.map(normalizeSpaceVersionStateSnapshot).filter(Boolean)
      : [],
    annotations: Array.isArray(store?.annotations) ? store.annotations : [],
  };
}

function ensureSpaceLiveDevStoreMetadata(store) {
  if (!store.queryDefinitions.some((definition) => definition.query_definition_version === spaceLiveDevQueryDefinitionVersion)) {
    store.queryDefinitions.push(getSpaceLiveDevQueryDefinition());
  }

  const existingAnnotationKeys = new Set(store.annotations.map((annotation) => (
    `${annotation.date}:${annotation.category}:${annotation.message}`
  )));
  for (const annotation of spaceKnownDataCaveats) {
    const key = `${annotation.date}:${annotation.category}:${annotation.message}`;
    if (!existingAnnotationKeys.has(key)) {
      store.annotations.push(annotation);
    }
  }
}

function getSpaceLiveDevQueryDefinition() {
  return {
    query_definition_version: spaceLiveDevQueryDefinitionVersion,
    project_key: spaceProjectKey,
    effective_date: "2026-08-04",
    live_jql: spaceLiveJql,
    dev_jql: spaceDevJql,
    total_in_scope_jql: spaceInScopeJql,
    blank_environment_jql: spaceBlankEnvironmentJql,
    blank_affected_version_jql: spaceBlankAffectedVersionJql,
  };
}

function normalizeSpaceCountSnapshot(snapshot) {
  const timestamp = typeof snapshot?.snapshot_timestamp_utc === "string" ? snapshot.snapshot_timestamp_utc : "";
  const snapshotDate = normalizeStoredDateKey(snapshot?.snapshot_date) || normalizeStoredDateKey(timestamp.slice(0, 10));
  if (!timestamp || !snapshotDate) {
    return null;
  }

  return {
    snapshot_timestamp_utc: timestamp,
    snapshot_date: snapshotDate,
    project_key: spaceProjectKey,
    live_count: normalizeNullableNumber(snapshot.live_count),
    dev_count: normalizeNullableNumber(snapshot.dev_count),
    total_in_scope_count: normalizeNullableNumber(snapshot.total_in_scope_count),
    reconciled: snapshot.reconciled === true,
    discrepancy: normalizeNullableNumber(snapshot.discrepancy),
    run_status: snapshot.run_status === "success" ? "success" : "failed",
    error_message: String(snapshot.error_message || ""),
    query_definition_version: String(snapshot.query_definition_version || ""),
  };
}

function normalizeSpaceDataQualitySnapshot(snapshot) {
  const timestamp = typeof snapshot?.snapshot_timestamp_utc === "string" ? snapshot.snapshot_timestamp_utc : "";
  const snapshotDate = normalizeStoredDateKey(snapshot?.snapshot_date) || normalizeStoredDateKey(timestamp.slice(0, 10));
  if (!timestamp || !snapshotDate) {
    return null;
  }

  return {
    snapshot_timestamp_utc: timestamp,
    snapshot_date: snapshotDate,
    project_key: spaceProjectKey,
    blank_environment_count: normalizeNullableNumber(snapshot.blank_environment_count),
    blank_affected_version_count: normalizeNullableNumber(snapshot.blank_affected_version_count),
    run_status: snapshot.run_status === "success" ? "success" : "failed",
    error_message: String(snapshot.error_message || ""),
    query_definition_version: String(snapshot.query_definition_version || ""),
  };
}

function normalizeSpaceVersionStateSnapshot(snapshot) {
  const timestamp = typeof snapshot?.snapshot_timestamp_utc === "string" ? snapshot.snapshot_timestamp_utc : "";
  const snapshotDate = normalizeStoredDateKey(snapshot?.snapshot_date) || normalizeStoredDateKey(timestamp.slice(0, 10));
  const versionId = String(snapshot?.version_id || "");
  if (!timestamp || !snapshotDate || !versionId) {
    return null;
  }

  return {
    snapshot_timestamp_utc: timestamp,
    snapshot_date: snapshotDate,
    project_key: spaceProjectKey,
    version_id: versionId,
    version_name: String(snapshot.version_name || ""),
    released: snapshot.released === true,
    archived: snapshot.archived === true,
    release_date: normalizeStoredDateKey(snapshot.release_date) || null,
    description: String(snapshot.description || ""),
    query_definition_version: String(snapshot.query_definition_version || ""),
  };
}

function getProjectCreatedResolvedSnapshots(store, projectKey) {
  const normalizedProjectKey = normalizeProjectKey(projectKey);
  if (!store.snapshots[normalizedProjectKey]) {
    store.snapshots[normalizedProjectKey] = [];
  }

  return store.snapshots[normalizedProjectKey]
    .map((snapshot) => ({
      date: String(snapshot.date || ""),
      created: Math.round(Number(snapshot.created)),
      resolved: Math.round(Number(snapshot.resolved)),
    }))
    .filter((snapshot) => (
      /^\d{4}-\d{2}-\d{2}$/.test(snapshot.date)
      && Number.isFinite(snapshot.created)
      && Number.isFinite(snapshot.resolved)
      && snapshot.created >= 0
      && snapshot.resolved >= 0
    ))
    .sort((left, right) => left.date.localeCompare(right.date));
}

function getProjectLivePrioritySnapshots(store, projectKey) {
  const normalizedProjectKey = normalizeProjectKey(projectKey);
  const buckets = getPriorityBucketsForProject(normalizedProjectKey);
  if (!store.snapshots[normalizedProjectKey]) {
    store.snapshots[normalizedProjectKey] = [];
  }

  return store.snapshots[normalizedProjectKey]
    .map((snapshot) => {
      const critical = Number(snapshot.critical);
      const nonCritical = Number(snapshot.nonCritical);
      const unknownCriticality = Number(snapshot.unknownCriticality);
      return {
        date: String(snapshot.date || ""),
        ...Object.fromEntries(buckets.map((bucket) => [
          bucket.key,
          Math.round(Number(snapshot[bucket.key])),
        ])),
        ...(Number.isFinite(critical) && Number.isFinite(nonCritical) && Number.isFinite(unknownCriticality)
          ? {
            critical: Math.round(critical),
            nonCritical: Math.round(nonCritical),
            unknownCriticality: Math.round(unknownCriticality),
          }
          : {}),
      };
    })
    .filter((snapshot) => (
      /^\d{4}-\d{2}-\d{2}$/.test(snapshot.date)
      && buckets.every((bucket) => (
        Number.isFinite(snapshot[bucket.key])
        && snapshot[bucket.key] >= 0
      ))
    ))
    .sort((left, right) => left.date.localeCompare(right.date));
}

function getProjectComponentHotspotSnapshots(store, projectKey) {
  const normalizedProjectKey = normalizeProjectKey(projectKey);
  if (!store.snapshots[normalizedProjectKey]) {
    store.snapshots[normalizedProjectKey] = [];
  }

  return store.snapshots[normalizedProjectKey]
    .map((snapshot) => normalizeComponentHotspotSnapshot(snapshot, normalizedProjectKey))
    .filter((snapshot) => snapshot && /^\d{4}-\d{2}-\d{2}$/.test(snapshot.date))
    .sort((left, right) => left.date.localeCompare(right.date));
}

function getProjectFixQualitySnapshots(store, projectKey) {
  const normalizedProjectKey = normalizeProjectKey(projectKey);
  if (!store.snapshots[normalizedProjectKey]) {
    store.snapshots[normalizedProjectKey] = [];
  }

  return store.snapshots[normalizedProjectKey]
    .map(normalizeFixQualitySnapshot)
    .filter(Boolean)
    .sort((left, right) => left.date.localeCompare(right.date));
}

function getProjectResolutionOutcomeSnapshots(store, projectKey) {
  const normalizedProjectKey = normalizeProjectKey(projectKey);
  if (!store.snapshots[normalizedProjectKey]) {
    store.snapshots[normalizedProjectKey] = [];
  }

  return store.snapshots[normalizedProjectKey]
    .map(normalizeResolutionOutcomeSnapshot)
    .filter(Boolean)
    .sort((left, right) => left.date.localeCompare(right.date));
}

function getProjectPlayerFacingSnapshots(store, projectKey) {
  const normalizedProjectKey = normalizeProjectKey(projectKey);
  if (!store.snapshots[normalizedProjectKey]) {
    store.snapshots[normalizedProjectKey] = [];
  }

  return store.snapshots[normalizedProjectKey]
    .map(normalizePlayerFacingSnapshot)
    .filter(Boolean)
    .sort((left, right) => left.date.localeCompare(right.date));
}

async function getPlayerFacingSnapshots(projectKey, rangeInMonths = defaultTrendMonths) {
  const snapshotKey = getPlayerFacingSnapshotKey(projectKey);
  const store = await readPlayerFacingStore();
  const snapshots = getProjectPlayerFacingSnapshots(store, snapshotKey);
  const rangeStart = parseDateKey(getRangeStartDateKey(rangeInMonths));
  const rangeEnd = new Date(parseDateKey(getDateKey()).getTime() + dayMs - 1);

  return snapshots.filter((snapshot) => {
    const snapshotDate = parseDateKey(snapshot.date);
    return snapshotDate >= rangeStart && snapshotDate <= rangeEnd;
  });
}

async function getPlayerFacingSnapshotRecord(projectKey, dateKey) {
  const normalizedDateKey = normalizeDateKey(dateKey);
  const snapshotKey = getPlayerFacingSnapshotKey(projectKey);
  const store = await readPlayerFacingStore();
  return getProjectPlayerFacingSnapshots(store, snapshotKey)
    .find((snapshot) => snapshot.date === normalizedDateKey) || null;
}

function getPlayerFacingCoverageItem(store, snapshotKey, expectedDates, meta) {
  const snapshots = getProjectPlayerFacingSnapshots(store, snapshotKey);
  const snapshotsByDate = new Map(snapshots.map((snapshot) => [snapshot.date, snapshot]));
  const missingDates = expectedDates.filter((date) => {
    const snapshot = snapshotsByDate.get(date);
    return !(snapshot && Array.isArray(snapshot.issues) && Array.isArray(snapshot.playerFacingIssueIds));
  });

  return formatCoverageItem(meta, expectedDates, missingDates);
}

function getLeakageRiskReleaseStore(store, selectedRelease) {
  const releaseKey = getLeakageRiskReleaseKey(selectedRelease);
  return normalizeLeakageReleaseStore(store.releases[releaseKey]) || {
    projectKey: selectedRelease.projectKey || spaceProjectKey,
    mode: selectedRelease.mode || "LIVE",
    releaseName: selectedRelease.name,
    jiraVersionId: selectedRelease.jiraVersionId || "",
    releaseDate: selectedRelease.releaseDate,
    lockdownDate: selectedRelease.lockdownDate || null,
    denominatorCount: 0,
    snapshotVersion: selectedRelease.snapshotVersion || spaceLeakageRiskSnapshotVersion,
    updatedAt: null,
    snapshots: [],
  };
}

function getLeakageRiskReleaseSnapshots(store, selectedRelease) {
  return getLeakageRiskReleaseStore(store, selectedRelease).snapshots;
}

async function getLeakageRiskSnapshots(selectedRelease, rangeInMonths = defaultTrendMonths) {
  const store = await readLeakageRiskStore();
  const snapshots = getLeakageRiskReleaseSnapshots(store, selectedRelease);
  const range = getLeakageRiskDateRange(selectedRelease, rangeInMonths);

  return snapshots.filter((snapshot) => snapshot.date >= range.startDate && snapshot.date <= range.endDate);
}

async function getLeakageRiskSnapshotRecord(selectedRelease, dateKey) {
  const normalizedDateKey = normalizeDateKey(dateKey);
  const store = await readLeakageRiskStore();
  return getLeakageRiskReleaseSnapshots(store, selectedRelease)
    .find((snapshot) => snapshot.date === normalizedDateKey) || null;
}

function getLeakageRiskCoverageItem(store, selectedRelease, expectedDates, meta) {
  const snapshots = selectedRelease ? getLeakageRiskReleaseSnapshots(store, selectedRelease) : [];
  const snapshotsByDate = new Map(snapshots.map((snapshot) => [snapshot.date, snapshot]));
  const missingDates = expectedDates.filter((date) => {
    const snapshot = snapshotsByDate.get(date);
    return !(
      snapshot
      && Number.isFinite(Number(snapshot.denominatorCount))
      && Array.isArray(snapshot.issues)
    );
  });

  return formatCoverageItem(meta, expectedDates, missingDates);
}

function getProjectAgeDistributionSnapshots(store, projectKey) {
  const normalizedProjectKey = normalizeProjectKey(projectKey);
  if (!store.snapshots[normalizedProjectKey]) {
    store.snapshots[normalizedProjectKey] = [];
  }

  return store.snapshots[normalizedProjectKey]
    .map((snapshot) => ({
      date: String(snapshot.date || ""),
      ...Object.fromEntries(ageBuckets.map((bucket) => [
        bucket.key,
        Math.round(Number(snapshot[bucket.key])),
      ])),
    }))
    .filter((snapshot) => (
      /^\d{4}-\d{2}-\d{2}$/.test(snapshot.date)
      && ageBuckets.every((bucket) => (
        Number.isFinite(snapshot[bucket.key])
        && snapshot[bucket.key] >= 0
      ))
    ))
    .sort((left, right) => left.date.localeCompare(right.date));
}

function getProjectPriorityAgeSnapshots(store, projectKey) {
  const normalizedProjectKey = normalizeProjectKey(projectKey);
  if (!store.snapshots[normalizedProjectKey]) {
    store.snapshots[normalizedProjectKey] = [];
  }

  return store.snapshots[normalizedProjectKey]
    .map((snapshot) => normalizePriorityAgeSnapshot(snapshot, normalizedProjectKey))
    .filter((snapshot) => snapshot && /^\d{4}-\d{2}-\d{2}$/.test(snapshot.date))
    .sort((left, right) => left.date.localeCompare(right.date));
}

function getProjectResolutionSpeedSnapshots(store, projectKey) {
  const normalizedProjectKey = normalizeProjectKey(projectKey);
  if (!store.snapshots[normalizedProjectKey]) {
    store.snapshots[normalizedProjectKey] = [];
  }

  const fields = getResolutionSpeedFields(normalizedProjectKey);
  return store.snapshots[normalizedProjectKey]
    .map((snapshot) => ({
      date: String(snapshot.date || ""),
      ...Object.fromEntries(fields.map((field) => [
        field,
        normalizeNullableNumber(snapshot[field]),
      ])),
    }))
    .filter((snapshot) => (
      /^\d{4}-\d{2}-\d{2}$/.test(snapshot.date)
      && fields.every((field) => snapshot[field] === null || (Number.isFinite(snapshot[field]) && snapshot[field] >= 0))
    ))
    .sort((left, right) => left.date.localeCompare(right.date));
}

function getProjectSnapshots(store, projectKey) {
  const normalizedProjectKey = normalizeProjectKey(projectKey);
  if (!store.snapshots[normalizedProjectKey]) {
    store.snapshots[normalizedProjectKey] = [];
  }

  return sortSnapshots(store.snapshots[normalizedProjectKey].map((snapshot) => ({
    date: String(snapshot.date || ""),
    count: Number(snapshot.count),
  })).filter((snapshot) => (
    /^\d{4}-\d{2}-\d{2}$/.test(snapshot.date)
    && Number.isFinite(snapshot.count)
    && snapshot.count >= 0
  )));
}

function sortSnapshots(snapshots) {
  return snapshots
    .map((snapshot) => ({
      date: snapshot.date,
      count: Math.round(Number(snapshot.count)),
    }))
    .sort((left, right) => left.date.localeCompare(right.date));
}

async function mapWithConcurrency(items, limit, mapper) {
  const results = [];
  let nextIndex = 0;
  const workerCount = Math.min(Math.max(1, limit), items.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await mapper(items[index], index);
    }
  });

  await Promise.all(workers);
  return results;
}

function formatThresholds(thresholds) {
  const output = {};

  for (const rating of ["green", "yellow", "orange", "red"]) {
    const { min, max } = thresholds[rating];
    if (min === null && max === null) {
      output[rating] = "Not configured";
    } else if (max === null) {
      output[rating] = `${min}+`;
    } else if (min === null) {
      output[rating] = `Up to ${max}`;
    } else {
      output[rating] = `${min}-${max}`;
    }
  }

  return output;
}

function findGame(gameId) {
  const game = data.games.find((item) => item.id === String(gameId || ""));
  if (!game) {
    throw new Error("Unknown game selection.");
  }

  return game;
}

function normalizeMode(mode) {
  return String(mode || "DEV").toUpperCase() === "LIVE" ? "LIVE" : "DEV";
}

function normalizeDashboardView(view) {
  return String(view || "trend").toLowerCase() === "snapshot" ? "snapshot" : "trend";
}

function normalizeDashboardKpiId(kpiId) {
  const normalizedKpiId = String(kpiId || "total_open_bugs");
  return ["overall_aging", "critical_aging", "bug_risk", "hotspot_concentration", "resolution_speed", "fix_quality", "leakage_risk", "resolution_outcome", "player_facing_defect_concentration"].includes(normalizedKpiId)
    ? normalizedKpiId
    : "total_open_bugs";
}

function normalizeRangeInMonths(value) {
  const months = Number(value || defaultTrendMonths);
  return [1, 3, 6, 12, 36].includes(months) ? months : defaultTrendMonths;
}

function normalizeDateKey(value) {
  const dateKey = String(value || getDateKey());
  return /^\d{4}-\d{2}-\d{2}$/.test(dateKey) ? dateKey : getDateKey();
}

function normalizeOptionalText(value) {
  const text = String(value || "").trim();
  return text || "";
}

function normalizeStoredDateKey(value) {
  const dateKey = String(value || "");
  return /^\d{4}-\d{2}-\d{2}$/.test(dateKey) ? dateKey : null;
}

function normalizeProjectKey(projectKey) {
  const normalized = String(projectKey || "").trim().toUpperCase();
  if (!normalized) {
    throw new Error("Missing Jira project key for snapshot data.");
  }

  return normalized;
}

function isSpaceProject(projectKey) {
  return normalizeProjectKey(projectKey) === spaceProjectKey;
}

function isStumbleGuysGame(game) {
  return String(game?.id) === "2";
}

function getReaderGameId(game) {
  if (isStumbleGuysGame(game)) return "stumble-guys";
  if (normalizeProjectKey(game?.jiraProjectKey) === diceProjectKey) return "dice-with-buddies";
  if (normalizeProjectKey(game?.jiraProjectKey) === wofProjectKey) return "wheel-of-fortune";
  // Scrabble GO and Scrabble 2.0 share Jira project SCR. Project Q assigns
  // Scrabble 2.0 the internal SCR2 scope key so source selection can remain
  // independent while Reader receives the correct game identifier.
  if (normalizeProjectKey(game?.jiraProjectKey) === scrabble2ScopeKey) return "scrabble-2";
  if (normalizeProjectKey(game?.jiraProjectKey) === scrabbleProjectKey) return "scrabble-go";
  return null;
}

function getIssueSourceForGame(game) {
  if (isStumbleGuysGame(game)) return getStumbleGuysIssueSource();
  if (normalizeProjectKey(game?.jiraProjectKey) === diceProjectKey) {
    const configured = String(process.env.DICE_WITH_BUDDIES_ISSUE_SOURCE || "legacy").trim().toLowerCase();
    if (configured === "legacy" || configured === "reader") return configured;
    throw new Error("DICE_WITH_BUDDIES_ISSUE_SOURCE must be either legacy or reader.");
  }
  if (normalizeProjectKey(game?.jiraProjectKey) === wofProjectKey) {
    return getWheelOfFortuneIssueSource();
  }
  if (normalizeProjectKey(game?.jiraProjectKey) === scrabble2ScopeKey) {
    return getScrabble2IssueSource();
  }
  if (normalizeProjectKey(game?.jiraProjectKey) === scrabbleProjectKey) {
    return getScrabbleGoIssueSource();
  }
  return "legacy";
}

function isReaderActive(game) {
  return Boolean(getReaderGameId(game)) && getIssueSourceForGame(game) === "reader";
}

function getReaderDashboardRoute(game, dashboard, mode) {
  return resolveReaderDashboardRoute({
    readerGame: getReaderGameId(game),
    readerEnabled: isReaderActive(game),
    dashboard,
    mode,
  });
}

function isScrabbleReaderProvider(route) {
  // Scrabble and Wheel of Fortune consume the same generic Reader factual
  // gateway. Their dashboard bucket labels are supplied by the configuration
  // above; this predicate carries no Jira knowledge.
  return route?.provider === "scrabble-go"
    || route?.provider === "scrabble-2"
    || route?.provider === "wheel-of-fortune";
}

function getReaderUnavailableDashboardReason(game, kpiId, mode) {
  return getReaderUnsupportedDashboardReason({
    readerGame: getReaderGameId(game),
    readerEnabled: isReaderActive(game),
    dashboard: getReaderDashboardIdForKpi(kpiId),
    mode,
  });
}

function getReaderDashboardIdForKpi(kpiId) {
  return ({
    total_open_bugs: "open-defect-load",
    bug_risk: "priority",
    critical_aging: "priority-aging",
    overall_aging: "aging",
    resolution_speed: "resolution-speed",
    fix_quality: "fix-quality",
    hotspot_concentration: "hotspot-concentration",
    leakage_risk: "leakage-risk",
    resolution_outcome: "resolution-outcome",
    player_facing_defect_concentration: "player-facing",
  })[kpiId] || null;
}

function buildReaderUnavailableDashboardResult({ game, mode, kpiId, view, rangeInMonths, snapshotDate, message }) {
  const displayName = ({
    total_open_bugs: "Open Defect Load",
    bug_risk: "Bug Risk",
    critical_aging: "Critical Aging",
    overall_aging: "Overall Aging",
    resolution_speed: "Resolution Speed",
    fix_quality: "Fix Quality",
    hotspot_concentration: "Hotspot Concentration",
    leakage_risk: "Leakage Risk",
    resolution_outcome: "Resolution Outcome Health",
    player_facing_defect_concentration: "Player-Facing Defect Concentration",
  })[kpiId] || "Dashboard";
  return {
    gameId: game.id,
    gameName: game.displayName,
    mode: normalizeMode(mode),
    kpiId,
    dashboardTitle: displayName,
    kpiName: displayName,
    chartTitle: displayName,
    view,
    rangeInMonths,
    rangeStartDate: getRangeStartDateKey(rangeInMonths),
    rangeEndDate: getDateKey(),
    snapshotDate,
    source: "JIRA / Project Reader",
    cacheStatus: "fresh",
    unavailable: true,
    message,
  };
}

function isStumbleGuysReaderActive(game) {
  return isStumbleGuysGame(game) && isReaderActive(game);
}

function assertStumbleGuysReaderReady(game) {
  return assertReaderReady(game);
}

function assertReaderReady(game) {
  if (!isReaderActive(game)) return;

  const readerGame = getReaderGameId(game);
  const status = getReaderSourceStatus(readerGame);
  if (status?.configured) return;

  const missing = Array.isArray(status?.missingConfiguration)
    ? status.missingConfiguration.filter(Boolean)
    : [];
  const requirement = missing.length
    ? ` Missing configuration: ${missing.join(", ")}.`
    : " Reader has no configured source profile for this game.";
  const error = new Error(
    `Project Reader is not ready for ${game.displayName}.${requirement} `
      + "Configure that game's dedicated Reader source and restart Project Q."
  );
  error.code = "PROJECT_READER_SOURCE_NOT_CONFIGURED";
  throw error;
}

function shouldUseLiveDataForGame(game) {
  return isReaderActive(game) || shouldUseLiveJira();
}

// Reader owns source access and reads the shared deployment credentials
// directly. The aliases below only preserve older Project Q local files while
// the application moves from JIRA_TOKEN to the explicit JIRA_API_TOKEN name.
// No per-game credential bridge is kept in Project Q.
function configureReaderSharedSourceEnvironment() {
  const jiraToken = String(process.env.JIRA_API_TOKEN || process.env.JIRA_TOKEN || "").trim();
  if (!process.env.JIRA_API_TOKEN && jiraToken) process.env.JIRA_API_TOKEN = jiraToken;
  if (!process.env.JIRA_TOKEN && jiraToken) process.env.JIRA_TOKEN = jiraToken;
  // Jira API tokens use Basic authentication with the account email. Preserve
  // an explicit auth mode, but make the new shared API-token setup safe by
  // default instead of treating it as a legacy bearer/session token.
  if (!process.env.JIRA_AUTH_MODE && process.env.JIRA_EMAIL && jiraToken) {
    process.env.JIRA_AUTH_MODE = "basic";
  }

}

function isStumbleGuysReaderSourceActive() {
  return getStumbleGuysIssueSource() === "reader";
}

function getStumbleGuysIssueSource() {
  const configured = String(process.env.STUMBLE_GUYS_ISSUE_SOURCE || "reader").trim().toLowerCase();
  if (configured === "legacy" || configured === "reader") return configured;
  throw new Error("STUMBLE_GUYS_ISSUE_SOURCE must be either legacy or reader.");
}

// Scrabble GO is registered with Reader at the source-selection boundary.
// Its dashboard routes are intentionally introduced only with the relevant
// factual-adapter migration, so enabling this variable cannot silently create
// a partial Reader dashboard implementation.
function getScrabbleGoIssueSource() {
  const configured = String(process.env.SCRABBLE_GO_ISSUE_SOURCE || "legacy").trim().toLowerCase();
  if (configured === "legacy" || configured === "reader") return configured;
  throw new Error("SCRABBLE_GO_ISSUE_SOURCE must be either legacy or reader.");
}

// Scrabble 2.0 uses the same shared Reader-mode gateway and factual adapters
// as Scrabble GO. Its default remains legacy so rollback remains explicit.
function getScrabble2IssueSource() {
  const configured = String(process.env.SCRABBLE_2_ISSUE_SOURCE || "legacy").trim().toLowerCase();
  if (configured === "legacy" || configured === "reader") return configured;
  throw new Error("SCRABBLE_2_ISSUE_SOURCE must be either legacy or reader.");
}

// Wheel of Fortune is now registered with the shared Reader gateway.  Its
// default remains legacy until the following migration step wires existing
// health cards and dashboards to Reader facts.
function getWheelOfFortuneIssueSource() {
  const configured = String(process.env.WHEEL_OF_FORTUNE_ISSUE_SOURCE || "legacy").trim().toLowerCase();
  if (configured === "legacy" || configured === "reader") return configured;
  throw new Error("WHEEL_OF_FORTUNE_ISSUE_SOURCE must be either legacy or reader.");
}

function isDiceProject(projectKey) {
  return normalizeProjectKey(projectKey) === diceProjectKey;
}

function isScrabbleProject(projectKey) {
  const normalized = normalizeProjectKey(projectKey);
  return normalized === scrabbleProjectKey || normalized === scrabble2ScopeKey;
}

function isWofProject(projectKey) {
  return normalizeProjectKey(projectKey) === wofProjectKey;
}

function isScrabble2Project(projectKey) {
  return normalizeProjectKey(projectKey) === scrabble2ScopeKey;
}

function isDiceSnapshotKey(projectKey) {
  const normalized = String(projectKey || "").trim().toUpperCase();
  return normalized === diceProjectKey || normalized.startsWith(`${diceProjectKey}:`);
}

function isScrabbleSnapshotKey(projectKey) {
  const normalized = String(projectKey || "").trim().toUpperCase();
  return normalized === scrabbleProjectKey
    || normalized.startsWith(`${scrabbleProjectKey}:`)
    || normalized === scrabble2ScopeKey
    || normalized.startsWith(`${scrabble2ScopeKey}:`);
}

function isWofSnapshotKey(projectKey) {
  const normalized = String(projectKey || "").trim().toUpperCase();
  return normalized === wofProjectKey || normalized.startsWith(`${wofProjectKey}:`);
}

function getPriorityBucketsForProject(projectKey) {
  if (isDiceSnapshotKey(projectKey)) {
    return dicePriorityBuckets;
  }
  if (isWofSnapshotKey(projectKey)) {
    return wofPriorityBuckets;
  }
  return isScrabbleSnapshotKey(projectKey) ? scrabblePriorityBuckets : priorityBuckets;
}

function getPriorityAgePrioritiesForProject(projectKey) {
  if (isDiceSnapshotKey(projectKey)) {
    return dicePriorityAgePriorities;
  }
  if (isWofSnapshotKey(projectKey)) {
    return wofPriorityAgePriorities;
  }
  return isScrabbleSnapshotKey(projectKey) ? scrabblePriorityAgePriorities : priorityAgePriorities;
}

function getCyclePriorityBucketsForProject(projectKey) {
  if (isDiceSnapshotKey(projectKey)) {
    return diceCyclePriorityBuckets;
  }
  if (isWofSnapshotKey(projectKey)) {
    return wofCyclePriorityBuckets;
  }
  return isScrabbleSnapshotKey(projectKey) ? scrabbleCyclePriorityBuckets : cyclePriorityBuckets;
}

function getCacheDurationMs() {
  const minutes = Number(process.env.PROJECT_Q_CACHE_MINUTES || 60);
  return Math.max(1, minutes) * 60 * 1000;
}

async function refreshOptionalReleaseContexts(reason) {
  // This is also called before `data` is initialized at startup, so source
  // selection must depend only on configuration here.
  const readerOwnsScrabbleGo = getScrabbleGoIssueSource() === "reader";
  const readerOwnsScrabble2 = getScrabble2IssueSource() === "reader";
  const readerOwnsWheelOfFortune = getWheelOfFortuneIssueSource() === "reader";
  const refreshes = [
    // These legacy Jira enrichments are useful only for the rollback path.
    // Reader-mode releases and overlays come exclusively from Reader.
    !readerOwnsScrabbleGo && ["Scrabble Go release context", () => refreshScrabbleClassificationRelease(scrabbleProjectKey, false)],
    !readerOwnsScrabble2 && ["Scrabble 2 release context", () => refreshScrabbleClassificationRelease(scrabble2ScopeKey, false)],
    !readerOwnsWheelOfFortune && ["Wheel of Fortune release context", () => refreshWofReleaseContext(false)],
  ].filter(Boolean);
  await Promise.all(refreshes.map(async ([label, refresh]) => {
    try {
      await refresh();
    } catch (error) {
      // These contexts improve dashboard enrichment but are not required to
      // serve Project Q or Stumble Guys. Preserve any cached context instead.
      console.warn(`[Project Q] ${label} refresh skipped during ${reason}: ${error.message}`);
    }
  }));
}

function startDailySnapshotJob() {
  runDailySnapshotJob("startup").catch((error) => {
    console.error(`Project Q snapshot job could not complete: ${error.message}`);
  });
  scheduleNextSnapshotRun();
}

function scheduleNextSnapshotRun() {
  const timer = setTimeout(async () => {
    try {
      await runDailySnapshotJob("scheduled");
    } catch (error) {
      console.error(`Project Q snapshot job could not complete: ${error.message}`);
    } finally {
      scheduleNextSnapshotRun();
    }
  }, getMsUntilNextSnapshotRun());

  timer.unref?.();
}

async function runDailySnapshotJob() {
  if (!shouldUseLiveJira()) {
    return;
  }

  await refreshOptionalReleaseContexts("daily snapshot");

  for (const game of data.games) {
    try {
      // Reader-mode games request current factual data on demand. Running the
      // old Project Q snapshot jobs here would duplicate Jira interpretation
      // and can overwrite the user-visible startup log with legacy failures.
      if (isReaderActive(game)) continue;
      await ensureTodaySnapshot(game);
      await ensureFixQualityHistory(game, "DEV", defaultTrendMonths);
      if (isSpaceProject(game.jiraProjectKey)) {
        await ensureResolutionOutcomeDate(game, getDateKey());
        await ensurePlayerFacingDate(game, getDateKey());
        if (isStumbleGuysReaderActive(game)) {
          const releaseOptions = await getStumbleGuysReaderLeakageReleaseOptions();
          const selectedRelease = selectLeakageRelease(releaseOptions, "", "LIVE");
          if (selectedRelease) {
            await ensureLeakageRiskDate(selectedRelease, getDateKey());
          }
        }
      } else if (isDiceProject(game.jiraProjectKey)) {
        await ensureResolutionOutcomeDate(game, getDateKey());
        await ensureComponentHotspotHistory(game, defaultTrendMonths);
        for (const mode of ["DEV", "LIVE"]) {
          const releaseOptions = await getDiceLeakageReleaseOptions(mode, false);
          const selectedRelease = selectLeakageRelease(releaseOptions, "", mode, {
            requireActive: mode === "DEV",
          });
          if (selectedRelease) {
            await ensureLeakageRiskDate(selectedRelease, getDateKey());
          }
        }
      } else if (isScrabbleProject(game.jiraProjectKey)) {
        await ensureResolutionOutcomeDate(game, getDateKey());
        for (const mode of ["DEV", "LIVE"]) {
          const releaseOptions = await getScrabbleLeakageReleaseOptions(game.jiraProjectKey, mode, false);
          const selectedRelease = selectLeakageRelease(releaseOptions, "", mode);
          if (selectedRelease) {
            await ensureLeakageRiskDate(selectedRelease, getDateKey());
          }
        }
      } else if (isWofProject(game.jiraProjectKey)) {
        await ensureResolutionOutcomeDate(game, getDateKey());
        const releaseOptions = await getWofLeakageReleaseOptions(false);
        const selectedRelease = selectLeakageRelease(releaseOptions, "", "LIVE");
        if (selectedRelease) {
          await ensureLeakageRiskDate(selectedRelease, getDateKey());
        }
      }
    } catch (error) {
      console.error(`Project Q could not save today's ${game.displayName} snapshot: ${error.message}`);
    }
  }
}

function getMsUntilNextSnapshotRun(now = new Date()) {
  const hour = clampInteger(process.env.PROJECT_Q_SNAPSHOT_HOUR, 6, 0, 23);
  const minute = clampInteger(process.env.PROJECT_Q_SNAPSHOT_MINUTE, 0, 0, 59);
  const next = new Date(now);
  next.setHours(hour, minute, 0, 0);

  if (next <= now) {
    next.setDate(next.getDate() + 1);
  }

  return next.getTime() - now.getTime();
}

function clampInteger(value, fallback, min, max) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) {
    return fallback;
  }

  return Math.min(max, Math.max(min, parsed));
}

function getRangeStartDateKey(rangeInMonths) {
  return getDateKey(addMonths(new Date(), -rangeInMonths));
}

function getDateKeysInRange(rangeInMonths) {
  const start = parseDateKey(getRangeStartDateKey(rangeInMonths));
  const end = parseDateKey(getDateKey());
  const dates = [];

  for (let cursor = new Date(start); cursor <= end; cursor = new Date(cursor.getTime() + dayMs)) {
    dates.push(getDateKey(cursor));
  }

  return dates;
}

function getDateKeysBetween(startDateKey, endDateKey) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(startDateKey)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(endDateKey))) {
    return [];
  }

  const dates = [];
  const end = parseDateKey(endDateKey);

  for (let cursor = parseDateKey(startDateKey); cursor <= end; cursor = new Date(cursor.getTime() + dayMs)) {
    dates.push(getDateKey(cursor));
  }

  return dates;
}

function addMonths(date, months) {
  const output = new Date(date);
  output.setMonth(output.getMonth() + months);
  return output;
}

function getDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateKey(dateKey) {
  const [year, month, day] = String(dateKey).split("-").map(Number);
  return new Date(year, month - 1, day);
}

function getDataSourceLabel() {
  const dataSource = (process.env.PROJECT_Q_DATA_SOURCE || "auto").toLowerCase();
  if (dataSource === "mock" || dataSource === "demo") {
    return "Demo";
  }

  return process.env.JIRA_BASE_URL && process.env.JIRA_TOKEN ? "JIRA" : "Demo";
}

async function loadProjectData() {
  const [gamesCsv, thresholdsCsv, examplesCsv] = await Promise.all([
    readFile(path.join(dataDir, "game_projects.csv"), "utf8"),
    readFile(path.join(dataDir, "kpi_thresholds.csv"), "utf8"),
    readFile(path.join(dataDir, "ai_examples.csv"), "utf8"),
  ]);

  const games = parseCsv(gamesCsv).map((row) => ({
    internalName: row["Internal Name"],
    id: row.ID,
    jiraProjectKey: row.ID === "3" && normalizeProjectKey(row["Project Key"]) === scrabbleProjectKey
      ? scrabble2ScopeKey
      : row["Project Key"],
    jiraSourceProjectKey: row["Project Key"],
    displayName: row["Display Name"],
    iconPath: `/assets/icons/${row.ID}.png`,
  }));

  const thresholds = Object.fromEntries(parseCsv(thresholdsCsv).map((row) => [
    row.kpi_id,
    {
      green: { min: parseNumber(row.green_min), max: parseNumber(row.green_max) },
      yellow: { min: parseNumber(row.yellow_min), max: parseNumber(row.yellow_max) },
      orange: { min: parseNumber(row.orange_min), max: parseNumber(row.orange_max) },
      red: { min: parseNumber(row.red_min), max: parseNumber(row.red_max) },
    },
  ]));

  const kpis = parseCsv(thresholdsCsv).map((row) => ({
    id: row.kpi_id,
    displayName: row.kpi_name,
    description: "Total number of currently open bug tickets.",
    dataSource: "JIRA",
  }));

  const aiExamples = Object.fromEntries(parseCsv(examplesCsv).map((row) => [
    `${row.kpi_id}:${row.rating.toLowerCase()}`,
    row.example_one_liner,
  ]));

  return { games, thresholds, kpis, aiExamples };
}

function parseNumber(value) {
  const trimmed = String(value ?? "").trim();
  return trimmed === "" ? null : Number(trimmed);
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  const cleanText = text.replace(/^\uFEFF/, "");

  for (let index = 0; index < cleanText.length; index += 1) {
    const char = cleanText[index];
    const next = cleanText[index + 1];

    if (char === '"' && inQuotes && next === '"') {
      field += '"';
      index += 1;
    } else if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === "," && !inQuotes) {
      row.push(field.trim());
      field = "";
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && next === "\n") {
        index += 1;
      }
      row.push(field.trim());
      if (row.some((value) => value !== "")) {
        rows.push(row);
      }
      row = [];
      field = "";
    } else {
      field += char;
    }
  }

  if (field || row.length) {
    row.push(field.trim());
    rows.push(row);
  }

  const headers = rows.shift() || [];
  return rows.map((values) => Object.fromEntries(headers.map((header, index) => [
    header,
    values[index] ?? "",
  ])));
}

async function serveStatic(url, res) {
  const pathname = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  const requestedPath = path.normalize(path.join(publicDir, pathname));

  if (!requestedPath.startsWith(publicDir)) {
    res.writeHead(403);
    res.end();
    return;
  }

  try {
    const body = await readFile(requestedPath);
    res.writeHead(200, { "Content-Type": getMimeType(requestedPath) });
    res.end(body);
  } catch {
    const body = await readFile(path.join(publicDir, "index.html"));
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(body);
  }
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

async function logApiOperation(label, operation) {
  const requestId = ++apiRequestSequence;
  const startedAt = Date.now();
  console.log(`[Project Q] #${requestId} started: ${label}`);
  try {
    const result = await operation();
    console.log(`[Project Q] #${requestId} completed in ${Date.now() - startedAt}ms: ${label}`);
    return result;
  } catch (error) {
    console.error(`[Project Q] #${requestId} failed after ${Date.now() - startedAt}ms: ${label} — ${error.message}`);
    throw error;
  }
}

async function logHealthStage(label, operation) {
  const startedAt = Date.now();
  console.log(`[Project Q] health stage started: ${label}`);
  try {
    const result = await operation();
    console.log(`[Project Q] health stage completed in ${Date.now() - startedAt}ms: ${label}`);
    return result;
  } catch (error) {
    console.error(`[Project Q] health stage failed after ${Date.now() - startedAt}ms: ${label} — ${error.message}`);
    throw error;
  }
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return {
    ".css": "text/css; charset=utf-8",
    ".csv": "text/csv; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml",
  }[ext] || "application/octet-stream";
}

async function loadEnvFile(filePath) {
  try {
    const text = await readFile(filePath, "utf8");
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) {
        continue;
      }

      const equalsIndex = trimmed.indexOf("=");
      if (equalsIndex === -1) {
        continue;
      }

      const key = trimmed.slice(0, equalsIndex).trim();
      let value = trimmed.slice(equalsIndex + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }

      if (!process.env[key]) {
        process.env[key] = value;
      }
    }

  } catch {
    // Local env files are optional.
  }
}

function listen(port) {
  server.once("error", (error) => {
    if (error.code === "EADDRINUSE" && port < initialPort + 20) {
      listen(port + 1);
      return;
    }

    throw error;
  });

  server.listen(port, host, () => {
    console.log(`Project Q is running at http://localhost:${port}`);
  });
}

function toTitleCase(value) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
