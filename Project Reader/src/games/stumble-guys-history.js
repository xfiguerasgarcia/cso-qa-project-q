import { STUMBLE_GUYS_SPACE } from "../config/stumble-guys.js";
import { resolveReportingWindow } from "../time-boundaries.js";
import { translateStumbleGuysIssue } from "./stumble-guys.js";
import { getStumbleGuysRequestDefinition, STUMBLE_GUYS_SPACE_CAPABILITY_VERSION } from "./stumble-guys-space-capabilities.js";
import { requestStumbleGuysReleases } from "./stumble-guys-releases.js";

const contexts = new Set(["DEV", "LIVE", "ALL"]);
const supportedMetrics = new Set(["open", "created", "resolved", "priority", "criticality"]);

/** Reader-owned, source-backed historical series for SPACE Bugs. */
export async function requestStumbleGuysIssueHistory({ context, from, to, granularity = "day", metrics = ["open", "created", "resolved", "priority", "criticality"], timezone = STUMBLE_GUYS_SPACE.reportingTimezone, classificationPerspective = "CURRENT", pageSize = 500, includeTranslatedIssues = false } = {}, source) {
  const request = { game: "stumble-guys", context, from, to, granularity, metrics, timezone, classificationPerspective, pageSize };
  const validationReasons = validateRequest(request);
  if (validationReasons.length) return unavailable(request, validationReasons);
  if (!source || typeof source.fetchIssues !== "function") return unavailable(request, ["An authorized Jira source with fetchIssues is required."]);

  let sourceVersions;
  let lockdownDates;
  let historicalVersionStates = [];
  try {
    [sourceVersions, lockdownDates] = await Promise.all([
      source.fetchVersions({ game: "stumble-guys", projectKey: "SPACE", from, to }),
      source.fetchLockdownDates({ game: "stumble-guys", projectKey: "SPACE", from, to }),
    ]);
    if (classificationPerspective === "HISTORICAL") historicalVersionStates = await source.fetchHistoricalVersionStates({ game: "stumble-guys", projectKey: "SPACE", from, to, granularity: "day" });
  } catch (error) {
    return unavailable(request, [`Historical source evidence is unavailable: ${error.message}`]);
  }
  if (!Array.isArray(sourceVersions) || !Array.isArray(lockdownDates) || !Array.isArray(historicalVersionStates)) return unavailable(request, ["Version, lockdown, and historical version-state sources must each return an array."]);

  const range = resolveReportingWindow({ startDate: from, endDate: to, timezone });
  const definition = getStumbleGuysRequestDefinition({ useCase: "issue-history", includeResolved: true, createdBeforeExclusive: range.endExclusiveDate, resolutionDateFromOrUnresolved: from, reportingTimezone: timezone });
  let sourceIssues;
  try {
    sourceIssues = await source.fetchIssues({ jql: definition.jql, fields: definition.fields, pageSize });
  } catch (error) {
    return unavailable(request, [`Issue source is unavailable: ${error.message}`], { requestDefinition: definition });
  }
  if (!Array.isArray(sourceIssues)) return unavailable(request, ["Issue source did not return an issue array."], { requestDefinition: definition });

  const releases = releaseMarkers(sourceVersions, lockdownDates, from, to);
  const points = [];
  const excludedIssues = new Map();
  for (const date of dates(from, to)) {
    const point = buildPoint({ date, context, metrics, timezone, sourceIssues, historicalVersionStates, classificationPerspective, includeTranslatedIssues });
    points.push(point);
    for (const excluded of point.excludedIssues ?? []) {
      if (!excludedIssues.has(excluded.key)) excludedIssues.set(excluded.key, { key: excluded.key, reason: excluded.reason });
    }
  }
  const unavailablePoints = points.filter((point) => point.availability === "UNAVAILABLE");
  return {
    game: "stumble-guys", context, classificationPerspective, window: { from, to, timezone, granularity },
    availability: unavailablePoints.length ? unavailablePoints.length === points.length ? "UNAVAILABLE" : "PARTIALLY_AVAILABLE" : "AVAILABLE",
    points, releases, excludedIssues: [...excludedIssues.values()],
    evidence: {
      capabilityVersion: definition.capabilityVersion,
      eligibilityPolicy: "SPACE Bug; Reader eligibility excludes archived issues and Toolbox.",
      contextPolicy: context === "ALL" ? "ALL selects every Reader-eligible issue without requiring or filtering on environment classification." : classificationPerspective === "CURRENT" ? "Current Reader classification: any released Affects Version is LIVE; DEV requires every supplied version to be unreleased; UNKNOWN is excluded." : "Exact historical Reader classification for each chart date: any released Affects Version is LIVE; DEV requires every supplied version to be unreleased; UNKNOWN is never assigned.",
      historicalFactPolicy: "Open, created, and resolved facts are evaluated per requested chart date.",
      historicalStatePolicy: classificationPerspective === "CURRENT" ? "Not used. Current Jira version metadata and current Reader rules determine classification." : "Each daily point uses only exact historical version-state observations dated on that day; no current or future release state is substituted.",
      source: { system: "Jira", requestDefinition: definition, candidateIssueCount: sourceIssues.length, historicalVersionStateCount: historicalVersionStates.length },
    },
    unavailableReasons: unavailablePoints.length === points.length ? [...new Set(unavailablePoints.flatMap((point) => point.unavailableReasons))] : [],
  };
}

function buildPoint({ date, context, metrics, timezone, sourceIssues, historicalVersionStates, classificationPerspective, includeTranslatedIssues }) {
  const boundary = resolveReportingWindow({ startDate: date, endDate: date, timezone });
  const translated = sourceIssues.map((raw) => classificationPerspective === "HISTORICAL" ? translateStumbleGuysIssue(raw, { asOf: date, historicalVersionStates, historicalMode: "exact" }) : translateStumbleGuysIssue(raw));
  const unknown = translated.filter((issue) => issue.eligibility.value === "ELIGIBLE" && issue.environment === "UNKNOWN");
  if (classificationPerspective === "HISTORICAL" && context !== "ALL" && unknown.length) {
    const reason = "Exact historical context classification is unavailable for one or more eligible candidate issues.";
    return { date, availability: "UNAVAILABLE", open: unavailableMeasure(metrics, "open"), created: unavailableMeasure(metrics, "created"), resolved: unavailableMeasure(metrics, "resolved"), excludedIssues: unknown.map((issue) => ({ key: issue.source.issueKey, reason })), unavailableReasons: [reason], evidence: { timeBoundary: boundary } };
  }
  const selected = translated.filter((issue) => issue.eligibility.value === "ELIGIBLE" && (context === "ALL" || issue.environment === context));
  const point = { date, availability: "AVAILABLE", excludedIssues: unknown.map((issue) => ({ key: issue.source.issueKey, reason: "Classification UNKNOWN; excluded from requested context." })), unavailableReasons: [], evidence: { timeBoundary: boundary, selectedIssueCount: selected.length, classificationPerspective } };
  if (includeTranslatedIssues) point.readerIssues = selected;
  if (metrics.includes("open")) point.open = openMeasure(selected, boundary, metrics);
  if (metrics.includes("created")) point.created = eventMeasure(selected, "createdAt", date, timezone);
  if (metrics.includes("resolved")) point.resolved = eventMeasure(selected, "resolvedAt", date, timezone);
  return point;
}

function openMeasure(issues, boundary, metrics) {
  const selected = issues.filter((issue) => {
    const created = parse(issue.timestamps.createdAt);
    const resolved = parse(issue.timestamps.resolvedAt);
    return created !== null && created < Date.parse(boundary.endExclusive) && (resolved === null || resolved >= Date.parse(boundary.endExclusive));
  });
  const output = { issueCount: selected.length, includedIssueKeys: selected.map((issue) => issue.source.issueKey) };
  if (metrics.includes("priority")) output.priorityCounts = priorityCounts(selected);
  if (metrics.includes("criticality")) output.criticalityCounts = criticalityCounts(selected);
  return output;
}

function eventMeasure(issues, field, date, timezone) {
  const selected = issues.filter((issue) => localDate(issue.timestamps[field], timezone) === date);
  return { issueCount: selected.length, includedIssueKeys: selected.map((issue) => issue.source.issueKey) };
}

function unavailableMeasure(metrics, name) {
  return metrics.includes(name) ? { issueCount: null, includedIssueKeys: [], unavailable: true } : undefined;
}

function releaseMarkers(sourceVersions, lockdownDates, from, to) {
  const catalog = requestStumbleGuysReleases({ context: "LIVE", sourceVersions, lockdownDates });
  return catalog.releases.filter((release) => release.releaseDate >= from && release.releaseDate <= to).map((release) => ({ id: release.id, name: release.name, releaseDate: release.releaseDate, lockdownDate: release.lockdownDate, evidence: { eligibility: release.eligibility, historicalState: release.historicalState, source: release.source } }));
}

function validateRequest({ context, from, to, granularity, metrics, timezone, classificationPerspective, pageSize }) {
  const reasons = [];
  if (!contexts.has(context)) reasons.push("context must be DEV, LIVE, or ALL.");
  if (!date(from) || !date(to)) reasons.push("from and to must be YYYY-MM-DD.");
  if (date(from) && date(to) && from > to) reasons.push("from must be on or before to.");
  if (granularity !== "day") reasons.push("granularity must be day.");
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 1000) reasons.push("pageSize must be an integer from 1 to 1000.");
  if (!["CURRENT", "HISTORICAL"].includes(classificationPerspective)) reasons.push("classificationPerspective must be CURRENT or HISTORICAL.");
  if (!Array.isArray(metrics) || !metrics.length || metrics.some((metric) => !supportedMetrics.has(metric))) reasons.push("metrics must contain supported values: open, created, resolved, priority, criticality.");
  try { resolveReportingWindow({ startDate: from, endDate: to, timezone }); } catch (error) { reasons.push(`timezone or date window is invalid: ${error.message}`); }
  return reasons;
}

function unavailable(request, unavailableReasons, source = {}) {
  return { game: "stumble-guys", context: request.context ?? null, classificationPerspective: request.classificationPerspective ?? "CURRENT", window: { from: request.from ?? null, to: request.to ?? null, timezone: request.timezone ?? null, granularity: request.granularity ?? null }, availability: "UNAVAILABLE", points: [], releases: [], excludedIssues: [], evidence: { capabilityVersion: STUMBLE_GUYS_SPACE_CAPABILITY_VERSION, source }, unavailableReasons };
}

function dates(from, to) { const output = []; for (let value = Date.parse(`${from}T00:00:00.000Z`); value <= Date.parse(`${to}T00:00:00.000Z`); value += 86_400_000) output.push(new Date(value).toISOString().slice(0, 10)); return output; }
function parse(value) { const result = value ? Date.parse(value) : NaN; return Number.isNaN(result) ? null : result; }
function localDate(value, timezone) {
  const timestamp = parse(value);
  if (timestamp === null) return null;
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(timestamp));
  const part = (type) => parts.find((entry) => entry.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
function date(value) { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value); }
function priorityCounts(issues) {
  const counts = { none: 0, p3: 0, p2: 0, p1: 0, p0: 0, unknown: 0 };
  for (const issue of issues) {
    const value = issue.priority.original ? String(issue.priority.original).toLowerCase() : "none";
    counts[Object.hasOwn(counts, value) ? value : "unknown"] += 1;
  }
  return counts;
}
function criticalityCounts(issues) {
  const counts = { critical: 0, nonCritical: 0, unknown: 0 };
  for (const issue of issues) counts[issue.priority.criticality === "CRITICAL" ? "critical" : issue.priority.criticality === "NON_CRITICAL" ? "nonCritical" : "unknown"] += 1;
  return counts;
}
