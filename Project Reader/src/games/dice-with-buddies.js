import { DICE_WITH_BUDDIES } from "../config/dice-with-buddies.js";
import { translateCycleTime } from "./stumble-guys-space-capabilities.js";

export const DICE_WITH_BUDDIES_RULE_ID = "dice-with-buddies.asana-authoritative-order.v2";

/** Translates one raw DICEPROJ issue using Reader-supplied release context. */
export function translateDiceWithBuddiesIssue(raw = {}, { releaseContext = null, asOf = null, issueHistory = null } = {}) {
  const fields = historicalFields(raw.fields ?? {}, asOf, issueHistory);
  const issueKey = raw.key ?? null;
  const statusName = name(fields.status);
  const eligibility = diceEligibility(fields);
  const environment = classifyDiceEnvironment(fields, releaseContext);
  const priorityName = name(fields.priority);
  const priorityId = dicePriorityId(priorityName);
  const criticality = DICE_WITH_BUDDIES.priorityDimensions.find((item) => item.id === priorityId)?.criticality ?? "UNKNOWN";
  const resolution = name(fields.resolution);
  const resolved = Boolean(fields.resolutiondate) || fields.status?.statusCategory?.name === "Done";
  const feature = classifyFeature(fields.labels, releaseContext?.featureGlossary);
  return {
    schemaVersion: "1.0", game: DICE_WITH_BUDDIES.game,
    source: { system: "jira", issueKey, reference: raw.self ?? null },
    status: { original: statusName, normalized: resolved ? "RESOLVED" : statusName ? "OPEN" : "UNKNOWN" },
    priority: { id: priorityId, original: priorityName, label: priorityName, criticality },
    timestamps: { createdAt: fields.created ?? null, updatedAt: fields.updated ?? null, resolvedAt: fields.resolutiondate ?? null },
    environment: environment.value,
    classification: { environment: environment.value, status: environment.status },
    translation: { ruleId: environment.value === "UNKNOWN" ? null : DICE_WITH_BUDDIES_RULE_ID, evidence: [...eligibility.evidence, ...environment.evidence, { sourceField: "Priority", observedValue: priorityName, interpretation: criticality }], notes: environment.notes },
    eligibility,
    resolutionOutcome: resolutionOutcome(resolution, fields.status),
    lifecycle: { cycleTime: translateCycleTime(raw) },
    classifications: {
      playerFacing: { originalLabels: labels(fields.labels), normalized: "UNSUPPORTED", matchedLabels: [], evidence: [{ sourceField: "Labels", observedValue: fields.labels ?? null, interpretation: "UNSUPPORTED_FOR_DICE" }] },
      feature,
    },
    releaseContext: { selected: releaseContext ? { versionId: releaseContext.latestReleasedVersionId, versionName: releaseContext.latestReleasedVersionName, releaseDate: releaseContext.latestReleasedDate, lockdownDate: releaseContext.lockdownDate, provenance: releaseContext.source } : null, affectsVersions: fields.versions ?? null, fixVersions: fields.fixVersions ?? null, evidence: environment.evidence },
    gameArea: diceGameArea(feature),
  };
}

export function diceEligibility(fields = {}) {
  const project = fields.project?.key ?? null;
  const type = name(fields.issuetype);
  const status = name(fields.status);
  const components = labels(fields.components); const issueLabels = labels(fields.labels);
  const toolbox = components.some((component) => component.trim().toLowerCase() === "toolbox"); const backtracking = issueLabels.some((label) => label.trim().toLowerCase() === "backtracking");
  const evidence = [{ sourceField: "Project", observedValue: project, interpretation: project === DICE_WITH_BUDDIES.projectKey ? "IN_SCOPE" : project ? "OUT_OF_SCOPE" : "UNKNOWN" }, { sourceField: "Issue Type", observedValue: type, interpretation: type === "Bug" ? "IN_SCOPE" : type ? "OUT_OF_SCOPE" : "UNKNOWN" }, { sourceField: "Status", observedValue: status, interpretation: status === DICE_WITH_BUDDIES.archivedStatus ? "ARCHIVED" : status ? "ACTIVE" : "UNKNOWN" }, { sourceField: "Components", observedValue: components, interpretation: toolbox ? "EXCLUDED_TOOLBOX" : "NOT_TOOLBOX" }, { sourceField: "Labels", observedValue: issueLabels, interpretation: backtracking ? "EXCLUDED_BACKTRACKING" : "NOT_BACKTRACKING" }];
  if (!project || !type || !status) return { value: "UNKNOWN", reasons: ["Project, issue type, or workflow status evidence is missing."], evidence };
  if (project !== DICE_WITH_BUDDIES.projectKey || type !== "Bug" || status === DICE_WITH_BUDDIES.archivedStatus || toolbox || backtracking) return { value: "INELIGIBLE", reasons: ["Issue is outside the DICEPROJ active Bug scope."], evidence };
  return { value: "ELIGIBLE", reasons: [], evidence };
}

function classifyDiceEnvironment(fields, context) {
  if (!context || !Number.isFinite(context.latestReleasedRank) || !(context.versionRankById instanceof Map)) return { value: "UNKNOWN", status: "missing-evidence", evidence: [{ sourceField: "Dice release context", observedValue: context ?? null, interpretation: "UNAVAILABLE" }], notes: ["Reader requires an Asana/Jira selected Dice release context."] };
  const fix = Array.isArray(fields.fixVersions) ? fields.fixVersions : [];
  const affects = Array.isArray(fields.versions) ? fields.versions : [];
  const laterFix = !fix.length || fix.some((version) => rank(context, version) > context.latestReleasedRank);
  const currentOrEarlierAffects = !affects.length || affects.some((version) => rank(context, version) <= context.latestReleasedRank && rank(context, version) >= 0);
  const live = laterFix && currentOrEarlierAffects;
  return { value: live ? "LIVE" : "DEV", status: "translated", evidence: [{ sourceField: "Dice selected release", observedValue: { latestReleasedVersionName: context.latestReleasedVersionName, latestReleasedVersionId: context.latestReleasedVersionId, source: context.source }, interpretation: live ? "LIVE" : "DEV" }, { sourceField: "Fix versions", observedValue: fix, interpretation: laterFix ? "EMPTY_OR_AFTER_SELECTED_RELEASE" : "NOT_AFTER_SELECTED_RELEASE" }, { sourceField: "Affects versions", observedValue: affects, interpretation: currentOrEarlierAffects ? "EMPTY_OR_AT_OR_BEFORE_SELECTED_RELEASE" : "AFTER_SELECTED_RELEASE" }], notes: [] };
}

function rank(context, version) { const result = context.versionRankById.get(String(version?.id ?? "")) ?? context.versionRankByName?.get(String(version?.name ?? version ?? "")); return Number.isFinite(result) ? result : -1; }
function historicalFields(fields, asOf, issueHistory) { if (!asOf || !Array.isArray(issueHistory)) return fields; const result = { ...fields }; for (const history of [...issueHistory].sort((a, b) => String(b.created ?? "").localeCompare(String(a.created ?? "")))) { if (String(history.created ?? "").slice(0, 10) <= asOf) continue; for (const item of history.items ?? []) { const field = String(item.field ?? ""); if (/^Affects Version(?:\/s)?$/i.test(field)) result.versions = versions(item.fromString); if (/^Fix Version(?:\/s)?$/i.test(field)) result.fixVersions = versions(item.fromString); } } return result; }
function versions(value) { return value ? String(value).split(/\s*,\s*/).filter(Boolean).map((name) => ({ name })) : []; }
function resolutionOutcome(original, status) { const done = new Set(["Fixed", "Done", "Verified Fixed", "Closed", "Claimed Fixed", "Implemented"]); const wontFix = new Set(["Won't Fix", "Wont Fix", "Won't Do", "Wont Do", "Declined"]); const byDesign = new Set(["Not a Bug", "By Design", "No Change Required"]); const normalized = done.has(original) ? "DONE" : wontFix.has(original) ? "WONT_FIX" : byDesign.has(original) ? "BY_DESIGN" : original === "Duplicate" ? "DUPLICATE" : original ? "OTHER" : status?.statusCategory?.name === "Done" ? "UNKNOWN" : "UNRESOLVED"; return { original, normalized, status: original || normalized === "UNRESOLVED" ? "translated" : "missing-evidence", evidence: [{ sourceField: "Resolution", observedValue: original, interpretation: normalized }], notes: original || normalized === "UNRESOLVED" ? [] : ["Resolved workflow status has no Jira Resolution value."] }; }
function classifyFeature(value, glossary) { const originalLabels = labels(value); if (!Array.isArray(value)) return { originalLabels, normalized: "UNKNOWN", evidence: [{ sourceField: "Labels", observedValue: null, interpretation: "UNAVAILABLE" }] }; if (!Array.isArray(glossary)) return { originalLabels, normalized: "UNKNOWN", evidence: [{ sourceField: "Dice feature glossary", observedValue: null, interpretation: "UNAVAILABLE" }] }; const match = glossary.find((entry) => originalLabels.map((label) => label.trim().toLowerCase()).includes(String(entry.label ?? "").trim().toLowerCase())); return { originalLabels, normalized: match?.feature ?? "UNMAPPED", evidence: [{ sourceField: "Confluence Dice feature glossary", observedValue: match ?? null, interpretation: match?.feature ? "FIRST_LABEL_MATCH" : "UNMAPPED" }] }; }
export function dicePriorityId(value) { const match = DICE_WITH_BUDDIES.priorityDimensions.find((item) => item.label === value); return match?.id ?? (value ? "UNKNOWN" : "NONE"); }
export function diceGameArea(feature) { if (feature?.normalized && !["UNKNOWN", "UNMAPPED", "UNSUPPORTED"].includes(feature.normalized)) return { id: `DICE_FEATURE_${stableId(feature.normalized)}`, name: feature.normalized, state: "ASSIGNED", evidence: feature.evidence }; return { id: null, name: null, state: feature?.normalized === "UNMAPPED" ? "UNMAPPED" : "UNASSIGNED", evidence: feature?.evidence ?? [] }; }
function stableId(value) { return String(value).trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, ""); }
function labels(value) { return Array.isArray(value) ? value.map(name).filter(Boolean) : []; }
function name(value) { return typeof value === "string" ? value : value?.name ?? value?.value ?? null; }
