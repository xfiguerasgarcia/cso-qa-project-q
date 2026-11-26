import { requestIssueFacts, requestCycleTimeFacts, requestLatestRelease, requestReleaseIssueSubset, requestReleaseDeadlineFacts } from "../../Project Reader/src/index.js";
import { calculateDbHealth } from "./db-health.js";
import { calculateTimeToFix } from "./time-to-fix.js";
import { calculateEscapedDefectRate } from "./escaped-defect-rate.js";
import { calculateLiveBugsPerRelease } from "./live-bugs-per-release.js";
import { createDbHealthDashboard, createTimeToFixDashboard, createEscapedDefectRateDashboard, createLiveBugsPerReleaseDashboard } from "./dashboard.js";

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
  readerRequestLatestRelease = requestLatestRelease,
  readerRequestReleaseIssueSubset = requestReleaseIssueSubset,
  readerRequestReleaseDeadlineFacts = requestReleaseDeadlineFacts,
  now = () => Date.now(),
} = {}) {
  const cache = new Map();

  async function getDbHealth({ game = "stumble-guys", context, from, to, classificationPerspective = "CURRENT" }) {
    assertRequest({ game, context, from, to, classificationPerspective });
    const key = ["db-health", game, context, from, to, classificationPerspective].join("|");
    let entry = cache.get(key);
    if (!entry || now() - entry.cachedAt > freshForMs) {
      // One aggregate Reader request obtains both factual measures. Do not add JQL here.
      const facts = await readerRequestIssueFacts({
        game, context, from, to, granularity: "day",
        metrics: ["created", "resolved"],
        classificationPerspective,
        includeIssueKeys: false,
      });
      entry = { facts, cachedAt: now() };
      cache.set(key, entry);
    }
    const dbHealth = calculateDbHealth(entry.facts);
    return { request: { game, context, from, to, classificationPerspective }, facts: entry.facts, dbHealth, dashboard: createDbHealthDashboard(dbHealth, entry.facts) };
  }

  async function getTimeToFix({ game = "stumble-guys", context = "ALL", from, to, classificationPerspective = "CURRENT" }) {
    assertRequest({ game, context, from, to, classificationPerspective });
    const key = ["time-to-fix", game, context, from, to, classificationPerspective].join("|");
    let entry = cache.get(key);
    if (!entry || now() - entry.cachedAt > freshForMs) {
      const facts = await readerRequestCycleTimeFacts({
        game, context, from, to, granularity: "period", classificationPerspective, includeIssueKeys: false,
      });
      entry = { facts, cachedAt: now() };
      cache.set(key, entry);
    }
    const timeToFix = calculateTimeToFix(entry.facts);
    return { request: { game, context, from, to, classificationPerspective }, facts: entry.facts, timeToFix, dashboard: createTimeToFixDashboard(timeToFix) };
  }

  async function getEscapedDefectRate({ game = "stumble-guys", asOf = madridDate(now()) } = {}) {
    if (!game) throw new TypeError("game is required");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) throw new RangeError("asOf must be YYYY-MM-DD");
    const key = ["escaped-defect-rate", game, asOf].join("|");
    let entry = cache.get(key);
    if (!entry || now() - entry.cachedAt > freshForMs) {
      const latestRelease = await readerRequestLatestRelease({ game });
      let preLaunch = null;
      let postLaunch = null;
      if (latestRelease.availability === "AVAILABLE") {
        [preLaunch, postLaunch] = await Promise.all([
          readerRequestReleaseIssueSubset({ game, releaseId: latestRelease.release.id, cohort: "PRE_RELEASE_DEFECTS" }),
          readerRequestReleaseIssueSubset({ game, releaseId: latestRelease.release.id, cohort: "POST_RELEASE_DEFECTS", asOf }),
        ]);
      }
      entry = { facts: { latestRelease, preLaunch, postLaunch }, cachedAt: now() };
      cache.set(key, entry);
    }
    const escapedDefectRate = calculateEscapedDefectRate(entry.facts);
    return { request: { game, asOf }, facts: entry.facts, escapedDefectRate, dashboard: createEscapedDefectRateDashboard(escapedDefectRate) };
  }

  async function getLiveBugsPerRelease({ game = "stumble-guys" } = {}) {
    if (!game) throw new TypeError("game is required");
    const key = ["live-bugs-per-release", game].join("|");
    let entry = cache.get(key);
    if (!entry || now() - entry.cachedAt > freshForMs) {
      const latestRelease = await readerRequestLatestRelease({ game });
      const facts = latestRelease.availability === "AVAILABLE"
        ? await readerRequestReleaseDeadlineFacts({ game, releaseId: latestRelease.release.id, deadline: "RELEASE_DATE", includeIssueKeys: false })
        : { availability: "UNAVAILABLE", unavailableReasons: latestRelease.unavailableReasons };
      entry = { facts, cachedAt: now() };
      cache.set(key, entry);
    }
    const liveBugsPerRelease = calculateLiveBugsPerRelease(entry.facts);
    return { request: { game }, facts: entry.facts, liveBugsPerRelease, dashboard: createLiveBugsPerReleaseDashboard(liveBugsPerRelease) };
  }

  return { getDbHealth, getTimeToFix, getEscapedDefectRate, getLiveBugsPerRelease, clearCache: () => cache.clear() };
}

function assertRequest({ game, context, from, to, classificationPerspective }) {
  if (!game) throw new TypeError("game is required");
  if (!["DEV", "LIVE", "ALL"].includes(context)) throw new RangeError("context must be DEV, LIVE, or ALL");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) throw new RangeError("from and to must be YYYY-MM-DD");
  if (classificationPerspective !== "CURRENT") throw new RangeError("classificationPerspective must be CURRENT");
}

function madridDate(timestamp) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(timestamp));
  const part = (type) => parts.find((value) => value.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
