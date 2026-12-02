import test from "node:test";
import assert from "node:assert/strict";
import { createProjectKpi, calculateTimeToFix, calculateLiveBugsPerRelease } from "../src/index.js";
import { threeMonthWindow } from "../src/reporting-policy.js";
import { requestReleases } from "../../Project Reader/src/index.js";

const now = () => Date.parse("2026-12-01T10:00:00Z");
const release = (id, releaseDate, isMajorRelease = true) => ({ id, name: `Reader release ${id}`, releaseDate, isMajorRelease, eligibility: { value: "ELIGIBLE" } });
const majors = [release("r1", "2026-11-20"), release("r2", "2026-10-15"), release("r3", "2026-09-10")];
const catalog = (releases = majors) => ({ releases });
const issueFacts = { availability: "AVAILABLE", points: [{ date: "2026-11-01", availability: "AVAILABLE", created: { issueCount: 3 }, resolved: { issueCount: 5 } }] };
const cycleFacts = { availability: "AVAILABLE", points: [{ overall: { totalHours: 999, measuredIssueCount: 1 }, critical: { availability: "AVAILABLE", measuredIssueCount: 3, unavailableIssueCount: 0, totalHours: 84 } }] };
const deadlineFacts = (total = 10, unresolved = 1) => ({ availability: "AVAILABLE", totalIssueCount: total, unresolvedAtDeadlineCount: unresolved, unavailableIssueCount: 0 });
const issue = (key, critical = false) => ({ source: { issueKey: key }, priority: { criticality: critical ? "CRITICAL" : "NON_CRITICAL" } });

for (const [end, start] of [
  ["2026-12-01", "2026-09-01"], ["2026-01-15", "2025-10-15"],
  ["2026-05-31", "2026-02-28"], ["2024-05-31", "2024-02-29"],
  ["2026-03-31", "2025-12-31"],
]) {
  test(`three calendar months ending ${end} starts ${start}`, () => {
    assert.deepEqual(threeMonthWindow(end), { from: start, to: end });
  });
}

for (const [method, injection, facts, granularity] of [
  ["getDbHealth", "readerRequestIssueFacts", issueFacts, "day"],
  ["getTimeToFix", "readerRequestCycleTimeFacts", cycleFacts, "period"],
]) {
  test(`${method} defaults to ALL and derives its three-month request window`, async () => {
    const requests = [];
    const kpi = createProjectKpi({ now, [injection]: async (request) => { requests.push(request); return facts; } });
    const response = await kpi[method]();
    assert.deepEqual(requests, [{ game: "stumble-guys", context: "ALL", from: "2026-09-01", to: "2026-12-01", granularity,
      ...(method === "getDbHealth" ? { metrics: ["created", "resolved"] } : {}), classificationPerspective: "CURRENT", includeIssueKeys: false }]);
    assert.equal(response.request.asOf, "2026-12-01");
    if (method === "getDbHealth") assert.equal(response.dbHealth.value, 166.67);
    else assert.equal(response.timeToFix.valueHours, 28);
  });

  test(`${method} validates dates and prevents scope/window overrides before calling Reader`, async () => {
    let calls = 0;
    const kpi = createProjectKpi({ now, [injection]: async () => { calls++; return facts; } });
    for (const options of [{ asOf: "2026-02-30" }, { asOf: "invalid" }, { context: "DEV" }, { context: "LIVE" }, { from: "2026-11-01" }, { to: "2026-11-30" }, { classificationPerspective: "HISTORICAL" }]) {
      await assert.rejects(kpi[method](options), RangeError);
    }
    assert.equal(calls, 0);
    const response = await kpi[method]({ asOf: "2024-05-31", from: "2024-02-29", to: "2024-05-31", context: "ALL" });
    assert.equal(response.request.from, "2024-02-29");
  });

  test(`${method} caches by date and game, expires and clears its cache`, async () => {
    let timestamp = now();
    let calls = 0;
    const kpi = createProjectKpi({ now: () => timestamp, freshForMs: 1000, [injection]: async () => { calls++; return facts; } });
    await kpi[method](); await kpi[method]();
    assert.equal(calls, 1);
    await kpi[method]({ game: "other-game" });
    await kpi[method]({ asOf: "2026-11-30" });
    assert.equal(calls, 3);
    timestamp += 1001;
    await kpi[method]();
    assert.equal(calls, 4);
    kpi.clearCache();
    await kpi[method]();
    assert.equal(calls, 5);
  });
}

test("request date uses Madrid's day across UTC midnight", async () => {
  const kpi = createProjectKpi({ now: () => Date.parse("2026-11-30T23:30:00Z"), readerRequestIssueFacts: async () => issueFacts });
  const result = await kpi.getDbHealth();
  assert.equal(result.request.to, "2026-12-01");
  assert.equal(result.request.from, "2026-09-01");
});

test("critical Time to Fix preserves incomplete and unavailable measurements", () => {
  const result = calculateTimeToFix({ availability: "PARTIALLY_AVAILABLE", points: [{ critical: { availability: "PARTIALLY_AVAILABLE", measuredIssueCount: 2, unavailableIssueCount: 1, totalHours: 50, unavailableReasons: ["created is unavailable"] } }] });
  assert.equal(result.state, "PARTIALLY_AVAILABLE");
  assert.equal(result.valueHours, 25);
  assert.equal(result.unavailableIssueCount, 1);
  assert.equal(calculateTimeToFix({ availability: "UNAVAILABLE" }).valueHours, null);
  assert.equal(calculateTimeToFix({ availability: "AVAILABLE", points: [{ critical: { measuredIssueCount: 0, totalHours: 0 } }] }).valueHours, null);
});

for (const [method, resultKey] of [["getEscapedDefectRate", "escapedDefectRate"], ["getLiveBugsPerRelease", "liveBugsPerRelease"]]) {
  test(`${method} selects only the last three Reader-classified completed majors and averages per release`, async () => {
    const catalogCalls = [];
    const factCalls = [];
    const counts = { r1: [2, 1], r2: [10, 1], r3: [100, 1] }; // 50%, 10%, 1% => 20.33%, not 2.68%.
    const kpi = createProjectKpi({ now,
      readerRequestReleases: async (request) => {
        catalogCalls.push(request);
        return catalog([release("future", "2026-12-02"), majors[2], release("patch", "2026-11-30", false), release("old", "2026-08-01"), majors[0], majors[1]]);
      },
      readerRequestReleaseDeadlineFacts: async (request) => { factCalls.push(request); return deadlineFacts(...counts[request.releaseId]); },
      readerRequestReleaseIssueSubset: async (request) => {
        factCalls.push(request);
        const [total] = counts[request.releaseId];
        return { availability: "AVAILABLE", issues: request.cohort === "POST_RELEASE_DEFECTS" ? [issue(`${request.releaseId}-post`, true)] : Array.from({ length: total - 1 }, (_, i) => issue(`${request.releaseId}-${i}`)) };
      },
    });
    const response = await kpi[method]();
    assert.equal(response[resultKey].valuePercent, 20.33);
    assert.equal(response[resultKey].state, "AVAILABLE");
    assert.equal(response[resultKey].releaseCount, 3);
    assert.equal(response[resultKey].expectedReleaseCount, 3);
    assert.deepEqual(response[resultKey].limitations, []);
    assert.deepEqual(response.dashboard.limitations, []);
    assert.doesNotMatch(response.dashboard.summary, /limited sample/);
    assert.deepEqual(response[resultKey].releases.map((r) => r.release.id), ["r1", "r2", "r3"]);
    assert.deepEqual(response[resultKey].releases.map((r) => r.valuePercent), [50, 10, 1]);
    assert.deepEqual(catalogCalls, [{ game: "stumble-guys", context: "LIVE" }]);
    assert.match(response.dashboard.summary, /20.33% average/);
    assert.equal(response.dashboard.releases.length, 3);
    if (method === "getLiveBugsPerRelease") {
      assert.deepEqual(factCalls, majors.map((r) => ({ game: "stumble-guys", releaseId: r.id, deadline: "RELEASE_DATE", includeIssueKeys: false })));
    } else {
      assert.deepEqual(factCalls, majors.flatMap((r) => [
        { game: "stumble-guys", releaseId: r.id, cohort: "PRE_RELEASE_DEFECTS" },
        { game: "stumble-guys", releaseId: r.id, cohort: "POST_RELEASE_DEFECTS", asOf: "2026-12-01" },
      ]));
    }
    await kpi[method]();
    assert.equal(catalogCalls.length, 1);
    await kpi[method]({ asOf: "2026-11-30" });
    assert.equal(catalogCalls.length, 2);
    await kpi[method]({ game: "other-game" });
    assert.equal(catalogCalls.length, 3);
    kpi.clearCache();
    await kpi[method]();
    assert.equal(catalogCalls.length, 4);
  });

  test(`${method} requires Reader major metadata and at least one eligible release`, async () => {
    for (const invalid of [
      { availability: "UNAVAILABLE", unavailableReasons: ["Source unavailable"] },
      { availability: "PARTIALLY_AVAILABLE", releases: majors },
      catalog([]),
      { ...catalog(), unclassifiedReleases: [{ id: "unknown" }] },
      catalog([release("missing-kind", "2026-11-25", null), ...majors]),
      catalog([{ ...majors[0], releaseDate: null }, ...majors.slice(1)]),
      catalog([{ ...majors[0], id: null }, ...majors.slice(1)]),
      catalog([majors[0], ...majors]),
      catalog([{ ...majors[0], eligibility: { value: "UNKNOWN" } }, ...majors.slice(1)]),
    ]) {
      const kpi = createProjectKpi({ now, readerRequestReleases: async () => invalid,
        readerRequestReleaseIssueSubset: async () => assert.fail("No cohort requests allowed"),
        readerRequestReleaseDeadlineFacts: async () => assert.fail("No deadline requests allowed"),
      });
      const response = await kpi[method]();
      assert.equal(response[resultKey].valuePercent, null);
      assert.equal(response[resultKey].state, "UNAVAILABLE");
      assert.equal(response.dashboard.summary, "Unavailable");
    }
  });

  test(`${method} never averages a smaller sample when individual facts are missing or partial`, async () => {
    for (const availability of ["UNAVAILABLE", "PARTIALLY_AVAILABLE"]) {
      const kpi = createProjectKpi({ now, readerRequestReleases: async () => catalog(),
        readerRequestReleaseDeadlineFacts: async ({ releaseId }) => releaseId === "r2" ? { ...deadlineFacts(), availability, unavailableIssueCount: 1, unavailableReasons: ["Missing evidence"] } : deadlineFacts(),
        readerRequestReleaseIssueSubset: async ({ releaseId, cohort }) => ({ availability: releaseId === "r2" ? availability : "AVAILABLE", issues: [issue(`${releaseId}-${cohort}`, true)], unavailableReasons: ["Missing evidence"] }),
      });
      const result = (await kpi[method]())[resultKey];
      assert.equal(result.valuePercent, null);
      assert.notEqual(result.state, "AVAILABLE");
      assert.equal(result.releases.length, 3);
      assert.equal(result.reason, "Missing evidence");
      assert.equal(result.releases[1].release.id, "r2");
    }
  });

  test(`${method} validates asOf before Reader access`, async () => {
    const kpi = createProjectKpi({ readerRequestReleases: async () => assert.fail("Must validate first") });
    await assert.rejects(kpi[method]({ asOf: "2026-02-30" }), RangeError);
  });
}

test("release averages use full precision before final rounding", async () => {
  const samples = { r1: [2, 1], r2: [3, 1], r3: [12, 1] }; // Raw mean 30.555...; averaging rounded rates gives 30.55.
  const kpi = createProjectKpi({ now, readerRequestReleases: async () => catalog(), readerRequestReleaseDeadlineFacts: async ({ releaseId }) => deadlineFacts(...samples[releaseId]) });
  assert.equal((await kpi.getLiveBugsPerRelease()).liveBugsPerRelease.valuePercent, 30.56);
});

test("zero numerators are valid but zero denominators are unavailable", async () => {
  const kpi = createProjectKpi({ now, readerRequestReleases: async () => catalog(), readerRequestReleaseDeadlineFacts: async () => deadlineFacts(10, 0), readerRequestReleaseIssueSubset: async ({ cohort }) => ({ availability: "AVAILABLE", issues: cohort === "PRE_RELEASE_DEFECTS" ? [issue("pre")] : [] }) });
  assert.equal((await kpi.getLiveBugsPerRelease()).liveBugsPerRelease.valuePercent, 0);
  assert.equal((await kpi.getEscapedDefectRate()).escapedDefectRate.valuePercent, 0);
  assert.equal(calculateLiveBugsPerRelease(deadlineFacts(0, 0)).valuePercent, null);
  const empty = createProjectKpi({ now, readerRequestReleases: async () => catalog(), readerRequestReleaseIssueSubset: async () => ({ availability: "AVAILABLE", issues: [] }) });
  assert.equal((await empty.getEscapedDefectRate()).escapedDefectRate.valuePercent, null);
});

test("works with the actual Reader catalog contract without inferring version semantics", async () => {
  const sourceVersions = [
    { id: "a", name: "1.105", releaseDate: "2026-11-20", released: true, archived: false },
    { id: "b", name: "1.104", releaseDate: "2026-10-20", released: true, archived: false },
    { id: "c", name: "1.103", releaseDate: "2026-09-20", released: true, archived: false },
    { id: "patch", name: "1.105.1", releaseDate: "2026-11-21", released: true, archived: false },
    { id: "dev", name: "1.106", releaseDate: "2026-12-20", released: false, archived: false },
  ];
  const kpi = createProjectKpi({ now,
    readerRequestReleases: (request) => requestReleases({ ...request, sourceVersions }),
    readerRequestReleaseDeadlineFacts: async () => deadlineFacts(10, 2),
  });
  const response = await kpi.getLiveBugsPerRelease();
  assert.equal(response.liveBugsPerRelease.valuePercent, 20);
  assert.deepEqual(response.liveBugsPerRelease.releases.map((r) => r.release.id), ["a", "b", "c"]);
});

test("older unknown release kinds do not block three newer Reader-classified majors", async () => {
  const kpi = createProjectKpi({ now,
    readerRequestReleases: async () => catalog([...majors, release("legacy", "2022-09-02", null)]),
    readerRequestReleaseDeadlineFacts: async () => deadlineFacts(10, 2),
  });
  assert.equal((await kpi.getLiveBugsPerRelease()).liveBugsPerRelease.valuePercent, 20);
});

test("Escaped Defect Rate forwards workstreams to both cohorts and isolates cached scopes", async () => {
  const calls = [];
  const kpi = createProjectKpi({ now, readerRequestReleases: async () => catalog(),
    readerRequestReleaseIssueSubset: async (request) => {
      calls.push(request);
      return { availability: "AVAILABLE", issues: [issue(`${request.releaseId}-${request.cohort}`, request.workstreamIds?.includes("M1"))] };
    },
  });
  const m1 = await kpi.getEscapedDefectRate({ workstreamIds: ["M1"] });
  const m2 = await kpi.getEscapedDefectRate({ workstreamIds: ["M2"] });
  const all = await kpi.getEscapedDefectRate();
  assert.equal(m1.escapedDefectRate.valuePercent, 50);
  assert.equal(m2.escapedDefectRate.valuePercent, 0);
  assert.equal(all.escapedDefectRate.valuePercent, 0);
  assert.equal(calls.length, 18);
  assert.ok(calls.slice(0, 6).every((call) => call.workstreamIds.join() === "M1"));
  assert.ok(calls.slice(6, 12).every((call) => call.workstreamIds.join() === "M2"));
  assert.ok(calls.slice(12).every((call) => !("workstreamIds" in call)));
  await kpi.getEscapedDefectRate({ workstreamIds: ["M1", "M1"] });
  assert.equal(calls.length, 18);
  assert.deepEqual(m1.request.workstreamIds, ["M1"]);
});

test("Escaped Defect Rate workstream filtering preserves unavailable Reader evidence", async () => {
  const kpi = createProjectKpi({ now, readerRequestReleases: async () => catalog(),
    readerRequestReleaseIssueSubset: async () => ({ availability: "UNAVAILABLE", issues: [], unavailableReasons: ["Ambiguous workstream associations"] }),
  });
  const result = await kpi.getEscapedDefectRate({ workstreamIds: ["M1"] });
  assert.equal(result.escapedDefectRate.valuePercent, null);
  assert.equal(result.escapedDefectRate.reason, "Ambiguous workstream associations");
  for (const workstreamIds of [null, [], "M1", [null]]) {
    await assert.rejects(kpi.getEscapedDefectRate({ workstreamIds }), TypeError);
  }
});

for (const [method, key] of [["getEscapedDefectRate", "escapedDefectRate"], ["getLiveBugsPerRelease", "liveBugsPerRelease"]]) {
  for (const count of [1, 2]) {
    test(`${method} calculates from ${count} major releases and exposes the limitation`, async () => {
      const calls = [];
      const kpi = createProjectKpi({ now, readerRequestReleases: async () => catalog(majors.slice(0, count)),
        readerRequestReleaseDeadlineFacts: async ({ releaseId }) => { calls.push(releaseId); return releaseId === "r1" ? deadlineFacts(2, 1) : deadlineFacts(10, 1); },
        readerRequestReleaseIssueSubset: async ({ releaseId, cohort }) => {
          calls.push(releaseId);
          return { availability: "AVAILABLE", issues: cohort === "POST_RELEASE_DEFECTS" ? [issue(`${releaseId}-post`, true)] : Array.from({ length: releaseId === "r1" ? 1 : 9 }, (_, i) => issue(`${releaseId}-${i}`)) };
        },
      });
      const response = await kpi[method]();
      const result = response[key];
      assert.equal(result.state, "AVAILABLE");
      assert.equal(result.valuePercent, count === 1 ? 50 : 30);
      assert.equal(result.releaseCount, count);
      assert.equal(result.expectedReleaseCount, 3);
      assert.equal(result.limitations.length, 1);
      assert.equal(result.limitations[0].code, "INSUFFICIENT_RELEASE_HISTORY");
      assert.equal(result.limitations[0].actualReleaseCount, count);
      assert.equal(result.limitations[0].expectedReleaseCount, 3);
      assert.match(result.limitations[0].message, new RegExp(`only ${count} of the standard 3`));
      assert.deepEqual(response.dashboard.limitations, result.limitations);
      assert.equal(response.dashboard.expectedReleaseCount, 3);
      assert.match(response.dashboard.summary, new RegExp(`limited sample: ${count}/3 releases`));
      assert.match(response.dashboard.explanation, /limited release history/);
      assert.equal(calls.length, method === "getEscapedDefectRate" ? count * 2 : count);
      const cached = await kpi[method]();
      assert.deepEqual(cached[key], result);
      assert.equal(calls.length, method === "getEscapedDefectRate" ? count * 2 : count);
    });
  }

  test(`${method} does not discard unavailable facts to create a smaller sample`, async () => {
    const kpi = createProjectKpi({ now, readerRequestReleases: async () => catalog(majors.slice(0, 2)),
      readerRequestReleaseDeadlineFacts: async ({ releaseId }) => releaseId === "r1" ? deadlineFacts() : { availability: "UNAVAILABLE", unavailableReasons: ["Missing release facts"] },
      readerRequestReleaseIssueSubset: async ({ releaseId }) => ({ availability: releaseId === "r1" ? "AVAILABLE" : "UNAVAILABLE", issues: [issue("sample", true)], unavailableReasons: ["Missing release facts"] }),
    });
    const result = (await kpi[method]())[key];
    assert.equal(result.valuePercent, null);
    assert.equal(result.state, "UNAVAILABLE");
    assert.equal(result.releaseCount, 2);
    assert.equal(result.reason, "Missing release facts");
  });

  test(`${method} cannot claim a smaller sample when older releases lack major classification`, async () => {
    const kpi = createProjectKpi({ now,
      readerRequestReleases: async () => catalog([majors[0], release("unknown-old", "2026-01-01", null)]),
      readerRequestReleaseDeadlineFacts: async () => assert.fail("Unknown history must block selection"),
      readerRequestReleaseIssueSubset: async () => assert.fail("Unknown history must block selection"),
    });
    const result = (await kpi[method]())[key];
    assert.equal(result.state, "UNAVAILABLE");
    assert.equal(result.valuePercent, null);
    assert.match(result.reason, /identify major releases/);
  });
}

for (const [method, injection, key] of [["getDbHealth", "readerRequestIssueFacts", "dbHealth"], ["getTimeToFix", "readerRequestCycleTimeFacts", "timeToFix"]]) {
  test(`${method} forwards workstream scope and prevents cache reuse across M1, M2 and all issues`, async () => {
    const calls = [];
    const kpi = createProjectKpi({ now, [injection]: async (request) => {
      calls.push(request);
      const multiplier = request.workstreamIds?.includes("M2") ? 2 : 1;
      return method === "getDbHealth"
        ? { availability: "AVAILABLE", points: [{ date: "2026-11-01", availability: "AVAILABLE", created: {issueCount: 10}, resolved: {issueCount: 5 * multiplier} }] }
        : { availability: "AVAILABLE", points: [{ critical: { availability: "AVAILABLE", measuredIssueCount: 2, totalHours: 10 * multiplier } }] };
    } });
    const m1 = await kpi[method]({ workstreamIds: ["M1"] });
    const m2 = await kpi[method]({ workstreamIds: ["M2"] });
    await kpi[method]();
    await kpi[method]({ workstreamIds: ["M2", "M2"] });
    assert.equal(calls.length, 3);
    assert.deepEqual(calls.map((call) => call.workstreamIds), [["M1"], ["M2"], undefined]);
    assert.deepEqual(m2.request.workstreamIds, ["M2"]);
    assert.equal(m2.request.from, "2026-09-01");
    assert.equal(m2[key][method === "getDbHealth" ? "value" : "valueHours"], method === "getDbHealth" ? 100 : 10);
    assert.notDeepEqual(m1[key], m2[key]);
    for (const workstreamIds of [null, [], "M2", [null]]) await assert.rejects(kpi[method]({ workstreamIds }), TypeError);
    assert.equal(calls.length, 3);
  });
}
