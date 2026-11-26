/** Verified from SPACE Bug metadata on 2026-11-03; see docs/phase-4-validation.md. */
export const STUMBLE_GUYS_SPACE = {
  game: "stumble-guys",
  projectKey: "SPACE",
  reportingTimezone: "Europe/Madrid",
  issueType: "Bug",
  fields: {
    affectsVersions: { id: "versions", name: "Affects versions" },
    fixVersions: { id: "fixVersions", name: "Fix versions" },
    bugFoundDuring: { id: "customfield_16528", name: "Bug found during" },
    legacyLiveEnvironment: { id: "customfield_10657", jqlId: "cf[10657]", name: "Environment(multi-select)" },
  },
  archivedStatus: "Archived",
  excludedComponents: new Set(["Toolbox"]),
  criticalPriorities: new Set(["P0", "P1"]),
  nonCriticalPriorities: new Set(["P2", "P3", "Sub0"]),
  playerFacingLabels: new Set(["cs", "cs-cm", "cs-sm", "cscm"]),
};
