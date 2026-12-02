/** Project KPI formula over Reader's release-deadline aggregate. */
export function calculateLiveBugsPerRelease(facts) {
  if (!["AVAILABLE", "PARTIALLY_AVAILABLE"].includes(facts?.availability)) return unavailable(facts?.unavailableReasons?.[0]);
  if (facts.totalIssueCount == null || facts.unresolvedAtDeadlineCount == null) return unavailable("Project Reader did not provide complete release counts.");
  const total = Number(facts?.totalIssueCount);
  const unresolved = Number(facts?.unresolvedAtDeadlineCount);
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(unresolved)) return unavailable("Project Reader did not provide a measurable release cohort.");
  if (Number(facts.unavailableIssueCount || 0) > 0 || facts.availability === "PARTIALLY_AVAILABLE") {
    return { state: "PARTIALLY_AVAILABLE", valuePercent: null, totalIssueCount: total, unresolvedAtDeadlineCount: unresolved, unavailableIssueCount: Number(facts.unavailableIssueCount || 0), reason: facts.unavailableReasons?.[0] || "Some deadline states are unavailable." };
  }
  return { state: "AVAILABLE", valuePercent: round((unresolved / total) * 100), totalIssueCount: total, unresolvedAtDeadlineCount: unresolved, unavailableIssueCount: 0, release: facts.release };
}
function unavailable(reason) { return { state: "UNAVAILABLE", valuePercent: null, reason: reason || "Project Reader did not provide complete release deadline facts." }; }
function round(value) { return Math.round(value * 100) / 100; }
