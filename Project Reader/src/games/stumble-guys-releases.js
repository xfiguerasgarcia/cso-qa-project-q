import { filterStumbleGuysWorkstreams } from "./stumble-guys-workstreams.js";
import { unavailableMajorRelease } from "../latest-major-release.js";
import { translateStumbleGuysIssue } from "./stumble-guys.js";
import { getStumbleGuysRequestDefinition } from "./stumble-guys-space-capabilities.js";

const contexts = new Set(["DEV", "LIVE"]);
const modes = new Set(["exact", "last-known"]);
const cohorts = new Set(["PRE_RELEASE_DEFECTS", "POST_RELEASE_DEFECTS", "DEV_DEFECTS", "RT_DEFECTS"]);

/** Common adapter release-provider interface: Jira version dates are SPACE's authoritative milestones. */
export function getStumbleGuysReleaseTimelineRecords({ sourceVersions = [] } = {}) {
  if (!Array.isArray(sourceVersions)) return unavailableTimeline("Jira version catalog did not return an array.");
  const records = sourceVersions
    .filter((version) => version?.archived !== true && dateOnly(version?.releaseDate))
    .map((version) => ({
      id: version.id ?? null, name: version.name ?? null, releaseDate: dateOnly(version.releaseDate), lockdownDate: null,
      evidence: [{ sourceField: "Jira version releaseDate", observedValue: version.releaseDate, interpretation: "AUTHORITATIVE_RELEASE_DATE" }],
    }));
  return { availability: "AVAILABLE", records, evidence: { provider: "stumble-guys Jira version catalog", source: "Jira" }, unavailableReasons: [] };
}

/**
 * Reader-owned SPACE release catalog interpreter. Callers provide raw Jira
 * version records and, for historical requests, raw version-state snapshots.
 */
export function requestStumbleGuysReleases({ context, asOf = null, historicalMode = "exact", sourceVersions = [], historicalVersionStates = [], lockdownDates = [] } = {}) {
  validate(context, asOf, historicalMode);
  const candidates = catalogCandidates(sourceVersions, historicalVersionStates, asOf, historicalMode);
  const catalog = candidates.map((version) => translateRelease(version, { context, asOf, historicalMode, historicalVersionStates, lockdownDates }));
  return {
    contractVersion: "1.0", game: "stumble-guys", request: { context, asOf: dateOnly(asOf), historicalMode },
    releases: catalog.filter((release) => release.eligibility.value === "ELIGIBLE"),
    ineligibleReleases: catalog.filter((release) => release.eligibility.value === "INELIGIBLE"),
    unclassifiedReleases: catalog.filter((release) => release.eligibility.value === "UNKNOWN"),
  };
}

/** Same public operation as WOF, with Jira-owned SPACE release state and dates. */
export function selectStumbleGuysLatestMajorRelease({ sourceVersions } = {}) {
  const game = "stumble-guys";
  const sourceEvidence = { source: "JIRA", projectKey: "SPACE" };
  const unavailable = (reason) => unavailableMajorRelease(game, reason, sourceEvidence);
  if (!Array.isArray(sourceVersions)) return unavailable("Jira version catalogue is unavailable.");
  const catalog = requestStumbleGuysReleases({ context: "LIVE", sourceVersions });
  const candidates = catalog.releases.filter((release) => release.isMajorRelease === true && validReleaseDate(release.releaseDate));
  candidates.sort((a, b) => compareMajorVersion(b.name, a.name) || String(a.name).localeCompare(String(b.name)));
  const selected = candidates[0];
  if (!selected) return unavailable("No eligible released major version with a valid Jira release date is available.");
  const version = selected.name.trim();
  const matches = sourceVersions.filter((entry) => String(entry?.name ?? "").trim() === version);
  const id = selected.id == null ? "" : String(selected.id).trim();
  // Repeated identical rows are harmless; conflicting dates/state/identity fail closed.
  if (!id || matches.some((entry) => String(entry.id ?? "").trim() !== id || entry.released !== true || entry.archived === true || validReleaseDate(entry.releaseDate) !== selected.releaseDate)
      || sourceVersions.some((entry) => String(entry?.id ?? "").trim() === id && String(entry?.name ?? "").trim() !== version)) {
    return unavailable(`An unambiguous Jira release ID and date mapped exactly to ${version} are unavailable.`);
  }
  return { contractVersion: "1.0", availability: "AVAILABLE", game, version, liveDate: selected.releaseDate, releaseId: id,
    platformDates: { ios: null, android: null },
    evidence: { ...sourceEvidence, jiraVersion: { id, name: version }, releaseDate: selected.releaseDate,
      releaseType: "MAJOR", selectionPolicy: "Highest numeric two-part Jira version; released, non-archived, with a valid Jira release date.",
      releaseEvidence: selected.evidence }, unavailableReasons: [],
  };
}

/** Two numeric components are major; three are patch/minor; other names are unknown. */
function releaseVersionKind(name) {
  const normalized = String(name ?? "").trim();
  const releaseType = /^\d+\.\d+$/.test(normalized) ? "MAJOR" : /^\d+\.\d+\.\d+$/.test(normalized) ? "PATCH" : "UNKNOWN";
  return { releaseType, isMajorRelease: releaseType === "UNKNOWN" ? null : releaseType === "MAJOR" };
}
function validReleaseDate(value) {
  const normalized = dateOnly(value);
  return normalized && !Number.isNaN(Date.parse(normalized)) && new Date(normalized).toISOString().slice(0, 10) === normalized ? normalized : null;
}
function compareMajorVersion(left, right) {
  const a = left.trim().split(".").map(BigInt); const b = right.trim().split(".").map(BigInt);
  for (let i = 0; i < 2; i++) if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
  return 0;
}

/**
 * Deprecated compatibility response. It retains release membership only;
 * release milestone subsets replace the former leakage decision output.
 */
export function requestStumbleGuysReleaseIssues({ releaseId, context, asOf = null, historicalMode = "exact", includeResolved = true, sourceIssues = [], sourceVersions = [], historicalVersionStates = [], lockdownDates = [] } = {}) {
  if (!releaseId) throw new TypeError("releaseId is required");
  if (!Array.isArray(sourceIssues)) throw new TypeError("sourceIssues must be an array");
  const catalog = requestStumbleGuysReleases({ context, asOf, historicalMode, sourceVersions, historicalVersionStates, lockdownDates });
  const selected = [...catalog.releases, ...catalog.ineligibleReleases, ...catalog.unclassifiedReleases].find((release) => String(release.id) === String(releaseId));
  const translated = sourceIssues.map((raw) => {
    const issue = translateStumbleGuysIssue(raw, { asOf, historicalVersionStates, historicalMode });
    const releaseMembership = membership(raw, releaseId);
    return { ...issue, releaseMembership };
  });
  const visibility = includeResolved ? translated : translated.filter((issue) => issue.status.normalized !== "RESOLVED");
  return {
    contractVersion: "1.0", game: "stumble-guys", request: { releaseId, context, asOf: dateOnly(asOf), historicalMode, includeResolved },
    deprecated: { replacement: "requestReleaseIssueSubset", reason: "Release milestone subsets replace the former leakage decision output." },
    release: selected ?? unavailableRelease(releaseId, context, asOf),
    issues: visibility.filter((issue) => issue.releaseMembership.matchesAffectedVersion === true || issue.releaseMembership.matchesFixVersion === true),
    unclassifiedIssues: visibility.filter((issue) => issue.releaseMembership.matchesAffectedVersion === "UNKNOWN" || issue.releaseMembership.matchesFixVersion === "UNKNOWN"),
  };
}

/** Source-backed, mutually exclusive DEV/RT/LIVE release milestone cohorts. */
export async function requestStumbleGuysReleaseIssueSubset({ releaseId, cohort, asOf = null, historicalVersionStates = [], historicalMode = "exact", pageSize, workstreamIds } = {}, source) {
  const requestedAsOf = dateOnly(asOf);
  const request = { releaseId, cohort, asOf: requestedAsOf, historicalMode };
  if (!releaseId) return unavailableSubset(request, null, ["releaseId is required."]);
  if (!cohorts.has(cohort)) return unavailableSubset(request, null, ["cohort must be PRE_RELEASE_DEFECTS, POST_RELEASE_DEFECTS, DEV_DEFECTS, or RT_DEFECTS."]);
  if (cohort === "POST_RELEASE_DEFECTS" && !requestedAsOf) return unavailableSubset(request, null, ["asOf is required for POST_RELEASE_DEFECTS."]);
  if (asOf && !requestedAsOf) return unavailableSubset(request, null, ["asOf must be YYYY-MM-DD."]);
  if (!modes.has(historicalMode)) return unavailableSubset(request, null, ["historicalMode must be exact or last-known."]);
  if (!source || typeof source.fetchIssues !== "function") return unavailableSubset(request, null, ["An authorized Jira source with fetchIssues is required."]);

  let sourceVersions;
  let lockdownDates = [];
  try {
    sourceVersions = await source.fetchVersions({ game: "stumble-guys", projectKey: "SPACE", releaseId, asOf: requestedAsOf, historicalMode });
  } catch (error) {
    return unavailableSubset(request, null, [`Release metadata is unavailable: ${error.message}`]);
  }
  if (["DEV_DEFECTS", "RT_DEFECTS"].includes(cohort)) {
    try {
      lockdownDates = await source.fetchLockdownDates({ game: "stumble-guys", projectKey: "SPACE", releaseId, asOf: requestedAsOf });
    } catch (error) {
      return unavailableSubset(request, null, [`Approved lockdown-date evidence is unavailable: ${error.message}`]);
    }
  }
  if (!Array.isArray(sourceVersions)) return unavailableSubset(request, null, ["Release metadata source did not return a version array."]);
  if (["DEV_DEFECTS", "RT_DEFECTS"].includes(cohort) && !Array.isArray(lockdownDates)) return unavailableSubset(request, null, ["Lockdown-date source did not return an observation array."]);

  // `asOf` is the post-release cohort window end. It becomes a historical
  // release-state request only when source-injected historical observations
  // were explicitly supplied.
  const releaseAsOf = Array.isArray(historicalVersionStates) && historicalVersionStates.length ? requestedAsOf : null;
  const catalog = requestStumbleGuysReleases({ context: "LIVE", asOf: releaseAsOf, historicalMode, sourceVersions, historicalVersionStates, lockdownDates });
  const release = [...catalog.releases, ...catalog.ineligibleReleases, ...catalog.unclassifiedReleases].find((candidate) => String(candidate.id) === String(releaseId)) ?? unavailableRelease(releaseId, "LIVE", releaseAsOf);
  const releaseReasons = releaseUnavailableReasons(release, cohort, requestedAsOf);
  if (releaseReasons.length) return unavailableSubset(request, release, releaseReasons, { releaseMetadataSupplied: true, lockdownDateEvidenceSupplied: ["DEV_DEFECTS", "RT_DEFECTS"].includes(cohort) });

  const definition = getStumbleGuysRequestDefinition({ useCase: "release-cohort", includeResolved: true, releaseName: release.name });
  let sourceIssues;
  try {
    sourceIssues = await source.fetchIssues({ jql: definition.jql, fields: definition.fields, pageSize });
  } catch (error) {
    return unavailableSubset(request, release, [`Issue source is unavailable: ${error.message}`], { requestDefinition: definition });
  }
  if (!Array.isArray(sourceIssues)) return unavailableSubset(request, release, ["Issue source did not return an issue array."], { requestDefinition: definition });

  const issues = [];
  const excludedIssues = [];
  for (const raw of sourceIssues) {
    const issue = translateStumbleGuysIssue(raw, { asOf: releaseAsOf, historicalVersionStates, historicalMode });
    const releaseMembership = membership(raw, releaseId);
    const decision = selectSubsetIssue(issue, releaseMembership, release, cohort, requestedAsOf);
    if (decision.included) issues.push({ ...issue, releaseMembership, milestoneSubset: decision.evidence });
    else excludedIssues.push({ key: issue.source.issueKey, reason: decision.reason, evidence: decision.evidence });
  }
  const scoped = filterStumbleGuysWorkstreams(issues, workstreamIds);
  for (const issue of scoped.excluded) excludedIssues.push({ key: issue.source.issueKey, reason: `Workstream: ${issue.workstream.state === "ASSIGNED" ? "WORKSTREAM_NOT_SELECTED" : issue.workstream.reason}`, workstream: issue.workstream });
  return {
    contractVersion: "1.0", game: "stumble-guys", release: releaseSummary(release), cohort, asOf: requestedAsOf, availability: scoped.evidence.availability,
    issues: scoped.issues, includedIssueKeys: scoped.issues.map((issue) => issue.source.issueKey), excludedIssues,
    evidence: {
      workstreamFilter: scoped.evidence,
      eligibilityPolicy: "SPACE Bug; non-archived; non-Toolbox; labels supplied and not backtracking; selected Affects Version required.",
      boundaryRule: boundaryRule(cohort, release.releaseDate, release.lockdownDate, requestedAsOf),
      releaseState: release.eligibility, historicalState: release.historicalState,
      source: { requestDefinition: definition, issueCountReceived: sourceIssues.length, releaseMetadataSupplied: true, lockdownDateEvidenceSupplied: ["DEV_DEFECTS", "RT_DEFECTS"].includes(cohort) },
    },
    unavailableReasons: scoped.evidence.availability === "AVAILABLE" ? [] : ["Workstream association is UNKNOWN for one or more eligible selected-release issues."],
  };
}

function selectSubsetIssue(issue, releaseMembership, release, cohort, asOf) {
  const evidence = [{ sourceField: "Reader eligibility", observedValue: issue.eligibility.value, interpretation: issue.eligibility.value }, ...releaseMembership.evidence, { sourceField: "Release cohort", observedValue: { releaseDate: release.releaseDate, lockdownDate: release.lockdownDate, asOf }, interpretation: cohort }, { sourceField: "created", observedValue: issue.timestamps.createdAt ?? null, interpretation: issue.timestamps.createdAt ? "SUPPLIED" : "MISSING" }, ...issue.releaseContext.discovery.evidence, ...issue.releaseContext.legacyLiveEnvironment.evidence];
  const exclude = (reason) => ({ included: false, reason, evidence: [...evidence, { sourceField: "Cohort boundary", observedValue: boundaryRule(cohort, release.releaseDate, release.lockdownDate, asOf), interpretation: "EXCLUDED" }] });
  if (issue.eligibility.value !== "ELIGIBLE") return exclude("Issue is not Reader-eligible.");
  if (releaseMembership.matchesAffectedVersion === "UNKNOWN") return exclude("Missing selected Affects Version evidence.");
  if (releaseMembership.matchesAffectedVersion !== true) return exclude("Issue does not match the selected Affects Version.");
  const labelsEvidence = issue.classifications.playerFacing.evidence.find((entry) => entry.sourceField === "Labels");
  if (labelsEvidence?.observedValue === null) return exclude("Labels were not supplied; backtracking exclusion cannot be evaluated.");
  if (issue.classifications.playerFacing.originalLabels.some((label) => label.trim().toLowerCase() === "backtracking")) return exclude("Issue has an excluded backtracking label.");
  const created = dateOnly(issue.timestamps.createdAt);
  if (!created) return exclude("Issue created date is unavailable or invalid.");
  if (!inCohort(created, cohort, release.lockdownDate, release.releaseDate, asOf)) return exclude(`Issue created date is outside the ${cohort} cohort window.`);
  return { included: true, reason: null, evidence: [...evidence, { sourceField: "Cohort boundary", observedValue: boundaryRule(cohort, release.releaseDate, release.lockdownDate, asOf), interpretation: "INCLUDED" }] };
}

function inCohort(created, cohort, lockdownDate, releaseDate, asOf) {
  if (cohort === "PRE_RELEASE_DEFECTS") return created < releaseDate;
  if (cohort === "POST_RELEASE_DEFECTS") return created >= releaseDate && created <= asOf;
  if (cohort === "DEV_DEFECTS") return created < lockdownDate;
  if (cohort === "RT_DEFECTS") return created >= lockdownDate && created < releaseDate;
  return created >= releaseDate && created <= asOf;
}

function boundaryRule(cohort, releaseDate, lockdownDate, asOf) {
  if (cohort === "PRE_RELEASE_DEFECTS") return { expression: "created < releaseDate", lockdownDate: null, releaseDate, asOf: null };
  if (cohort === "POST_RELEASE_DEFECTS") return { expression: "releaseDate <= created <= asOf", lockdownDate: null, releaseDate, asOf };
  if (cohort === "DEV_DEFECTS") return { expression: "created < lockdownDate", lockdownDate, releaseDate, asOf: null };
  return { expression: "lockdownDate <= created < releaseDate", lockdownDate, releaseDate, asOf: null };
}

function releaseUnavailableReasons(release, cohort, asOf) {
  const reasons = [];
  if (!release || release.eligibility?.value !== "ELIGIBLE") reasons.push(...(release?.eligibility?.reasons ?? ["Selected release eligibility cannot be established."]));
  if (!dateOnly(release?.releaseDate)) reasons.push("Selected release date is unavailable.");
  if (["DEV_DEFECTS", "RT_DEFECTS"].includes(cohort) && !dateOnly(release?.lockdownDate)) reasons.push("Selected release lockdown date is unavailable for this cohort.");
  if (cohort === "POST_RELEASE_DEFECTS" && (!asOf || asOf < release.releaseDate)) reasons.push("POST_RELEASE_DEFECTS requires an asOf date on or after the selected release date.");
  return [...new Set(reasons)];
}

function unavailableSubset(request, release, unavailableReasons, source = {}) {
  return { contractVersion: "1.0", game: "stumble-guys", release: releaseSummary(release ?? unavailableRelease(request.releaseId, "LIVE", request.asOf)), cohort: request.cohort ?? null, asOf: request.asOf ?? null, availability: "UNAVAILABLE", issues: [], includedIssueKeys: [], excludedIssues: [], evidence: { eligibilityPolicy: "SPACE Bug; non-archived; non-Toolbox; labels supplied and not backtracking; selected Affects Version required.", boundaryRule: request.cohort ? boundaryRule(request.cohort, release?.releaseDate ?? null, release?.lockdownDate ?? null, request.asOf ?? null) : null, releaseState: release?.eligibility ?? null, historicalState: release?.historicalState ?? null, source }, unavailableReasons };
}

function releaseSummary(release) {
  return { id: release?.id ?? null, name: release?.name ?? null, ...releaseVersionKind(release?.name), liveDate: release?.releaseDate ?? null, releaseDate: release?.releaseDate ?? null, lockdownDate: release?.lockdownDate ?? null, state: release?.context ?? "UNKNOWN", eligibility: release?.eligibility ?? { value: "UNKNOWN", reasons: ["Selected release was not supplied."], evidence: [] }, historicalState: release?.historicalState ?? null, evidence: release?.evidence ?? [] };
}

function translateRelease(version, options) {
  const current = !options.asOf;
  const observation = current ? null : historicalObservation(version, options.historicalVersionStates, dateOnly(options.asOf), options.historicalMode);
  const raw = current ? version : observation?.record ?? null;
  const id = version.id ?? version.version_id ?? raw?.version_id ?? null;
  const name = version.name ?? version.version_name ?? raw?.version_name ?? null;
  const released = current ? boolean(version.released) : boolean(raw?.released);
  const archived = current ? boolean(version.archived) : boolean(raw?.archived);
  const releaseDate = validReleaseDate(current ? version.releaseDate : raw?.release_date);
  const lockdown = lockdownDate({ id, name }, options.lockdownDates);
  const state = current ? "CURRENT" : observation ? options.historicalMode === "exact" ? "EXACT" : "LAST_KNOWN" : "UNAVAILABLE";
  const historicalState = {
    state, requestedAsOfDate: dateOnly(options.asOf), observedSnapshotDate: observation?.record.snapshot_date ?? null,
    observedSnapshotTimestampUtc: observation?.record.snapshot_timestamp_utc ?? null, sourceObservation: observation?.record ?? null,
    evidence: [{ sourceField: current ? "Jira version metadata" : "Historical SPACE version state", observedValue: raw, interpretation: state }],
  };
  const releaseContext = released === true ? "LIVE" : released === false ? "DEV" : "UNKNOWN";
  const reasons = [];
  if (archived === true) reasons.push("Version is archived.");
  if (released === null) reasons.push("Release state is unavailable.");
  if (releaseContext !== "UNKNOWN" && releaseContext !== options.context) reasons.push(`Release is ${releaseContext}, not ${options.context}.`);
  const value = reasons.length ? released === null ? "UNKNOWN" : "INELIGIBLE" : "ELIGIBLE";
  return {
    id, name, ...releaseVersionKind(name), released, archived, releaseDate, lockdownDate: lockdown.value,
    eligibility: { value, reasons, evidence: [{ sourceField: "released", observedValue: released, interpretation: releaseContext }, { sourceField: "archived", observedValue: archived, interpretation: archived ? "INELIGIBLE" : "NOT_ARCHIVED" }, ...lockdown.evidence] },
    context: releaseContext, historicalState,
    source: { system: "jira", projectKey: "SPACE", versionId: id, versionName: name },
    evidence: [...historicalState.evidence, ...lockdown.evidence], notes: lockdown.value ? [] : ["No approved lockdown-date observation was supplied."],
  };
}

function membership(raw, releaseId) {
  const fields = raw.fields ?? {};
  const affected = fields.versions;
  const fixed = fields.fixVersions;
  const affectedKnown = Array.isArray(affected);
  const fixedKnown = Array.isArray(fixed);
  const matching = [...(affectedKnown ? affected : []), ...(fixedKnown ? fixed : [])].filter((version) => String(version?.id) === String(releaseId));
  return {
    matchesAffectedVersion: affectedKnown ? affected.some((version) => String(version?.id) === String(releaseId)) : "UNKNOWN",
    matchesFixVersion: fixedKnown ? fixed.some((version) => String(version?.id) === String(releaseId)) : "UNKNOWN",
    matchedReleaseIds: [...new Set(matching.map((version) => version.id).filter(Boolean))], matchedReleaseNames: [...new Set(matching.map((version) => version.name).filter(Boolean))],
    evidence: [{ sourceField: "Affects versions", observedValue: affected ?? null, interpretation: affectedKnown ? "SUPPLIED" : "UNKNOWN" }, { sourceField: "Fix versions", observedValue: fixed ?? null, interpretation: fixedKnown ? "SUPPLIED" : "UNKNOWN" }],
  };
}

function catalogCandidates(versions, observations, asOf, mode) {
  const base = Array.isArray(versions) ? versions : [];
  if (!asOf) return base;
  const observed = (Array.isArray(observations) ? observations : []).filter((record) => record?.project_key === "SPACE" && (mode === "exact" ? record.snapshot_date === dateOnly(asOf) : record.snapshot_date <= dateOnly(asOf)));
  const byId = new Map([...base, ...observed].map((value) => [String(value.id ?? value.version_id), value]));
  return [...byId.values()];
}
function historicalObservation(version, records, asOf, mode) {
  const versionId = version.id ?? version.version_id ?? null;
  const versionName = version.name ?? version.version_name ?? null;
  const candidates = (Array.isArray(records) ? records : []).filter((record) => record?.project_key === "SPACE" && (versionId != null ? String(record.version_id) === String(versionId) : record.version_name === versionName) && (mode === "exact" ? record.snapshot_date === asOf : record.snapshot_date <= asOf));
  candidates.sort((a, b) => String(a.snapshot_timestamp_utc ?? a.snapshot_date).localeCompare(String(b.snapshot_timestamp_utc ?? b.snapshot_date)));
  return candidates.length ? { record: candidates.at(-1), matchedBy: versionId != null ? "VERSION_ID" : "VERSION_NAME_FALLBACK" } : null;
}
function lockdownDate(version, observations) {
  const match = (Array.isArray(observations) ? observations : []).find((record) => version.id != null ? String(record.version_id) === String(version.id) : record.version_name === version.name);
  return { value: match?.lockdown_date ?? null, evidence: [{ sourceField: "Approved lockdown-date source", observedValue: match ?? null, interpretation: match?.lockdown_date ? "AVAILABLE" : "UNAVAILABLE" }] };
}
function unavailableRelease(id, context, asOf) { return { id, name: null, released: null, archived: null, releaseDate: null, lockdownDate: null, eligibility: { value: "UNKNOWN", reasons: ["Selected release was not supplied."], evidence: [] }, context: "UNKNOWN", historicalState: { state: "UNAVAILABLE", requestedAsOfDate: dateOnly(asOf), observedSnapshotDate: null, observedSnapshotTimestampUtc: null, sourceObservation: null, evidence: [] }, source: { system: "jira", projectKey: "SPACE", versionId: id, versionName: null }, evidence: [], notes: [] }; }
function validate(context, asOf, mode) { if (!contexts.has(context)) throw new RangeError("context must be DEV or LIVE"); if (asOf && !dateOnly(asOf)) throw new RangeError("asOf must be YYYY-MM-DD"); if (!modes.has(mode)) throw new RangeError("historicalMode must be exact or last-known"); }
function dateOnly(value) { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null; }
function boolean(value) { return typeof value === "boolean" ? value : null; }
function unavailableTimeline(reason) { return { availability: "UNAVAILABLE", records: [], evidence: { provider: "stumble-guys Jira version catalog", source: "Jira" }, unavailableReasons: [reason] }; }
