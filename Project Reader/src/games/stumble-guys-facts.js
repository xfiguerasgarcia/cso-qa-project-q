import { filterStumbleGuysWorkstreams } from "./stumble-guys-workstreams.js";
import { requestStumbleGuysIssueHistory } from "./stumble-guys-history.js";
import { requestStumbleGuysGameAreas } from "./stumble-guys-game-areas.js";

const supportedMetrics = new Set(["open", "created", "resolved", "priority", "criticality", "aging", "gameArea", "playerFacing", "resolutionOutcome"]);

/** Aggregate-only factual view over one Reader-owned issue-history retrieval. */
export async function requestStumbleGuysIssueFacts({ workstreamIds, includeIssueKeys = false, ageBuckets = [], gameAreaIds = null, granularity = "day", metrics = ["open", "created", "resolved", "priority", "criticality", "aging", "gameArea", "playerFacing", "resolutionOutcome"], ...request } = {}, source) {
  const validationReason = validateFactsRequest({ ageBuckets, gameAreaIds, granularity, metrics });
  if (validationReason) return unavailable(request, validationReason);

  let allowedAreas = null;
  if (gameAreaIds !== null) {
    let catalog;
    try { catalog = await requestStumbleGuysGameAreas({}, source); }
    catch (error) { return unavailable(request, `Game Area catalog is unavailable: ${error.message}`); }
    const known = new Set(catalog.gameAreas.map((area) => area.id));
    const invalid = gameAreaIds.filter((id) => !known.has(id));
    if (invalid.length) return unavailable(request, `Unknown or cross-game Game Area ID: ${invalid.join(", ")}`);
    allowedAreas = new Set(gameAreaIds);
  }

  // History owns source transport, candidate JQL, eligibility, and context selection.
  const history = await requestStumbleGuysIssueHistory({ ...request, granularity: "day", metrics: ["open", "created", "resolved", "priority", "criticality"], includeTranslatedIssues: true }, source);
  const points = history.points.map((point) => factPoint(point, { includeIssueKeys, ageBuckets, allowedAreas, workstreamIds, metrics, timezone: history.window.timezone }));
  const evaluated = history.points.some((point) => Array.isArray(point.readerIssues));
  const unique = new Map(history.points.flatMap((point) => point.readerIssues ?? []).filter((issue) => !allowedAreas || (issue.gameArea?.state === "ASSIGNED" && allowedAreas.has(issue.gameArea.id))).map((issue) => [issue.source.issueKey ?? JSON.stringify(issue), issue]));
  const scope = filterStumbleGuysWorkstreams([...unique.values()], workstreamIds).evidence;
  const outputPoints = granularity === "period" ? [periodPoint(points, { includeIssueKeys, metrics, workstreamIds })] : points;
  return {
    factSet: "issue_facts", game: "stumble-guys", context: history.context,
    classificationPerspective: history.classificationPerspective,
    window: { ...history.window, granularity },
    availability: availabilityFor(outputPoints, history.availability),
    points: outputPoints, releases: history.releases, excludedIssues: history.excludedIssues,
    evidence: {
      ...history.evidence,
      ...(evaluated ? { workstreamFilter: { ...scope, countScope: "Unique eligible/context/Game-Area-selected candidate issues across the requested window, not a sum of daily snapshots." } } : {}),
      gameAreaAggregationPolicy: "SINGLE_PRIMARY_AREA",
      playerFacingPolicy: "Reader-owned classification; UNKNOWN remains explicit.",
      periodPolicy: "For period granularity, open facts are the requested window's final-day snapshot; created and resolved facts are totals of their daily events.",
    },
    unavailableReasons: [...history.unavailableReasons, ...(scope.availability !== "AVAILABLE" ? ["Workstream association is UNKNOWN for one or more eligible issues."] : [])],
  };
}

function factPoint(point, options) {
  if (point.availability !== "AVAILABLE") return { date: point.date, availability: point.availability, excludedIssueCounts: excluded(point.excludedIssues), evidence: point.evidence, unavailableReasons: point.unavailableReasons };
  const areaSelected = (point.readerIssues ?? []).filter((issue) => !options.allowedAreas || (issue.gameArea?.state === "ASSIGNED" && options.allowedAreas.has(issue.gameArea.id)));
  const scope = filterStumbleGuysWorkstreams(areaSelected, options.workstreamIds);
  const issues = scope.issues;
  if (scope.evidence.availability === "UNAVAILABLE") return { date: point.date, availability: "UNAVAILABLE", evidence: { ...point.evidence, workstreamFilter: scope.evidence }, unavailableReasons: ["Workstream evidence is unavailable for the selected IDs."], excludedIssueCounts: excluded(point.excludedIssues) };
  const open = issues.filter((issue) => isOpen(issue, point.evidence.timeBoundary.endExclusive));
  const created = issues.filter((issue) => localDate(issue.timestamps.createdAt, options.timezone) === point.date);
  const resolved = issues.filter((issue) => localDate(issue.timestamps.resolvedAt, options.timezone) === point.date);
  const wantsOpen = needsOpen(options.metrics);
  const wantsResolved = options.metrics.includes("resolved") || options.metrics.includes("resolutionOutcome");
  const output = { date: point.date, availability: scope.evidence.availability, excludedIssueCounts: excluded(point.excludedIssues), evidence: { ...point.evidence, workstreamFilter: scope.evidence }, unavailableReasons: scope.evidence.availability === "AVAILABLE" ? [] : ["Workstream associations are incomplete."] };
  if (wantsOpen) output.open = openFacts(open, point.date, options);
  if (options.metrics.includes("created")) output.created = eventFacts(created, options);
  if (wantsResolved) {
    output.resolved = eventFacts(resolved, options);
    if (options.metrics.includes("resolutionOutcome")) output.resolved.resolutionOutcomeCounts = outcomes(resolved);
  }
  if (options.metrics.includes("gameArea")) output.gameAreas = areaFacts(open, point.date, options);
  if (options.metrics.includes("playerFacing")) output.playerFacing = playerFacts(open, point.date, options);
  return output;
}

function needsOpen(metrics) { return metrics.some((metric) => ["open", "priority", "criticality", "aging"].includes(metric)); }
function openFacts(issues, date, options) {
  const output = { issueCount: issues.length, ...(options.includeIssueKeys ? { includedIssueKeys: keys(issues) } : {}) };
  if (options.metrics.includes("priority")) output.priorityCounts = priorities(issues);
  if (options.metrics.includes("criticality")) output.criticalityCounts = criticalities(issues);
  if (options.metrics.includes("aging")) {
    output.agingBuckets = ages(issues, date, options.ageBuckets, options.timezone);
    output.priorityAgeBucketCounts = priorityAgeBucketCounts(issues, date, options.ageBuckets, options.timezone);
  }
  return output;
}
function eventFacts(issues, options) { return { issueCount: issues.length, ...(options.includeIssueKeys ? { includedIssueKeys: keys(issues) } : {}) }; }

function areaFacts(issues, date, options) {
  const groups = new Map(); let unassignedIssueCount = 0;
  for (const issue of issues) {
    const area = issue.gameArea;
    if (area?.state !== "ASSIGNED") { unassignedIssueCount += 1; continue; }
    if (!groups.has(area.id)) groups.set(area.id, { id: area.id, name: area.name, issues: [] });
    groups.get(area.id).issues.push(issue);
  }
  return {
    aggregationPolicy: "SINGLE_PRIMARY_AREA",
    areas: [...groups.values()].map((group) => ({ id: group.id, name: group.name, issueCount: group.issues.length, priorityCounts: priorities(group.issues), criticalityCounts: criticalities(group.issues), agingBuckets: ages(group.issues, date, options.ageBuckets, options.timezone) })),
    unassignedIssueCount,
  };
}

function playerFacts(issues, date, options) {
  const state = (name) => issues.filter((issue) => issue.classifications.playerFacing.normalized === name);
  const playerFacing = state("PLAYER_FACING");
  return {
    playerFacingIssueCount: playerFacing.length,
    notPlayerFacingIssueCount: state("NOT_PLAYER_FACING").length,
    unknownIssueCount: state("UNKNOWN").length,
    priorityCounts: priorities(playerFacing), criticalityCounts: criticalities(playerFacing),
    agingBuckets: ages(playerFacing, date, options.ageBuckets, options.timezone),
    priorityAgeBucketCounts: priorityAgeBucketCounts(playerFacing, date, options.ageBuckets, options.timezone),
    evidence: [{ interpretation: "READER_PLAYER_FACING_TRANSLATION" }],
  };
}

function outcomes(issues) { const result = { DONE: 0, WONT_FIX: 0, BY_DESIGN: 0, DUPLICATE: 0, OTHER: 0, UNKNOWN: 0 }; for (const issue of issues) result[issue.resolutionOutcome.normalized] = (result[issue.resolutionOutcome.normalized] ?? 0) + 1; return result; }
function priorities(issues) { const result = { P0: 0, P1: 0, P2: 0, P3: 0, SUB0: 0, NONE: 0, UNKNOWN: 0 }; for (const issue of issues) { const normalized = issue.priority.original ? String(issue.priority.original).toUpperCase() : "NONE"; result[Object.hasOwn(result, normalized) ? normalized : "UNKNOWN"] += 1; } return result; }
function criticalities(issues) { const result = { CRITICAL: 0, NON_CRITICAL: 0, UNKNOWN: 0 }; for (const issue of issues) result[issue.priority.criticality] += 1; return result; }
function priorityAgeBucketCounts(issues, date, buckets, timezone) {
  const result = Object.fromEntries(Object.keys(priorities([])).map((priority) => [priority, Object.fromEntries(buckets.map((bucket) => [bucket.id, 0]))]));
  for (const issue of issues) {
    const createdDate = localDate(issue.timestamps.createdAt, timezone);
    if (!createdDate) continue;
    const bucket = buckets.find((candidate) => {
      const days = calendarDaysBetween(createdDate, date);
      return days >= candidate.minDays && (candidate.maxDaysExclusive == null || days < candidate.maxDaysExclusive);
    });
    if (bucket) result[priorityKey(issue)][bucket.id] += 1;
  }
  return result;
}
function priorityKey(issue) { const normalized = issue.priority.original ? String(issue.priority.original).toUpperCase() : "NONE"; return Object.hasOwn(priorities([]), normalized) ? normalized : "UNKNOWN"; }
function ages(issues, date, buckets, timezone) {
  const result = Object.fromEntries(buckets.map((bucket) => [bucket.id, 0]));
  for (const issue of issues) {
    const createdDate = localDate(issue.timestamps.createdAt, timezone);
    if (!createdDate) continue;
    const days = calendarDaysBetween(createdDate, date);
    const bucket = buckets.find((candidate) => days >= candidate.minDays && (candidate.maxDaysExclusive == null || days < candidate.maxDaysExclusive));
    if (bucket) result[bucket.id] += 1;
  }
  return result;
}
function isOpen(issue, endExclusive) { const created = Date.parse(issue.timestamps.createdAt); const resolved = issue.timestamps.resolvedAt ? Date.parse(issue.timestamps.resolvedAt) : null; return !Number.isNaN(created) && created < Date.parse(endExclusive) && (!resolved || resolved >= Date.parse(endExclusive)); }
function localDate(value, timezone) { if (!value || Number.isNaN(Date.parse(value))) return null; const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value)); const part = (type) => parts.find((entry) => entry.type === type)?.value; return `${part("year")}-${part("month")}-${part("day")}`; }
function calendarDaysBetween(from, to) { return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000); }
function keys(issues) { return issues.map((issue) => issue.source.issueKey); }
function excluded(values = []) { return { ineligible: values.filter((value) => /eligible/i.test(value.reason)).length, unknownContext: values.filter((value) => /UNKNOWN|context/i.test(value.reason)).length }; }

function periodPoint(points, options) {
  const available = points.filter((point) => point.availability !== "UNAVAILABLE");
  if (!available.length) return { date: null, availability: "UNAVAILABLE", unavailableReasons: [...new Set(points.flatMap((point) => point.unavailableReasons ?? []))] };
  const last = available.at(-1);
  const output = { ...last, availability: options.workstreamIds !== undefined && points.some((point) => point.availability !== "AVAILABLE") ? "PARTIALLY_AVAILABLE" : last.availability, date: null, period: { from: available[0].date, to: last.date } };
  if (output.created) output.created = sumEvents(available, "created", options);
  if (output.resolved) {
    output.resolved = sumEvents(available, "resolved", options);
    if (options.metrics.includes("resolutionOutcome")) output.resolved.resolutionOutcomeCounts = sumOutcomes(available);
  }
  return output;
}
function sumEvents(points, field, options) { const includedIssueKeys = points.flatMap((point) => point[field]?.includedIssueKeys ?? []); return { issueCount: points.reduce((total, point) => total + (point[field]?.issueCount ?? 0), 0), ...(options.includeIssueKeys ? { includedIssueKeys } : {}) }; }
function sumOutcomes(points) { const result = { DONE: 0, WONT_FIX: 0, BY_DESIGN: 0, DUPLICATE: 0, OTHER: 0, UNKNOWN: 0 }; for (const point of points) for (const key of Object.keys(result)) result[key] += point.resolved?.resolutionOutcomeCounts?.[key] ?? 0; return result; }
function availabilityFor(points, inherited) { if (inherited === "UNAVAILABLE" || !points.some((point) => point.availability !== "UNAVAILABLE")) return "UNAVAILABLE"; return points.some((point) => point.availability !== "AVAILABLE") || inherited === "PARTIALLY_AVAILABLE" ? "PARTIALLY_AVAILABLE" : "AVAILABLE"; }
function validateFactsRequest({ ageBuckets, gameAreaIds, granularity, metrics }) {
  if (!["day", "period"].includes(granularity)) return "granularity must be day or period.";
  if (!Array.isArray(metrics) || !metrics.length || metrics.some((metric) => !supportedMetrics.has(metric))) return "metrics must contain only supported factual metrics.";
  if (!Array.isArray(ageBuckets) || ageBuckets.some((bucket) => !bucket?.id || !Number.isFinite(bucket.minDays) || (bucket.maxDaysExclusive != null && (!Number.isFinite(bucket.maxDaysExclusive) || bucket.maxDaysExclusive <= bucket.minDays)))) return "ageBuckets must contain stable IDs, minDays, and valid optional maxDaysExclusive.";
  if (new Set(ageBuckets.map((bucket) => bucket.id)).size !== ageBuckets.length) return "ageBuckets must use unique IDs.";
  if (gameAreaIds !== null && (!Array.isArray(gameAreaIds) || !gameAreaIds.length || gameAreaIds.some((id) => typeof id !== "string"))) return "gameAreaIds must be a non-empty array of Reader-issued IDs when supplied.";
  return null;
}
function unavailable(request, reason) { return { factSet: "issue_facts", game: "stumble-guys", context: request.context ?? null, classificationPerspective: request.classificationPerspective ?? "CURRENT", window: { from: request.from ?? null, to: request.to ?? null, timezone: request.timezone ?? null, granularity: request.granularity ?? null }, availability: "UNAVAILABLE", points: [], releases: [], evidence: {}, unavailableReasons: [reason] }; }
