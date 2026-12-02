import { TRIPEAKS } from "../config/tripeaks.js";

export const TRIPEAKS_CAPABILITY_VERSION = "tripeaks.v2";
const releaseGap = "The authoritative Tripeaks release spreadsheet is not connected; release dates, lockdown dates and release selection are unsupported.";

// Internal Reader boundary for the future validated spreadsheet provider.
// Jira released flags, dates and Fix Versions are not rollout confirmation.
export function classifyTripeaksEnvironment(versions, rolloutStates = []) {
  const states = Array.isArray(rolloutStates) ? rolloutStates : [];
  const affected = Array.isArray(versions) ? versions : [];
  const observations = affected.map((version) => {
    const id = typeof version?.id === "string" ? version.id : null;
    const records = id ? states.filter((row) => row?.versionId === id) : [];
    const confirmed = records.length > 0 && records.every((row) => typeof row.sourceReference === "string" && row.sourceReference.trim() && ["PLAYER_ROLLOUT", "INTERNAL_ONLY"].includes(row.rolloutState));
    const unique = new Set(records.map((row) => row.rolloutState));
    return { version, records, state: confirmed && unique.size === 1 ? records[0].rolloutState : "UNKNOWN" };
  });
  const value = observations.some((item) => item.state === "PLAYER_ROLLOUT") ? "LIVE"
    : observations.length > 0 && observations.every((item) => item.state === "INTERNAL_ONLY") ? "DEV" : "UNKNOWN";
  return {
    value, status: value === "UNKNOWN" ? "missing-evidence" : "translated",
    evidence: { sourceField: "Confirmed affected-version rollout states", observedValue: observations, interpretation: value },
  };
}

export function getTripeaksRequestDefinition({ useCase = "quality-issues", context = "ALL", includeResolved = false, ...options } = {}) {
  if (useCase !== "quality-issues") throw new RangeError(`Unsupported Tripeaks use case: ${useCase}`);
  if (!["ALL", "DEV", "LIVE"].includes(context)) throw new RangeError("context must be DEV, LIVE, or ALL");
  if (Object.values(options).some((value) => value != null)) throw new RangeError("Tripeaks historical and date-filtered requests are unsupported until their policies are validated.");
  const clauses = ['project = TP', 'issuetype = Bug', '(component IS EMPTY OR component NOT IN ("WebStore"))'];
  if (!includeResolved) clauses.push("statusCategory != Done");
  return {
    capabilityVersion: TRIPEAKS_CAPABILITY_VERSION, useCase, context,
    jql: clauses.join(" AND "),
    fields: ["project", "issuetype", "components", "priority", "status", "resolution", "created", "updated", "resolutiondate", "versions", "fixVersions"],
  };
}

export function translateTripeaksIssue(raw = {}, { releaseContext = null } = {}) {
  const fields = raw.fields ?? {};
  const environment = classifyTripeaksEnvironment(fields.versions, releaseContext?.rolloutStates);
  const project = fields.project?.key ?? null;
  const type = display(fields.issuetype);
  const components = fields.components;
  const excluded = Array.isArray(components) && components.some((component) => String(component?.id ?? "") === TRIPEAKS.excludedComponent.id || display(component) === TRIPEAKS.excludedComponent.name);
  const outOfScope = (project !== null && project !== TRIPEAKS.projectKey) || (type !== null && type !== TRIPEAKS.issueType) || excluded;
  const completeComponents = Array.isArray(components) && components.every((component) => Boolean(display(component)));
  const eligibility = outOfScope ? "INELIGIBLE" : project && type && completeComponents ? "ELIGIBLE" : "UNKNOWN";
  const priority = display(fields.priority);
  const criticality = TRIPEAKS.criticalPriorities.has(priority) ? "CRITICAL" : TRIPEAKS.nonCriticalPriorities.has(priority) ? "NON_CRITICAL" : "UNKNOWN";
  const category = fields.status?.statusCategory?.key;
  const status = category === "done" ? "RESOLVED" : ["new", "indeterminate"].includes(category) ? "OPEN" : "UNKNOWN";
  const evidence = [
    { sourceField: "Project", observedValue: fields.project ?? null, interpretation: project === "TP" ? "IN_SCOPE" : project ? "OUT_OF_SCOPE" : "UNKNOWN" },
    { sourceField: "Issue Type", observedValue: fields.issuetype ?? null, interpretation: type === "Bug" ? "IN_SCOPE" : type ? "OUT_OF_SCOPE" : "UNKNOWN" },
    { sourceField: "Components", observedValue: components ?? null, interpretation: excluded ? "EXCLUDED_WEBSTORE" : completeComponents ? "NO_EXCLUDED_COMPONENT" : "UNKNOWN" },
    { sourceField: "Priority", observedValue: fields.priority ?? null, interpretation: criticality },
    { sourceField: "Status", observedValue: fields.status ?? null, interpretation: status },
    { sourceField: "Affects versions", observedValue: fields.versions ?? null, interpretation: environment.value },
    environment.evidence,
    { sourceField: "Fix versions", observedValue: fields.fixVersions ?? null, interpretation: "NOT_USED_FOR_ENVIRONMENT" },
    { sourceField: "Resolution", observedValue: fields.resolution ?? null, interpretation: "OUTCOME_MAPPING_UNSUPPORTED" },
  ];
  return {
    schemaVersion: "1.0", game: TRIPEAKS.game,
    source: { system: "jira", issueKey: raw.key ?? null, reference: raw.self ?? null },
    status: { original: display(fields.status), normalized: status },
    priority: { original: priority, criticality },
    timestamps: { createdAt: fields.created ?? null, updatedAt: fields.updated ?? null, resolvedAt: fields.resolutiondate ?? null },
    eligibility: { value: eligibility, status: eligibility === "UNKNOWN" ? "missing-evidence" : "translated", reasons: eligibility === "ELIGIBLE" ? [] : [outOfScope ? "Outside TP Bug scope or exact WebStore component excluded." : "Project, issue type or complete Components evidence is missing."], evidence: evidence.slice(0, 3) },
    environment: environment.value, classification: { environment: environment.value, status: environment.status },
    lifecycle: { cycleTime: { state: "UNAVAILABLE", measurement: "created_to_final_resolution", valueHours: null, valueDays: null, startedAt: fields.created ?? null, endedAt: fields.resolutiondate ?? null, reason: "Tripeaks final-resolution and cycle-time policy has not been validated.", evidence: [] } },
    translation: { ruleId: "tripeaks.scope-priority-rollout.v2", evidence, notes: ["LIVE requires any confirmed player rollout; DEV requires all affected versions confirmed internal/testing only; otherwise UNKNOWN. Rollout source integration and historical context remain unsupported.", releaseGap, "Undefined, missing and unrecognized priorities retain UNKNOWN criticality."] },
  };
}

export const tripeaksAdapter = Object.freeze({
  // No team reporting timezone has been approved yet.
  defaultReportingTimezone: null,
  capabilityVersion: TRIPEAKS_CAPABILITY_VERSION,
  capabilities: Object.freeze(["issue-eligibility", "priority-criticality", "priority-dimensions"]),
  priorityDimensions: TRIPEAKS.priorityDimensions,
  translateIssue: translateTripeaksIssue,
  getRequestDefinition: getTripeaksRequestDefinition,
  requestReleases: () => ({ contractVersion: "1.0", game: TRIPEAKS.game, availability: "UNAVAILABLE", releases: [], ineligibleReleases: [], unclassifiedReleases: [], unavailableReasons: [releaseGap] }),
});

function display(value) { return typeof value === "string" ? value : value?.name ?? null; }
