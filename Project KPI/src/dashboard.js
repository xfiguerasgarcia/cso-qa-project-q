import { calculateDailyDbHealth, rateDbHealth } from "./db-health.js";

/** A framework-neutral view model that a web/UI layer can render as a card and trend. */
export function createDbHealthDashboard(dbHealth, facts) {
  const rating = rateDbHealth(dbHealth);
  return {
    title: "DB Health",
    state: dbHealth.state,
    value: dbHealth.value,
    rating: rating.rating,
    summary: dbHealth.state === "AVAILABLE"
      ? `${dbHealth.value}% (${dbHealth.resolvedIssueCount} resolved ÷ ${dbHealth.createdIssueCount} created)`
      : "Unavailable",
    explanation: dbHealth.state === "AVAILABLE" ? rating.label : dbHealth.reason,
    createdIssueCount: dbHealth.createdIssueCount ?? null,
    resolvedIssueCount: dbHealth.resolvedIssueCount ?? null,
    trend: calculateDailyDbHealth(facts),
  };
}

export function createTimeToFixDashboard(timeToFix) {
  return {
    title: "Time to Fix",
    state: timeToFix.state,
    valueHours: timeToFix.valueHours,
    summary: timeToFix.state === "UNAVAILABLE" ? "Unavailable" : `${timeToFix.valueHours} hours average`,
    explanation: timeToFix.state === "UNAVAILABLE" ? timeToFix.reason : `Average created-to-final-resolution time for ${timeToFix.measuredIssueCount} Reader-defined critical issues.`,
    measuredIssueCount: timeToFix.measuredIssueCount ?? null,
    unavailableIssueCount: timeToFix.unavailableIssueCount ?? null,
  };
}

function releaseDashboard(title, result) {
  return {
    title,
    state: result.state,
    valuePercent: result.valuePercent,
    summary: result.valuePercent == null ? "Unavailable" : `${result.valuePercent}% average${result.limitations?.length ? ` (limited sample: ${result.releaseCount}/${result.expectedReleaseCount} releases)` : ""}`,
    explanation: result.valuePercent == null ? result.reason : `Arithmetic mean of the KPI calculated separately for the latest ${result.releaseCount} major release${result.releaseCount === 1 ? "" : "s"}.${result.limitations?.length ? ` ${result.limitations.map((item) => item.message).join(" ")}` : ""}`,
    releaseCount: result.releaseCount ?? 0,
    expectedReleaseCount: result.expectedReleaseCount ?? 3,
    limitations: result.limitations ?? [],
    releases: result.releases ?? [],
  };
}

export function createEscapedDefectRateDashboard(escapedDefectRate) {
  return releaseDashboard("Escaped Defect Rate", escapedDefectRate);
}

export function createLiveBugsPerReleaseDashboard(liveBugs) {
  return releaseDashboard("Live Bugs per Release", liveBugs);
}
