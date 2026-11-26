import assert from "node:assert/strict";
import test from "node:test";
import {
  adaptReaderAgingPoint,
  adaptReaderCreatedResolvedPoint,
  adaptReaderCycleTimePoint,
  adaptReaderGameAreas,
  adaptReaderPriorityAgingPoint,
  adaptReaderPriorityPoint,
} from "../reader-fact-dashboard-adapters.mjs";

test("shared Reader adapters map game-specific Reader priority IDs into Q dashboard keys", () => {
  const point = {
    date: "2026-11-06",
    open: {
      priorityCounts: { BLOCKER: 2, CRITICAL: 3, MAJOR: 4, MINOR: 5, NONE: 1, UNKNOWN: 2 },
      agingBuckets: { lt30: 6, d30To90: 4 },
      priorityAgeBucketCounts: { BLOCKER: { lt30: 2, d30To90: 1 } },
    },
  };
  assert.deepEqual(adaptReaderPriorityPoint(point, {
    priorityIdsByDashboardKey: { p0: "BLOCKER", p1: "CRITICAL", p2: "MAJOR", p3: "MINOR" },
  }), {
    date: "2026-11-06", p0: 2, p1: 3, p2: 4, p3: 5, none: 3,
  });
  assert.deepEqual(adaptReaderAgingPoint(point, { bucketKeys: ["lt30", "d30To90", "d90To180"] }), {
    date: "2026-11-06", lt30: 6, d30To90: 4, d90To180: 0,
  });
  assert.deepEqual(adaptReaderPriorityAgingPoint(point, {
    dashboardPriorities: ["p0", "p1"],
    priorityIdsByDashboardKey: { p0: "BLOCKER", p1: "CRITICAL" },
    bucketKeys: ["lt30", "d30To90"],
  }), {
    date: "2026-11-06",
    p0: { lt30: 2, d30To90: 1 },
    p1: { lt30: 0, d30To90: 0 },
  });
});

test("shared Reader adapters can group multiple Reader priorities into one dashboard bucket", () => {
  const point = {
    date: "2026-11-06",
    open: {
      priorityCounts: { MAJOR: 4, MEDIUM: 3 },
      priorityAgeBucketCounts: {
        MAJOR: { lt30: 2 },
        MEDIUM: { lt30: 1 },
      },
    },
    byPriority: {
      MAJOR: { measuredIssueCount: 2, totalHours: 48 },
      MEDIUM: { measuredIssueCount: 1, totalHours: 12 },
    },
  };
  const priorityIdsByDashboardKey = { p2: ["MAJOR", "MEDIUM"] };
  assert.equal(adaptReaderPriorityPoint(point, { priorityIdsByDashboardKey }).p2, 7);
  assert.deepEqual(adaptReaderPriorityAgingPoint(point, {
    dashboardPriorities: ["p2"],
    priorityIdsByDashboardKey,
    bucketKeys: ["lt30"],
  }).p2, { lt30: 3 });
  assert.equal(adaptReaderCycleTimePoint(point, { priorityIdsByDashboardKey }).p2, 60 / 3 / 24);
});

test("shared Reader adapter maps created and resolved facts without applying a KPI", () => {
  assert.deepEqual(adaptReaderCreatedResolvedPoint({
    date: "2026-11-06",
    created: { issueCount: 7 },
    resolved: { issueCount: 4 },
  }), { date: "2026-11-06", created: 7, resolved: 4 });
});

test("shared Reader adapters keep factual cycle-time and Game Area data separate from scoring", () => {
  const point = {
    date: "2026-11-06",
    overall: { measuredIssueCount: 2, totalHours: 60, unavailableIssueCount: 1 },
    byPriority: { BLOCKER: { measuredIssueCount: 1, totalHours: 12 } },
    gameArea: { areas: [{ name: "Combat", issueCount: 3, priorityCounts: { BLOCKER: 1, UNKNOWN: 2 } }] },
  };
  assert.equal(adaptReaderCycleTimePoint(point, { priorityIdsByDashboardKey: { p0: "BLOCKER" } }).overall, 1.25);
  assert.deepEqual(adaptReaderGameAreas(point, {
    sourceField: "gameArea",
    priorityIdsByDashboardKey: { p0: "BLOCKER" },
  }).components, [{ name: "Combat", total: 3, oldestAgeDays: 0, p0: 1, none: 2 }]);
});
