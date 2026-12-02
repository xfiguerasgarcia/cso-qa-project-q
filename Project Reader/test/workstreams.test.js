import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, symlink, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { requestWorkstreams, requestIssueFacts, requestCycleTimeFacts, requestReleaseIssueSubset, requestReleaseDeadlineFacts, requestLatestMajorRelease, translateIssue, getGameCapabilityManifest, getGameCapabilityVersion, dispatchRequest, getSupportedOperations } from "project-reader";
import { setConfiguredSourceResolverForTesting } from "../src/sources/configured-source.js";

const game = "stumble-guys";
const m1 = { id: "100", name: "0.100", released: true, archived: false, releaseDate: "2026-10-01" };
const m1patch = { ...m1, id: "100p", name: "0.100.5" };
const m2 = { ...m1, id: "200", name: "1.00" };
const m2next = { ...m1, id: "201", name: "2.5" };
const outside = { ...m1, id: "legacy", name: "legacy-release" };
const raw = (key, versions, extra = {}) => ({ key, fields: { project: { key: "SPACE" }, issuetype: { name: "Bug" }, status: { name: "Closed", statusCategory: { name: "Done" } }, priority: { name: "P1" }, components: [], labels: [], versions, created: "2026-09-10T10:00:00Z", resolutiondate: "2026-09-12T10:00:00Z", ...extra } });
const fixtures = [raw("M1-BASE", [m1]), raw("M1-PATCH", [m1patch], { priority: { name: "P0" } }), raw("M1-DUP", [m1, m1]), raw("M2-BASE", [m2]), raw("M2-NEXT", [m2next], { priority: { name: "P2" } }), raw("OUTSIDE", [outside]), raw("EMPTY", []), raw("DEVELOP", [{ name: "develop" }]), raw("MISSING", undefined), raw("AMBIGUOUS", [m1, m2]), raw("MIXED", [m1, outside]), raw("NO-NAME", [{ id: "unknown" }])];
const source = (issues = fixtures) => ({ fetchIssues: async () => issues, fetchVersions: async () => [m1, m1patch, m2, m2next, outside], fetchLockdownDates: async () => [], fetchHistoricalVersionStates: async () => [], fetchIssueChangelog: async ({ issueKey }) => [{ created: "2026-09-20T12:00:00Z", items: [{ field: "status", fromString: "Open", toString: issueKey.includes("OPEN") ? "Verify" : "Closed" }] }] });
const window = { game, context: "ALL", from: "2026-09-01", to: "2026-09-30", granularity: "period", includeIssueKeys: true };
const issueRequest = { ...window, metrics: ["created", "resolved"] };
const cohort = (ids, releaseId = m1.id, name = "PRE_RELEASE_DEFECTS") => ({ game, releaseId, cohort: name, asOf: "2026-12-01", ...(ids === undefined ? {} : { workstreamIds: ids }) });
const deadline = (ids, extra = {}) => ({ game, releaseId: m1.id, deadline: "RELEASE_DATE", ...(ids === undefined ? {} : { workstreamIds: ids }), ...extra });
const scope = (r) => r.evidence.workstreamFilter;

// These tests exercise only public Reader operations/metadata; consumers need no classifier.
test("Reader discovers versioned SG taxonomy and keeps other games explicitly unavailable", async () => {
  const r = await requestWorkstreams({ game });
  assert.equal(r.availability, "AVAILABLE"); assert.deepEqual(r.workstreams.map((w) => w.id), ["M1", "M2"]);
  assert.equal(r.evidence.id, "stumble-guys.workstreams.v2"); assert.equal(r.evidence.association.name, "Affects Version");
  assert.equal(getGameCapabilityVersion(game), "stumble-guys-space.v35");
  assert.equal(getGameCapabilityManifest({ game }).capabilities.workstreams.status, "AVAILABLE");
  assert.equal(requestWorkstreams({ game: "wheel-of-fortune" }).availability, "UNAVAILABLE");
  assert.throws(() => requestWorkstreams({ game, sourceField: "fixVersions" }), TypeError);
});
test("Reader classifier uses only Affects Version, supports patch lines and never treats 0.xxx as M2", () => {
  const examples = [["0.100", "M1"], ["0.100.5", "M1"], ["1.0", "M2"], ["1.00", "M2"], ["1.105.2", "M2"], ["2.0", "M2"], ["0.101", "M1"], ["0.999", "M1"], ["0.99", "M1"], ["0.104", "M1"], ["0.105.5", "M1"], ["develop", null]];
  for (const [name, id] of examples) {
    const issue = translateIssue({ game, issue: raw("example", [{ name }], { fixVersions: [m2], labels: ["M2"], components: [{ name: "M2" }] }) });
    assert.equal(issue.workstream.id, id); assert.equal(issue.workstream.state, id ? "ASSIGNED" : "UNASSIGNED");
  }
  for (const versions of [[null], undefined, [{ id: "id-only" }], [m1, m2], [m1, outside], [{ id: "same", name: "0.100" }, { id: "same", name: "1.0" }]]) assert.equal(translateIssue({ game, issue: raw("ambiguous", versions) }).workstream.state, "UNKNOWN");
  assert.equal(translateIssue({ game, issue: raw("empty", [], { fixVersions: [m1] }) }).workstream.state, "UNASSIGNED");
});
test("DB Health filters created/resolved counts mutually exclusively and includes explicit uncertainty", async () => {
  const results = [];
  for (const ids of [["M1"], ["M2"], ["M1", "M2"], undefined]) results.push(await requestIssueFacts({ ...issueRequest, ...(ids ? { workstreamIds: ids } : {}) }, source()));
  const [one, two, both, all] = results;
  assert.equal(one.points[0].created.issueCount, 3); assert.equal(two.points[0].created.issueCount, 2);
  for (const field of ["created", "resolved"]) {
    assert.equal(both.points[0][field].issueCount, one.points[0][field].issueCount + two.points[0][field].issueCount);
    assert.ok(one.points[0][field].includedIssueKeys.every((key) => !two.points[0][field].includedIssueKeys.includes(key)));
    assert.equal(all.points[0][field].issueCount, fixtures.length);
  }
  assert.equal(one.availability, "PARTIALLY_AVAILABLE"); assert.equal(all.availability, "AVAILABLE");
  assert.deepEqual(scope(all).classificationCounts, { M1: 3, M2: 2, UNASSIGNED: 3, UNKNOWN: 4 });
  assert.equal(scope(one).candidateIssueCount, fixtures.length); assert.equal(scope(one).includedIssueCount, 3);
  assert.equal(scope(one).excludedCountsByReason.WORKSTREAM_NOT_SELECTED, 2);
  assert.equal(scope(one).excludedCountsByReason.AMBIGUOUS_VERSION_ASSOCIATION, 2);
  assert.equal(scope(one).taxonomy.association.sourceField, "versions"); assert.equal(scope(all).applied, false);
});
test("multi-day issue facts do not multiply evidence counts by the number of daily snapshots", async () => {
  const r = await requestIssueFacts({ ...issueRequest, from: "2026-09-10", to: "2026-09-12", granularity: "day", workstreamIds: ["M1"] }, source(fixtures.slice(0, 8)));
  assert.equal(r.availability, "AVAILABLE"); assert.equal(scope(r).candidateIssueCount, 8); assert.equal(scope(r).includedIssueCount, 3);
  assert.equal(r.points.reduce((n, p) => n + p.created.issueCount, 0), 3); assert.equal(r.points.reduce((n, p) => n + p.resolved.issueCount, 0), 3);
});
test("Time to Fix filters before both overall and Reader-critical aggregation", async () => {
  const one = await requestCycleTimeFacts({ ...window, workstreamIds: ["M1"] }, source());
  const two = await requestCycleTimeFacts({ ...window, workstreamIds: ["M2"] }, source());
  const both = await requestCycleTimeFacts({ ...window, workstreamIds: ["M2", "M1"] }, source());
  const all = await requestCycleTimeFacts(window, source());
  assert.equal(one.points[0].overall.measuredIssueCount, 3); assert.equal(two.points[0].overall.measuredIssueCount, 2);
  assert.equal(one.points[0].critical.measuredIssueCount, 3); assert.equal(two.points[0].critical.measuredIssueCount, 1);
  assert.equal(both.points[0].critical.totalHours, one.points[0].critical.totalHours + two.points[0].critical.totalHours);
  assert.equal(both.points[0].overall.measuredIssueCount, 5); assert.equal(all.points[0].overall.measuredIssueCount, fixtures.length);
  assert.equal(one.availability, "PARTIALLY_AVAILABLE"); assert.equal(one.points[0].critical.availability, "PARTIALLY_AVAILABLE");
  assert.deepEqual(scope(one).classificationCounts, scope(all).classificationCounts);
});
test("unknown-only workstream evidence never becomes an available zero in any factual API", async () => {
  const unknown = raw("UNKNOWN", [m1, m2]); const s = source([unknown]);
  const facts = await requestIssueFacts({ ...issueRequest, workstreamIds: ["M1"] }, s);
  assert.equal(facts.availability, "UNAVAILABLE"); assert.equal(facts.points[0].created, undefined);
  const cycle = await requestCycleTimeFacts({ ...window, workstreamIds: ["M1"] }, s);
  assert.equal(cycle.availability, "UNAVAILABLE"); assert.equal(cycle.points[0].overall, null); assert.equal(cycle.points[0].critical.measuredIssueCount, null);
  const subset = await requestReleaseIssueSubset(cohort(["M1"]), s);
  assert.equal(subset.availability, "UNAVAILABLE"); assert.equal(scope(subset).unknownIssueCount, 1);
  const launch = await requestReleaseDeadlineFacts(deadline(["M1"]), s);
  assert.equal(launch.availability, "UNAVAILABLE"); assert.equal(launch.totalIssueCount, null); assert.equal(scope(launch).unknownIssueCount, 1);
});
test("normal eligibility is applied before workstream accounting; known unassigned exclusions can yield genuine zero", async () => {
  const s = source([raw("UNASSIGNED", [outside]), raw("INELIGIBLE", undefined, { issuetype: { name: "Task" } })]);
  const r = await requestIssueFacts({ ...issueRequest, workstreamIds: ["M1"] }, s);
  assert.equal(r.availability, "AVAILABLE"); assert.equal(r.points[0].created.issueCount, 0);
  assert.equal(scope(r).candidateIssueCount, 1); assert.equal(scope(r).classificationCounts.UNKNOWN, 0);
  const c = await requestCycleTimeFacts({ ...window, workstreamIds: ["M1"] }, s);
  assert.equal(c.availability, "AVAILABLE"); assert.equal(scope(c).candidateIssueCount, 1);
});
test("pre/post release filtering shares classification and release membership remains exact", async () => {
  for (const [release, id] of [[m1, "M1"], [m2, "M2"]]) {
    const rows = [raw("PRE", [release]), raw("POST", [release], { created: "2026-10-02T10:00:00Z" }), raw("WRONG-RELEASE", [id === "M1" ? m2 : m1]), raw("AMBIGUOUS", [m1, m2]), raw("INELIGIBLE", [release], { labels: ["backtracking"] })];
    const s = source(rows);
    const pre = await requestReleaseIssueSubset(cohort([id], release.id), s);
    const post = await requestReleaseIssueSubset(cohort([id], release.id, "POST_RELEASE_DEFECTS"), s);
    assert.deepEqual(pre.includedIssueKeys, ["PRE"]); assert.deepEqual(post.includedIssueKeys, ["POST"]);
    assert.equal(pre.availability, "PARTIALLY_AVAILABLE"); assert.equal(post.availability, "AVAILABLE");
    assert.equal(scope(pre).candidateIssueCount, 2); assert.equal(scope(post).candidateIssueCount, 1);
    assert.equal(scope(pre).taxonomyVersion, scope(post).taxonomyVersion);
    const nofilter = await requestReleaseIssueSubset(cohort(undefined, release.id), s);
    assert.deepEqual(nofilter.includedIssueKeys, ["PRE", "AMBIGUOUS"]); assert.equal(nofilter.availability, "AVAILABLE");
  }
});
test("launch facts filter the pre-release cohort before status aggregation and preserve history failures", async () => {
  const rows = [raw("CLOSED", [m1]), raw("OPEN", [m1, m1patch]), raw("AMBIGUOUS", [m1, m2]), raw("POST", [m1], { created: "2026-10-02T10:00:00Z" })];
  const s = source(rows); const historyKeys = [];
  const fetch = s.fetchIssueChangelog; s.fetchIssueChangelog = async (r) => { historyKeys.push(r.issueKey); return fetch(r); };
  const result = await requestReleaseDeadlineFacts(deadline(["M1"], { includeIssueKeys: true }), s);
  const unfiltered = await requestReleaseDeadlineFacts(deadline(undefined, { includeIssueKeys: true }), source(rows));
  assert.equal(unfiltered.availability, "AVAILABLE"); assert.equal(unfiltered.totalIssueCount, 3); assert.equal(scope(unfiltered).applied, false);
  assert.equal(result.availability, "PARTIALLY_AVAILABLE"); assert.equal(result.totalIssueCount, 2); assert.equal(result.resolvedByDeadlineCount, 1); assert.equal(result.unresolvedAtDeadlineCount, 1);
  assert.deepEqual(historyKeys, ["CLOSED", "OPEN"]);
  const subset = await requestReleaseIssueSubset(cohort(["M1"]), s);
  assert.deepEqual(scope(result), scope(subset));
  s.fetchIssueChangelog = async () => [];
  const missing = await requestReleaseDeadlineFacts(deadline(["M1"], { cacheTtlMs: 0 }), s);
  assert.equal(missing.availability, "UNAVAILABLE"); assert.equal(missing.unavailableIssueCount, 2);
});
test("Reader deadline cache isolates workstream selections, omitted scope, and canonical ID sets", async () => {
  const s = source([raw("M1", [m1])]); let calls = 0;
  s.fetchIssueChangelog = async () => { calls++; return [{ created: "2026-09-20T10:00:00Z", items: [{ field: "status", fromString: "Open", toString: "Closed" }] }]; };
  const a = await requestReleaseDeadlineFacts(deadline(["M1"]), s);
  const b = await requestReleaseDeadlineFacts(deadline(["M2"]), s);
  const all = await requestReleaseDeadlineFacts(deadline(undefined), s);
  assert.equal(a.totalIssueCount, 1); assert.equal(b.totalIssueCount, 0); assert.equal(all.totalIssueCount, 1); assert.equal(calls, 2);
  const cached = await requestReleaseDeadlineFacts(deadline(["M1", "M1"]), s);
  assert.equal(cached.evidence.cache.state, "HIT"); assert.deepEqual(scope(cached).selectedIds, ["M1"]); assert.equal(calls, 2);
});
test("invalid IDs and unsupported-game filters are rejected for every target API before source reads", async () => {
  const operations = [[requestIssueFacts, issueRequest], [requestCycleTimeFacts, window], [requestReleaseIssueSubset, cohort(undefined)], [requestReleaseDeadlineFacts, deadline(undefined)]];
  const s = source(); s.fetchIssues = async () => assert.fail("Invalid scopes must not retrieve issues");
  for (const [fn, args] of operations) for (const ids of [[], null, "M1", ["UNKNOWN"], ["other-game:M1"], ["M1", "bad"], [1]]) await assert.rejects(() => fn({ ...args, workstreamIds: ids }, s), TypeError);
  for (const [fn, args] of operations) await assert.rejects(() => fn({ ...args, game: "wheel-of-fortune", workstreamIds: ["M1"] }, s), /Workstream filtering is unavailable/);
});
test("source failures and invalid factual requests retain filter provenance with unavailable counts", async () => {
  const s = source(); s.fetchIssues = async () => { throw Error("fixture source failure"); };
  for (const [fn, args] of [[requestIssueFacts, issueRequest], [requestCycleTimeFacts, window], [requestReleaseIssueSubset, cohort(undefined)], [requestReleaseDeadlineFacts, deadline(undefined)]]) {
    const result = await fn({ ...args, workstreamIds: ["M1"] }, s);
    assert.equal(result.availability, "UNAVAILABLE"); assert.deepEqual(scope(result).selectedIds, ["M1"]); assert.equal(scope(result).includedIssueCount, null);
    assert.equal(scope(result).taxonomy.id, "stumble-guys.workstreams.v2");
  }
});
test("discovery and all four operations are available through the public dispatcher", async () => {
  const operations = ["requestWorkstreams", "requestIssueFacts", "requestCycleTimeFacts", "requestReleaseIssueSubset", "requestReleaseDeadlineFacts"];
  assert.ok(operations.every((op) => getSupportedOperations().includes(op)));
  setConfiguredSourceResolverForTesting(() => source([raw("M1", [m1])]));
  try {
    const found = await dispatchRequest({ operation: "requestWorkstreams", parameters: { game } }); assert.equal(found.availability, "AVAILABLE");
    for (const [operation, args] of [["requestIssueFacts", issueRequest], ["requestCycleTimeFacts", window], ["requestReleaseIssueSubset", cohort(undefined)], ["requestReleaseDeadlineFacts", deadline(undefined)]]) {
      const r = await dispatchRequest({ operation, parameters: { ...args, workstreamIds: ["M1"] } });
      assert.equal(r.availability, "AVAILABLE"); assert.deepEqual(scope(r).selectedIds, ["M1"]);
    }
  } finally { setConfiguredSourceResolverForTesting(); }
});
test("workstreams include all numeric 0.xxx versions without changing game-wide release selection", async () => {
  const selected = await requestLatestMajorRelease({ game }, source()); assert.equal(selected.version, "2.5");
  await assert.rejects(() => requestLatestMajorRelease({ game, workstreamIds: ["M1"] }, source()), TypeError);
  assert.equal(translateIssue({ game, issue: raw("104", [{ name: "0.104" }]) }).workstream.id, "M1");
});
test("local installed consumer can discover workstreams and import filtered factual APIs", async () => {
  const dir = await mkdtemp(join(tmpdir(), "reader-workstreams-consumer-"));
  try {
    await mkdir(join(dir, "node_modules")); await symlink(resolve("."), join(dir, "node_modules", "project-reader"));
    const output = execFileSync(process.execPath, ["--input-type=module", "-e", 'import {requestWorkstreams,requestIssueFacts,requestCycleTimeFacts,requestReleaseIssueSubset,requestReleaseDeadlineFacts} from "project-reader"; console.log(JSON.stringify({ids:requestWorkstreams({game:"stumble-guys"}).workstreams.map(x=>x.id),apis:[requestIssueFacts,requestCycleTimeFacts,requestReleaseIssueSubset,requestReleaseDeadlineFacts].every(x=>typeof x==="function")}));'], { cwd: dir, encoding: "utf8" });
    assert.deepEqual(JSON.parse(output), { ids: ["M1", "M2"], apis: true });
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("daily cycle facts redact wholly unknown days while retaining known days and partial period totals", async () => {
  const s = source([raw("KNOWN", [m1]), raw("UNKNOWN", [m1, m2], { resolutiondate: "2026-09-13T10:00:00Z" })]);
  const daily = await requestCycleTimeFacts({ ...window, from: "2026-09-12", to: "2026-09-13", granularity: "day", workstreamIds: ["M1"] }, s);
  assert.equal(daily.availability, "PARTIALLY_AVAILABLE");
  assert.equal(daily.points[0].availability, "AVAILABLE"); assert.equal(daily.points[0].critical.measuredIssueCount, 1);
  assert.equal(daily.points[1].availability, "UNAVAILABLE"); assert.equal(daily.points[1].overall, null); assert.equal(daily.points[1].critical.totalHours, null);
  const period = await requestCycleTimeFacts({ ...window, workstreamIds: ["M1"] }, s);
  assert.equal(period.availability, "PARTIALLY_AVAILABLE"); assert.equal(period.points[0].critical.measuredIssueCount, 1);
});
test("known release-cohort workstream partitions are additive, with clear exclusion reasons", async () => {
  const s = source([raw("M1", [m1])]);
  const one = await requestReleaseIssueSubset(cohort(["M1"]), s);
  const two = await requestReleaseIssueSubset(cohort(["M2"]), s);
  const both = await requestReleaseIssueSubset(cohort(["M1", "M2"]), s);
  assert.equal(one.issues.length + two.issues.length, both.issues.length);
  assert.equal(two.availability, "AVAILABLE"); assert.equal(two.excludedIssues[0].reason, "Workstream: WORKSTREAM_NOT_SELECTED");
});
test("workstream schema and public registry remain aligned", async () => {
  const envelope = JSON.parse(await readFile(new URL("../contracts/request.v1.schema.json", import.meta.url)));
  assert.deepEqual(envelope.properties.operation.enum, getSupportedOperations());
  const schema = JSON.parse(await readFile(new URL("../contracts/workstreams.v1.schema.json", import.meta.url)));
  assert.equal(schema.$defs.request.additionalProperties, false);
  assert.deepEqual(schema.$defs.filter.properties.workstreamIds.items.enum, requestWorkstreams({ game }).workstreams.map((w) => w.id));
  assert.ok(schema.$defs.filterEvidence.required.includes("excludedCountsByReason"));
});

test("broadened M1 rule flows through health, cycle time, cohorts and deadline facts", async () => {
  const current = { ...m1, id: "1055", name: "0.105.5" };
  const earlier = { ...m1, id: "104", name: "0.104" };
  const rows = [raw("NEW-M1", [current, earlier]), raw("M2", [m2]), raw("CROSS-STREAM", [current, m2])];
  const s = source(rows); s.fetchVersions = async () => [current, earlier, m2];
  const health = await requestIssueFacts({ ...issueRequest, workstreamIds: ["M1"] }, s);
  assert.equal(health.points[0].created.issueCount, 1); assert.deepEqual(health.points[0].created.includedIssueKeys, ["NEW-M1"]);
  const cycle = await requestCycleTimeFacts({ ...window, workstreamIds: ["M1"] }, s);
  assert.equal(cycle.points[0].critical.measuredIssueCount, 1);
  const pre = await requestReleaseIssueSubset(cohort(["M1"], current.id), s);
  assert.deepEqual(pre.includedIssueKeys, ["NEW-M1"]); assert.equal(pre.availability, "PARTIALLY_AVAILABLE");
  const launch = await requestReleaseDeadlineFacts({ ...deadline(["M1"]), releaseId: current.id, cacheTtlMs: 0 }, s);
  assert.equal(launch.totalIssueCount, 1); assert.equal(launch.resolvedByDeadlineCount, 1); assert.equal(launch.availability, "PARTIALLY_AVAILABLE");
  for (const r of [health, cycle, pre, launch]) {
    assert.equal(scope(r).taxonomyVersion, "stumble-guys.workstreams.v2");
    assert.equal(scope(r).classificationCounts.M1, 1);
    assert.equal(scope(r).classificationCounts.UNKNOWN, 1);
  }
  assert.equal(requestWorkstreams({ game }).workstreams[0].versionRule, "0.xxx; includes patches");
});
