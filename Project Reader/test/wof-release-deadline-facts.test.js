import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, symlink, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { createJiraSource, requestLatestMajorRelease, requestReleaseDeadlineFacts, dispatchRequest, getSupportedOperations, getGameCapabilityManifest, getGameCapabilityVersion } from "project-reader";
import { setConfiguredSourceResolverForTesting } from "../src/sources/configured-source.js";

const game = "wheel-of-fortune";
const major = { id: "47394", name: "4.15" }; const patch = { id: "48563", name: "4.15.2" };
const context = { builds: [{ branch: "4.15", iosLiveDate: "2026-11-12", androidLiveDate: "2026-11-12" }, { branch: "4.15.2", iosLiveDate: "2026-11-26", androidLiveDate: "2026-11-26" }], latestProduction: { name: "4.15.2", releaseDate: "2026-11-26" }, provenance: { confluencePageId: "669255125" } };
const issue = (key, extra = {}) => ({ key, fields: { project: { key: "WOF" }, issuetype: { name: "Bug" }, versions: [major], status: { name: "Closed", statusCategory: { name: "Done" } }, resolutiondate: "2026-11-10T12:00:00Z", priority: { name: "Major" }, created: "2026-11-01T10:00:00Z", ...extra } });
const event = (created, fromString, toString) => ({ created, items: [{ field: "status", fromString, toString }] });
const open = [event("2026-11-13T10:00:00Z", "Open", "Closed")];
const closed = [event("2026-11-10T10:00:00Z", "Open", "Closed")];
const request = (extra = {}) => ({ game, releaseId: major.id, deadline: "RELEASE_DATE", ...extra });
const source = (issues, histories = {}, external = context) => ({ fetchVersions: async () => [major, patch], fetchReleaseContext: async () => external, fetchIssues: async () => issues, fetchIssueChangelog: async ({ issueKey }) => histories[issueKey] ?? open });
const counts = (r) => ({ total: r.totalIssueCount, resolved: r.resolvedByDeadlineCount, unresolved: r.unresolvedAtDeadlineCount, unavailable: r.unavailableIssueCount });

test("WOF deadline facts use exact major metadata, history and pre-release membership", async () => {
  const issues = [issue("resolved", { status: { name: "Open" }, resolutiondate: null }), issue("late"), issue("reopened"), issue("still-closed", { status: { name: "Open" } }), issue("verify"), issue("patch", { versions: [patch] }), issue("after", { created: "2026-11-12T10:00:00Z" }), issue("task", { issuetype: { name: "Task" } })];
  const histories = { resolved: closed, late: open, reopened: [...closed, event("2026-11-11T10:00:00Z", "Closed", "Verify")], "still-closed": [...closed, event("2026-11-13T10:00:00Z", "Closed", "Verify")], verify: [event("2026-11-11T10:00:00Z", "Engineering Review", "Verify")] };
  const s = source(issues, histories); const calls = [];
  s.fetchIssues = async ({ jql }) => { assert.match(jql, /affectedVersion = "47394"/); return issues; };
  s.fetchIssueChangelog = async (input) => { calls.push(input); return histories[input.issueKey]; };
  const result = await requestReleaseDeadlineFacts(request({ includeIssueKeys: true }), s);
  assert.equal(result.availability, "AVAILABLE"); assert.deepEqual(counts(result), { total: 5, resolved: 2, unresolved: 3, unavailable: 0 });
  assert.deepEqual(result.resolvedByDeadlineIssueKeys, ["resolved", "still-closed"]);
  assert.deepEqual(result.unresolvedAtDeadlineIssueKeys, ["late", "reopened", "verify"]);
  assert.equal(result.release.id, major.id); assert.equal(result.release.releaseDate, "2026-11-12");
  assert.equal(result.deadline.startInclusive, "2026-11-11T23:00:00.000Z");
  assert.deepEqual(result.evidence.completedStatuses, ["Closed"]);
  assert.equal(result.evidence.releaseSubset.evidence.release.contentId, "669255125");
  assert.ok(calls.every((input) => input.game === game)); assert.equal(calls.length, 5);
  assert.equal(result.evidence.issueDecisions.find((entry) => entry.key === "verify").evidence.status, "Verify");
  assert.equal(Object.hasOwn(result, "rate"), false);
});
test("WOF missing or malformed histories remain unavailable rather than current-status guesses", async () => {
  const rows = [issue("known"), issue("none"), issue("invalid-time"), issue("missing-state"), issue("bad-envelope")];
  const s = source(rows, { known: open, none: [], "invalid-time": [event("invalid", "Open", "Closed")], "missing-state": [event("2026-11-13T00:00:00Z", null, "Closed")], "bad-envelope": { histories: closed } });
  const result = await requestReleaseDeadlineFacts(request({ includeIssueKeys: true }), s);
  assert.equal(result.availability, "PARTIALLY_AVAILABLE"); assert.deepEqual(counts(result), { total: 5, resolved: 0, unresolved: 1, unavailable: 4 });
  assert.equal(result.unavailableIssueKeys.length, 4); assert.equal(result.unavailableReasons.length, 4);
  const missing = await requestReleaseDeadlineFacts(request(), source([issue("none")], { none: [] }));
  assert.equal(missing.availability, "UNAVAILABLE"); assert.deepEqual(counts(missing), { total: 1, resolved: 0, unresolved: 0, unavailable: 1 });
  assert.equal(Object.hasOwn(missing, "unavailableIssueKeys"), false); assert.equal(Object.hasOwn(missing.evidence, "issueDecisions"), false);
});
test("WOF deadline uses the matching local date for creation and history, including boundary transitions", async () => {
  const rows = [issue("before", { created: "2026-11-11T22:59:59Z" }), issue("at", { created: "2026-11-11T23:00:00Z" }), issue("after", { created: "2026-11-11T23:30:00Z" }), issue("bad-date", { created: "garbage" })];
  const s = source(rows, { before: [event("2026-11-11T23:00:00Z", "Open", "Closed")], at: open, after: open });
  const madrid = await requestReleaseDeadlineFacts(request(), s);
  assert.deepEqual(counts(madrid), { total: 1, resolved: 1, unresolved: 0, unavailable: 0 });
  const utc = await requestReleaseDeadlineFacts(request({ timezone: "UTC" }), s);
  assert.deepEqual(counts(utc), { total: 3, resolved: 1, unresolved: 2, unavailable: 0 });
  assert.equal(utc.deadline.startInclusive, "2026-11-12T00:00:00.000Z");
});
test("WOF deadline follows later conflicting platform completion and supports patch IDs separately", async () => {
  const external = { ...context, builds: [{ branch: "4.15", iosLiveDate: "2026-11-12", androidLiveDate: "2026-11-14" }, ...context.builds.slice(1)] };
  const s = source([issue("major", { created: "2026-11-13T10:00:00Z" }), issue("patch", { versions: [patch], created: "2026-11-25T10:00:00Z" })], { major: [event("2026-11-13T12:00:00Z", "Open", "Closed")], patch: [event("2026-11-27T12:00:00Z", "Open", "Closed")] }, external);
  const selected = await requestLatestMajorRelease({ game }, s);
  const result = await requestReleaseDeadlineFacts(request(), s);
  assert.equal(result.deadline.date, selected.liveDate); assert.equal(result.deadline.date, "2026-11-14");
  assert.deepEqual(result.release.platformDates, selected.platformDates); assert.deepEqual(counts(result), { total: 1, resolved: 1, unresolved: 0, unavailable: 0 });
  const patched = await requestReleaseDeadlineFacts(request({ releaseId: patch.id }), s);
  assert.equal(patched.release.id, patch.id); assert.equal(patched.deadline.date, "2026-11-26"); assert.equal(patched.unresolvedAtDeadlineCount, 1);
});
test("WOF deadline handles source failures, missing dates and lockdown evidence explicitly", async () => {
  for (const method of ["fetchVersions", "fetchReleaseContext", "fetchIssues"]) {
    const s = source([issue("known")]); s[method] = async () => { throw Error("fixture failure"); };
    assert.equal((await requestReleaseDeadlineFacts(request(), s)).availability, "UNAVAILABLE");
  }
  const nodate = source([], {}, { ...context, builds: [] });
  assert.equal((await requestReleaseDeadlineFacts(request(), nodate)).availability, "UNAVAILABLE");
  const lockdown = await requestReleaseDeadlineFacts(request({ deadline: "LOCKDOWN_DATE" }), source([]));
  assert.equal(lockdown.availability, "UNAVAILABLE"); assert.match(lockdown.unavailableReasons.join(" "), /lockdown/);
  const empty = await requestReleaseDeadlineFacts(request(), source([]));
  assert.equal(empty.availability, "AVAILABLE"); assert.deepEqual(counts(empty), { total: 0, resolved: 0, unresolved: 0, unavailable: 0 });
});
test("WOF deadline validates request options and requires authorized history transport", async () => {
  for (const extra of [{ releaseId: "" }, { deadline: "UNKNOWN" }, { includeIssueKeys: "yes" }, { timezone: "bad/zone" }, { pageSize: 0 }, { changelogPageSize: 0 }, { changelogConcurrency: 0 }, { releaseDate: "2026-11-01" }]) {
    const result = await requestReleaseDeadlineFacts(request(extra), source([])); assert.equal(result.availability, "UNAVAILABLE"); assert.ok(result.unavailableReasons.length);
  }
  const s = source([]); s.hasIssueChangelogTransport = false;
  assert.equal((await requestReleaseDeadlineFacts(request(), s)).availability, "UNAVAILABLE");
});
test("WOF deadline bounds concurrent history requests and categorizes permission failures", async () => {
  let active = 0; let peak = 0;
  const s = source(Array.from({ length: 5 }, (_, i) => issue(`i${i}`)));
  s.fetchIssueChangelog = async ({ issueKey }) => {
    active++; peak = Math.max(peak, active); await new Promise((resolve) => setTimeout(resolve, 2)); active--;
    if (issueKey === "i0") { const error = Error("secret credentials must not be echoed"); error.status = 403; throw error; }
    return open;
  };
  const result = await requestReleaseDeadlineFacts(request({ changelogConcurrency: 2 }), s);
  assert.ok(peak <= 2); assert.equal(result.availability, "PARTIALLY_AVAILABLE"); assert.equal(result.unavailableIssueCount, 1);
  assert.match(result.unavailableReasons[0], /PERMISSION/); assert.doesNotMatch(result.unavailableReasons[0], /secret/);
});
test("WOF deadline consumes complete paginated history through Jira source", async () => {
  const tokens = [];
  const s = createJiraSource({ searchPage: async () => ({ issues: [issue("paginated")], isLast: true }), fetchVersions: async () => [major, patch], fetchReleaseContext: async () => context,
    fetchIssueChangelog: async ({ nextPageToken }) => { tokens.push(nextPageToken ?? "first"); return nextPageToken ? { histories: [event("2026-11-11T00:00:00Z", "Closed", "Verify")], isLast: true } : { histories: closed, nextPageToken: "second", isLast: false }; },
  });
  const result = await requestReleaseDeadlineFacts(request(), s);
  assert.equal(result.unresolvedAtDeadlineCount, 1); assert.deepEqual(tokens, ["first", "second"]);
});
test("WOF deadline public export, registry, manifest and configured dispatcher calls work", async () => {
  assert.equal(getGameCapabilityVersion(game), "wheel-of-fortune.v5");
  const capability = getGameCapabilityManifest({ game }).capabilities["release-deadline-facts"];
  assert.equal(capability.status, "PARTIAL");
  assert.deepEqual(capability.supportedDeadlines, ["RELEASE_DATE"]);
  assert.equal(capability.deadlineAvailability.RELEASE_DATE, "AVAILABLE");
  assert.equal(capability.deadlineAvailability.LOCKDOWN_DATE, "UNSUPPORTED");
  assert.ok(getSupportedOperations().includes("requestReleaseDeadlineFacts"));
  const schema = JSON.parse(await readFile(new URL("../contracts/request.v1.schema.json", import.meta.url)));
  assert.deepEqual(schema.properties.operation.enum, getSupportedOperations());
  const parameters = JSON.parse(await readFile(new URL("../contracts/wof-release-deadline-facts-request.v1.schema.json", import.meta.url)));
  assert.deepEqual(parameters.required, ["game", "releaseId", "deadline"]);
  assert.equal(parameters.additionalProperties, false);
  assert.equal(parameters.properties.game.const, game);
  setConfiguredSourceResolverForTesting(() => source([issue("known")]));
  try { const direct = await requestReleaseDeadlineFacts(request()); const dispatched = await dispatchRequest({ operation: "requestReleaseDeadlineFacts", parameters: request() }); assert.deepEqual(dispatched, direct); assert.equal(direct.availability, "AVAILABLE"); }
  finally { setConfiguredSourceResolverForTesting(); }
});
test("local installed consumer can call the WOF deadline operation", async () => {
  const dir = await mkdtemp(join(tmpdir(), "wof-deadline-consumer-"));
  try {
    await mkdir(join(dir, "node_modules")); await symlink(resolve("."), join(dir, "node_modules", "project-reader"));
    const output = execFileSync(process.execPath, ["--input-type=module", "-e", 'import {requestReleaseDeadlineFacts} from "project-reader"; const s={fetchVersions:async()=>[{id:"47394",name:"4.15"}],fetchReleaseContext:async()=>({builds:[{branch:"4.15",iosLiveDate:"2026-11-12"}],provenance:{confluencePageId:"669255125"}}),fetchIssues:async()=>[],fetchIssueChangelog:async()=>[]}; const r=await requestReleaseDeadlineFacts({game:"wheel-of-fortune",releaseId:"47394",deadline:"RELEASE_DATE"},s);console.log(JSON.stringify({availability:r.availability,date:r.deadline.date,total:r.totalIssueCount}));'], { cwd: dir, encoding: "utf8" });
    assert.deepEqual(JSON.parse(output), { availability: "AVAILABLE", date: "2026-11-12", total: 0 });
  } finally { await rm(dir, { recursive: true, force: true }); }
});
