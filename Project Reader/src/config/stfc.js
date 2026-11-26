/** Evidence-backed STFC policy, validated against Jira ST on 2026-11-10. */
export const STFC = {
  game: "stfc",
  projectKey: "ST",
  reportingTimezone: "Europe/Madrid",
  issueType: "Bug",
  excludedComponents: new Set(["Web"]),
  criticalPriorities: new Set(["P0 / Critical", "P1 / Important"]),
  nonCriticalPriorities: new Set(["P2 / Normal", "P3 / Minor", "P4 / Trivial", "Unprioritized"]),
};
