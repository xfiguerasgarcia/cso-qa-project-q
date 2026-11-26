/**
 * Project KPI-owned presentation calculation over Reader-defined critical facts.
 * Reader remains authoritative for criticality, eligibility, resolution, and dates.
 */
export function calculateTimeToFix(facts) {
  if (facts?.availability === "UNAVAILABLE") return unavailable(facts?.unavailableReasons?.[0]);
  const critical = facts?.points?.[0]?.critical;
  if (!critical || critical.availability === "UNAVAILABLE") {
    return unavailable(critical?.unavailableReasons?.[0] || facts?.unavailableReasons?.[0] || "Project Reader did not provide critical Time to Fix facts.");
  }
  const count = Number(critical.measuredIssueCount);
  const hours = Number(critical.totalHours);
  if (!Number.isFinite(count) || count <= 0 || !Number.isFinite(hours)) {
    return unavailable("Project Reader did not provide a measurable critical-issue sample.");
  }
  return {
    state: critical.availability === "PARTIALLY_AVAILABLE" ? "PARTIALLY_AVAILABLE" : "AVAILABLE",
    valueHours: round(hours / count),
    measuredIssueCount: count,
    unavailableIssueCount: Number(critical.unavailableIssueCount || 0),
    totalHours: hours,
    reason: critical.unavailableReasons?.[0] || null,
  };
}

function unavailable(reason) { return { state: "UNAVAILABLE", valueHours: null, reason: reason || "Project Reader did not provide complete critical Time to Fix facts." }; }
function round(value) { return Math.round(value * 100) / 100; }
