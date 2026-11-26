import { STFC } from "../config/stfc.js";

export const STFC_CAPABILITY_VERSION = "stfc.v1";
export const STFC_CAPABILITIES = Object.freeze([
  "issue-eligibility", "priority-criticality", "release-context", "release-catalog",
]);

/**
 * The current Jira version state is authoritative for STFC's operational
 * environment. Historical requests deliberately stay unsupported: Jira's
 * releasedVersions()/unreleasedVersions() functions are current-state only.
 */
export function getStfcRequestDefinition({ useCase = "quality-issues", context = "ALL", reportingTimezone = STFC.reportingTimezone } = {}) {
  if (!["quality-issues", "release-catalog"].includes(useCase)) throw new RangeError(`Unsupported STFC use case: ${useCase}`);
  if (useCase === "release-catalog") return { capabilityVersion: STFC_CAPABILITY_VERSION, useCase, jql: null, fields: ["id", "name", "released", "archived", "releaseDate"], historicalReleaseState: "UNSUPPORTED" };
  const scope = ['project = ST', 'issuetype = Bug', '(component NOT IN ("Web") OR component IS EMPTY)'];
  const environment = context === "LIVE"
    ? ['(affectedVersion IN releasedVersions(ST) OR affectedVersion IS EMPTY)']
    : context === "DEV"
      ? ['affectedVersion IN unreleasedVersions(ST)', 'affectedVersion NOT IN releasedVersions(ST)']
      : [];
  return {
    capabilityVersion: STFC_CAPABILITY_VERSION, useCase, jql: [...scope, ...environment].join(" AND "),
    fields: ["project", "issuetype", "components", "versions", "fixVersions", "priority", "status", "resolution", "created", "updated", "resolutiondate"],
    reportingTimezone, historicalReleaseState: "CURRENT_ONLY",
  };
}

export function translateStfcIssue(issue = {}) {
  const fields = issue.fields ?? {};
  const versions = fields.versions;
  const eligibility = translateEligibility(issue);
  const environment = classifyAffectedVersions(versions);
  const priority = display(fields.priority);
  const criticality = STFC.criticalPriorities.has(priority) ? "CRITICAL" : STFC.nonCriticalPriorities.has(priority) ? "NON_CRITICAL" : "UNKNOWN";
  return {
    schemaVersion: "1.0", game: STFC.game,
    source: { system: "jira", issueKey: issue.key ?? null, reference: issue.self ?? null },
    // STFC resolution/lifecycle policy has not been validated. The original
    // status remains traceable, while Reader avoids inferring completion.
    status: { original: display(fields.status), normalized: "UNKNOWN" },
    priority: { original: priority, criticality },
    timestamps: { createdAt: fields.created ?? null, updatedAt: fields.updated ?? null, resolvedAt: fields.resolutiondate ?? null },
    environment: environment.value,
    classification: { environment: environment.value, status: environment.status, displayCategory: environment.displayCategory },
    translation: {
      ruleId: STFC_CAPABILITY_VERSION,
      evidence: [...eligibility.evidence, ...environment.evidence, { sourceField: "Priority", observedValue: priority, interpretation: criticality }],
      notes: [...eligibility.reasons, ...environment.notes],
    },
    eligibility,
    lifecycle: { cycleTime: unavailableCycleTime() },
    releaseContext: { affectsVersions: releaseEntries(versions), fixVersions: releaseEntries(fields.fixVersions), releaseState: "CURRENT", asOf: null, displayCategory: environment.displayCategory, evidence: environment.evidence },
  };
}

export function requestStfcReleases({ context, asOf = null, sourceVersions = [] } = {}) {
  if (!["DEV", "LIVE"].includes(context)) throw new RangeError("context must be DEV or LIVE");
  if (asOf) return { contractVersion: "1.0", game: STFC.game, request: { context, asOf }, releases: [], ineligibleReleases: [], unclassifiedReleases: [], availability: "UNAVAILABLE", unavailableReasons: ["STFC historical release state requires a dated release calendar; current Jira version state cannot answer an as-of request."] };
  if (!Array.isArray(sourceVersions)) return { contractVersion: "1.0", game: STFC.game, request: { context, asOf: null }, releases: [], ineligibleReleases: [], unclassifiedReleases: [], availability: "UNAVAILABLE", unavailableReasons: ["Jira version catalog did not return an array."] };
  const translated = sourceVersions.map((version) => ({
    id: version?.id ?? null, name: version?.name ?? null, releaseDate: dateOnly(version?.releaseDate), lockdownDate: null,
    released: typeof version?.released === "boolean" ? version.released : null, archived: version?.archived ?? null,
    context: version?.released === true ? "LIVE" : version?.released === false ? "DEV" : "UNKNOWN",
    eligibility: { value: typeof version?.released === "boolean" ? "ELIGIBLE" : "UNKNOWN", reasons: typeof version?.released === "boolean" ? [] : ["Jira version release state is missing."], evidence: [{ sourceField: "Jira version released", observedValue: version?.released ?? null, interpretation: version?.released === true ? "LIVE" : version?.released === false ? "DEV" : "UNKNOWN" }] },
    evidence: [{ sourceField: "Jira version", observedValue: { id: version?.id ?? null, name: version?.name ?? null, released: version?.released ?? null, releaseDate: version?.releaseDate ?? null, archived: version?.archived ?? null }, interpretation: "CURRENT_JIRA_VERSION_STATE" }],
  }));
  return { contractVersion: "1.0", game: STFC.game, request: { context, asOf: null }, releases: translated.filter((release) => release.context === context), ineligibleReleases: [], unclassifiedReleases: translated.filter((release) => release.context === "UNKNOWN"), unavailableReasons: [] };
}

export function getStfcReleaseTimelineRecords({ sourceVersions = [], asOf = null } = {}) {
  if (asOf) return unavailableTimeline("STFC historical release timelines require a dated release calendar.");
  if (!Array.isArray(sourceVersions)) return unavailableTimeline("Jira version catalog did not return an array.");
  return { availability: "AVAILABLE", records: sourceVersions.filter((version) => dateOnly(version?.releaseDate)).map((version) => ({ id: version.id ?? null, name: version.name ?? null, releaseDate: dateOnly(version.releaseDate), lockdownDate: null, evidence: [{ sourceField: "Jira version releaseDate", observedValue: version.releaseDate, interpretation: "AUTHORITATIVE_RELEASE_DATE" }] })), evidence: { provider: "STFC Jira version catalog", source: "Jira" }, unavailableReasons: [] };
}

function translateEligibility(issue) {
  const fields = issue.fields ?? {};
  const project = fields.project?.key ?? issue.key?.split("-")[0] ?? null;
  const type = fields.issuetype?.name ?? null;
  const components = componentNames(fields.components);
  const evidence = [
    { sourceField: "Project", observedValue: project, interpretation: project === STFC.projectKey ? "IN_SCOPE" : project ? "OUT_OF_SCOPE" : "UNKNOWN" },
    { sourceField: "Issue Type", observedValue: type, interpretation: type === STFC.issueType ? "IN_SCOPE" : type ? "OUT_OF_SCOPE" : "UNKNOWN" },
    { sourceField: "Components", observedValue: components, interpretation: components.includes("Web") ? "EXCLUDED_WEB" : "NOT_EXCLUDED" },
  ];
  if (project && project !== STFC.projectKey) return eligibility("INELIGIBLE", evidence, ["Issue is outside ST."]);
  if (type && type !== STFC.issueType) return eligibility("INELIGIBLE", evidence, ["Issue is not a Bug."]);
  if (components.includes("Web")) return eligibility("INELIGIBLE", evidence, ["Web component is excluded by the approved STFC JQL."]);
  if (!project || !type || !Array.isArray(fields.components)) return eligibility("UNKNOWN", evidence, ["Project, issue type, or Components evidence is missing."]);
  return eligibility("ELIGIBLE", evidence, []);
}

function classifyAffectedVersions(versions) {
  if (!Array.isArray(versions)) return result("UNKNOWN", "UNCLASSIFIED", "missing-evidence", [], ["Affects Version was not supplied by Jira."]);
  if (versions.length === 0) return result("LIVE", "LIVE_ONLY", "translated", [{ sourceField: "Affects Version", observedValue: [], interpretation: "LIVE_NO_AFFECTED_VERSION" }], []);
  if (versions.some((version) => typeof version?.released !== "boolean")) return result("UNKNOWN", "UNCLASSIFIED", "missing-evidence", [{ sourceField: "Affects Version", observedValue: versions.map(versionRecord), interpretation: "UNCLASSIFIED" }], ["At least one populated Affects Version has no identifiable Jira release state."]);
  const released = versions.some((version) => version.released);
  const unreleased = versions.some((version) => !version.released);
  const category = released && unreleased ? "MIXED" : released ? "LIVE_ONLY" : "DEV_ONLY";
  const value = released ? "LIVE" : "DEV";
  return result(value, category, "translated", [{ sourceField: "Affects Version", observedValue: versions.map(versionRecord), interpretation: category }], []);
}

function result(value, displayCategory, status, evidence, notes) { return { value, displayCategory, status, evidence, notes }; }
function eligibility(value, evidence, reasons) { return { value, status: value === "UNKNOWN" ? "missing-evidence" : "translated", evidence, reasons }; }
function display(value) { return typeof value === "string" ? value : value?.name ?? value?.value ?? null; }
function componentNames(value) { return Array.isArray(value) ? value.map(display).filter(Boolean) : []; }
function versionRecord(version) { return { id: version?.id ?? null, name: version?.name ?? null, released: version?.released ?? null }; }
function releaseEntries(values) { return Array.isArray(values) ? values.map((version) => ({ ...versionRecord(version), releaseDate: version?.releaseDate ?? null, state: typeof version?.released === "boolean" ? "AVAILABLE" : "UNKNOWN" })) : []; }
function unavailableCycleTime() { return { state: "UNAVAILABLE", measurement: "created_to_final_resolution", valueHours: null, valueDays: null, startedAt: null, endedAt: null, reason: "STFC cycle-time policy is not validated.", evidence: [{ interpretation: "UNSUPPORTED_FOR_STFC" }] }; }
function dateOnly(value) { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null; }
function unavailableTimeline(reason) { return { availability: "UNAVAILABLE", records: [], evidence: { provider: "STFC Jira version catalog" }, unavailableReasons: [reason] }; }
