import { classifyStumbleGuysWorkstream } from "./stumble-guys-workstreams.js";
/**
 * SPACE adapter. Affected Version's verified release state, rather than Bug
 * found during, determines player-impact environment classification.
 */
import { STUMBLE_GUYS_SPACE } from "../config/stumble-guys.js";
import { translateClassifications, translateCycleTime, translateEligibility, translateReleaseContext, translateResolutionOutcome } from "./stumble-guys-space-capabilities.js";
import { translateStumbleGuysGameArea } from "./stumble-guys-game-areas.js";

export const STUMBLE_GUYS_RULE_ID = "stumble-guys.space-affected-version.v3";

export function translateStumbleGuysIssue(issue = {}, { asOf = null, historicalVersionStates = [], historicalMode = "exact" } = {}) {
  const source = { system: "jira", issueKey: issue.key ?? null, reference: issue.self ?? null };
  const details = issueDetails(issue);
  const eligibility = translateEligibility(issue);
  const releaseContext = translateReleaseContext(issue, { asOf, historicalVersionStates, historicalMode });
  const classification = classifyAffectedVersions(asOf ? { versions: releaseContext.affectsVersions } : issue.fields ?? {});
  return { ...result(source, details.shared, classification.environment, classification.status, classification.ruleId, [...classification.evidence, details.priorityEvidence], classification.notes, {
    eligibility,
    workstream: classifyStumbleGuysWorkstream(issue.fields?.versions),
    resolutionOutcome: translateResolutionOutcome(issue),
    lifecycle: { cycleTime: translateCycleTime(issue) },
    classifications: translateClassifications(issue, { eligibility, environment: classification.environment }),
    releaseContext,
  }), gameArea: translateStumbleGuysGameArea(issue, eligibility) };
}

function classifyAffectedVersions(fields) {
  const versions = fields.versions ?? fields[STUMBLE_GUYS_SPACE.fields.affectsVersions.id];
  if (!Array.isArray(versions) || versions.length === 0) {
    return unknown("missing-evidence", [], "Affects versions is empty; environment was not inferred from Bug found during.");
  }
  const released = versions.filter((version) => version?.released === true).map((version) => version.name);
  const unreleased = versions.filter((version) => version?.released === false).map((version) => version.name);
  const unknownState = versions.filter((version) => typeof version?.released !== "boolean").map((version) => version?.name ?? null);
  const interpretation = released.length
    ? unreleased.length ? "LIVE_WITH_MIXED_RELEASE_STATE" : "LIVE_WITH_RELEASED_AFFECTS_VERSION"
    : unknownState.length ? "UNKNOWN"
    : "DEV";
  const evidence = [{ sourceField: "Affects versions", observedValue: versions.map((version) => ({ name: version?.name ?? null, released: version?.released ?? null })), interpretation }];
  // A released affected version establishes live player impact. Additional
  // unreleased or unknown-state versions do not negate that evidence.
  if (released.length) return translated("LIVE", evidence, unreleased.length || unknownState.length ? ["At least one Affects Version is released; the issue is LIVE even though other version states differ or are unavailable."] : []);
  if (unknownState.length) return unknown("missing-evidence", evidence, "Affects Version release state was not supplied by the Jira source.");
  return translated("DEV", evidence);
}

function translated(environment, evidence, notes = []) { return { environment, status: "translated", ruleId: STUMBLE_GUYS_RULE_ID, evidence, notes }; }
function unknown(status, evidence, note) { return { environment: "UNKNOWN", status, ruleId: null, evidence, notes: [note] }; }

function issueDetails(issue) {
  const fields = issue.fields ?? {};
  const display = (value) => typeof value === "string" ? value : value?.name ?? null;
  const resolvedAt = fields.resolutiondate ?? null;
  const isDone = fields.status?.statusCategory?.name === "Done";
  const originalPriority = display(fields.priority);
  const criticality = STUMBLE_GUYS_SPACE.criticalPriorities.has(originalPriority) ? "CRITICAL" : STUMBLE_GUYS_SPACE.nonCriticalPriorities.has(originalPriority) ? "NON_CRITICAL" : "UNKNOWN";
  return {
    shared: {
      status: { original: display(fields.status), normalized: resolvedAt || isDone ? "RESOLVED" : "OPEN" },
      priority: { original: originalPriority, criticality },
      timestamps: { createdAt: fields.created ?? null, updatedAt: fields.updated ?? null, resolvedAt },
    },
    priorityEvidence: { sourceField: "Priority", observedValue: originalPriority, interpretation: criticality },
  };
}

function result(source, shared, environment, status, ruleId, evidence, notes, capabilities) {
  return { schemaVersion: "1.0", game: "stumble-guys", source, ...shared, environment, classification: { environment, status }, translation: { ruleId, evidence, notes }, ...capabilities };
}
