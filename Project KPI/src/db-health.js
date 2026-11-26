/**
 * Project KPI-owned DB Health formula.  Project Reader has already determined
 * issue eligibility, DEV/LIVE membership, reporting-day boundaries, and facts.
 */
export function calculateDbHealth(facts) {
  if (facts?.availability !== "AVAILABLE") return unavailable(facts);

  if (!Array.isArray(facts.points) || facts.points.length === 0) {
    return { state: "UNAVAILABLE", value: null, reason: "Project Reader did not provide daily facts for the requested period." };
  }
  const unavailablePoint = facts.points.find((point) => (
    point?.availability !== "AVAILABLE" ||
    !isCount(point.created?.issueCount) ||
    !isCount(point.resolved?.issueCount)
  ));
  if (unavailablePoint) {
    return {
      state: "UNAVAILABLE",
      value: null,
      reason: unavailablePoint.unavailableReasons?.[0] ||
        `Project Reader did not provide complete facts for ${unavailablePoint.date ?? "a reporting day"}.`,
    };
  }

  const { created, resolved } = facts.points.reduce((totals, point) => ({
    created: totals.created + Number(point.created.issueCount),
    resolved: totals.resolved + Number(point.resolved.issueCount),
  }), { created: 0, resolved: 0 });

  if (created === 0) {
    return { state: "UNAVAILABLE", value: null, reason: "DB Health cannot be calculated because Project Reader reported zero created issues." };
  }

  return {
    state: "AVAILABLE",
    value: round((resolved / created) * 100),
    createdIssueCount: created,
    resolvedIssueCount: resolved,
  };
}

function unavailable(facts) {
  return {
    state: "UNAVAILABLE",
    value: null,
    reason: facts?.unavailableReasons?.[0] || "Project Reader did not provide complete facts.",
  };
}

function isCount(value) { return value !== null && value !== undefined && Number.isFinite(Number(value)); }
function round(value) { return Math.round(value * 100) / 100; }

/** Project KPI policy: the formula is factual; this rating is a local choice. */
export function rateDbHealth(dbHealth) {
  if (dbHealth.state !== "AVAILABLE") return { rating: "UNAVAILABLE", label: "DB Health unavailable" };
  if (dbHealth.value > 100) return { rating: "HEALTHY", label: "Resolving issues faster than they are created" };
  if (dbHealth.value === 100) return { rating: "WATCH", label: "Issue creation and resolution are balanced" };
  return { rating: "UNHEALTHY", label: "Issues are being created faster than they are resolved" };
}

export function calculateDailyDbHealth(facts) {
  if (facts?.availability !== "AVAILABLE") return [];
  return facts.points.map((point) => {
    const result = calculateDbHealth({ availability: "AVAILABLE", points: [point] });
    return { date: point.date, ...result, ...rateDbHealth(result) };
  });
}
