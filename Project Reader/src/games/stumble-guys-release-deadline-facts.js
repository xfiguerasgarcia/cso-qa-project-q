import { combineAvailability } from "../workstreams.js";
import { STUMBLE_GUYS_WORKSTREAM_TAXONOMY_VERSION } from "./stumble-guys-workstreams.js";
import { STUMBLE_GUYS_SPACE } from "../config/stumble-guys.js";
import { resolveReportingWindow } from "../time-boundaries.js";
import { requestStumbleGuysReleaseIssueSubset } from "./stumble-guys-releases.js";

const deadlines = new Set(["RELEASE_DATE", "LOCKDOWN_DATE"]);
const DEFAULT_CHANGELOG_CONCURRENCY = 8;
const DEADLINE_CACHE_TTL_MS = 5 * 60_000;
const deadlineCache = new WeakMap();

/**
 * Factual completion state for the Reader-owned selected-release cohort at a
 * release or lockdown local-midnight deadline. Current issue state and final
 * resolutiondate are never used as substitutes for historical status evidence.
 */
export async function requestStumbleGuysReleaseDeadlineFacts({ releaseId, deadline, includeIssueKeys = false, timezone = STUMBLE_GUYS_SPACE.reportingTimezone, pageSize, changelogPageSize = 100, changelogConcurrency = DEFAULT_CHANGELOG_CONCURRENCY, cacheTtlMs = DEADLINE_CACHE_TTL_MS, workstreamIds } = {}, source) {
  const request = { releaseId, deadline, includeIssueKeys, timezone, pageSize, changelogPageSize, changelogConcurrency, cacheTtlMs, workstreamIds };
  const validation = validate(request);
  if (validation.length) return unavailable(request, null, validation);
  if (!source || typeof source.fetchIssues !== "function") return unavailable(request, null, ["An authorized Jira source with fetchIssues is required."]);
  if (typeof source.fetchIssueChangelog !== "function" || source.hasIssueChangelogTransport === false) return unavailable(request, null, ["An authorized Jira source with fetchIssueChangelog is required."]);
  const cacheKey = `${releaseId}|${deadline}|${timezone}|${pageSize ?? "default"}|${changelogPageSize}|${STUMBLE_GUYS_WORKSTREAM_TAXONOMY_VERSION}|${workstreamIds === undefined ? "ALL" : JSON.stringify([...new Set(workstreamIds)].sort())}`;
  if (!includeIssueKeys && cacheTtlMs > 0) {
    const cached = deadlineCache.get(source)?.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return { ...cached.value, evidence: { ...cached.value.evidence, cache: { state: "HIT", expiresAt: new Date(cached.expiresAt).toISOString() } } };
  }

  const cohort = deadline === "RELEASE_DATE" ? "PRE_RELEASE_DEFECTS" : "DEV_DEFECTS";
  const subset = await requestStumbleGuysReleaseIssueSubset({ releaseId, cohort, pageSize, workstreamIds }, source);
  const release = compactRelease(subset.release);
  if (subset.availability === "UNAVAILABLE") return unavailable(request, release, subset.unavailableReasons, subset.evidence);
  const deadlineDate = deadline === "RELEASE_DATE" ? release.releaseDate : release.lockdownDate;
  if (!date(deadlineDate)) return unavailable(request, release, [`${deadline === "RELEASE_DATE" ? "Release" : "Lockdown"} date is unavailable or invalid.`], subset.evidence);

  let deadlineWindow;
  try { deadlineWindow = resolveReportingWindow({ startDate: deadlineDate, endDate: deadlineDate, timezone }); }
  catch (error) { return unavailable(request, release, [`Deadline boundary is unavailable: ${error.message}`], subset.evidence); }

  const results = await mapWithConcurrency(subset.issues, changelogConcurrency, async (issue) => {
    try {
      const histories = await source.fetchIssueChangelog({ game: "stumble-guys", issueKey: issue.source.issueKey, pageSize: changelogPageSize });
      return { issue, decision: stateAtDeadline(histories, deadlineWindow.startInclusive) };
    } catch (error) {
      return { issue, decision: transportUnavailable(error) };
    }
  });
  const resolved = results.filter((entry) => entry.decision.state === "RESOLVED");
  const unresolved = results.filter((entry) => entry.decision.state === "UNRESOLVED");
  const unavailableResults = results.filter((entry) => entry.decision.state === "UNAVAILABLE");
  const unavailableReasons = [...new Set(unavailableResults.map((entry) => diagnosticReason(entry, includeIssueKeys)))];
  const historyAvailability = unavailableResults.length === results.length && results.length > 0
    ? "UNAVAILABLE"
    : unavailableResults.length ? "PARTIALLY_AVAILABLE" : "AVAILABLE";
  const availability = combineAvailability(historyAvailability, subset.availability);
  const response = {
    factSet: "release_deadline_facts", game: "stumble-guys", availability,
    release,
    deadline: { type: deadline, date: deadlineDate, timezone, startInclusive: deadlineWindow.startInclusive },
    totalIssueCount: results.length,
    resolvedByDeadlineCount: resolved.length,
    unresolvedAtDeadlineCount: unresolved.length,
    unavailableIssueCount: unavailableResults.length,
    ...(includeIssueKeys ? {
      resolvedByDeadlineIssueKeys: resolved.map(({ issue }) => issue.source.issueKey),
      unresolvedAtDeadlineIssueKeys: unresolved.map(({ issue }) => issue.source.issueKey),
      unavailableIssueKeys: unavailableResults.map(({ issue }) => issue.source.issueKey),
    } : {}),
    unavailableReasons: [...unavailableReasons, ...subset.unavailableReasons],
    evidence: {
      workstreamFilter: subset.evidence.workstreamFilter,
      capabilityVersion: subset.evidence?.source?.requestDefinition?.capabilityVersion ?? null,
      selectionPolicy: deadline === "RELEASE_DATE"
        ? "Eligible selected-release issues created before the selected release date."
        : "Eligible selected-release issues created before the selected approved lockdown date.",
      historicalStatusPolicy: "Status at the local-midnight deadline is reconstructed from complete Jira status-change history; current status and final resolutiondate are not substitutes.",
      changelogRetrievalPolicy: { concurrency: changelogConcurrency, sourceRetryPolicy: "Reader source retries retryable Jira failures with backoff before returning a categorized unavailable result." },
      releaseSubset: { cohort, evidence: subset.evidence },
    },
  };
  if (!includeIssueKeys && cacheTtlMs > 0) {
    const entries = deadlineCache.get(source) ?? new Map();
    entries.set(cacheKey, { expiresAt: Date.now() + cacheTtlMs, value: response });
    deadlineCache.set(source, entries);
  }
  return response;
}

function stateAtDeadline(histories, deadlineInstant) {
  if (!Array.isArray(histories)) return { state: "UNAVAILABLE", reason: "Historical status evidence is unavailable." };
  const deadlineMs = Date.parse(deadlineInstant);
  if (Number.isNaN(deadlineMs)) return { state: "UNAVAILABLE", reason: "Deadline boundary is invalid." };
  const events = histories.flatMap((history) => (history?.items ?? []).filter((item) => item.field === "status").map((item) => ({ at: Date.parse(history.created), from: item.fromString ?? null, to: item.toString ?? null })));
  if (!events.length) return { state: "UNAVAILABLE", reason: "No Jira status-change history is available to establish the deadline state." };
  if (events.some((event) => Number.isNaN(event.at))) return { state: "UNAVAILABLE", reason: "A Jira status-change timestamp is invalid or unavailable." };
  events.sort((a, b) => a.at - b.at);
  const before = events.filter((event) => event.at <= deadlineMs).at(-1);
  const after = events.find((event) => event.at > deadlineMs);
  const status = before ? before.to : after?.from ?? null;
  if (!status) return { state: "UNAVAILABLE", reason: "Jira status history does not provide a state at the deadline." };
  return { state: status === "Closed" ? "RESOLVED" : "UNRESOLVED", evidence: { deadlineInstant, status, matchedEvent: before ?? after } };
}

function compactRelease(release) { return { id: release?.id ?? null, name: release?.name ?? null, releaseDate: dateOnly(release?.releaseDate), lockdownDate: dateOnly(release?.lockdownDate) }; }
function diagnosticReason(entry, includeIssueKeys) { return includeIssueKeys ? `${entry.issue.source.issueKey}: ${entry.decision.reason}` : entry.decision.reason; }
function transportUnavailable(error) { const status = Number(error?.status); const category = status === 429 ? "RATE_LIMIT_OR_RETRY_EXHAUSTED" : status === 401 || status === 403 ? "PERMISSION" : error?.name === "AbortError" ? "TIMEOUT" : status >= 500 ? "JIRA_SERVER_OR_RETRY_EXHAUSTED" : "CHANGELOG_TRANSPORT_FAILURE"; return { state: "UNAVAILABLE", reason: `${category}: ${safeErrorMessage(error)}`, evidence: { category, status: Number.isFinite(status) ? status : null } }; }
function safeErrorMessage(error) { const message = String(error?.message ?? "changelog request failed"); return message.replace(/Basic\s+[A-Za-z0-9+/=]+/g, "[redacted]").slice(0, 240); }
async function mapWithConcurrency(items, concurrency, mapper) { const output = new Array(items.length); let cursor = 0; const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => { while (true) { const index = cursor; cursor += 1; if (index >= items.length) return; output[index] = await mapper(items[index]); } }); await Promise.all(workers); return output; }
function validate({ releaseId, deadline, includeIssueKeys, timezone, pageSize, changelogPageSize, changelogConcurrency, cacheTtlMs }) { const reasons = []; if (!releaseId) reasons.push("releaseId is required."); if (!deadlines.has(deadline)) reasons.push("deadline must be RELEASE_DATE or LOCKDOWN_DATE."); if (typeof includeIssueKeys !== "boolean") reasons.push("includeIssueKeys must be boolean."); if (pageSize != null && (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 1000)) reasons.push("pageSize must be an integer from 1 to 1000."); if (!Number.isInteger(changelogPageSize) || changelogPageSize < 1 || changelogPageSize > 1000) reasons.push("changelogPageSize must be an integer from 1 to 1000."); if (!Number.isInteger(changelogConcurrency) || changelogConcurrency < 1 || changelogConcurrency > 50) reasons.push("changelogConcurrency must be an integer from 1 to 50."); if (!Number.isInteger(cacheTtlMs) || cacheTtlMs < 0) reasons.push("cacheTtlMs must be a non-negative integer."); try { new Intl.DateTimeFormat("en-CA", { timeZone: timezone }); } catch { reasons.push("timezone is invalid."); } return reasons; }
function unavailable(request, release, unavailableReasons, source = {}) { return { factSet: "release_deadline_facts", game: "stumble-guys", availability: "UNAVAILABLE", release: release ?? compactRelease(), deadline: { type: request.deadline ?? null, date: null, timezone: request.timezone ?? null, startInclusive: null }, totalIssueCount: source.workstreamFilter?.availability === "UNAVAILABLE" ? null : 0, resolvedByDeadlineCount: source.workstreamFilter?.availability === "UNAVAILABLE" ? null : 0, unresolvedAtDeadlineCount: source.workstreamFilter?.availability === "UNAVAILABLE" ? null : 0, unavailableIssueCount: source.workstreamFilter?.availability === "UNAVAILABLE" ? null : 0, unavailableReasons, evidence: { releaseSubset: source } }; }
function date(value) { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value); }
function dateOnly(value) { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null; }
