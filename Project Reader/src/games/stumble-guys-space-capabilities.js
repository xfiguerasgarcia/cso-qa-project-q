import { STUMBLE_GUYS_SPACE } from "../config/stumble-guys.js";

export const STUMBLE_GUYS_SPACE_CAPABILITY_VERSION = "stumble-guys-space.v35";
export const STUMBLE_GUYS_SPACE_CAPABILITIES = Object.freeze([
  "issue-eligibility", "priority-criticality", "resolution-outcomes", "lifecycle-events", "lifecycle-facts", "cycle-time", "cycle-time-facts", "component-classification", "game-areas", "workstreams", "player-facing", "release-context", "historical-release-state", "release-catalog", "latest-major-release", "release-timeline", "release-membership", "release-cohorts", "release-deadline-facts", "issue-history", "issue-facts", "discovery-context",
]);

export function getStumbleGuysRequestDefinition({ useCase = "quality-issues", includeResolved = false, asOf = null, resolvedSince = null, resolutionDateFrom = null, resolutionDateEndExclusive = null, createdBeforeExclusive = null, resolutionDateFromOrUnresolved = null, updatedFrom = null, updatedBeforeExclusive = null, releaseName = null, reportingTimezone = STUMBLE_GUYS_SPACE.reportingTimezone } = {}) {
  if (!["quality-issues", "outcome-snapshot", "lifecycle-events", "lifecycle-facts", "cycle-time", "release-catalog", "release-cohort", "issue-history"].includes(useCase)) throw new RangeError(`Unsupported Stumble Guys use case: ${useCase}`);
  if (useCase === "release-catalog") return { capabilityVersion: STUMBLE_GUYS_SPACE_CAPABILITY_VERSION, useCase, jql: null, fields: ["id", "name", "released", "releaseDate"], historicalReleaseState: asOf ? "SOURCE_INJECTED_REQUIRED" : "CURRENT_ONLY" };
  // This is deliberately a transport-only Jira request. Reader performs the
  // SPACE eligibility and resolved-status decisions after translation, which
  // avoids duplicating those rules in JQL and bypasses Jira's failing query
  // plan for the component/status combination.
  const clauses = ["project = SPACE", "issuetype = Bug"];
  // A current-health request never needs already resolved issues. This is a
  // safe transport bound (not a DEV/LIVE or eligibility rule) that avoids
  // loading the full SPACE history before Reader translates the result.
  if (!includeResolved) clauses.push("resolution = Unresolved");
  if (includeResolved && resolvedSince) clauses.push(`resolutiondate >= "${resolvedSince}"`);
  if (resolutionDateFrom) clauses.push(`resolutiondate >= "${resolutionDateFrom} 00:00"`);
  if (resolutionDateEndExclusive) clauses.push(`resolutiondate < "${resolutionDateEndExclusive} 00:00"`);
  if (createdBeforeExclusive) clauses.push(`created < "${createdBeforeExclusive} 00:00"`);
  if (resolutionDateFromOrUnresolved) clauses.push(`(resolution IS EMPTY OR resolutiondate >= "${resolutionDateFromOrUnresolved} 00:00")`);
  if (updatedFrom) clauses.push(`updated >= "${updatedFrom} 00:00"`);
  if (updatedBeforeExclusive) clauses.push(`updated < "${updatedBeforeExclusive} 00:00"`);
  if (useCase === "release-cohort") {
    if (!releaseName || !String(releaseName).trim()) throw new TypeError("releaseName is required for a release cohort request");
    clauses.push(`affectedVersion = "${escapeJqlString(String(releaseName).trim())}"`);
  }
  if (asOf) clauses.push(`updated <= \"${asOf}\"`);
  const fields = useCase === "cycle-time"
    ? ["project", "issuetype", "status", "components", "versions", "priority", "created", "resolutiondate"]
    : ["project", "issuetype", "status", "resolution", "components", "labels", "versions", "fixVersions", "priority", "customfield_16528", "customfield_10657", "created", "updated", "resolutiondate"];
  return {
    capabilityVersion: STUMBLE_GUYS_SPACE_CAPABILITY_VERSION,
    useCase,
    jql: clauses.join(" AND "),
    fields,
    reportingTimezone,
    historicalReleaseState: asOf ? "SOURCE_INJECTED_REQUIRED" : "CURRENT_ONLY",
  };
}

function escapeJqlString(value) { return String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"'); }

export function translateEligibility(issue = {}) {
  const fields = issue.fields ?? {};
  const project = fields.project?.key ?? issue.key?.split("-")[0] ?? null;
  const issueType = fields.issuetype?.name ?? null;
  const status = fields.status?.name ?? null;
  const components = componentNames(fields.components);
  const evidence = [
    { sourceField: "Project", observedValue: project, interpretation: project === "SPACE" ? "IN_SCOPE" : project ? "OUT_OF_SCOPE" : "UNKNOWN" },
    { sourceField: "Issue Type", observedValue: issueType, interpretation: issueType === "Bug" ? "IN_SCOPE" : issueType ? "OUT_OF_SCOPE" : "UNKNOWN" },
    { sourceField: "Status", observedValue: status, interpretation: status === STUMBLE_GUYS_SPACE.archivedStatus ? "ARCHIVED" : status ? "ACTIVE" : "UNKNOWN" },
    { sourceField: "Components", observedValue: components, interpretation: components.some((name) => STUMBLE_GUYS_SPACE.excludedComponents.has(name)) ? "EXCLUDED" : "NOT_EXCLUDED" },
  ];
  if (project && project !== "SPACE") return eligibility("INELIGIBLE", evidence, ["Issue is outside SPACE."]);
  if (issueType && issueType !== "Bug") return eligibility("INELIGIBLE", evidence, ["Issue is not a Bug."]);
  if (status === STUMBLE_GUYS_SPACE.archivedStatus) return eligibility("INELIGIBLE", evidence, ["Archived issues are excluded."]);
  if (components.some((name) => STUMBLE_GUYS_SPACE.excludedComponents.has(name))) return eligibility("INELIGIBLE", evidence, ["Toolbox component is excluded."]);
  if (!project || !issueType || !status) return eligibility("UNKNOWN", evidence, ["Project, issue type, or workflow status evidence is missing."]);
  return eligibility("ELIGIBLE", evidence, []);
}

export function translateResolutionOutcome(issue = {}) {
  const fields = issue.fields ?? {};
  const original = display(fields.resolution);
  const isDone = fields.status?.statusCategory?.name === "Done";
  // Approved policy: Stumble Guys uses the same resolution grouping as ScrabbleGO.
  // The original Jira value remains present as source evidence in every result.
  const done = new Set(["Fixed", "Done", "Verified Fixed", "Closed", "Claimed Fixed", "Implemented"]);
  const wontFix = new Set(["Won't Fix", "Wont Fix", "Won't Do", "Wont Do", "Declined"]);
  const byDesign = new Set(["Not a Bug", "By Design", "No Change Required"]);
  const normalized = done.has(original) ? "DONE" : wontFix.has(original) ? "WONT_FIX" : byDesign.has(original) ? "BY_DESIGN" : original === "Duplicate" ? "DUPLICATE" : original ? "OTHER" : isDone ? "UNKNOWN" : "UNRESOLVED";
  const status = original || !isDone ? "translated" : "missing-evidence";
  return { original, normalized, status, evidence: [{ sourceField: "Resolution", observedValue: original, interpretation: normalized }], notes: original || !isDone ? [] : ["Resolved workflow status has no Jira Resolution value."] };
}

export function translateLifecycleEvents(issue = {}, { from = null, to = null } = {}) {
  const histories = issue.changelog?.histories;
  if (!Array.isArray(histories)) return { status: "missing-evidence", events: [], notes: ["Jira changelog was not supplied."], requestedWindow: { from, to } };
  const events = histories.flatMap((history) => (history.items ?? []).flatMap((item) => {
    if (item.field !== "status" || !inWindow(history.created, from, to)) return [];
    if (item.toString === "Closed") return [event("COMPLETED", history, item)];
    if (item.fromString === "Closed" && item.toString !== "Closed") return [event("REOPENED", history, item)];
    return [];
  }));
  return { status: "translated", events, notes: [], requestedWindow: { from, to } };
}

/** Calendar elapsed time from Jira created to the current Jira resolutiondate. */
export function translateCycleTime(issue = {}) {
  const fields = issue.fields ?? {};
  const startedAt = fields.created ?? null;
  const endedAt = fields.resolutiondate ?? null;
  const evidence = [
    { sourceField: "created", observedValue: startedAt, interpretation: startedAt ? "SUPPLIED" : "UNAVAILABLE" },
    { sourceField: "resolutiondate", observedValue: endedAt, interpretation: endedAt ? "SUPPLIED" : "UNAVAILABLE" },
    { sourceField: "Cycle time calculation", observedValue: "resolutiondate - created", interpretation: "CREATED_TO_FINAL_RESOLUTION" },
  ];
  if (!startedAt) return unavailable(startedAt, endedAt, "created is unavailable", evidence);
  const startedMs = Date.parse(startedAt);
  if (Number.isNaN(startedMs)) return unavailable(startedAt, endedAt, "created is invalid", evidence);
  if (!endedAt) return unavailable(startedAt, endedAt, fields.status?.statusCategory?.name === "Done" ? "resolutiondate is unavailable" : "issue is unresolved; resolutiondate is unavailable", evidence);
  const endedMs = Date.parse(endedAt);
  if (Number.isNaN(endedMs)) return unavailable(startedAt, endedAt, "resolutiondate is invalid", evidence);
  if (endedMs < startedMs) return unavailable(startedAt, endedAt, "resolutiondate is earlier than created", evidence);
  const valueHours = round((endedMs - startedMs) / 3_600_000);
  return { state: "AVAILABLE", measurement: "created_to_final_resolution", valueHours, valueDays: round(valueHours / 24), startedAt, endedAt, reason: null, evidence: [...evidence, { sourceField: "Cycle time calculation", observedValue: { startedAt, endedAt, elapsedMilliseconds: endedMs - startedMs }, interpretation: "AVAILABLE" }] };
}

export function translateClassifications(issue = {}, { eligibility: issueEligibility, environment } = {}) {
  const fields = issue.fields ?? {};
  const components = componentNames(fields.components);
  const component = !Array.isArray(fields.components) ? { state: "UNKNOWN", primary: null, original: [], evidence: [{ sourceField: "Components", observedValue: null, interpretation: "UNKNOWN" }] } : components.length === 0 ? { state: "UNASSIGNED", primary: null, original: [], evidence: [{ sourceField: "Components", observedValue: [], interpretation: "UNASSIGNED" }] } : components.length === 1 ? { state: "ASSIGNED", primary: components[0], original: components, evidence: [{ sourceField: "Components", observedValue: components, interpretation: "ASSIGNED" }] } : { state: "MULTIPLE", primary: null, original: components, evidence: [{ sourceField: "Components", observedValue: components, interpretation: "MULTIPLE" }] };
  return {
    playerFacing: translatePlayerFacing(fields.labels, issueEligibility, environment),
    component,
    feature: { value: "UNKNOWN", status: "unsupported", original: null, evidence: [], notes: ["No validated SPACE feature mapping is configured."] },
  };
}

export function translateReleaseContext(issue = {}, { asOf = null, historicalVersionStates = [], historicalMode = "exact" } = {}) {
  const fields = issue.fields ?? {};
  if (asOf) {
    return {
      affectsVersions: historicalReleaseEntries(fields.versions, { asOf, historicalVersionStates, historicalMode }),
      fixVersions: historicalReleaseEntries(fields.fixVersions, { asOf, historicalVersionStates, historicalMode }),
      discovery: discovery(fields.customFields?.["Bug found during"]?.value ?? fields.customfield_16528),
      legacyLiveEnvironment: legacyLiveEnvironment(fields),
      releaseState: Array.isArray(historicalVersionStates) && historicalVersionStates.length ? `HISTORICAL_${historicalMode.toUpperCase().replace("-", "_")}` : "UNAVAILABLE_HISTORICALLY",
      asOf: requestedDate(asOf),
      historicalMode,
    };
  }
  return {
    affectsVersions: releaseEntries(fields.versions),
    fixVersions: releaseEntries(fields.fixVersions),
    discovery: discovery(fields.customFields?.["Bug found during"]?.value ?? fields.customfield_16528),
    legacyLiveEnvironment: legacyLiveEnvironment(fields),
    releaseState: asOf ? "UNAVAILABLE_HISTORICALLY" : "CURRENT",
    asOf,
  };
}

function translatePlayerFacing(labels, issueEligibility, environment) {
  const evidence = [{ sourceField: "Labels", observedValue: labels ?? null, interpretation: "UNKNOWN" }];
  if (!Array.isArray(labels)) return { originalLabels: [], normalized: "UNKNOWN", matchedLabels: [], status: "missing-evidence", evidence, notes: ["Jira Labels were not supplied by the source."] };
  const originalLabels = labels.map((label) => String(label));
  const normalizedLabels = originalLabels.map((label) => label.trim().toLowerCase());
  const matchedLabels = originalLabels.filter((label) => STUMBLE_GUYS_SPACE.playerFacingLabels.has(label.trim().toLowerCase()));
  evidence[0] = { sourceField: "Labels", observedValue: originalLabels, normalizedValue: normalizedLabels, interpretation: matchedLabels.length ? "MATCHED_PLAYER_FACING_LABEL" : "NO_PLAYER_FACING_LABEL" };
  evidence.push({ sourceField: "Reader eligibility", observedValue: issueEligibility?.value ?? null, interpretation: issueEligibility?.value === "ELIGIBLE" ? "ELIGIBLE" : issueEligibility?.value ?? "UNKNOWN" });
  evidence.push({ sourceField: "Affected-version environment", observedValue: environment ?? null, interpretation: environment === "LIVE" ? "PLAYER_FACING_ENVIRONMENT" : environment ?? "UNKNOWN" });
  if (issueEligibility?.value === "UNKNOWN" || !environment || environment === "UNKNOWN") return { originalLabels, normalized: "UNKNOWN", matchedLabels, status: "missing-evidence", evidence, notes: ["Reader eligibility or affected-version environment is unavailable."] };
  if (issueEligibility?.value !== "ELIGIBLE" || environment !== "LIVE") return { originalLabels, normalized: "NOT_PLAYER_FACING", matchedLabels, status: "translated", evidence, notes: [] };
  return { originalLabels, normalized: matchedLabels.length ? "PLAYER_FACING" : "NOT_PLAYER_FACING", matchedLabels, status: "translated", evidence, notes: [] };
}

function historicalReleaseEntries(values, options) {
  return Array.isArray(values) ? values.map((version) => historicalReleaseEntry(version, options)) : [];
}

function historicalReleaseEntry(version = {}, { asOf, historicalVersionStates, historicalMode }) {
  version ??= {};
  const asOfDate = requestedDate(asOf);
  const match = historicalObservation(version, historicalVersionStates, asOfDate, historicalMode);
  const base = { id: version.id ?? null, name: version.name ?? null, released: null, releaseDate: null, state: "UNAVAILABLE", requestedAsOfDate: asOfDate, provenance: historicalMode };
  if (!match) return { ...base, evidence: [{ sourceField: "Historical Affects Version state", observedValue: null, interpretation: "UNAVAILABLE" }] };
  const observation = match.observation;
  return {
    ...base,
    released: typeof observation.released === "boolean" ? observation.released : null,
    releaseDate: observation.release_date ?? null,
    state: typeof observation.released === "boolean" ? "AVAILABLE" : "UNKNOWN",
    matchedBy: match.matchedBy,
    observedSnapshotDate: observation.snapshot_date ?? null,
    observedSnapshotTimestampUtc: observation.snapshot_timestamp_utc ?? null,
    sourceObservation: observation,
    evidence: [{ sourceField: "Historical Affects Version state", observedValue: observation, interpretation: typeof observation.released === "boolean" ? observation.released ? "RELEASED" : "UNRELEASED" : "UNKNOWN" }],
  };
}

function historicalObservation(version, records, asOfDate, mode) {
  if (!Array.isArray(records) || !asOfDate || !["exact", "last-known"].includes(mode)) return null;
  const candidates = records.filter((record) => record?.project_key === "SPACE" && (version?.id != null ? String(record.version_id) === String(version.id) : version?.name != null && record.version_name === version.name));
  const dated = candidates.filter((record) => typeof record.snapshot_date === "string" && (mode === "exact" ? record.snapshot_date === asOfDate : record.snapshot_date <= asOfDate));
  if (!dated.length) return null;
  dated.sort((a, b) => String(a.snapshot_timestamp_utc ?? a.snapshot_date).localeCompare(String(b.snapshot_timestamp_utc ?? b.snapshot_date)));
  return { observation: dated.at(-1), matchedBy: version?.id != null ? "VERSION_ID" : "VERSION_NAME_FALLBACK" };
}

function eligibility(value, evidence, reasons) { return { value, status: value === "UNKNOWN" ? "missing-evidence" : "translated", evidence, reasons }; }
function unavailable(startedAt, endedAt, reason, evidence) { return { state: "UNAVAILABLE", measurement: "created_to_final_resolution", valueHours: null, valueDays: null, startedAt, endedAt, reason, evidence: [...evidence, { sourceField: "Cycle time calculation", observedValue: null, interpretation: "UNAVAILABLE" }] }; }
function round(value) { return Math.round(value * 100) / 100; }
function componentNames(components) { return Array.isArray(components) ? components.map((component) => typeof component === "string" ? component : component?.name).filter(Boolean) : []; }
function display(value) { return typeof value === "string" ? value : value?.name ?? value?.value ?? null; }
function event(type, history, item) { return { type, timestamp: history.created ?? null, source: { fromStatus: item.fromString ?? null, toStatus: item.toString ?? null }, evidence: [{ sourceField: "status", observedValue: { from: item.fromString ?? null, to: item.toString ?? null }, interpretation: type }] }; }
function inWindow(timestamp, from, to) { return Boolean(timestamp) && (!from || timestamp >= from) && (!to || timestamp <= to); }
function releaseEntries(values) { return Array.isArray(values) ? values.map((version) => ({ id: version?.id ?? null, name: version?.name ?? null, released: typeof version?.released === "boolean" ? version.released : null, releaseDate: version?.releaseDate ?? null, state: typeof version?.released === "boolean" ? "AVAILABLE" : "UNKNOWN" })) : []; }
function requestedDate(asOf) { return typeof asOf === "string" && /^\d{4}-\d{2}-\d{2}/.test(asOf) ? asOf.slice(0, 10) : null; }
function discovery(value) { const original = display(value); const normalized = ({ Development: "DEVELOPMENT", "Release Train": "RELEASE_TRAIN", "Pre-Live (Live Ops)": "PRE_LIVE", Live: "LIVE" }[original] ?? "UNKNOWN"); return { original, normalized, status: original ? normalized === "UNKNOWN" ? "unmapped" : "translated" : "missing-evidence", evidence: [{ sourceField: "Bug found during", observedValue: original, interpretation: normalized }], notes: ["Discovery context is not used to infer player impact."] }; }
function legacyLiveEnvironment(fields) {
  const field = STUMBLE_GUYS_SPACE.fields.legacyLiveEnvironment;
  const directSupplied = Object.hasOwn(fields, field.id);
  const named = fields.customFields?.[field.name]?.value;
  const namedSupplied = fields.customFields && Object.hasOwn(fields.customFields, field.name);
  const sourceValue = directSupplied ? fields[field.id] : named;
  const originalValues = environmentValues(sourceValue);
  const supplied = directSupplied || namedSupplied;
  const normalized = !supplied ? "UNKNOWN" : originalValues.includes("LIVE") ? "LIVE" : "NOT_LIVE";
  return { original: originalValues, normalized, status: !supplied ? "missing-evidence" : "translated", evidence: [{ sourceField: field.id, observedValue: originalValues, interpretation: normalized }, { sourceField: "Environment(multi-select)", observedValue: originalValues, interpretation: normalized }], notes: ["Preserved source interpretation; it does not classify Reader environment or select a release cohort."] };
}
function environmentValues(value) { const supplied = Array.isArray(value) ? value : value == null ? [] : [value]; return supplied.map(display).filter(Boolean); }
