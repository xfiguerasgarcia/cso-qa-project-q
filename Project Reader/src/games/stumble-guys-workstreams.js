export const STUMBLE_GUYS_WORKSTREAM_TAXONOMY_VERSION = "stumble-guys.workstreams.v2";
const taxonomy = {
  id: STUMBLE_GUYS_WORKSTREAM_TAXONOMY_VERSION, source: "READER", provenance: "Approved Stumble Guys workstream rules: M1 = all numeric 0.xxx versions including patches; M2 >= 1.0, excluding all 0.xxx.",
  association: { system: "JIRA", sourceField: "versions", name: "Affects Version", perspective: "CURRENT_ISSUE_ASSOCIATION", policy: "The same Affects Version association used by Reader release membership. Fix Version, labels, components and epics are not workstream inputs. Historical release-state requests do not reconstruct historical issue-version associations." },
};
export function requestStumbleGuysWorkstreams() {
  return { availability: "AVAILABLE", game: "stumble-guys", workstreams: [
    { id: "M1", name: "M1", status: "ACTIVE", versionRule: "0.xxx; includes patches", interpretation: "First numeric component is 0, with at least two numeric components; includes 0.100, 0.104, 0.105.5 and other 0.xxx versions." },
    { id: "M2", name: "M2", status: "ACTIVE", versionRule: ">= 1.0; excludes 0.xxx" },
  ], unavailableReasons: [], evidence: structuredClone(taxonomy) };
}

export function classifyStumbleGuysWorkstream(versions) {
  const result = (state, id, reason) => ({ state, id, reason, taxonomyVersion: taxonomy.id });
  if (!Array.isArray(versions)) return result("UNKNOWN", null, "MISSING_VERSION_EVIDENCE");
  if (!versions.length) return result("UNASSIGNED", null, "NO_ASSOCIATED_VERSIONS");
  const byId = new Map(); const classes = new Set();
  for (const version of versions) {
    if (typeof version?.name !== "string" || !version.name.trim()) return result("UNKNOWN", null, "MISSING_VERSION_NAME");
    const name = version.name.trim();
    if (version.id != null) {
      const previous = byId.get(String(version.id));
      if (previous && previous !== name) return result("UNKNOWN", null, "CONFLICTING_VERSION_NAMES");
      byId.set(String(version.id), name);
    }
    if (!/^\d+\.\d+(?:\.\d+)*$/.test(name)) { classes.add("UNASSIGNED"); continue; }
    const [major] = name.split(".").map(BigInt);
    classes.add(major >= 1n ? "M2" : major === 0n ? "M1" : "UNASSIGNED");
  }
  if (classes.size !== 1) return result("UNKNOWN", null, "AMBIGUOUS_VERSION_ASSOCIATION");
  const [id] = classes;
  return id === "UNASSIGNED" ? result("UNASSIGNED", null, "OUTSIDE_TAXONOMY") : result("ASSIGNED", id, "MATCHED_VERSION_RULE");
}

/** An accumulator is scoped to normally eligible/context-selected issues or a release cohort. */
export function createStumbleGuysWorkstreamFilter(workstreamIds) {
  validateIds(workstreamIds);
  const selectedIds = workstreamIds === undefined ? null : [...new Set(workstreamIds)].sort();
  const counts = { M1: 0, M2: 0, UNASSIGNED: 0, UNKNOWN: 0 };
  const excludedCountsByReason = {}; let includedIssueCount = 0; let candidateIssueCount = 0;
  return {
    include(issue) {
      const classification = issue.workstream ?? { state: "UNKNOWN", reason: "MISSING_VERSION_EVIDENCE" };
      const bucket = classification.state === "ASSIGNED" ? classification.id : classification.state;
      counts[bucket]++;
      candidateIssueCount++;
      if (selectedIds === null || (classification.state === "ASSIGNED" && selectedIds.includes(classification.id))) { includedIssueCount++; return true; }
      const reason = classification.state === "ASSIGNED" ? "WORKSTREAM_NOT_SELECTED" : classification.reason;
      excludedCountsByReason[reason] = (excludedCountsByReason[reason] ?? 0) + 1;
      return false;
    },
    evidence() {
      const uncertain = selectedIds !== null && counts.UNKNOWN > 0;
      return { applied: selectedIds !== null, selectedIds, taxonomyVersion: taxonomy.id, taxonomy: structuredClone(taxonomy),
        availability: uncertain ? includedIssueCount ? "PARTIALLY_AVAILABLE" : "UNAVAILABLE" : "AVAILABLE",
        candidateIssueCount, includedIssueCount, excludedIssueCount: candidateIssueCount - includedIssueCount,
        classificationCounts: { ...counts }, excludedCountsByReason: { ...excludedCountsByReason },
        unknownIssueCount: counts.UNKNOWN, unassignedIssueCount: counts.UNASSIGNED,
        countScope: "Normally eligible and context/cohort-selected issues, before workstream filtering and KPI aggregation.",
        uncertaintyPolicy: "UNKNOWN associations might belong to a selected workstream; filtered aggregates are incomplete. UNASSIGNED is a known exclusion. Omitted filters include all states.",
      };
    },
  };
}
export function filterStumbleGuysWorkstreams(issues, ids) {
  const filter = createStumbleGuysWorkstreamFilter(ids);
  const included = []; const excluded = [];
  for (const issue of issues) (filter.include(issue) ? included : excluded).push(issue);
  return { issues: included, excluded, evidence: filter.evidence() };
}
function validateIds(ids) {
  if (ids === undefined) return;
  if (!Array.isArray(ids) || !ids.length || ids.some((id) => typeof id !== "string" || !["M1", "M2"].includes(id))) throw new TypeError("workstreamIds must be a non-empty array of Reader-issued Stumble Guys IDs: M1, M2.");
}
