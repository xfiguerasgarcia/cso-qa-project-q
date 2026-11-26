import test from "node:test";
import assert from "node:assert/strict";
import { calculateDbHealth, createProjectKpi } from "../src/index.js";

const available = (points) => ({ availability: "AVAILABLE", points });
const point = (date, created, resolved) => ({ date, availability: "AVAILABLE", created: { issueCount: created }, resolved: { issueCount: resolved } });

test("calculates DB Health as resolved divided by created", () => {
  assert.equal(calculateDbHealth(available([point("2026-11-01", 3, 7)])).value, 233.33);
  assert.equal(calculateDbHealth(available([point("2026-11-01", 4, 4)])).value, 100);
  assert.equal(calculateDbHealth(available([point("2026-11-01", 8, 2)])).value, 25);
});

test("does not convert unavailable Reader results or points to zero", () => {
  const wholeResult = calculateDbHealth({ availability: "UNAVAILABLE", unavailableReasons: ["Historical classification is unavailable."], points: [] });
  assert.deepEqual(wholeResult, { state: "UNAVAILABLE", value: null, reason: "Historical classification is unavailable." });
  assert.equal(calculateDbHealth(available([{ ...point("2026-11-01", 2, 4), availability: "UNAVAILABLE", unavailableReasons: ["Missing evidence"] }])).state, "UNAVAILABLE");
  assert.equal(calculateDbHealth(available([{ ...point("2026-11-01", null, 4) }])).state, "UNAVAILABLE");
});

test("uses one aggregate Reader request for DEV and requests both facts without issue keys", async () => {
  const requests = [];
  const kpi = createProjectKpi({
    readerRequestIssueFacts: async (request) => { requests.push(request); return available([point("2026-11-01", 3, 5)]); },
  });
  const response = await kpi.getDbHealth({ context: "DEV", from: "2026-11-01", to: "2026-11-01" });
  assert.equal(response.dbHealth.value, 166.67);
  assert.deepEqual(requests, [{ game: "stumble-guys", context: "DEV", from: "2026-11-01", to: "2026-11-01", granularity: "day", metrics: ["created", "resolved"], classificationPerspective: "CURRENT", includeIssueKeys: false }]);
});

test("uses Reader-provided LIVE facts", async () => {
  let received;
  const kpi = createProjectKpi({
    readerRequestIssueFacts: async (request) => { received = request; return available([point("2026-11-02", 5, 8)]); },
  });
  const response = await kpi.getDbHealth({ context: "LIVE", from: "2026-11-02", to: "2026-11-02" });
  assert.equal(received.context, "LIVE");
  assert.equal(response.dbHealth.value, 160);
});

test("uses Reader's environment-agnostic ALL scope", async () => {
  let received;
  const kpi = createProjectKpi({
    readerRequestIssueFacts: async (request) => { received = request; return available([point("2026-11-02", 5, 8)]); },
  });
  const response = await kpi.getDbHealth({ context: "ALL", from: "2026-11-02", to: "2026-11-02" });
  assert.equal(received.context, "ALL");
  assert.equal(response.dbHealth.value, 160);
});

test("caches facts by game, context, range, and classification perspective", async () => {
  let calls = 0;
  const kpi = createProjectKpi({
    readerRequestIssueFacts: async () => { calls += 1; return available([point("2026-11-01", 1, 2)]); },
  });
  await kpi.getDbHealth({ context: "DEV", from: "2026-11-01", to: "2026-11-01" });
  await kpi.getDbHealth({ context: "DEV", from: "2026-11-01", to: "2026-11-01" });
  assert.equal(calls, 1);
});

test("calculates Time to Fix from only Reader-defined critical totals", async () => {
  const requests = [];
  const kpi = createProjectKpi({
    readerRequestCycleTimeFacts: async (request) => {
      requests.push(request);
      return { availability: "AVAILABLE", points: [{ critical: { availability: "AVAILABLE", measuredIssueCount: 3, unavailableIssueCount: 0, totalHours: 84 } }] };
    },
  });
  const response = await kpi.getTimeToFix({ from: "2026-08-08", to: "2026-11-05" });
  assert.equal(response.timeToFix.valueHours, 28);
  assert.equal(response.timeToFix.state, "AVAILABLE");
  assert.deepEqual(requests, [{ game: "stumble-guys", context: "ALL", from: "2026-08-08", to: "2026-11-05", granularity: "period", classificationPerspective: "CURRENT", includeIssueKeys: false }]);
});

test("preserves incomplete or unavailable critical Time to Fix facts", async () => {
  const kpi = createProjectKpi({
    readerRequestCycleTimeFacts: async () => ({ availability: "PARTIALLY_AVAILABLE", points: [{ critical: { availability: "PARTIALLY_AVAILABLE", measuredIssueCount: 2, unavailableIssueCount: 1, totalHours: 50, unavailableReasons: ["created is unavailable"] } }] }),
  });
  const response = await kpi.getTimeToFix({ from: "2026-08-08", to: "2026-11-05" });
  assert.equal(response.timeToFix.state, "PARTIALLY_AVAILABLE");
  assert.equal(response.timeToFix.valueHours, 25);
  assert.equal(response.timeToFix.unavailableIssueCount, 1);
});

test("calculates Escaped Defect Rate from Reader release cohorts and criticality", async () => {
  const kpi = createProjectKpi({
    readerRequestLatestRelease: async () => ({ availability: "AVAILABLE", release: { id: "release-1", name: "0.104", releaseDate: "2026-10-29" } }),
    readerRequestReleaseIssueSubset: async ({ cohort }) => ({
      availability: "AVAILABLE",
      issues: cohort === "PRE_RELEASE_DEFECTS"
        ? [{ source: { issueKey: "SPACE-1" }, priority: { criticality: "NON_CRITICAL" } }, { source: { issueKey: "SPACE-2" }, priority: { criticality: "CRITICAL" } }]
        : [{ source: { issueKey: "SPACE-3" }, priority: { criticality: "CRITICAL" } }, { source: { issueKey: "SPACE-4" }, priority: { criticality: "NON_CRITICAL" } }],
    }),
  });
  const response = await kpi.getEscapedDefectRate({ asOf: "2026-11-05" });
  assert.equal(response.escapedDefectRate.valuePercent, 25);
  assert.equal(response.escapedDefectRate.escapedCriticalIssueCount, 1);
  assert.equal(response.escapedDefectRate.totalDefectCount, 4);
});

test("does not calculate Escaped Defect Rate from unavailable Reader release facts", async () => {
  const kpi = createProjectKpi({
    readerRequestLatestRelease: async () => ({ availability: "UNAVAILABLE", release: null, unavailableReasons: ["No eligible live release."] }),
  });
  const response = await kpi.getEscapedDefectRate({ asOf: "2026-11-05" });
  assert.equal(response.escapedDefectRate.state, "UNAVAILABLE");
  assert.equal(response.escapedDefectRate.valuePercent, null);
});

test("calculates Live Bugs per Release from Reader deadline facts", async () => {
  const latestCalls = [];
  const deadlineCalls = [];
  const kpi = createProjectKpi({
    readerRequestLatestRelease: async (...args) => { latestCalls.push(args); return { availability: "AVAILABLE", release: { id: "release-1" } }; },
    readerRequestReleaseDeadlineFacts: async (...args) => { deadlineCalls.push(args); return { availability: "AVAILABLE", release: { id: "release-1" }, totalIssueCount: 50, unresolvedAtDeadlineCount: 5, unavailableIssueCount: 0 }; },
  });
  const response = await kpi.getLiveBugsPerRelease();
  assert.equal(response.liveBugsPerRelease.valuePercent, 10);
  assert.deepEqual(latestCalls, [[{ game: "stumble-guys" }]]);
  assert.deepEqual(deadlineCalls, [[{ game: "stumble-guys", releaseId: "release-1", deadline: "RELEASE_DATE", includeIssueKeys: false }]]);
});

test("does not calculate Live Bugs per Release from partial deadline facts", async () => {
  const kpi = createProjectKpi({
    readerRequestLatestRelease: async () => ({ availability: "AVAILABLE", release: { id: "release-1" } }),
    readerRequestReleaseDeadlineFacts: async () => ({ availability: "PARTIALLY_AVAILABLE", totalIssueCount: 50, unresolvedAtDeadlineCount: 5, unavailableIssueCount: 2, unavailableReasons: ["Historical status evidence is unavailable."] }),
  });
  const response = await kpi.getLiveBugsPerRelease();
  assert.equal(response.liveBugsPerRelease.state, "PARTIALLY_AVAILABLE");
  assert.equal(response.liveBugsPerRelease.valuePercent, null);
});
