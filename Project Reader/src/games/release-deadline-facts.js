import { resolveReportingWindow } from "../time-boundaries.js";

/** Build deadline readings from an adapter-owned cohort and workflow policy. */
export function createReleaseDeadlineFacts({ game, timezone: defaultTimezone, capabilityVersion, requestReleaseIssueSubset, completedStatuses }) {
  return async function requestReleaseDeadlineFacts(request = {}, source) {
    const { releaseId, deadline, includeIssueKeys = false, timezone = defaultTimezone, pageSize, changelogPageSize = 100, changelogConcurrency = 8 } = request;
    const requested = { releaseId, deadline, timezone };
    const unavailable = (reasons, release = null, releaseSubset = {}) => ({
      factSet: "release_deadline_facts", game, availability: "UNAVAILABLE",
      release: release ?? { id: releaseId ?? null, name: null, releaseDate: null, lockdownDate: null },
      deadline: { type: deadline ?? null, date: null, timezone, startInclusive: null },
      totalIssueCount: 0, resolvedByDeadlineCount: 0, unresolvedAtDeadlineCount: 0, unavailableIssueCount: 0,
      unavailableReasons: reasons, evidence: { capabilityVersion, releaseSubset },
    });
    const reasons = validate({ ...requested, includeIssueKeys, pageSize, changelogPageSize, changelogConcurrency }, request);
    if (reasons.length) return unavailable(reasons);
    if (!source || typeof source.fetchIssues !== "function" || typeof source.fetchIssueChangelog !== "function" || source.hasIssueChangelogTransport === false) return unavailable(["An authorized Jira source with fetchIssues and complete fetchIssueChangelog is required."]);

    const cohort = deadline === "RELEASE_DATE" ? "PRE_RELEASE_DEFECTS" : "DEV_DEFECTS";
    let subset;
    try { subset = await requestReleaseIssueSubset({ releaseId, cohort, pageSize, timezone }, source); }
    catch { return unavailable(["Release cohort source is unavailable."]); }
    if (subset?.availability !== "AVAILABLE") return unavailable(subset?.unavailableReasons ?? ["Selected release cohort is unavailable."], subset?.release, subset?.evidence);
    const release = subset.release;
    const deadlineDate = deadline === "RELEASE_DATE" ? release?.releaseDate : release?.lockdownDate;
    if (!validDate(deadlineDate)) return unavailable(["Selected deadline date is unavailable or invalid."], release, subset.evidence);
    if (!Array.isArray(subset.issues)) return unavailable(["Release cohort did not return an issue array."], release, subset.evidence);
    let boundary;
    try { boundary = resolveReportingWindow({ startDate: deadlineDate, endDate: deadlineDate, timezone }).startInclusive; }
    catch { return unavailable(["Deadline boundary is unavailable."], release, subset.evidence); }

    const results = await mapWithConcurrency(subset.issues, changelogConcurrency, async (issue) => {
      let decision;
      try {
        const histories = await source.fetchIssueChangelog({ game, issueKey: issue.source.issueKey, pageSize: changelogPageSize });
        decision = stateAtDeadline(histories, boundary, completedStatuses);
      } catch (error) { decision = historyFailure(error); }
      return { key: issue.source.issueKey, ...decision };
    });
    const resolved = results.filter((result) => result.state === "RESOLVED");
    const unresolved = results.filter((result) => result.state === "UNRESOLVED");
    const missing = results.filter((result) => result.state === "UNAVAILABLE");
    return {
      factSet: "release_deadline_facts", game,
      availability: missing.length === results.length && results.length ? "UNAVAILABLE" : missing.length ? "PARTIALLY_AVAILABLE" : "AVAILABLE",
      release, deadline: { type: deadline, date: deadlineDate, timezone, startInclusive: boundary },
      totalIssueCount: results.length, resolvedByDeadlineCount: resolved.length, unresolvedAtDeadlineCount: unresolved.length, unavailableIssueCount: missing.length,
      ...(includeIssueKeys ? {
        resolvedByDeadlineIssueKeys: resolved.map((result) => result.key),
        unresolvedAtDeadlineIssueKeys: unresolved.map((result) => result.key),
        unavailableIssueKeys: missing.map((result) => result.key),
      } : {}),
      unavailableReasons: [...new Set(missing.map((result) => includeIssueKeys ? `${result.key}: ${result.reason}` : result.reason))],
      evidence: {
        capabilityVersion,
        selectionPolicy: "Eligible exact selected-release Affects Version issues created before the selected deadline date; patch families are not expanded.",
        historicalStatusPolicy: "State at local midnight at the start of the deadline date is reconstructed from complete Jira status history. Current status and final resolutiondate are not substitutes.",
        completedStatuses: [...completedStatuses],
        changelogRetrievalPolicy: { concurrency: changelogConcurrency, pageSize: changelogPageSize, sourceRetryPolicy: "Reader source paginates history and retries retryable Jira failures before returning an unavailable result." },
        releaseSubset: { cohort, evidence: subset.evidence },
        ...(includeIssueKeys ? { issueDecisions: results } : {}),
      },
    };
  };
}

function stateAtDeadline(histories, boundary, completedStatuses) {
  if (!Array.isArray(histories) || histories.some((history) => !Array.isArray(history?.items))) return no("Complete Jira status-change history is unavailable.");
  const events = histories.flatMap((history) => history.items.filter((item) => item?.field === "status").map((item) => ({ at: Date.parse(history.created), from: item.fromString ?? null, to: item.toString ?? null })));
  if (!events.length) return no("No Jira status-change history establishes the deadline state.");
  if (events.some((event) => !Number.isFinite(event.at))) return no("A Jira status-change timestamp is invalid or unavailable.");
  events.sort((a, b) => a.at - b.at);
  const instant = Date.parse(boundary);
  const before = events.filter((event) => event.at <= instant).at(-1);
  const after = events.find((event) => event.at > instant);
  const status = before ? before.to : after?.from;
  if (typeof status !== "string" || !status.trim()) return no("Jira status history does not provide a state at the deadline.");
  return { state: completedStatuses.has(status) ? "RESOLVED" : "UNRESOLVED", evidence: { status, deadlineInstant: boundary, matchedEvent: before ?? after } };
}
function no(reason) { return { state: "UNAVAILABLE", reason }; }
function historyFailure(error) {
  const status = Number(error?.status);
  const category = status === 429 ? "RATE_LIMIT_OR_RETRY_EXHAUSTED" : [401, 403].includes(status) ? "PERMISSION" : error?.name === "AbortError" ? "TIMEOUT" : status >= 500 ? "JIRA_SERVER_OR_RETRY_EXHAUSTED" : "CHANGELOG_TRANSPORT_FAILURE";
  return no(`${category}: Jira status history could not be retrieved.`);
}
function validDate(value) { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value; }
function validate(request, raw) {
  const reasons = [];
  const allowed = new Set(["releaseId", "deadline", "includeIssueKeys", "timezone", "pageSize", "changelogPageSize", "changelogConcurrency"]);
  if (Object.keys(raw).some((key) => !allowed.has(key))) reasons.push("Unsupported release deadline request parameter.");
  if (!request.releaseId || !["string", "number"].includes(typeof request.releaseId)) reasons.push("releaseId is required.");
  if (!["RELEASE_DATE", "LOCKDOWN_DATE"].includes(request.deadline)) reasons.push("deadline must be RELEASE_DATE or LOCKDOWN_DATE.");
  if (typeof request.includeIssueKeys !== "boolean") reasons.push("includeIssueKeys must be boolean.");
  for (const [key, maximum] of [["pageSize", 1000], ["changelogPageSize", 1000], ["changelogConcurrency", 50]]) {
    if (key === "pageSize" && request[key] === undefined) continue;
    if (!Number.isInteger(request[key]) || request[key] < 1 || request[key] > maximum) reasons.push(`${key} must be an integer from 1 to ${maximum}.`);
  }
  try { new Intl.DateTimeFormat("en-CA", { timeZone: request.timezone }); } catch { reasons.push("timezone is invalid."); }
  return reasons;
}
async function mapWithConcurrency(items, concurrency, mapper) {
  const output = new Array(items.length); let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) { const index = cursor++; output[index] = await mapper(items[index]); }
  }));
  return output;
}
