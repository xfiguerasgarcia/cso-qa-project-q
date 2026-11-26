import { STUMBLE_GUYS_SPACE } from "../config/stumble-guys.js";
import { isWithinReportingWindow, resolveReportingWindow } from "../time-boundaries.js";
import { translateStumbleGuysIssue } from "./stumble-guys.js";
import { getStumbleGuysRequestDefinition, translateLifecycleEvents } from "./stumble-guys-space-capabilities.js";

const contexts = new Set(["DEV", "LIVE"]);
const metrics = new Set(["completed", "reopened", "timeToReopen"]);

/** Source-backed, factual lifecycle events for one Reader-selected context. */
export async function requestStumbleGuysLifecycleFacts({ context, from, to, granularity = "day", metrics: requestedMetrics = ["completed", "reopened", "timeToReopen"], timezone = STUMBLE_GUYS_SPACE.reportingTimezone, classificationPerspective = "CURRENT", includeIssueKeys = false, pageSize = 500, changelogPageSize = 100 } = {}, source) {
  const request = { context, from, to, granularity, metrics: requestedMetrics, timezone, classificationPerspective, includeIssueKeys, pageSize, changelogPageSize };
  const reasons = validate(request);
  if (reasons.length) return unavailable(request, reasons);
  if (!source || typeof source.fetchIssues !== "function") return unavailable(request, ["An authorized Jira source with fetchIssues is required."]);
  if (typeof source.fetchIssueChangelog !== "function" || source.hasIssueChangelogTransport === false) return unavailable(request, ["An authorized Jira source with fetchIssueChangelog is required."]);

  const window = resolveReportingWindow({ startDate: from, endDate: to, timezone });
  let historicalVersionStates = [];
  if (classificationPerspective === "HISTORICAL") {
    try { historicalVersionStates = await source.fetchHistoricalVersionStates({ game: "stumble-guys", projectKey: "SPACE", from, to, granularity: "day" }); }
    catch (error) { return unavailable(request, [`Historical release-state evidence is unavailable: ${error.message}`]); }
    if (!Array.isArray(historicalVersionStates)) return unavailable(request, ["Historical version-state source must return an array."]);
  }
  const definition = getStumbleGuysRequestDefinition({ useCase: "lifecycle-facts", includeResolved: true, updatedFrom: from, updatedBeforeExclusive: window.endExclusiveDate, reportingTimezone: timezone });
  let rawIssues;
  try { rawIssues = await source.fetchIssues({ jql: definition.jql, fields: definition.fields, pageSize }); }
  catch (error) { return unavailable(request, [`Issue source is unavailable: ${error.message}`], { requestDefinition: definition }); }
  if (!Array.isArray(rawIssues)) return unavailable(request, ["Issue source did not return an issue array."], { requestDefinition: definition });

  const current = rawIssues.map((raw) => ({ raw, issue: translateStumbleGuysIssue(raw) }));
  const excludedIssueCounts = {
    ineligible: current.filter(({ issue }) => issue.eligibility.value !== "ELIGIBLE").length,
    unknownContext: current.filter(({ issue }) => issue.eligibility.value === "ELIGIBLE" && issue.environment === "UNKNOWN").length,
  };
  const candidateKeys = new Set();
  const candidates = current.filter(({ issue }) => issue.eligibility.value === "ELIGIBLE" && (
    classificationPerspective === "HISTORICAL" || issue.environment === context
  ) && !candidateKeys.has(issue.source.issueKey) && candidateKeys.add(issue.source.issueKey));
  const changelogResults = await boundedMap(candidates, 5, async ({ raw, issue }) => {
    try {
      const histories = await source.fetchIssueChangelog({ game: "stumble-guys", issueKey: issue.source.issueKey, pageSize: changelogPageSize });
      if (!Array.isArray(histories)) throw new TypeError("changelog source did not return an array");
      return { raw, issue, histories };
    } catch (error) {
      return { raw, issue, error: `Changelog evidence is unavailable for ${issue.source.issueKey}: ${error.message}` };
    }
  });
  const failures = changelogResults.filter((result) => result.error);
  const pointData = new Map(dates(from, to).map((date) => [date, { completed: [], reopened: [], unavailableReopens: [], unavailableReasons: [] }]));
  const globalReasons = failures.map((result) => result.error);

  for (const result of changelogResults.filter((value) => !value.error)) {
    const events = translateLifecycleEvents({ ...result.raw, changelog: { histories: result.histories } }).events.map((event) => ({ ...event, issueKey: result.issue.source.issueKey }));
    const classifiedEvents = classifyEvents(events, result.raw, result.issue, { context, classificationPerspective, historicalVersionStates, timezone });
    for (const entry of classifiedEvents) {
      if (entry.reason) {
        globalReasons.push(entry.reason);
        continue;
      }
      if (!isWithinReportingWindow(entry.event.timestamp, window)) continue;
      const date = localDate(entry.event.timestamp, timezone);
      const point = pointData.get(date);
      if (!point) continue;
      if (entry.event.type === "COMPLETED") point.completed.push(entry.event);
      if (entry.event.type === "REOPENED") point.reopened.push({ event: entry.event, allEvents: classifiedEvents.filter((candidate) => !candidate.reason).map((candidate) => candidate.event) });
    }
  }

  const points = [...pointData.entries()].map(([date, data]) => point(date, data, { requestedMetrics, includeIssueKeys, partial: failures.length > 0 || globalReasons.length > 0, unavailableReasons: [...new Set(globalReasons)] }));
  const outputPoints = granularity === "period" ? [period(points, { requestedMetrics, includeIssueKeys })] : points;
  const availability = failures.length || globalReasons.length ? candidates.length === failures.length ? "UNAVAILABLE" : "PARTIALLY_AVAILABLE" : "AVAILABLE";
  return {
    factSet: "lifecycle_facts", game: "stumble-guys", context, classificationPerspective,
    window: { from, to, timezone, granularity }, availability, points: outputPoints, excludedIssueCounts,
    unavailableReasons: [...new Set(globalReasons)],
    evidence: {
      capabilityVersion: definition.capabilityVersion,
      lifecyclePolicy: "Status change to Closed is COMPLETED; status change from Closed to a non-Closed status is REOPENED. Time to reopen uses the latest preceding completion for the same issue.",
      source: { system: "Jira", requestDefinition: definition, candidateIssueCount: candidates.length, changelogIssueCount: changelogResults.length },
    },
  };
}

function classifyEvents(events, raw, currentIssue, { context, classificationPerspective, historicalVersionStates, timezone }) {
  return events.map((event) => {
    const date = localDate(event.timestamp, timezone);
    if (!date) return { event, reason: `Lifecycle event timestamp is invalid or unavailable for ${currentIssue.source.issueKey}.` };
    const issue = classificationPerspective === "HISTORICAL"
      ? translateStumbleGuysIssue(raw, { asOf: date, historicalVersionStates, historicalMode: "exact" })
      : currentIssue;
    if (issue.environment === "UNKNOWN") return { event, reason: `Classification UNKNOWN for ${currentIssue.source.issueKey} on ${date}.` };
    if (issue.environment !== context) return { event, reason: null, excluded: true };
    return { event, reason: null };
  }).filter((entry) => !entry.excluded);
}

function point(date, data, options) {
  const output = { date, availability: options.partial ? "PARTIALLY_AVAILABLE" : "AVAILABLE", unavailableReasons: options.partial ? options.unavailableReasons : [], evidence: [{ interpretation: "READER_LIFECYCLE_EVENT_TRANSLATION" }] };
  if (options.requestedMetrics.includes("completed")) output.completed = eventCount(data.completed, options.includeIssueKeys);
  if (options.requestedMetrics.includes("reopened") || options.requestedMetrics.includes("timeToReopen")) {
    const durations = data.reopened.map((entry) => duration(entry.event, entry.allEvents));
    output.reopened = eventCount(data.reopened.map((entry) => entry.event), options.includeIssueKeys);
    if (options.requestedMetrics.includes("timeToReopen")) output.reopened.timeToReopen = durationFacts(durations);
  }
  return output;
}

function period(points, options) {
  const output = { date: null, period: { from: points[0]?.date ?? null, to: points.at(-1)?.date ?? null }, availability: points.some((value) => value.availability === "PARTIALLY_AVAILABLE") ? "PARTIALLY_AVAILABLE" : "AVAILABLE", unavailableReasons: [...new Set(points.flatMap((value) => value.unavailableReasons))], evidence: [{ interpretation: "SUM_OF_DAILY_LIFECYCLE_EVENTS" }] };
  if (options.requestedMetrics.includes("completed")) output.completed = sumEvents(points, "completed", options.includeIssueKeys);
  if (options.requestedMetrics.includes("reopened") || options.requestedMetrics.includes("timeToReopen")) {
    output.reopened = sumEvents(points, "reopened", options.includeIssueKeys);
    if (options.requestedMetrics.includes("timeToReopen")) output.reopened.timeToReopen = sumDurations(points);
  }
  return output;
}

function eventCount(events, includeIssueKeys) { return { issueCount: events.length, ...(includeIssueKeys ? { includedIssueKeys: events.map((event) => event.issueKey) } : {}) }; }
function duration(reopened, events) {
  const reopenedAt = Date.parse(reopened.timestamp);
  if (Number.isNaN(reopenedAt)) return { state: "UNAVAILABLE", reason: "reopened timestamp is invalid or unavailable" };
  const completion = events.filter((event) => event.type === "COMPLETED" && Date.parse(event.timestamp) < reopenedAt).sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))[0];
  if (!completion) return { state: "UNAVAILABLE", reason: "no valid preceding completion is available" };
  const completedAt = Date.parse(completion.timestamp);
  if (Number.isNaN(completedAt)) return { state: "UNAVAILABLE", reason: "preceding completion timestamp is invalid or unavailable" };
  return { state: "AVAILABLE", hours: round((reopenedAt - completedAt) / 3_600_000) };
}
function durationFacts(durations) { const measured = durations.filter((value) => value.state === "AVAILABLE"); const unavailable = durations.filter((value) => value.state !== "AVAILABLE"); return { measuredEventCount: measured.length, unavailableEventCount: unavailable.length, totalHours: round(measured.reduce((total, value) => total + value.hours, 0)), ...(unavailable.length ? { unavailableReasons: [...new Set(unavailable.map((value) => value.reason))] } : {}) }; }
function sumEvents(points, field, includeIssueKeys) { const keys = points.flatMap((point) => point[field]?.includedIssueKeys ?? []); return { issueCount: points.reduce((total, point) => total + (point[field]?.issueCount ?? 0), 0), ...(includeIssueKeys ? { includedIssueKeys: keys } : {}) }; }
function sumDurations(points) { const values = points.map((point) => point.reopened?.timeToReopen).filter(Boolean); return { measuredEventCount: values.reduce((total, value) => total + value.measuredEventCount, 0), unavailableEventCount: values.reduce((total, value) => total + value.unavailableEventCount, 0), totalHours: round(values.reduce((total, value) => total + value.totalHours, 0)) }; }
async function boundedMap(values, concurrency, mapper) { const output = new Array(values.length); let index = 0; await Promise.all(Array.from({ length: Math.min(concurrency, values.length) }, async () => { while (index < values.length) { const current = index++; output[current] = await mapper(values[current]); } })); return output; }
function dates(from, to) { const output = []; for (let value = Date.parse(`${from}T00:00:00Z`); value <= Date.parse(`${to}T00:00:00Z`); value += 86_400_000) output.push(new Date(value).toISOString().slice(0, 10)); return output; }
function localDate(value, timezone) { if (!value || Number.isNaN(Date.parse(value))) return null; const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value)); const part = (type) => parts.find((entry) => entry.type === type)?.value; return `${part("year")}-${part("month")}-${part("day")}`; }
function round(value) { return Math.round(value * 100) / 100; }
function validate({ context, from, to, granularity, metrics: requestedMetrics, timezone, classificationPerspective, pageSize, changelogPageSize }) { const reasons = []; if (!contexts.has(context)) reasons.push("context must be DEV or LIVE."); if (!date(from) || !date(to)) reasons.push("from and to must be YYYY-MM-DD."); if (date(from) && date(to) && from > to) reasons.push("from must be on or before to."); if (!["day", "period"].includes(granularity)) reasons.push("granularity must be day or period."); if (!Array.isArray(requestedMetrics) || !requestedMetrics.length || requestedMetrics.some((metric) => !metrics.has(metric))) reasons.push("metrics must contain completed, reopened, and/or timeToReopen."); if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 1000) reasons.push("pageSize must be an integer from 1 to 1000."); if (!Number.isInteger(changelogPageSize) || changelogPageSize < 1 || changelogPageSize > 1000) reasons.push("changelogPageSize must be an integer from 1 to 1000."); if (!["CURRENT", "HISTORICAL"].includes(classificationPerspective)) reasons.push("classificationPerspective must be CURRENT or HISTORICAL."); try { resolveReportingWindow({ startDate: from, endDate: to, timezone }); } catch (error) { reasons.push(`timezone or date window is invalid: ${error.message}`); } return reasons; }
function unavailable(request, unavailableReasons, source = {}) { return { factSet: "lifecycle_facts", game: "stumble-guys", context: request.context ?? null, classificationPerspective: request.classificationPerspective ?? "CURRENT", window: { from: request.from ?? null, to: request.to ?? null, timezone: request.timezone ?? null, granularity: request.granularity ?? null }, availability: "UNAVAILABLE", points: [], excludedIssueCounts: { ineligible: 0, unknownContext: 0 }, unavailableReasons, evidence: { source } }; }
function date(value) { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value); }
