import { createStumbleGuysWorkstreamFilter } from "./stumble-guys-workstreams.js";
import { combineAvailability } from "../workstreams.js";
import { STUMBLE_GUYS_SPACE } from "../config/stumble-guys.js";
import { isWithinReportingWindow, resolveReportingWindow } from "../time-boundaries.js";
import { translateStumbleGuysIssue } from "./stumble-guys.js";
import { getStumbleGuysRequestDefinition } from "./stumble-guys-space-capabilities.js";

const contexts = new Set(["DEV", "LIVE", "ALL"]);
const priorityKeys = ["P0", "P1", "P2", "P3", "SUB0", "NONE", "UNKNOWN"];

/** Factual final-resolution cycle-time totals; no averages or KPI logic. */
export async function requestStumbleGuysCycleTimeFacts({ context, from, to, granularity = "day", timezone = STUMBLE_GUYS_SPACE.reportingTimezone, classificationPerspective = "CURRENT", includeIssueKeys = false, pageSize = 500, workstreamIds } = {}, source) {
  const request = { context, from, to, granularity, timezone, classificationPerspective, includeIssueKeys, pageSize, workstreamIds };
  const validation = validate(request);
  if (validation.length) return unavailable(request, validation);
  if (!source || typeof source.fetchIssues !== "function") return unavailable(request, ["An authorized Jira source with fetchIssues is required."]);
  const window = resolveReportingWindow({ startDate: from, endDate: to, timezone });
  let historicalVersionStates = [];
  if (classificationPerspective === "HISTORICAL") {
    try { historicalVersionStates = await source.fetchHistoricalVersionStates({ game: "stumble-guys", projectKey: "SPACE", from, to, granularity: "day" }); }
    catch (error) { return unavailable(request, [`Historical release-state evidence is unavailable: ${error.message}`]); }
    if (!Array.isArray(historicalVersionStates)) return unavailable(request, ["Historical version-state source must return an array."]);
  }
  const definition = getStumbleGuysRequestDefinition({ useCase: "cycle-time", includeResolved: true, resolutionDateFrom: from, resolutionDateEndExclusive: window.endExclusiveDate, reportingTimezone: timezone });
  let rawIssues;
  try { rawIssues = await source.fetchIssues({ jql: definition.jql, fields: definition.fields, pageSize }); }
  catch (error) { return unavailable(request, [`Issue source is unavailable: ${error.message}`], { requestDefinition: definition }); }
  if (!Array.isArray(rawIssues)) return unavailable(request, ["Issue source did not return an issue array."], { requestDefinition: definition });

  const workstreams = createStumbleGuysWorkstreamFilter(workstreamIds);
  const dailyWorkstreams = new Map(dates(from, to).map((date) => [date, createStumbleGuysWorkstreamFilter(workstreamIds)]));
  const pointData = new Map(dates(from, to).map((date) => [date, []]));
  const unassigned = [];
  let ineligible = 0;
  let unknownContext = 0;
  for (const raw of dedupe(rawIssues)) {
    let issue = translateStumbleGuysIssue(raw);
    if (issue.eligibility.value !== "ELIGIBLE") { ineligible += 1; continue; }
    const resolvedDate = localDate(issue.timestamps.resolvedAt, timezone);
    if (classificationPerspective === "HISTORICAL" && resolvedDate) issue = translateStumbleGuysIssue(raw, { asOf: resolvedDate, historicalVersionStates, historicalMode: "exact" });
    if (issue.environment === "UNKNOWN" && context !== "ALL") { unknownContext += 1; continue; }
    if (context !== "ALL" && issue.environment !== context) continue;
    if (dailyWorkstreams.has(resolvedDate)) dailyWorkstreams.get(resolvedDate).include(issue);
    if (!workstreams.include(issue)) continue;
    const cycleTime = issue.lifecycle.cycleTime;
    if (!resolvedDate || !isWithinReportingWindow(issue.timestamps.resolvedAt, window)) {
      unassigned.push({ key: issue.source.issueKey, priority: priorityKey(issue), criticality: issue.priority.criticality, reason: cycleTime.reason ?? "resolutiondate is invalid or unavailable" });
      continue;
    }
    pointData.get(resolvedDate).push({ key: issue.source.issueKey, priority: priorityKey(issue), criticality: issue.priority.criticality, cycleTime });
  }
  const points = [...pointData.entries()].map(([date, values]) => point(date, values, includeIssueKeys));
  const outputPoints = granularity === "period" ? [period(points, includeIssueKeys, from, to)] : points;
  if (granularity === "period" && unassigned.length) addUnassignedPeriodEvidence(outputPoints[0], unassigned, includeIssueKeys);
  const measured = points.reduce((total, value) => total + value.overall.measuredIssueCount, 0);
  const unavailableCount = points.reduce((total, value) => total + value.overall.unavailableIssueCount, 0) + unassigned.length;
  const baseAvailability = measured && unavailableCount ? "PARTIALLY_AVAILABLE" : measured ? "AVAILABLE" : unavailableCount ? "UNAVAILABLE" : "AVAILABLE";
  const scope = workstreams.evidence();
  const availability = combineAvailability(baseAvailability, scope.availability);
  for (const point of outputPoints) applyWorkstreamScope(point, granularity === "period" ? scope : dailyWorkstreams.get(point.date).evidence());
  return {
    factSet: "cycle_time_facts", metric: "cycle_time", measurement: "created_to_final_resolution",
    game: "stumble-guys", context, classificationPerspective,
    window: { from, to, timezone, granularity }, availability, points: outputPoints,
    excludedIssueCounts: { ineligible, unknownContext },
    unassignedUnavailableIssueCount: unassigned.length,
    unavailableIssues: unassigned.map(({ key, reason }) => ({ ...(includeIssueKeys ? { key } : {}), reason })),
    unavailableReasons: [...new Set([...unassigned.map((value) => value.reason), ...(scope.availability !== "AVAILABLE" ? ["Workstream association is UNKNOWN for one or more eligible issues."] : [])])],
    evidence: {
      capabilityVersion: definition.capabilityVersion,
      workstreamFilter: scope,
      measurementPolicy: "final Jira resolutiondate minus Jira created",
      source: { system: "Jira", requestDefinition: definition, candidateIssueCount: rawIssues.length },
    },
  };
}

function applyWorkstreamScope(point, scope) {
  point.evidence = [...point.evidence, { workstreamFilter: scope }];
  point.availability = combineAvailability(point.availability, scope.availability);
  if (scope.availability === "UNAVAILABLE") {
    point.overall = null;
    point.critical = { availability: "UNAVAILABLE", measuredIssueCount: null, unavailableIssueCount: null, totalHours: null };
    point.byPriority = null;
  } else if (scope.availability === "PARTIALLY_AVAILABLE") {
    point.critical.availability = combineAvailability(point.critical.availability, scope.availability);
  }
}

function point(date, values, includeIssueKeys) {
  const overall = totals(values, includeIssueKeys);
  const byPriority = Object.fromEntries(priorityKeys.map((priority) => [priority, totals(values.filter((value) => value.priority === priority), includeIssueKeys)]));
  const unavailableReasons = values.filter((value) => value.cycleTime.state !== "AVAILABLE").map((value) => value.cycleTime.reason ?? "cycle time is unavailable");
  const critical = criticalTotals(values.filter((value) => value.criticality === "CRITICAL"), includeIssueKeys);
  return { date, availability: overall.measuredIssueCount && overall.unavailableIssueCount ? "PARTIALLY_AVAILABLE" : overall.unavailableIssueCount ? "UNAVAILABLE" : "AVAILABLE", overall, critical, byPriority, unavailableReasons: [...new Set(unavailableReasons)], evidence: [{ interpretation: "READER_FINAL_RESOLUTION_CYCLE_TIME" }] };
}
function period(points, includeIssueKeys, from, to) {
  const values = points.map((point) => ({ overall: point.overall, critical: point.critical, byPriority: point.byPriority }));
  const critical = sumCritical(values.map((value) => value.critical), includeIssueKeys);
  return {
    date: null, period: { from, to },
    availability: points.some((point) => point.availability === "PARTIALLY_AVAILABLE") ? "PARTIALLY_AVAILABLE" : points.some((point) => point.availability === "UNAVAILABLE") ? "UNAVAILABLE" : "AVAILABLE",
    overall: sumTotals(values.map((value) => value.overall), includeIssueKeys),
    critical,
    byPriority: Object.fromEntries(priorityKeys.map((priority) => [priority, sumTotals(values.map((value) => value.byPriority[priority]), includeIssueKeys)])),
    unavailableReasons: [...new Set(points.flatMap((point) => point.unavailableReasons))], evidence: [{ interpretation: "SUM_OF_DAILY_FINAL_RESOLUTION_FACTS" }],
  };
}
function totals(values, includeIssueKeys) {
  const measured = values.filter((value) => value.cycleTime.state === "AVAILABLE");
  const unavailable = values.filter((value) => value.cycleTime.state !== "AVAILABLE");
  return { measuredIssueCount: measured.length, unavailableIssueCount: unavailable.length, totalHours: round(measured.reduce((total, value) => total + value.cycleTime.valueHours, 0)), ...(includeIssueKeys ? { measuredIssueKeys: measured.map((value) => value.key), unavailableIssueKeys: unavailable.map((value) => value.key) } : {}) };
}
function criticalTotals(values, includeIssueKeys) {
  const total = totals(values, includeIssueKeys);
  const unavailableReasons = values.filter((value) => value.cycleTime.state !== "AVAILABLE").map((value) => value.cycleTime.reason ?? "cycle time is unavailable");
  return { availability: total.measuredIssueCount && total.unavailableIssueCount ? "PARTIALLY_AVAILABLE" : total.unavailableIssueCount ? "UNAVAILABLE" : "AVAILABLE", ...total, ...(unavailableReasons.length ? { unavailableReasons: [...new Set(unavailableReasons)] } : {}) };
}
function sumTotals(values, includeIssueKeys) { return { measuredIssueCount: values.reduce((total, value) => total + value.measuredIssueCount, 0), unavailableIssueCount: values.reduce((total, value) => total + value.unavailableIssueCount, 0), totalHours: round(values.reduce((total, value) => total + value.totalHours, 0)), ...(includeIssueKeys ? { measuredIssueKeys: values.flatMap((value) => value.measuredIssueKeys ?? []), unavailableIssueKeys: values.flatMap((value) => value.unavailableIssueKeys ?? []) } : {}) }; }
function sumCritical(values, includeIssueKeys) { const total = sumTotals(values, includeIssueKeys); const unavailableReasons = values.flatMap((value) => value.unavailableReasons ?? []); return { availability: total.measuredIssueCount && total.unavailableIssueCount ? "PARTIALLY_AVAILABLE" : total.unavailableIssueCount ? "UNAVAILABLE" : "AVAILABLE", ...total, ...(unavailableReasons.length ? { unavailableReasons: [...new Set(unavailableReasons)] } : {}) }; }
function addUnassignedPeriodEvidence(point, values, includeIssueKeys) {
  for (const value of values) {
    point.overall.unavailableIssueCount += 1;
    point.byPriority[value.priority].unavailableIssueCount += 1;
    if (includeIssueKeys) {
      point.overall.unavailableIssueKeys.push(value.key);
      point.byPriority[value.priority].unavailableIssueKeys.push(value.key);
    }
  }
  for (const value of values.filter((value) => value.criticality === "CRITICAL")) {
    point.critical.unavailableIssueCount += 1;
    if (includeIssueKeys) point.critical.unavailableIssueKeys.push(value.key);
  }
  if (values.some((value) => value.criticality === "CRITICAL")) {
    point.critical.unavailableReasons = [...new Set([...(point.critical.unavailableReasons ?? []), ...values.filter((value) => value.criticality === "CRITICAL").map((value) => value.reason)])];
    point.critical.availability = point.critical.measuredIssueCount ? "PARTIALLY_AVAILABLE" : "UNAVAILABLE";
  }
  point.unavailableReasons = [...new Set([...point.unavailableReasons, ...values.map((value) => value.reason)])];
  point.availability = point.overall.measuredIssueCount ? "PARTIALLY_AVAILABLE" : "UNAVAILABLE";
}
function priorityKey(issue) { const name = issue.priority.original ? String(issue.priority.original).toUpperCase() : "NONE"; return priorityKeys.includes(name) ? name : "UNKNOWN"; }
function dedupe(values) { const seen = new Set(); return values.filter((value) => { const key = value?.key ?? JSON.stringify(value); if (seen.has(key)) return false; seen.add(key); return true; }); }
function dates(from, to) { const output = []; for (let value = Date.parse(`${from}T00:00:00Z`); value <= Date.parse(`${to}T00:00:00Z`); value += 86_400_000) output.push(new Date(value).toISOString().slice(0, 10)); return output; }
function localDate(value, timezone) { if (!value || Number.isNaN(Date.parse(value))) return null; const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value)); const part = (type) => parts.find((entry) => entry.type === type)?.value; return `${part("year")}-${part("month")}-${part("day")}`; }
function round(value) { return Math.round(value * 100) / 100; }
function validate({ context, from, to, granularity, timezone, classificationPerspective, pageSize }) { const reasons = []; if (!contexts.has(context)) reasons.push("context must be DEV, LIVE, or ALL."); if (!date(from) || !date(to)) reasons.push("from and to must be YYYY-MM-DD."); if (date(from) && date(to) && from > to) reasons.push("from must be on or before to."); if (!["day", "period"].includes(granularity)) reasons.push("granularity must be day or period."); if (!["CURRENT", "HISTORICAL"].includes(classificationPerspective)) reasons.push("classificationPerspective must be CURRENT or HISTORICAL."); if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 1000) reasons.push("pageSize must be an integer from 1 to 1000."); try { resolveReportingWindow({ startDate: from, endDate: to, timezone }); } catch (error) { reasons.push(`timezone or date window is invalid: ${error.message}`); } return reasons; }
function unavailable(request, unavailableReasons, source = {}) { return { factSet: "cycle_time_facts", metric: "cycle_time", measurement: "created_to_final_resolution", game: "stumble-guys", context: request.context ?? null, classificationPerspective: request.classificationPerspective ?? "CURRENT", window: { from: request.from ?? null, to: request.to ?? null, timezone: request.timezone ?? null, granularity: request.granularity ?? null }, availability: "UNAVAILABLE", points: [], excludedIssueCounts: { ineligible: 0, unknownContext: 0 }, unassignedUnavailableIssueCount: 0, unavailableIssues: [], unavailableReasons, evidence: { source } }; }
function date(value) { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value); }
