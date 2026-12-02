import { unavailableMajorRelease } from "../latest-major-release.js";
import { resolveReportingWindow } from "../time-boundaries.js";
import { DICE_WITH_BUDDIES } from "../config/dice-with-buddies.js";
import { translateDiceWithBuddiesIssue } from "./dice-with-buddies.js";
import { getDiceWithBuddiesRequestDefinition } from "./dice-with-buddies-capabilities.js";

const cohorts = new Set(["PRE_RELEASE_DEFECTS", "POST_RELEASE_DEFECTS", "DEV_DEFECTS", "RT_DEFECTS"]);

/** Dice major/minor names have three numeric components; only a final .0 is major. */
export function diceReleaseKind(name) {
  const normalized = String(name ?? "").trim();
  const releaseType = /^\d+\.\d+\.0$/.test(normalized) ? "MAJOR" : /^\d+\.\d+\.\d+$/.test(normalized) ? "PATCH" : "UNKNOWN";
  return { releaseType, isMajorRelease: releaseType === "UNKNOWN" ? null : releaseType === "MAJOR" };
}

/** Shared Asana rollout/Jira identity mapping, independent of the latest production patch. */
export function resolveDiceReleaseCatalog({ sourceVersions, externalContext } = {}) {
  if (!Array.isArray(sourceVersions) || !Array.isArray(externalContext?.releases)) return { availability: "UNAVAILABLE", releases: [], unavailableReasons: ["Dice Asana/Jira release catalogue is unavailable."] };
  if (externalContext.provenance?.asanaProjectId && String(externalContext.provenance.asanaProjectId) !== DICE_WITH_BUDDIES.asanaProjectId) return { availability: "UNAVAILABLE", releases: [], unavailableReasons: ["Dice Asana release provenance does not match the configured project."] };
  const groups = new Map();
  for (const release of externalContext.releases) {
    const name = String(release?.name ?? "").trim();
    if (!name) continue;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(release);
  }
  const releases = [...groups].map(([name, rows]) => {
    const matches = sourceVersions.filter((version) => String(version?.name ?? "").trim() === name);
    const ids = [...new Set(matches.filter((version) => version.id != null && String(version.id).trim()).map((version) => String(version.id)))];
    const id = ids.length === 1 && matches.every((version) => String(version.id ?? "") === ids[0]) && !sourceVersions.some((version) => String(version?.id ?? "") === ids[0] && String(version?.name ?? "").trim() !== name) ? ids[0] : null;
    const rolloutDates = [...new Set(rows.map((row) => validReleaseDate(row.releaseDate)).filter(Boolean))].sort();
    const lockdownDates = [...new Set(rows.map((row) => validReleaseDate(row.lockdownDate)).filter(Boolean))].sort();
    const releaseDate = rolloutDates.length === 1 ? rolloutDates[0] : null;
    const archived = matches.some((version) => version.archived === true);
    return { id, name, ...diceReleaseKind(name), archived, rolloutDates,
      releaseDate, liveDate: releaseDate, lockdownDate: lockdownDates.length === 1 ? lockdownDates[0] : null,
      availability: id && releaseDate && !archived ? "AVAILABLE" : "UNAVAILABLE",
      evidence: { source: "ASANA", asanaProjectId: DICE_WITH_BUDDIES.asanaProjectId,
        asanaTaskIds: [...new Set(rows.map((row) => row.asanaTaskId).filter(Boolean).map(String))].sort(),
        rolloutDates, lockdownDates, jiraVersion: { id, name }, provenance: externalContext.provenance ?? null,
        datePolicy: "Asana Client/Full rollout milestone matched to this exact Jira version; Jira releaseDate and release flag are not launch-date substitutes." },
    };
  });
  return { availability: "AVAILABLE", releases, unavailableReasons: [] };
}
export function resolveDiceRelease({ releaseId, ...input }) {
  return resolveDiceReleaseCatalog(input).releases.find((release) => release.id === String(releaseId) && release.availability === "AVAILABLE") ?? null;
}

export function selectDiceLatestMajorRelease(input) {
  const game = DICE_WITH_BUDDIES.game;
  const evidence = { source: "ASANA", asanaProjectId: DICE_WITH_BUDDIES.asanaProjectId };
  const unavailable = (reason) => unavailableMajorRelease(game, reason, evidence);
  const catalog = resolveDiceReleaseCatalog(input);
  if (catalog.availability !== "AVAILABLE") return unavailable(catalog.unavailableReasons[0]);
  const today = resolveReportingWindow({ timezone: DICE_WITH_BUDDIES.reportingTimezone }).asOfDate;
  const candidates = catalog.releases.filter((release) => release.isMajorRelease === true && !release.archived && release.rolloutDates.some((date) => date <= today));
  candidates.sort((a, b) => compareNumericVersion(b.name, a.name) || a.name.localeCompare(b.name));
  const selected = candidates[0];
  if (!selected) return unavailable("No major Dice version ending in .0 with a valid completed Asana rollout date is available.");
  if (selected.availability !== "AVAILABLE") return unavailable(`Unambiguous Asana rollout evidence and an exact Jira release ID for ${selected.name} are unavailable.`);
  return { contractVersion: "1.0", availability: "AVAILABLE", game, version: selected.name, liveDate: selected.releaseDate, releaseId: selected.id,
    platformDates: { ios: null, android: null }, evidence: { ...selected.evidence, releaseType: "MAJOR", selectionPolicy: "Highest numeric three-part Dice version ending in .0 with a dated Asana rollout on or before today; exact Jira identity required." }, unavailableReasons: [] };
}
function validReleaseDate(value) { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value ? value : null; }
function compareNumericVersion(left, right) {
  const a = left.split(".").map(BigInt); const b = right.split(".").map(BigInt);
  for (let index = 0; index < 3; index++) if (a[index] !== b[index]) return a[index] > b[index] ? 1 : -1;
  return 0;
}

/** Common adapter release-provider interface: Asana rollout dates are authoritative for Dice. */
export function getDiceWithBuddiesReleaseTimelineRecords({ sourceVersions = [], externalContext = null } = {}) {
  if (!Array.isArray(sourceVersions)) return unavailableTimeline("Jira version catalog did not return an array.");
  if (!Array.isArray(externalContext?.releases)) return unavailableTimeline("Dice Asana release catalog is unavailable.");
  const versionsByName = new Map(sourceVersions.map((version) => [String(version?.name ?? "").trim(), version]));
  const records = externalContext.releases.flatMap((release) => {
    const version = versionsByName.get(String(release?.name ?? "").trim());
    if (!version || version.archived === true || !dateOnly(release?.releaseDate)) return [];
    return [{ id: version.id ?? null, name: version.name ?? release.name ?? null, releaseDate: dateOnly(release.releaseDate), lockdownDate: dateOnly(release.lockdownDate), evidence: [
      { sourceField: "Asana Releases rollout date", observedValue: release.releaseDate, interpretation: "AUTHORITATIVE_RELEASE_DATE" },
      { sourceField: "Jira version", observedValue: { id: version.id ?? null, name: version.name ?? null }, interpretation: "MATCHED_FOR_RELEASE_MEMBERSHIP" },
    ] }];
  });
  return { availability: "AVAILABLE", records, evidence: { provider: "dice-with-buddies Asana Releases matched to Jira versions", source: externalContext?.provenance ?? { system: "Asana" } }, unavailableReasons: [] };
}

export function diceReleaseContext({ sourceVersions, externalContext, asOf = null } = {}) {
  const effectiveDate = asOf ?? new Date().toISOString().slice(0, 10);
  const versions = Array.isArray(sourceVersions) ? sourceVersions : [];
  const byName = new Map(versions.map((version) => [String(version?.name ?? "").trim(), version]));
  const releases = Array.isArray(externalContext?.releases) ? externalContext.releases : [];
  const ordered = releases.map((release, index) => ({ ...release, asanaOrder: Number.isFinite(release?.asanaOrder) ? release.asanaOrder : index })).filter((release) => byName.has(release.name)).sort((a, b) => a.asanaOrder - b.asanaOrder);
  const matched = ordered.filter((release) => release?.releaseDate && release.releaseDate <= effectiveDate).sort((a, b) => b.releaseDate.localeCompare(a.releaseDate) || b.asanaOrder - a.asanaOrder)[0];
  const selected = matched ? { ...byName.get(matched.name), releaseDate: matched.releaseDate, lockdownDate: matched.lockdownDate ?? null, source: "asana-authoritative-order" } : null;
  if (!selected) return null;
  const rankById = new Map(ordered.map((release, rank) => [String(byName.get(release.name)?.id ?? ""), rank]));
  const rankByName = new Map(ordered.map((release, rank) => [String(release.name), rank]));
  const latestReleasedRank = rankById.get(String(selected.id ?? ""));
  if (!Number.isFinite(latestReleasedRank)) return null;
  return { latestReleasedVersionName: selected.name, latestReleasedVersionId: String(selected.id), latestReleasedDate: dateOnly(selected.releaseDate), lockdownDate: dateOnly(selected.lockdownDate), latestReleasedRank, versionRankById: rankById, versionRankByName: rankByName, effectiveDate, source: selected.source, featureGlossary: externalContext?.featureGlossary ?? null, provenance: externalContext?.provenance ?? null };
}

export function requestDiceWithBuddiesReleases({ context, asOf = null, sourceVersions = [], releaseContext = null } = {}) {
  if (!new Set(["DEV", "LIVE"]).has(context)) throw new RangeError("context must be DEV or LIVE");
  const selected = releaseContext ?? diceReleaseContext({ sourceVersions, asOf });
  if (!selected) return { contractVersion: "1.0", game: DICE_WITH_BUDDIES.game, request: { context, asOf }, releases: [], ineligibleReleases: [], unclassifiedReleases: [{ id: null, name: null, eligibility: { value: "UNKNOWN", reasons: ["Dice Asana/Jira release context is unavailable."], evidence: [] } }] };
  const releases = sourceVersions.map((version) => {
    const isSelectedLive = version.name === selected.latestReleasedVersionName;
    // Dice's Reader-owned launch milestone is the Asana rollout date matched
    // to this Jira version. Use it consistently for latest-release selection
    // and release-deadline cohorts; Jira's version date is fallback evidence.
    const releaseDate = isSelectedLive
      ? selected.latestReleasedDate ?? dateOnly(version.releaseDate)
      : dateOnly(version.releaseDate);
    return { id: version.id ?? null, name: version.name ?? null, ...diceReleaseKind(version.name), releaseDate, lockdownDate: isSelectedLive ? selected.lockdownDate : null, released: version.released ?? null, archived: version.archived ?? null, context: isSelectedLive ? "LIVE" : "DEV", eligibility: { value: version.archived ? "INELIGIBLE" : "ELIGIBLE", reasons: version.archived ? ["Version is archived."] : [], evidence: [{ sourceField: "Dice selected release context", observedValue: selected, interpretation: isSelectedLive ? "SELECTED_LIVE" : "CATALOG_VERSION" }] }, source: { system: "jira", projectKey: DICE_WITH_BUDDIES.projectKey, versionId: version.id ?? null, versionName: version.name ?? null }, evidence: [{ sourceField: "Dice release provenance", observedValue: selected.provenance ?? selected.source, interpretation: selected.source }] };
  });
  return { contractVersion: "1.0", game: DICE_WITH_BUDDIES.game, request: { context, asOf }, releases: releases.filter((release) => release.context === context && release.eligibility.value === "ELIGIBLE"), ineligibleReleases: releases.filter((release) => release.eligibility.value === "INELIGIBLE"), unclassifiedReleases: [] };
}

export async function requestDiceWithBuddiesReleaseIssueSubset({ releaseId, cohort, asOf = null, pageSize = 500 } = {}, source) {
  if (!releaseId || !cohorts.has(cohort)) return unavailable(releaseId, cohort, ["releaseId and a supported cohort are required."]);
  try {
    const [versions, external] = await Promise.all([source.fetchVersions({ game: DICE_WITH_BUDDIES.game }), source.fetchReleaseContext({ game: DICE_WITH_BUDDIES.game })]);
    const selected = (versions ?? []).find((version) => String(version.id) === String(releaseId));
    const release = resolveDiceRelease({ releaseId, sourceVersions: versions, externalContext: external });
    if (!selected || !release?.releaseDate) return unavailable(releaseId, cohort, ["Selected Dice release date is unavailable."]);
    if (["DEV_DEFECTS", "RT_DEFECTS"].includes(cohort) && !release.lockdownDate) return unavailable(releaseId, cohort, ["Selected Dice lockdown date is unavailable."]);
    if (cohort === "POST_RELEASE_DEFECTS" && !dateOnly(asOf)) return unavailable(releaseId, cohort, ["asOf is required for POST_RELEASE_DEFECTS."]);
    const context = diceReleaseContext({ sourceVersions: versions, externalContext: external, asOf });
    const definition = getDiceWithBuddiesRequestDefinition({ useCase: "release-cohort", includeResolved: true });
    const rawIssues = await source.fetchIssues({ jql: `${definition.jql} AND affectedVersion = "${escape(selected.name)}"`, fields: definition.fields, pageSize });
    const issues = []; const excludedIssues = [];
    for (const raw of rawIssues) {
      const issue = translateDiceWithBuddiesIssue(raw, { releaseContext: context });
      const decision = subsetDecision(issue, raw, releaseId, cohort, release, asOf);
      if (decision.included) issues.push(issue); else excludedIssues.push({ key: issue.source.issueKey, reason: decision.reason, evidence: decision.evidence });
    }
    return { contractVersion: "1.0", game: DICE_WITH_BUDDIES.game, release: { id: selected.id, name: selected.name, ...diceReleaseKind(selected.name), releaseDate: release.releaseDate, liveDate: release.releaseDate, lockdownDate: release.lockdownDate ?? null, evidence: release.evidence }, cohort, asOf: dateOnly(asOf), availability: "AVAILABLE", issues, includedIssueKeys: issues.map((issue) => issue.source.issueKey), excludedIssues, evidence: { release: release.evidence, eligibilityPolicy: "DICEPROJ Bug; non-archived, non-Toolbox, labels supplied and not backtracking; selected Affects Version required.", source: { requestDefinition: definition, releaseContext: context } }, unavailableReasons: [] };
  } catch (error) { return unavailable(releaseId, cohort, [`Dice release source is unavailable: ${error.message}`]); }
}
function subsetDecision(issue, raw, releaseId, cohort, release, asOf) { const labels = raw.fields?.labels; const created = dateOnly(issue.timestamps.createdAt); const boundary = cohort === "DEV_DEFECTS" ? release.lockdownDate : cohort === "RT_DEFECTS" ? release.releaseDate : release.releaseDate; if (issue.eligibility.value !== "ELIGIBLE") return no("Issue is not Reader-eligible."); if (!Array.isArray(raw.fields?.versions)) return no("Missing selected Affects Version evidence."); if (!raw.fields.versions.some((version) => String(version.id) === String(releaseId))) return no("Issue does not match selected Affects Version."); if (!Array.isArray(labels)) return no("Labels were not supplied; backtracking exclusion cannot be evaluated."); if (labels.some((label) => String(label).trim().toLowerCase() === "backtracking")) return no("Issue has an excluded backtracking label."); if ((raw.fields.components ?? []).some((component) => component?.name === "Toolbox")) return no("Toolbox component is excluded."); if (!created) return no("Issue created date is unavailable."); const included = cohort === "PRE_RELEASE_DEFECTS" ? created < release.releaseDate : cohort === "POST_RELEASE_DEFECTS" ? created >= release.releaseDate && created <= asOf : cohort === "DEV_DEFECTS" ? created < release.lockdownDate : created >= release.lockdownDate && created < release.releaseDate; return included ? { included: true } : no(`Issue created date is outside ${cohort}.`); }
function no(reason) { return { included: false, reason, evidence: [{ interpretation: "EXCLUDED" }] }; }
function unavailable(releaseId, cohort, unavailableReasons) { return { contractVersion: "1.0", game: DICE_WITH_BUDDIES.game, release: { id: releaseId ?? null, name: null, releaseDate: null, lockdownDate: null }, cohort: cohort ?? null, asOf: null, availability: "UNAVAILABLE", issues: [], includedIssueKeys: [], excludedIssues: [], evidence: {}, unavailableReasons }; }
function dateOnly(value) { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null; }
function compareVersion(left, right) { const a = String(left).split(".").map(Number); const b = String(right).split(".").map(Number); for (let index = 0; index < Math.max(a.length, b.length); index += 1) { const difference = (a[index] ?? 0) - (b[index] ?? 0); if (difference) return difference; } return String(left).localeCompare(String(right)); }
function escape(value) { return String(value ?? "").replace(/[\\"]/g, "\\$&"); }
function unavailableTimeline(reason) { return { availability: "UNAVAILABLE", records: [], evidence: { provider: "dice-with-buddies Asana Releases", source: "Asana" }, unavailableReasons: [reason] }; }
