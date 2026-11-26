import { DICE_WITH_BUDDIES } from "../config/dice-with-buddies.js";
import { translateDiceWithBuddiesIssue } from "./dice-with-buddies.js";
import { getDiceWithBuddiesRequestDefinition } from "./dice-with-buddies-capabilities.js";

const cohorts = new Set(["PRE_RELEASE_DEFECTS", "POST_RELEASE_DEFECTS", "DEV_DEFECTS", "RT_DEFECTS"]);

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
    return { id: version.id ?? null, name: version.name ?? null, releaseDate, lockdownDate: isSelectedLive ? selected.lockdownDate : null, released: version.released ?? null, archived: version.archived ?? null, context: isSelectedLive ? "LIVE" : "DEV", eligibility: { value: version.archived ? "INELIGIBLE" : "ELIGIBLE", reasons: version.archived ? ["Version is archived."] : [], evidence: [{ sourceField: "Dice selected release context", observedValue: selected, interpretation: isSelectedLive ? "SELECTED_LIVE" : "CATALOG_VERSION" }] }, source: { system: "jira", projectKey: DICE_WITH_BUDDIES.projectKey, versionId: version.id ?? null, versionName: version.name ?? null }, evidence: [{ sourceField: "Dice release provenance", observedValue: selected.provenance ?? selected.source, interpretation: selected.source }] };
  });
  return { contractVersion: "1.0", game: DICE_WITH_BUDDIES.game, request: { context, asOf }, releases: releases.filter((release) => release.context === context && release.eligibility.value === "ELIGIBLE"), ineligibleReleases: releases.filter((release) => release.eligibility.value === "INELIGIBLE"), unclassifiedReleases: [] };
}

export async function requestDiceWithBuddiesReleaseIssueSubset({ releaseId, cohort, asOf = null, pageSize = 500 } = {}, source) {
  if (!releaseId || !cohorts.has(cohort)) return unavailable(releaseId, cohort, ["releaseId and a supported cohort are required."]);
  try {
    const [versions, external] = await Promise.all([source.fetchVersions({ game: DICE_WITH_BUDDIES.game }), source.fetchReleaseContext({ game: DICE_WITH_BUDDIES.game })]);
    const selected = (versions ?? []).find((version) => String(version.id) === String(releaseId));
    const release = (external.releases ?? []).find((entry) => entry.name === selected?.name);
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
    return { contractVersion: "1.0", game: DICE_WITH_BUDDIES.game, release: { id: selected.id, name: selected.name, releaseDate: release.releaseDate, lockdownDate: release.lockdownDate ?? null }, cohort, asOf: dateOnly(asOf), availability: "AVAILABLE", issues, includedIssueKeys: issues.map((issue) => issue.source.issueKey), excludedIssues, evidence: { eligibilityPolicy: "DICEPROJ Bug; non-archived, non-Toolbox, labels supplied and not backtracking; selected Affects Version required.", source: { requestDefinition: definition, releaseContext: context } }, unavailableReasons: [] };
  } catch (error) { return unavailable(releaseId, cohort, [`Dice release source is unavailable: ${error.message}`]); }
}
function subsetDecision(issue, raw, releaseId, cohort, release, asOf) { const labels = raw.fields?.labels; const created = dateOnly(issue.timestamps.createdAt); const boundary = cohort === "DEV_DEFECTS" ? release.lockdownDate : cohort === "RT_DEFECTS" ? release.releaseDate : release.releaseDate; if (issue.eligibility.value !== "ELIGIBLE") return no("Issue is not Reader-eligible."); if (!Array.isArray(raw.fields?.versions)) return no("Missing selected Affects Version evidence."); if (!raw.fields.versions.some((version) => String(version.id) === String(releaseId))) return no("Issue does not match selected Affects Version."); if (!Array.isArray(labels)) return no("Labels were not supplied; backtracking exclusion cannot be evaluated."); if (labels.some((label) => String(label).trim().toLowerCase() === "backtracking")) return no("Issue has an excluded backtracking label."); if ((raw.fields.components ?? []).some((component) => component?.name === "Toolbox")) return no("Toolbox component is excluded."); if (!created) return no("Issue created date is unavailable."); const included = cohort === "PRE_RELEASE_DEFECTS" ? created < release.releaseDate : cohort === "POST_RELEASE_DEFECTS" ? created >= release.releaseDate && created <= asOf : cohort === "DEV_DEFECTS" ? created < release.lockdownDate : created >= release.lockdownDate && created < release.releaseDate; return included ? { included: true } : no(`Issue created date is outside ${cohort}.`); }
function no(reason) { return { included: false, reason, evidence: [{ interpretation: "EXCLUDED" }] }; }
function unavailable(releaseId, cohort, unavailableReasons) { return { contractVersion: "1.0", game: DICE_WITH_BUDDIES.game, release: { id: releaseId ?? null, name: null, releaseDate: null, lockdownDate: null }, cohort: cohort ?? null, asOf: null, availability: "UNAVAILABLE", issues: [], includedIssueKeys: [], excludedIssues: [], evidence: {}, unavailableReasons }; }
function dateOnly(value) { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null; }
function compareVersion(left, right) { const a = String(left).split(".").map(Number); const b = String(right).split(".").map(Number); for (let index = 0; index < Math.max(a.length, b.length); index += 1) { const difference = (a[index] ?? 0) - (b[index] ?? 0); if (difference) return difference; } return String(left).localeCompare(String(right)); }
function escape(value) { return String(value ?? "").replace(/[\\"]/g, "\\$&"); }
function unavailableTimeline(reason) { return { availability: "UNAVAILABLE", records: [], evidence: { provider: "dice-with-buddies Asana Releases", source: "Asana" }, unavailableReasons: [reason] }; }
