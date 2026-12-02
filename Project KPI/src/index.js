import { requestIssueFacts, requestCycleTimeFacts, requestReleases, requestReleaseIssueSubset, requestReleaseDeadlineFacts } from "../../Project Reader/src/index.js";
import { calculateDbHealth } from "./db-health.js";
import { calculateTimeToFix } from "./time-to-fix.js";
import { calculateEscapedDefectRate } from "./escaped-defect-rate.js";
import { calculateLiveBugsPerRelease } from "./live-bugs-per-release.js";
import { createDbHealthDashboard, createTimeToFixDashboard, createEscapedDefectRateDashboard, createLiveBugsPerReleaseDashboard } from "./dashboard.js";

import { averageReleaseResults, isDate, reportingDate, selectMajorReleases, threeMonthWindow } from "./reporting-policy.js";

export { calculateDbHealth, rateDbHealth, calculateDailyDbHealth } from "./db-health.js";
export { calculateTimeToFix } from "./time-to-fix.js";
export { calculateEscapedDefectRate } from "./escaped-defect-rate.js";
export { calculateLiveBugsPerRelease } from "./live-bugs-per-release.js";
export { createDbHealthDashboard, createTimeToFixDashboard, createEscapedDefectRateDashboard, createLiveBugsPerReleaseDashboard } from "./dashboard.js";

const DEFAULT_FRESH_FOR_MS = 5 * 60 * 1000;

/**
 * Reader-only integration boundary. Reader owns its configured source, including
 * Jira transport, credentials, release selection, and factual interpretation.
 */
export function createProjectKpi({
  freshForMs = DEFAULT_FRESH_FOR_MS,
  readerRequestIssueFacts = requestIssueFacts,
  readerRequestCycleTimeFacts = requestCycleTimeFacts,
  readerRequestReleases = requestReleases,
  readerRequestReleaseIssueSubset = requestReleaseIssueSubset,
  readerRequestReleaseDeadlineFacts = requestReleaseDeadlineFacts,
  now = () => Date.now(),
} = {}) {
  const cache = new Map();

  async function getDbHealth(options = {}) {
    const { game, context, from, to, asOf, classificationPerspective, ...scope } = timeRequest(options);
    const key = JSON.stringify(["db-health", game, context, from, to, classificationPerspective, scope.workstreamIds ?? null]);
    let entry = cache.get(key);
    if (!entry || now() - entry.cachedAt > freshForMs) {
      // One aggregate Reader request obtains both factual measures. Do not add JQL here.
      const facts = await readerRequestIssueFacts({
        game, context, from, to, granularity: "day",
        metrics: ["created", "resolved"],
        classificationPerspective,
        includeIssueKeys: false, ...scope,
      });
      entry = { facts, cachedAt: now() };
      cache.set(key, entry);
    }
    const dbHealth = calculateDbHealth(entry.facts);
    return { request: { game, context, from, to, asOf, classificationPerspective, ...scope }, facts: entry.facts, dbHealth, dashboard: createDbHealthDashboard(dbHealth, entry.facts) };
  }

  async function getTimeToFix(options = {}) {
    const { game, context, from, to, asOf, classificationPerspective, ...scope } = timeRequest(options);
    const key = JSON.stringify(["time-to-fix", game, context, from, to, classificationPerspective, scope.workstreamIds ?? null]);
    let entry = cache.get(key);
    if (!entry || now() - entry.cachedAt > freshForMs) {
      const facts = await readerRequestCycleTimeFacts({
        game, context, from, to, granularity: "period", classificationPerspective, includeIssueKeys: false, ...scope,
      });
      entry = { facts, cachedAt: now() };
      cache.set(key, entry);
    }
    const timeToFix = calculateTimeToFix(entry.facts);
    return { request: { game, context, from, to, asOf, classificationPerspective, ...scope }, facts: entry.facts, timeToFix, dashboard: createTimeToFixDashboard(timeToFix) };
  }

  async function releaseFacts(game, asOf, metric, workstreamIds) {
    if (!game) throw new TypeError("game is required");
    if (!isDate(asOf)) throw new RangeError("asOf must be a valid YYYY-MM-DD date");
    const scope = workstreamScope(workstreamIds);
    const key = JSON.stringify([metric, game, asOf, scope.workstreamIds ?? null]);
    let entry = cache.get(key);
    if (!entry || now() - entry.cachedAt > freshForMs) {
      // Current LIVE eligibility and major identity come exclusively from Reader.
      // asOf bounds release dates locally; passing it to Reader's catalog would
      // request historical version-state snapshots instead of current eligibility.
      const catalog = await readerRequestReleases({ game, context: "LIVE" });
      const selection = selectMajorReleases(catalog, asOf);
      const releases = await Promise.all(selection.releases.map(async (release) => {
        if (metric === "escaped-defect-rate") {
          const [preLaunch, postLaunch] = await Promise.all([
            readerRequestReleaseIssueSubset({ game, releaseId: release.id, cohort: "PRE_RELEASE_DEFECTS", ...scope }),
            readerRequestReleaseIssueSubset({ game, releaseId: release.id, cohort: "POST_RELEASE_DEFECTS", asOf, ...scope }),
          ]);
          return { latestRelease: { availability: "AVAILABLE", release }, preLaunch, postLaunch };
        }
        return { ...await readerRequestReleaseDeadlineFacts({ game, releaseId: release.id, deadline: "RELEASE_DATE", includeIssueKeys: false }), release };
      }));
      entry = { facts: { catalog, selection, releases }, cachedAt: now() };
      cache.set(key, entry);
    }
    return entry.facts;
  }

  async function getEscapedDefectRate({ game = "stumble-guys", asOf = reportingDate(now()), workstreamIds } = {}) {
    const facts = await releaseFacts(game, asOf, "escaped-defect-rate", workstreamIds);
    const escapedDefectRate = averageReleaseResults(facts.selection, facts.releases.map((entry, index) => ({ ...calculateEscapedDefectRate(entry), release: facts.selection.releases[index] })),
      (result) => result.escapedCriticalIssueCount / result.totalDefectCount * 100);
    return { request: { game, asOf, ...(workstreamIds === undefined ? {} : { workstreamIds: [...new Set(workstreamIds)].sort() }) }, facts, escapedDefectRate, dashboard: createEscapedDefectRateDashboard(escapedDefectRate) };
  }

  async function getLiveBugsPerRelease({ game = "stumble-guys", asOf = reportingDate(now()) } = {}) {
    const facts = await releaseFacts(game, asOf, "live-bugs-per-release");
    const liveBugsPerRelease = averageReleaseResults(facts.selection, facts.releases.map((entry, index) => ({ ...calculateLiveBugsPerRelease(entry), release: facts.selection.releases[index] })),
      (result) => result.unresolvedAtDeadlineCount / result.totalIssueCount * 100);
    return { request: { game, asOf }, facts, liveBugsPerRelease, dashboard: createLiveBugsPerReleaseDashboard(liveBugsPerRelease) };
  }

  function timeRequest({ game = "stumble-guys", context = "ALL", asOf = reportingDate(now()), from, to, classificationPerspective = "CURRENT", workstreamIds }) {
    if (!game) throw new TypeError("game is required");
    if (context !== "ALL") throw new RangeError("Core time-based KPIs require context ALL");
    if (classificationPerspective !== "CURRENT") throw new RangeError("classificationPerspective must be CURRENT");
    const window = threeMonthWindow(asOf);
    if ((from !== undefined && from !== window.from) || (to !== undefined && to !== window.to)) {
      throw new RangeError("Core time-based KPIs require the three-calendar-month window ending on asOf; omit from and to");
    }
    return { game, context, asOf, ...window, classificationPerspective, ...workstreamScope(workstreamIds) };
  }

  return { getDbHealth, getTimeToFix, getEscapedDefectRate, getLiveBugsPerRelease, clearCache: () => cache.clear() };
}

function workstreamScope(workstreamIds) {
  if (workstreamIds !== undefined && (!Array.isArray(workstreamIds) || !workstreamIds.length || workstreamIds.some((id) => typeof id !== "string" || !id.trim()))) {
    throw new TypeError("workstreamIds must be a non-empty array of Reader-issued IDs");
  }
  return workstreamIds === undefined ? {} : { workstreamIds: [...new Set(workstreamIds)].sort() };
}
