/**
 * Project KPI formula over Reader-owned release cohorts and criticality.
 * Denominator: all eligible defects found for the selected release (pre + post).
 * Numerator: Reader-classified critical defects found post-release.
 */
export function calculateEscapedDefectRate({ latestRelease, preLaunch, postLaunch }) {
  if (latestRelease?.availability !== "AVAILABLE") return unavailable(latestRelease?.unavailableReasons?.[0]);
  if (preLaunch?.availability !== "AVAILABLE") return unavailable(preLaunch?.unavailableReasons?.[0]);
  if (postLaunch?.availability !== "AVAILABLE") return unavailable(postLaunch?.unavailableReasons?.[0]);

  if (!Array.isArray(preLaunch.issues) || !Array.isArray(postLaunch.issues)) return unavailable("Project Reader did not provide complete release issue cohorts.");

  const defects = dedupe([...(preLaunch.issues ?? []), ...(postLaunch.issues ?? [])]);
  if (!defects.length) return unavailable("Project Reader provided no eligible defects for the selected release.");
  const escapedCriticalIssueCount = (postLaunch.issues ?? []).filter((issue) => issue.priority?.criticality === "CRITICAL").length;
  return {
    state: "AVAILABLE",
    valuePercent: round((escapedCriticalIssueCount / defects.length) * 100),
    escapedCriticalIssueCount,
    totalDefectCount: defects.length,
    release: latestRelease.release,
    preLaunchDefectCount: preLaunch.issues?.length ?? 0,
    postLaunchDefectCount: postLaunch.issues?.length ?? 0,
  };
}

function dedupe(issues) {
  const seen = new Set();
  return issues.filter((issue) => {
    const key = issue?.source?.issueKey;
    if (!key || seen.has(key)) return !key;
    seen.add(key);
    return true;
  });
}
function unavailable(reason) { return { state: "UNAVAILABLE", valuePercent: null, reason: reason || "Project Reader did not provide complete release facts." }; }
function round(value) { return Math.round(value * 100) / 100; }
