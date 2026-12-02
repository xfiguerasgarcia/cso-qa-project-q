import { DICE_WITH_BUDDIES } from "../config/dice-with-buddies.js";
import { translateDiceWithBuddiesIssue } from "./dice-with-buddies.js";
import { translateCycleTime } from "./stumble-guys-space-capabilities.js";

export const DICE_WITH_BUDDIES_CAPABILITY_VERSION = "dice-with-buddies.v6";
export const DICE_WITH_BUDDIES_CAPABILITIES = Object.freeze([
  "issue-eligibility", "priority-criticality", "priority-dimensions", "resolution-outcomes", "lifecycle-events", "lifecycle-facts", "cycle-time", "cycle-time-facts", "issue-history", "issue-facts", "feature-classification", "game-areas", "release-context", "historical-release-state", "release-catalog", "latest-major-release", "release-timeline", "release-membership", "release-cohorts", "release-deadline-facts",
]);

export function getDiceWithBuddiesRequestDefinition({ useCase = "quality-issues", includeResolved = false, resolutionDateFrom = null, resolutionDateEndExclusive = null, createdBeforeExclusive = null, resolutionDateFromOrUnresolved = null } = {}) {
  if (!["quality-issues", "issue-history", "cycle-time", "lifecycle-facts", "release-catalog", "release-cohort"].includes(useCase)) throw new RangeError(`Unsupported Dice use case: ${useCase}`);
  if (useCase === "release-catalog") return { capabilityVersion: DICE_WITH_BUDDIES_CAPABILITY_VERSION, useCase, jql: null, fields: ["id", "name", "released", "releaseDate"] };
  const clauses = [`project = ${DICE_WITH_BUDDIES.projectKey}`, "issuetype = Bug", 'status != "Archived"'];
  if (!includeResolved) clauses.push("resolution = Unresolved");
  if (resolutionDateFrom) clauses.push(`resolutiondate >= "${resolutionDateFrom} 00:00"`);
  if (resolutionDateEndExclusive) clauses.push(`resolutiondate < "${resolutionDateEndExclusive} 00:00"`);
  if (createdBeforeExclusive) clauses.push(`created < "${createdBeforeExclusive} 00:00"`);
  if (resolutionDateFromOrUnresolved) clauses.push(`(resolution IS EMPTY OR resolutiondate >= "${resolutionDateFromOrUnresolved} 00:00")`);
  return { capabilityVersion: DICE_WITH_BUDDIES_CAPABILITY_VERSION, useCase, jql: clauses.join(" AND "), fields: ["project", "issuetype", "status", "resolution", "components", "labels", "versions", "fixVersions", "priority", "created", "updated", "resolutiondate"] };
}

export function translateDiceLifecycleEvents(issue = {}, { from = null, to = null } = {}) {
  const histories = issue.changelog?.histories;
  if (!Array.isArray(histories)) return { status: "missing-evidence", events: [], notes: ["Jira changelog was not supplied."], requestedWindow: { from, to } };
  const events = histories.flatMap((history) => (history.items ?? []).flatMap((item) => {
    if (item.field !== "status" || !within(history.created, from, to)) return [];
    const fromStatus = item.fromString ?? null; const toStatus = item.toString ?? null;
    if (DICE_WITH_BUDDIES.completedStatuses.has(toStatus)) return [{ type: "COMPLETED", timestamp: history.created, from: fromStatus, to: toStatus }];
    if (DICE_WITH_BUDDIES.completedStatuses.has(fromStatus) && DICE_WITH_BUDDIES.reopenedStatuses.has(toStatus)) return [{ type: "REOPENED", timestamp: history.created, from: fromStatus, to: toStatus }];
    return [];
  }));
  return { status: "translated", events, notes: [], requestedWindow: { from, to } };
}

export const diceCapabilities = {
  capabilityVersion: DICE_WITH_BUDDIES_CAPABILITY_VERSION,
  capabilities: DICE_WITH_BUDDIES_CAPABILITIES,
  translateIssue: translateDiceWithBuddiesIssue,
  getRequestDefinition: getDiceWithBuddiesRequestDefinition,
  translateCycleTime,
  translateLifecycleEvents: translateDiceLifecycleEvents,
};

function within(value, from, to) { const date = typeof value === "string" ? value.slice(0, 10) : null; return Boolean(date && (!from || date >= from) && (!to || date <= to)); }
