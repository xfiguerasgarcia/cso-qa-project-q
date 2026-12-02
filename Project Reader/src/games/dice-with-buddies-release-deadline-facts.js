import { DICE_WITH_BUDDIES_CAPABILITY_VERSION } from "./dice-with-buddies-capabilities.js";
import { DICE_WITH_BUDDIES } from "../config/dice-with-buddies.js";
import { resolveReportingWindow } from "../time-boundaries.js";
import { diceReleaseKind, requestDiceWithBuddiesReleaseIssueSubset } from "./dice-with-buddies-releases.js";

const deadlines = new Set(["RELEASE_DATE", "LOCKDOWN_DATE"]);

/** Reader-owned factual completion state for a Dice release milestone. */
export async function requestDiceWithBuddiesReleaseDeadlineFacts({ releaseId, deadline, includeIssueKeys = false, timezone = DICE_WITH_BUDDIES.reportingTimezone, pageSize, changelogPageSize = 100, changelogConcurrency = 8 } = {}, source) {
  const request = { releaseId, deadline, includeIssueKeys, timezone, pageSize, changelogPageSize, changelogConcurrency };
  const reasons = validate(request);
  if (reasons.length) return unavailable(request, null, reasons);
  if (!source || typeof source.fetchIssueChangelog !== "function" || source.hasIssueChangelogTransport === false) return unavailable(request, null, ["An authorized Jira source with fetchIssueChangelog is required."]);
  const cohort = deadline === "RELEASE_DATE" ? "PRE_RELEASE_DEFECTS" : "DEV_DEFECTS";
  const subset = await requestDiceWithBuddiesReleaseIssueSubset({ releaseId, cohort, pageSize }, source);
  const release = compactRelease(subset.release);
  if (subset.availability !== "AVAILABLE") return unavailable(request, release, subset.unavailableReasons, subset.evidence);
  const deadlineDate = deadline === "RELEASE_DATE" ? release.releaseDate : release.lockdownDate;
  if (!date(deadlineDate)) return unavailable(request, release, [`${deadline === "RELEASE_DATE" ? "Release" : "Lockdown"} date is unavailable or invalid.`], subset.evidence);
  const boundary = resolveReportingWindow({ startDate: deadlineDate, endDate: deadlineDate, timezone });
  const results = await mapWithConcurrency(subset.issues, changelogConcurrency, async (issue) => {
    try { return { issue, decision: stateAtDeadline(await source.fetchIssueChangelog({ game: DICE_WITH_BUDDIES.game, issueKey: issue.source.issueKey, pageSize: changelogPageSize }), boundary.startInclusive) }; }
    catch (error) { return { issue, decision: transportUnavailable(error) }; }
  });
  const resolved = results.filter((entry) => entry.decision.state === "RESOLVED");
  const unresolved = results.filter((entry) => entry.decision.state === "UNRESOLVED");
  const missing = results.filter((entry) => entry.decision.state === "UNAVAILABLE");
  const availability = missing.length === results.length && results.length ? "UNAVAILABLE" : missing.length ? "PARTIALLY_AVAILABLE" : "AVAILABLE";
  return {
    factSet: "release_deadline_facts", game: DICE_WITH_BUDDIES.game, availability, release,
    deadline: { type: deadline, date: deadlineDate, timezone, startInclusive: boundary.startInclusive },
    totalIssueCount: results.length, resolvedByDeadlineCount: resolved.length, unresolvedAtDeadlineCount: unresolved.length, unavailableIssueCount: missing.length,
    ...(includeIssueKeys ? { resolvedByDeadlineIssueKeys: resolved.map((entry) => entry.issue.source.issueKey), unresolvedAtDeadlineIssueKeys: unresolved.map((entry) => entry.issue.source.issueKey), unavailableIssueKeys: missing.map((entry) => entry.issue.source.issueKey) } : {}),
    unavailableReasons: [...new Set(missing.map((entry) => includeIssueKeys ? `${entry.issue.source.issueKey}: ${entry.decision.reason}` : entry.decision.reason))],
    evidence: { capabilityVersion: DICE_WITH_BUDDIES_CAPABILITY_VERSION, selectionPolicy: deadline === "RELEASE_DATE" ? "Eligible selected-release issues created before the selected release date." : "Eligible selected-release issues created before the selected approved lockdown date.", historicalStatusPolicy: "Status at the local-midnight deadline is reconstructed from complete Jira status-change history; current status and final resolutiondate are not substitutes.", changelogRetrievalPolicy: { concurrency: changelogConcurrency, sourceRetryPolicy: "Reader source retries retryable Jira failures with backoff before returning a categorized unavailable result." }, releaseSubset: { cohort, evidence: subset.evidence } },
  };
}
function stateAtDeadline(histories, instant) { if (!Array.isArray(histories)) return no("Historical status evidence is unavailable."); const deadline = Date.parse(instant); const events = histories.flatMap((history) => (history?.items ?? []).filter((item) => item.field === "status").map((item) => ({ at: Date.parse(history.created), from: item.fromString ?? null, to: item.toString ?? null }))); if (!events.length) return no("No Jira status-change history is available to establish the deadline state."); if (Number.isNaN(deadline) || events.some((event) => Number.isNaN(event.at))) return no("A Jira status-change timestamp is invalid or unavailable."); events.sort((a, b) => a.at - b.at); const before = events.filter((event) => event.at <= deadline).at(-1); const after = events.find((event) => event.at > deadline); const status = before?.to ?? after?.from ?? null; if (!status) return no("Jira status history does not provide a state at the deadline."); return { state: DICE_WITH_BUDDIES.completedStatuses.has(status) ? "RESOLVED" : "UNRESOLVED" }; }
function no(reason) { return { state: "UNAVAILABLE", reason }; }
function transportUnavailable(error) { const status = Number(error?.status); const category = status === 429 ? "RATE_LIMIT_OR_RETRY_EXHAUSTED" : status === 401 || status === 403 ? "PERMISSION" : error?.name === "AbortError" ? "TIMEOUT" : status >= 500 ? "JIRA_SERVER_OR_RETRY_EXHAUSTED" : "CHANGELOG_TRANSPORT_FAILURE"; return no(`${category}: ${String(error?.message ?? "changelog request failed").slice(0, 240)}`); }
async function mapWithConcurrency(items, concurrency, mapper) { const output = new Array(items.length); let cursor = 0; await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => { while (cursor < items.length) { const index = cursor++; output[index] = await mapper(items[index]); } })); return output; }
function validate({ releaseId, deadline, includeIssueKeys, timezone, changelogPageSize, changelogConcurrency }) { const reasons = []; if (!releaseId) reasons.push("releaseId is required."); if (!deadlines.has(deadline)) reasons.push("deadline must be RELEASE_DATE or LOCKDOWN_DATE."); if (typeof includeIssueKeys !== "boolean") reasons.push("includeIssueKeys must be boolean."); if (!Number.isInteger(changelogPageSize) || changelogPageSize < 1 || changelogPageSize > 1000) reasons.push("changelogPageSize must be an integer from 1 to 1000."); if (!Number.isInteger(changelogConcurrency) || changelogConcurrency < 1 || changelogConcurrency > 50) reasons.push("changelogConcurrency must be an integer from 1 to 50."); try { new Intl.DateTimeFormat("en-CA", { timeZone: timezone }); } catch { reasons.push("timezone is invalid."); } return reasons; }
function compactRelease(release) { return { id: release?.id ?? null, name: release?.name ?? null, ...diceReleaseKind(release?.name), liveDate: dateOnly(release?.releaseDate), evidence: release?.evidence ?? null, releaseDate: dateOnly(release?.releaseDate), lockdownDate: dateOnly(release?.lockdownDate) }; }
function unavailable(request, release, unavailableReasons, evidence = {}) { return { factSet: "release_deadline_facts", game: DICE_WITH_BUDDIES.game, availability: "UNAVAILABLE", release: release ?? compactRelease(), deadline: { type: request.deadline ?? null, date: null, timezone: request.timezone, startInclusive: null }, totalIssueCount: 0, resolvedByDeadlineCount: 0, unresolvedAtDeadlineCount: 0, unavailableIssueCount: 0, unavailableReasons, evidence: { releaseSubset: evidence } }; }
function date(value) { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value); }
function dateOnly(value) { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null; }
