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

export function createEscapedDefectRateDashboard(escapedDefectRate) {
  return {
    title: "Escaped Defect Rate",
    state: escapedDefectRate.state,
    valuePercent: escapedDefectRate.valuePercent,
    summary: escapedDefectRate.state === "UNAVAILABLE" ? "Unavailable" : `${escapedDefectRate.valuePercent}%`,
    explanation: escapedDefectRate.state === "UNAVAILABLE"
      ? escapedDefectRate.reason
      : `${escapedDefectRate.escapedCriticalIssueCount} post-release critical defects out of ${escapedDefectRate.totalDefectCount} eligible defects found for ${escapedDefectRate.release.name}.`,
    release: escapedDefectRate.release ?? null,
    escapedCriticalIssueCount: escapedDefectRate.escapedCriticalIssueCount ?? null,
    totalDefectCount: escapedDefectRate.totalDefectCount ?? null,
  };
}

export function createLiveBugsPerReleaseDashboard(liveBugs) {
  return { title: "Live Bugs per Release", state: liveBugs.state, valuePercent: liveBugs.valuePercent, summary: liveBugs.valuePercent == null ? "Unavailable" : `${liveBugs.valuePercent}%`, explanation: liveBugs.valuePercent == null ? liveBugs.reason : `${liveBugs.unresolvedAtDeadlineCount} unresolved at release out of ${liveBugs.totalIssueCount} eligible pre-release defects.`, release: liveBugs.release ?? null };
}
