/**
 * Pure transformations from Project Reader factual responses into Project Q's
 * existing chart/snapshot shapes. There is intentionally no scoring, Jira
 * detail, game key, or source access in this module.
 */

const count = (value) => Number(value) || 0;
const ids = (value) => Array.isArray(value) ? value : [value];
const sumPriorityCounts = (counts, readerIds) => ids(readerIds)
  .reduce((total, readerId) => total + count(counts?.[readerId]), 0);

function combinedAverageDays(totalsByPriority, readerIds) {
  const totals = ids(readerIds).map((readerId) => totalsByPriority?.[readerId] || {});
  const measuredIssueCount = totals.reduce((total, value) => total + count(value.measuredIssueCount), 0);
  const totalHours = totals.reduce((total, value) => total + (Number(value.totalHours) || 0), 0);
  return measuredIssueCount > 0 ? totalHours / measuredIssueCount / 24 : null;
}

export function adaptReaderCreatedResolvedPoint(point, { fallbackDate = "" } = {}) {
  return {
    date: point?.date || fallbackDate,
    created: count(point?.created?.issueCount),
    resolved: count(point?.resolved?.issueCount),
  };
}

export function adaptReaderPriorityPoint(point, {
  priorityIdsByDashboardKey,
  nonePriorityIds = ["NONE", "UNKNOWN"],
  includeCriticality = false,
} = {}) {
  const priorities = point?.open?.priorityCounts || {};
  const output = { date: point?.date || "" };

  for (const [dashboardKey, readerId] of Object.entries(priorityIdsByDashboardKey || {})) {
    output[dashboardKey] = sumPriorityCounts(priorities, readerId);
  }
  if (nonePriorityIds.length) {
    output.none = nonePriorityIds.reduce((total, readerId) => total + count(priorities[readerId]), 0);
  }

  if (includeCriticality) {
    const criticality = point?.open?.criticalityCounts || {};
    output.critical = count(criticality.critical) || count(criticality.CRITICAL);
    output.nonCritical = count(criticality.nonCritical) || count(criticality.NON_CRITICAL);
    output.unknownCriticality = count(criticality.unknown) || count(criticality.UNKNOWN);
  }
  return output;
}

export function adaptReaderAgingPoint(point, { bucketKeys = [] } = {}) {
  const buckets = point?.open?.agingBuckets || {};
  return {
    date: point?.date || "",
    ...Object.fromEntries(bucketKeys.map((key) => [key, count(buckets[key])])),
  };
}

export function adaptReaderPriorityAgingPoint(point, {
  dashboardPriorities = [],
  priorityIdsByDashboardKey = {},
  bucketKeys = [],
} = {}) {
  const counts = point?.open?.priorityAgeBucketCounts || {};
  const output = { date: point?.date || "" };
  for (const dashboardKey of dashboardPriorities) {
    const sources = ids(priorityIdsByDashboardKey[dashboardKey]).map((readerId) => counts[readerId] || {});
    output[dashboardKey] = Object.fromEntries(bucketKeys.map((key) => [
      key,
      sources.reduce((total, source) => total + count(source[key]), 0),
    ]));
  }
  return output;
}

export function adaptReaderGameAreas(point, {
  sourceField = "gameAreas",
  priorityIdsByDashboardKey = {},
  nonePriorityIds = ["NONE", "UNKNOWN"],
  noneMode = "sum",
  sourceVersion = "project-reader-game-area-facts.v1",
  displayNameFor = null,
} = {}) {
  const areas = Array.isArray(point?.[sourceField]?.areas) ? point[sourceField].areas : [];
  return {
    date: point?.date || "",
    sourceVersion,
    components: areas.map((area) => {
      const priorities = area?.priorityCounts || {};
      const output = {
        name: typeof displayNameFor === "function"
          ? displayNameFor(area)
          : String(area?.name || "Unassigned"),
        total: count(area?.issueCount),
        oldestAgeDays: 0,
      };
      for (const [dashboardKey, readerId] of Object.entries(priorityIdsByDashboardKey)) {
        output[dashboardKey] = sumPriorityCounts(priorities, readerId);
      }
      output.none = noneMode === "first"
        ? (nonePriorityIds.map((readerId) => count(priorities[readerId])).find(Boolean) || 0)
        : nonePriorityIds.reduce((total, readerId) => total + count(priorities[readerId]), 0);
      return output;
    }),
  };
}

function averageDays(totals) {
  const measured = count(totals?.measuredIssueCount);
  const totalHours = Number(totals?.totalHours);
  return measured > 0 && Number.isFinite(totalHours) ? totalHours / measured / 24 : null;
}

export function adaptReaderCycleTimePoint(point, {
  fallbackDate = "",
  priorityIdsByDashboardKey = { p0: "P0", p1: "P1", p2: "P2", p3: "P3" },
} = {}) {
  const priorities = point?.byPriority || {};
  const output = {
    date: point?.date || fallbackDate,
    overall: averageDays(point?.overall),
    cycleTimeEvidence: point?.evidence || [],
    measuredIssueCount: count(point?.overall?.measuredIssueCount),
    unavailableIssueCount: count(point?.overall?.unavailableIssueCount),
    unavailableReasons: Array.isArray(point?.unavailableReasons) ? point.unavailableReasons : [],
  };
  for (const [dashboardKey, readerId] of Object.entries(priorityIdsByDashboardKey)) {
    output[dashboardKey] = combinedAverageDays(priorities, readerId);
  }
  return output;
}

export function adaptReaderFixQualityPoints(points) {
  return (points || []).map((point) => {
    const closedCount = count(point?.completed?.issueCount);
    const reopenedCount = count(point?.reopened?.issueCount);
    const duration = point?.reopened?.timeToReopen || {};
    const measured = count(duration.measuredEventCount);
    const totalHours = Number(duration.totalHours);
    return {
      date: point?.date || "",
      closedCount,
      reopenedCount,
      reopenedRatePct: closedCount ? Math.round((reopenedCount / closedCount) * 1000) / 10 : null,
      averageTimeToReopenHours: measured && Number.isFinite(totalHours)
        ? Math.round((totalHours / measured) * 10) / 10
        : null,
      reopenedIssuesAnalysedCount: measured,
      lifecycleAvailability: point?.availability || "UNAVAILABLE",
      lifecycleUnavailableReasons: Array.isArray(point?.unavailableReasons) ? point.unavailableReasons : [],
    };
  });
}

export function adaptReaderResolutionOutcomePoints(points) {
  const totals = { DONE: 0, WONT_FIX: 0, BY_DESIGN: 0, DUPLICATE: 0, OTHER: 0 };
  return (points || []).map((point) => {
    const counts = point?.resolved?.resolutionOutcomeCounts || {};
    for (const key of Object.keys(totals)) totals[key] += count(counts[key]);
    return {
      date: point?.date || "",
      done: totals.DONE,
      wontFix: totals.WONT_FIX,
      byDesign: totals.BY_DESIGN,
      duplicate: totals.DUPLICATE,
      other: totals.OTHER,
    };
  });
}
