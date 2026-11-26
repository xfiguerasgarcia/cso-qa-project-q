import { assertNormalizedIssue } from "./contract.js";
import { getGameAdapter, getGameRequestDefinition, getGameTranslationOptions } from "./game-registry.js";
import { isWithinReportingWindow, resolveReportingWindow } from "./time-boundaries.js";
import { resolveConfiguredSource } from "./sources/configured-source.js";

const contexts = new Set(["DEV", "LIVE", "ALL"]);

export function selectIssuesForContext(issues, context, includeResolved = false) {
  if (!contexts.has(context)) throw new RangeError("context must be DEV, LIVE, or ALL");
  // Eligibility is a Reader translation concern. Keeping it here means a
  // source query can remain a safe, broad transport request rather than
  // duplicating game rules in Jira JQL.
  const eligible = issues.filter((issue) => (
    issue.eligibility?.value !== "INELIGIBLE"
    && (includeResolved || issue.status.normalized !== "RESOLVED")
  ));
  const matches = (issue) => context === "ALL" || issue.environment === context;
  return { issues: eligible.filter(matches), unclassifiedIssues: context === "ALL" ? [] : eligible.filter((issue) => issue.environment === "UNKNOWN") };
}

/** Local Project Q interface for raw Jira records or a read-only source adapter. */
export function requestInterpretedIssues({ game, context, includeResolved = false, sourceIssues = [], translationOptions = {} }) {
  const adapter = getGameAdapter(game);
  if (!Array.isArray(sourceIssues)) throw new TypeError("sourceIssues must be an array of raw Jira issues");
  const translated = sourceIssues.map((issue) => adapter.translateIssue(issue, { ...translationOptions, issueHistory: translationOptions.historicalIssueHistories?.get(issue.key) ?? null })).map(assertNormalizedIssue);
  return { contractVersion: "1.0", request: { game, context, includeResolved }, ...selectIssuesForContext(translated, context, includeResolved) };
}

/** Translates one raw source issue using the registered adapter for its game. */
export function translateIssue({ game, issue, options = {} } = {}) {
  return assertNormalizedIssue(getGameAdapter(game).translateIssue(issue, options));
}

export async function requestInterpretedIssuesFromSource({ game, context, includeResolved = false, jql, fields, pageSize, translationOptions = {} }, source) {
  if (!source || typeof source.fetchIssues !== "function") throw new TypeError("source must provide fetchIssues");
  const sourceIssues = await source.fetchIssues({ jql, fields, pageSize });
  return requestInterpretedIssues({ game, context, includeResolved, sourceIssues, translationOptions });
}

/** Source-backed issue request. The chosen game adapter owns its Jira request definition. */
export async function requestIssues({ game, useCase = "quality-issues", context, includeResolved = false, asOf = null, resolvedSince = null, resolutionDateFrom = null, resolutionDateEndExclusive = null, reportingTimezone = null, pageSize, historicalVersionStates = [], historicalMode = "exact" } = {}, source) {
  const adapter = getGameAdapter(game);
  if (!source) source = await resolveConfiguredSource({ game });
  const definition = getGameRequestDefinition({ game, useCase, context, includeResolved, asOf, resolvedSince, resolutionDateFrom, resolutionDateEndExclusive, reportingTimezone: reportingTimezone ?? adapter.defaultReportingTimezone });
  if (!definition.jql) return { capabilityVersion: definition.capabilityVersion, requestDefinition: definition, issues: [], unclassifiedIssues: [] };
  let gameOptions;
  try { gameOptions = await getGameTranslationOptions({ game, source, asOf }); }
  catch (error) { return { contractVersion: "1.0", request: { game, context, includeResolved }, capabilityVersion: definition.capabilityVersion, requestDefinition: definition, availability: "UNAVAILABLE", issues: [], unclassifiedIssues: [], unavailableReasons: [`Reader game context is unavailable: ${error.message}`] }; }
  const sourceIssues = await source.fetchIssues({ jql: definition.jql, fields: definition.fields, pageSize });
  const historicalIssueHistories = asOf && Array.isArray(adapter.historicalIssueFields) ? await issueHistories(sourceIssues, source) : new Map();
  const response = requestInterpretedIssues({ game, context, includeResolved, sourceIssues, translationOptions: { asOf, historicalVersionStates, historicalMode, historicalIssueHistories, ...gameOptions } });
  return { ...response, capabilityVersion: definition.capabilityVersion, requestDefinition: definition };
}

async function issueHistories(issues, source) {
  if (typeof source.fetchIssueChangelog !== "function") throw new Error("Historical issue context requires Jira changelog transport.");
  const entries = await Promise.all((issues ?? []).map(async (issue) => {
    const histories = []; let nextPageToken;
    do { const page = await source.fetchIssueChangelog({ issueKey: issue.key, pageSize: 100, nextPageToken }); if (Array.isArray(page)) { histories.push(...page); break; } histories.push(...(page?.histories ?? [])); nextPageToken = page?.nextPageToken; if (page?.isLast) break; } while (nextPageToken != null);
    return [issue.key, histories];
  }));
  return new Map(entries);
}

/** Summarizes available per-issue cycle times; it never treats unavailable data as zero. */
export function summarizeAverageCycleTime({ game, context, issues, from = null, to = null, timezone = null, asOfDate = null, extractionTimestamp = null } = {}) {
  const adapter = getGameAdapter(game);
  if (!contexts.has(context)) throw new RangeError("context must be DEV or LIVE");
  if (!Array.isArray(issues)) throw new TypeError("issues must be an array of normalized issues");
  const timeBoundary = resolveReportingWindow({ startDate: from, endDate: to, timezone: timezone ?? adapter.defaultReportingTimezone, asOfDate, extractionTimestamp });
  const selected = selectIssuesForContext(issues, context, true).issues;
  const includedIssueKeys = [];
  const excludedIssues = [];
  const measured = [];
  let unavailableIssueCount = 0;
  for (const issue of selected) {
    const cycleTime = issue.lifecycle?.cycleTime;
    if (cycleTime?.state !== "AVAILABLE") {
      unavailableIssueCount += 1;
      excludedIssues.push({ key: issue.source.issueKey, reason: cycleTime?.reason ?? "cycle time is unavailable" });
      continue;
    }
    if (!isWithinReportingWindow(cycleTime.endedAt, timeBoundary)) {
      excludedIssues.push({ key: issue.source.issueKey, reason: "resolutiondate is outside the requested date window" });
      continue;
    }
    measured.push(cycleTime);
    includedIssueKeys.push(issue.source.issueKey);
  }
  const averageHours = measured.length ? round(measured.reduce((total, cycleTime) => total + cycleTime.valueHours, 0) / measured.length) : null;
  return { metric: "average_cycle_time", measurement: "created_to_final_resolution", game, context, window: { from, to }, timeBoundary, eligibleIssueCount: selected.length, measuredIssueCount: measured.length, unavailableIssueCount, averageHours, averageDays: averageHours === null ? null : round(averageHours / 24), includedIssueKeys, excludedIssues, evidence: [{ sourceField: "Cycle time", observedValue: { selectedIssueCount: selected.length, availableIssueCount: measured.length, unavailableIssueCount }, interpretation: "ARITHMETIC_MEAN_OF_AVAILABLE_ISSUES" }, { sourceField: "Resolution date window", observedValue: timeBoundary, interpretation: from || to ? "APPLIED" : "NOT_REQUESTED" }] };
}

/** Game-agnostic source-backed cycle-time request. Game adapters own all Jira interpretation. */
export async function requestAverageCycleTime({ game, context, from = null, to = null, timezone = null, asOfDate = null, extractionTimestamp = null, asOf = null, pageSize, historicalVersionStates = [], historicalMode = "exact" } = {}, source) {
  const adapter = getGameAdapter(game);
  validateDateWindow(from, to);
  const effectiveTimezone = timezone ?? adapter.defaultReportingTimezone;
  const timeBoundary = resolveReportingWindow({ startDate: from, endDate: to, timezone: effectiveTimezone, asOfDate, extractionTimestamp });
  const response = await requestIssues({ game, useCase: "cycle-time", context, includeResolved: true, asOf, pageSize, historicalVersionStates, historicalMode, resolutionDateFrom: timeBoundary.startDate, resolutionDateEndExclusive: timeBoundary.endExclusiveDate, reportingTimezone: effectiveTimezone }, source);
  return summarizeAverageCycleTime({ game, context, issues: response.issues, from, to, timezone: effectiveTimezone, asOfDate: timeBoundary.asOfDate, extractionTimestamp: timeBoundary.extractionTimestamp });
}

function round(value) { return Math.round(value * 100) / 100; }
function validateDateWindow(from, to) {
  if (from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) throw new RangeError("from must be YYYY-MM-DD");
  if (to && !/^\d{4}-\d{2}-\d{2}$/.test(to)) throw new RangeError("to must be YYYY-MM-DD");
  if (from && to && from > to) throw new RangeError("from must be on or before to");
}
