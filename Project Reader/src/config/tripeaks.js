// Team rules supplied 2026-12-02; Jira Bug metadata validated the same day.
export const TRIPEAKS = Object.freeze({
  game: "tripeaks",
  projectKey: "TP",
  projectId: "11024",
  issueType: "Bug",
  excludedComponent: { id: "13411", name: "WebStore" },
  criticalPriorities: new Set(["Blocker", "High"]),
  nonCriticalPriorities: new Set(["Medium", "Minor", "Low"]),
  // Naming alone does not prove a release is live or supply its dates.
  majorVersionPattern: /^\d+\.\d+\.0$/,
  priorityDimensions: Object.freeze([
    { id: "BLOCKER", label: "Blocker", order: 0, criticality: "CRITICAL" },
    { id: "HIGH", label: "High", order: 1, criticality: "CRITICAL" },
    { id: "MEDIUM", label: "Medium", order: 2, criticality: "NON_CRITICAL" },
    { id: "MINOR", label: "Minor", order: 3, criticality: "NON_CRITICAL" },
    { id: "LOW", label: "Low", order: 4, criticality: "NON_CRITICAL" },
    { id: "UNDEFINED", label: "Undefined", order: 5, criticality: "UNKNOWN" },
    { id: "UNKNOWN", label: "Unknown", order: 99, criticality: "UNKNOWN" },
  ]),
});
