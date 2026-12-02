import { createReleaseDeadlineFacts } from "./release-deadline-facts.js";
import { resolveWofRelease, selectWofLatestMajorRelease } from "./wheel-of-fortune-releases.js";
import { SCRABBLE_GO, SCRABBLE_2 } from "../config/scrabble.js";
import { WHEEL_OF_FORTUNE } from "../config/wheel-of-fortune.js";
import { translateScrabbleIssue } from "./scrabble.js";
import { translateWheelOfFortuneIssue } from "./wheel-of-fortune.js";
import { translateCycleTime } from "./stumble-guys-space-capabilities.js";
import { createFactualApis } from "./generic-factual-apis.js";

const sharedCapabilities = ["issue-eligibility", "priority-criticality", "resolution-outcomes", "lifecycle-events", "lifecycle-facts", "cycle-time", "cycle-time-facts", "issue-history", "issue-facts", "release-context", "release-catalog", "release-timeline", "release-membership", "release-cohorts"];
const scrabbleCapabilities = [...sharedCapabilities, "historical-release-state"];
export const SCRABBLE_GO_CAPABILITIES = Object.freeze([...scrabbleCapabilities]);
export const SCRABBLE_2_CAPABILITIES = Object.freeze([...scrabbleCapabilities]);
export const WOF_CAPABILITIES = Object.freeze([...sharedCapabilities, "latest-major-release", "release-deadline-facts"]);
export const SCRABBLE_GO_CAPABILITY_VERSION = "scrabble-go.v3";
export const SCRABBLE_2_CAPABILITY_VERSION = "scrabble-2.v3";
export const WOF_CAPABILITY_VERSION = "wheel-of-fortune.v5";

export function getScrabbleRequestDefinition(config, version, { useCase = "quality-issues", includeResolved = false, resolutionDateFrom = null, resolutionDateEndExclusive = null, createdBeforeExclusive = null, resolutionDateFromOrUnresolved = null, asOf = null } = {}) {
  if (!["quality-issues", "issue-history", "cycle-time", "lifecycle-facts", "release-catalog", "release-cohort"].includes(useCase)) throw new RangeError(`Unsupported ${config.game} use case: ${useCase}`);
  if (useCase === "release-catalog") return { capabilityVersion: version, useCase, jql: null, fields: ["id", "name", "released", "releaseDate"] };
  const productValues = [...config.productValues].map((value) => `"${escape(value)}"`).join(", "); const clauses = ["project = SCR", ...(asOf ? [] : [`cf[11095] IN (${productValues})`]), "issuetype = Bug"];
  if (!includeResolved) clauses.push("statusCategory != Done"); if (resolutionDateFrom) clauses.push(`resolutiondate >= "${resolutionDateFrom} 00:00"`); if (resolutionDateEndExclusive) clauses.push(`resolutiondate < "${resolutionDateEndExclusive} 00:00"`); if (createdBeforeExclusive) clauses.push(`created < "${createdBeforeExclusive} 00:00"`); if (resolutionDateFromOrUnresolved) clauses.push(`(resolution IS EMPTY OR resolutiondate >= "${resolutionDateFromOrUnresolved} 00:00")`); if (asOf) clauses.push(`created <= "${asOf} 23:59"`);
  return { capabilityVersion: version, useCase, jql: clauses.join(" AND "), fields: ["project", "issuetype", "status", "resolution", "customfield_11095", "versions", "fixVersions", "priority", "labels", "components", "created", "updated", "resolutiondate"] };
}
export function getWofRequestDefinition({ useCase = "quality-issues", includeResolved = false, resolutionDateFrom = null, resolutionDateEndExclusive = null, createdBeforeExclusive = null, resolutionDateFromOrUnresolved = null } = {}) {
  if (!["quality-issues", "issue-history", "cycle-time", "lifecycle-facts", "release-catalog", "release-cohort"].includes(useCase)) throw new RangeError(`Unsupported WOF use case: ${useCase}`);
  if (useCase === "release-catalog") return { capabilityVersion: WOF_CAPABILITY_VERSION, useCase, jql: null, fields: ["id", "name", "released", "releaseDate"] };
  const clauses = ["project = WOF", "issuetype = Bug"]; if (!includeResolved) clauses.push("statusCategory != Done"); if (resolutionDateFrom) clauses.push(`resolutiondate >= "${resolutionDateFrom} 00:00"`); if (resolutionDateEndExclusive) clauses.push(`resolutiondate < "${resolutionDateEndExclusive} 00:00"`); if (createdBeforeExclusive) clauses.push(`created < "${createdBeforeExclusive} 00:00"`); if (resolutionDateFromOrUnresolved) clauses.push(`(resolution IS EMPTY OR resolutiondate >= "${resolutionDateFromOrUnresolved} 00:00")`);
  return { capabilityVersion: WOF_CAPABILITY_VERSION, useCase, jql: clauses.join(" AND "), fields: ["project", "issuetype", "status", "resolution", "versions", "fixVersions", "priority", "labels", "components", "created", "updated", "resolutiondate"] };
}

export function scrabbleContext(config, sourceVersions, externalContext, asOf = null) { const releases = Array.isArray(externalContext?.releases) ? externalContext.releases : []; const valid = releases.map((release) => ({ release, version: findScrabbleVersion(sourceVersions, release) })).filter(({ release, version }) => normalizeProduct(release.product) === normalizeProduct(config.releaseProduct) && release.releaseDate && (!asOf || release.releaseDate <= asOf) && version).sort((a, b) => b.release.releaseDate.localeCompare(a.release.releaseDate) || compareVersion(b.release.version, a.release.version))[0]; if (!valid) return null; const byId = new Map((sourceVersions ?? []).map((version, rank) => [String(version.id ?? ""), rank])); const byName = new Map((sourceVersions ?? []).map((version, rank) => [String(version.name ?? ""), rank])); const selected = valid.version; const latestReleaseRank = byId.get(String(selected.id ?? "")); return Number.isFinite(latestReleaseRank) ? { latestReleaseId: selected.id, latestReleaseName: selected.name, latestReleaseRank, versionRankById: byId, versionRankByName: byName, releaseDate: valid.release.releaseDate, lockdownDate: valid.release.lockdownDate, source: asOf ? "confluence-historical-release-database" : "confluence-release-database", provenance: externalContext?.provenance ?? null, asOf } : null; }
export function wofContext(sourceVersions, externalContext) { const production = externalContext?.latestProduction; if (!production?.name) return null; const numeric = (sourceVersions ?? []).filter((version) => /^\d+(?:\.\d+)+$/.test(String(version.name ?? ""))).sort((a, b) => compareVersion(a.name, b.name)); const selected = numeric.find((version) => version.name === production.name); if (!selected) return null; const byId = new Map(numeric.map((version, rank) => [String(version.id ?? ""), rank])); const latestProductionRank = byId.get(String(selected.id)); return { latestProductionId: selected.id, latestProductionName: selected.name, latestProductionRank, versionRankById: byId, releaseDate: production.releaseDate, source: "confluence-production-build", provenance: externalContext?.provenance ?? null }; }
export function scrabbleAdapter(config, version) { const translateIssue = (raw, options) => translateScrabbleIssue(raw, config, options); const getRequestDefinition = (request) => getScrabbleRequestDefinition(config, version, request); const getTranslationOptions = async ({ source, asOf }) => { const [sourceVersions, externalContext] = await Promise.all([source.fetchVersions({ game: config.game }), source.fetchReleaseContext({ game: config.game })]); const releaseContext = scrabbleContext(config, sourceVersions, externalContext, asOf); if (!releaseContext) throw new Error(`${config.game} Confluence/Jira release context is unavailable for ${asOf ?? "the current date"}.`); return { releaseContext }; }; const translateLifecycleEvents = lifecycle("Closed", "Open"); return { defaultReportingTimezone: config.reportingTimezone, capabilityVersion: version, capabilities: version === SCRABBLE_GO_CAPABILITY_VERSION ? SCRABBLE_GO_CAPABILITIES : SCRABBLE_2_CAPABILITIES, translateIssue, getRequestDefinition, requestReleases: (request) => externalReleases(config.game, request, "scrabble"), requestReleaseIssueSubset: (request, source) => externalSubset(config.game, request, source, "scrabble"), getReleaseTimelineRecords: (input) => externalTimelineRecords(config.game, input, "scrabble", config), translateCycleTime, translateLifecycleEvents, needsReleaseContext: true, getTranslationOptions, historicalIssueFields: ["Affects Version", "Affects Version/s", "Scrabble Version"], ...createFactualApis({ game: config.game, timezone: config.reportingTimezone, capabilityVersion: version, translateIssue, getRequestDefinition, getTranslationOptions, translateLifecycleEvents }) }; }
const wofTranslateOptions = async ({ source }) => { const [sourceVersions, externalContext] = await Promise.all([source.fetchVersions({ game: WHEEL_OF_FORTUNE.game }), source.fetchReleaseContext({ game: WHEEL_OF_FORTUNE.game })]); const releaseContext = wofContext(sourceVersions, externalContext); if (!releaseContext) throw new Error("Wheel of Fortune Confluence/Jira production build context is unavailable."); return { releaseContext }; };
const wofLifecycle = lifecycle("Closed", "Verify");
const wofDeadlineFacts = createReleaseDeadlineFacts({ game: WHEEL_OF_FORTUNE.game, timezone: WHEEL_OF_FORTUNE.reportingTimezone, capabilityVersion: WOF_CAPABILITY_VERSION, completedStatuses: WHEEL_OF_FORTUNE.completedStatuses, requestReleaseIssueSubset: (request, source) => externalSubset(WHEEL_OF_FORTUNE.game, request, source, "wof") });
export const wheelOfFortuneAdapter = { requestReleaseDeadlineFacts: wofDeadlineFacts, requestLatestMajorRelease: selectWofLatestMajorRelease, defaultReportingTimezone: WHEEL_OF_FORTUNE.reportingTimezone, capabilityVersion: WOF_CAPABILITY_VERSION, capabilities: WOF_CAPABILITIES, translateIssue: translateWheelOfFortuneIssue, getRequestDefinition: getWofRequestDefinition, requestReleases: (request) => externalReleases(WHEEL_OF_FORTUNE.game, request, "wof"), requestReleaseIssueSubset: (request, source) => externalSubset(WHEEL_OF_FORTUNE.game, request, source, "wof"), getReleaseTimelineRecords: (input) => externalTimelineRecords(WHEEL_OF_FORTUNE.game, input, "wof"), translateCycleTime, translateLifecycleEvents: wofLifecycle, needsReleaseContext: true, getTranslationOptions: wofTranslateOptions, ...createFactualApis({ game: WHEEL_OF_FORTUNE.game, timezone: WHEEL_OF_FORTUNE.reportingTimezone, capabilityVersion: WOF_CAPABILITY_VERSION, translateIssue: translateWheelOfFortuneIssue, getRequestDefinition: getWofRequestDefinition, getTranslationOptions: wofTranslateOptions, translateLifecycleEvents: wofLifecycle }) };

function externalTimelineRecords(game, { sourceVersions = [], externalContext = null } = {}, kind, config = null) {
  if (!Array.isArray(sourceVersions)) return unavailableTimeline(kind, "Jira version catalog did not return an array.");
  const versionsByName = new Map(sourceVersions.map((version) => [String(version?.name ?? ""), version]));
  const externalReleases = kind === "wof" ? externalContext?.releases : externalContext?.releases?.filter((release) => normalizeProduct(release.product) === normalizeProduct(config.releaseProduct));
  if (!Array.isArray(externalReleases)) return unavailableTimeline(kind, "Authoritative external release catalog is unavailable.");
  const records = externalReleases.flatMap((release) => {
    const version = kind === "scrabble" ? findScrabbleVersion(sourceVersions, release) : versionsByName.get(String(release?.name ?? ""));
    if (!version || version.archived === true || !dateOnly(release?.releaseDate)) return [];
    return [{ id: version.id ?? null, name: version.name ?? release.name ?? null, releaseDate: dateOnly(release.releaseDate), lockdownDate: dateOnly(release.lockdownDate), evidence: [
      { sourceField: kind === "wof" ? "Confluence Builds live date" : "Confluence Releases Data Android Rollout Start", observedValue: release.releaseDate, interpretation: "AUTHORITATIVE_RELEASE_DATE" },
      { sourceField: "Jira version", observedValue: { id: version.id ?? null, name: version.name ?? null }, interpretation: "MATCHED_FOR_RELEASE_MEMBERSHIP" },
    ] }];
  });
  return { availability: "AVAILABLE", records, evidence: { provider: kind === "wof" ? "wheel-of-fortune Confluence Builds" : `${game} Confluence Releases Data`, source: externalContext?.provenance ?? { system: "Confluence" } }, unavailableReasons: [] };
}
function findScrabbleVersion(versions, release) { return (versions ?? []).find((version) => String(version?.id ?? "") === String(release?.jiraVersionId ?? "")) ?? (versions ?? []).find((version) => String(version?.name ?? "") === String(release?.name ?? "")) ?? (versions ?? []).find((version) => String(version?.name ?? "") === `Release ${release?.version ?? ""}`) ?? null; }

function externalReleases(game, { context, sourceVersions = [], externalContext = null, releaseContext = null } = {}, kind) {
  if (!new Set(["DEV", "LIVE"]).has(context)) throw new RangeError("context must be DEV or LIVE");
  const selected = releaseContext ?? (kind === "wof" ? wofContext(sourceVersions, externalContext) : null);
  if (!selected) return { contractVersion: "1.0", game, request: { context }, releases: [], ineligibleReleases: [], unclassifiedReleases: [{ id: null, name: null, eligibility: { value: "UNKNOWN", reasons: ["External release context is unavailable."], evidence: [] } }] };
  const selectedName = kind === "wof" ? selected.latestProductionName : selected.latestReleaseName;
  const date = selected.releaseDate;
  const releases = sourceVersions.map((version) => ({ id: version.id ?? null, name: version.name ?? null, releaseDate: version.name === selectedName ? date : version.releaseDate?.slice?.(0, 10) ?? null, lockdownDate: version.name === selectedName ? selected.lockdownDate ?? null : null, released: version.released ?? null, archived: version.archived ?? null, context: version.name === selectedName ? "LIVE" : "DEV", eligibility: { value: version.archived ? "INELIGIBLE" : "ELIGIBLE", reasons: version.archived ? ["Version is archived."] : [], evidence: [{ sourceField: "Reader external release context", observedValue: selected, interpretation: version.name === selectedName ? "SELECTED_LIVE" : "CATALOG_VERSION" }] }, source: { system: "jira", projectKey: kind === "wof" ? "WOF" : "SCR", versionId: version.id ?? null, versionName: version.name ?? null }, evidence: [{ sourceField: "External release provenance", observedValue: selected.provenance ?? selected.source, interpretation: selected.source }] }));
  return { contractVersion: "1.0", game, request: { context }, releases: releases.filter((release) => release.context === context && release.eligibility.value === "ELIGIBLE"), ineligibleReleases: releases.filter((release) => release.eligibility.value === "INELIGIBLE"), unclassifiedReleases: [] };
}
async function externalSubset(game, { releaseId, cohort, asOf = null, pageSize = 500, timezone = WHEEL_OF_FORTUNE.reportingTimezone } = {}, source, kind) {
  const allowed = new Set(["PRE_RELEASE_DEFECTS", "POST_RELEASE_DEFECTS", "DEV_DEFECTS", "RT_DEFECTS"]);
  if (!releaseId || !allowed.has(cohort)) return subsetUnavailable(game, releaseId, cohort, ["releaseId and supported cohort are required."]);
  try {
    if (kind === "wof") new Intl.DateTimeFormat("en-CA", { timeZone: timezone });
    const [versions, external] = await Promise.all([source.fetchVersions({ game }), source.fetchReleaseContext({ game })]);
    const selected = versions.find((version) => String(version.id) === String(releaseId));
    const metadata = kind === "wof"
      ? resolveWofRelease({ releaseId, sourceVersions: versions, externalContext: external })
      : external.releases?.find((entry) => entry.name === selected?.name);
    if (!selected || !metadata?.releaseDate) return subsetUnavailable(game, releaseId, cohort, ["Selected release date is unavailable."]);
    if (["DEV_DEFECTS", "RT_DEFECTS"].includes(cohort) && !metadata.lockdownDate) return subsetUnavailable(game, releaseId, cohort, ["Selected release lockdown date is unavailable."]);
    if (cohort === "POST_RELEASE_DEFECTS" && !/^\d{4}-\d{2}-\d{2}$/.test(asOf ?? "")) return subsetUnavailable(game, releaseId, cohort, ["asOf is required for POST_RELEASE_DEFECTS."]);
    const definition = kind === "wof" ? getWofRequestDefinition({ useCase: "release-cohort", includeResolved: true }) : getScrabbleRequestDefinition(game === "scrabble-go" ? SCRABBLE_GO : SCRABBLE_2, game === "scrabble-go" ? SCRABBLE_GO_CAPABILITY_VERSION : SCRABBLE_2_CAPABILITY_VERSION, { useCase: "release-cohort", includeResolved: true });
    const rawIssues = await source.fetchIssues({ jql: `${definition.jql} AND affectedVersion = "${escape(kind === "wof" ? metadata.id : selected.name)}"`, fields: definition.fields, pageSize });
    const options = kind === "wof" ? { releaseContext: wofContext(versions, external) } : { releaseContext: scrabbleContext(game === "scrabble-go" ? SCRABBLE_GO : SCRABBLE_2, versions, external) };
    const translate = kind === "wof" ? (raw) => translateWheelOfFortuneIssue(raw, options) : (raw) => translateScrabbleIssue(raw, game === "scrabble-go" ? SCRABBLE_GO : SCRABBLE_2, options);
    const issues = []; const excludedIssues = [];
    for (const raw of rawIssues) {
      const issue = translate(raw);
      const created = kind === "wof" ? createdDate(issue.timestamps.createdAt, timezone) : typeof issue.timestamps.createdAt === "string" ? issue.timestamps.createdAt.slice(0, 10) : null;
      const matches = Array.isArray(raw.fields?.versions) && raw.fields.versions.some((version) => String(version.id) === String(releaseId));
      const included = issue.eligibility.value === "ELIGIBLE" && matches && created && (cohort === "PRE_RELEASE_DEFECTS" ? created < metadata.releaseDate : cohort === "POST_RELEASE_DEFECTS" ? created >= metadata.releaseDate && created <= asOf : cohort === "DEV_DEFECTS" ? created < metadata.lockdownDate : created >= metadata.lockdownDate && created < metadata.releaseDate);
      if (included) issues.push(issue);
      else excludedIssues.push({ key: issue.source.issueKey, reason: "Issue is ineligible, missing selected Affects Version, or outside cohort boundary." });
    }
    const release = kind === "wof" ? metadata : { id: selected.id, name: selected.name, releaseDate: metadata.releaseDate, lockdownDate: metadata.lockdownDate ?? null };
    return { contractVersion: "1.0", game, release, cohort, asOf, availability: "AVAILABLE", issues, includedIssueKeys: issues.map((issue) => issue.source.issueKey), excludedIssues, evidence: { ...(kind === "wof" ? { release: metadata.evidence, boundaryTimezone: timezone, membershipPolicy: "Exact selected Jira Affects Version ID; patches are not automatically included." } : {}), source: { requestDefinition: definition, externalContext: external } }, unavailableReasons: [] };
  } catch (error) { return subsetUnavailable(game, releaseId, cohort, [`Release source is unavailable: ${error.message}`]); }
}

function createdDate(value, timezone) {
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(value).toISOString().slice(0, 10) === value ? value : null;
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(value));
  const part = (type) => parts.find((entry) => entry.type === type).value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function subsetUnavailable(game, releaseId, cohort, unavailableReasons) { return { contractVersion: "1.0", game, release: { id: releaseId ?? null, name: null, releaseDate: null, lockdownDate: null }, cohort: cohort ?? null, asOf: null, availability: "UNAVAILABLE", issues: [], includedIssueKeys: [], excludedIssues: [], evidence: {}, unavailableReasons }; }
function lifecycle(completed, reopened) { return (issue = {}, { from = null, to = null } = {}) => { const histories = issue.changelog?.histories; if (!Array.isArray(histories)) return { status: "missing-evidence", events: [], notes: ["Jira changelog was not supplied."], requestedWindow: { from, to } }; return { status: "translated", events: histories.flatMap((history) => (history.items ?? []).flatMap((item) => item.field !== "status" || !within(history.created, from, to) ? [] : item.toString === completed ? [{ type: "COMPLETED", timestamp: history.created, from: item.fromString ?? null, to: item.toString }] : item.fromString === completed && item.toString === reopened ? [{ type: "REOPENED", timestamp: history.created, from: item.fromString, to: item.toString }] : [])), notes: [], requestedWindow: { from, to } }; }; }
function within(value, from, to) { const date = typeof value === "string" ? value.slice(0, 10) : null; return Boolean(date && (!from || date >= from) && (!to || date <= to)); }
function compareVersion(left, right) { const a = String(left ?? "").split(".").map(Number); const b = String(right ?? "").split(".").map(Number); for (let index = 0; index < Math.max(a.length, b.length); index += 1) { const result = (a[index] ?? 0) - (b[index] ?? 0); if (result) return result; } return String(left).localeCompare(String(right)); }
function normalizeProduct(value) { return String(value ?? "").trim().toLowerCase().replace(/\s+/g, ""); }
function escape(value) { return String(value).replace(/[\\"]/g, "\\$&"); }
function dateOnly(value) { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null; }
function unavailableTimeline(kind, reason) { return { availability: "UNAVAILABLE", records: [], evidence: { provider: kind === "wof" ? "wheel-of-fortune Confluence Builds" : "Scrabble Confluence Releases Data" }, unavailableReasons: [reason] }; }
