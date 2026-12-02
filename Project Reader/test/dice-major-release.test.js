import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, symlink, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { requestLatestMajorRelease, requestLatestRelease, requestReleases, requestReleaseIssueSubset, requestReleaseDeadlineFacts, getGameCapabilityVersion, getGameCapabilityManifest, dispatchRequest, getSupportedOperations } from "project-reader";
import { setConfiguredSourceResolverForTesting } from "../src/sources/configured-source.js";

const game = "dice-with-buddies";
const project = "1209554880845130";
const version = (name, extra = {}) => ({ id: `jira-${name.trim()}`, name, archived: false, released: false, releaseDate: "2026-01-01", ...extra });
const release = (name, releaseDate = "2026-10-26", extra = {}) => ({ name, releaseDate, lockdownDate: "2026-09-25", asanaTaskId: `asana-${name}`, ...extra });
const versions = ["9.12.0", "9.11.0", "9.12.10", "9.12.15", "9.10.6"].map((name) => version(name));
const releases = [release("9.12.15", "2026-11-02"), release("9.12.10", "2026-11-01"), release("9.12.0"), release("9.11.0", "2026-10-14"), release("9.10.6", "2026-09-30")];
const source = (catalog = versions, rows = releases, issues = []) => ({ fetchVersions: async () => catalog, fetchReleaseContext: async () => ({ releases: rows, provenance: { asanaProjectId: project } }), fetchIssues: async () => issues, fetchIssueChangelog: async () => [{ created: "2026-09-24T10:00:00Z", items: [{ field: "status", fromString: "Open", toString: "Resolved" }] }] });

test("Dice public latest-major operation selects 9.12.0 over nonzero minor versions", async () => {
  const s = source(); const result = await requestLatestMajorRelease({ game }, s);
  assert.equal(result.availability, "AVAILABLE"); assert.equal(result.version, "9.12.0"); assert.equal(result.releaseId, "jira-9.12.0"); assert.equal(result.liveDate, "2026-10-26");
  assert.equal(result.evidence.source, "ASANA"); assert.equal(result.evidence.asanaProjectId, project); assert.deepEqual(result.evidence.asanaTaskIds, ["asana-9.12.0"]);
  assert.deepEqual(result.evidence.jiraVersion, { id: "jira-9.12.0", name: "9.12.0" });
  assert.deepEqual(result.platformDates, { ios: null, android: null });
  const latest = await requestLatestRelease({ game }, s);
  assert.equal(latest.release.name, "9.12.15"); assert.equal(latest.release.releaseType, "PATCH"); assert.equal(latest.release.isMajorRelease, false);
});
test("Dice classification matches supplied examples through the public release catalog", async () => {
  const catalog = await requestReleases({ game, context: "DEV" }, source());
  const live = await requestReleases({ game, context: "LIVE" }, source());
  const found = [...catalog.releases, ...live.releases];
  for (const name of ["9.12.0", "9.11.0"]) { const row = found.find((r) => r.name === name); assert.equal(row.isMajorRelease, true); assert.equal(row.releaseType, "MAJOR"); }
  for (const name of ["9.12.10", "9.12.15", "9.10.6"]) { const row = found.find((r) => r.name === name); assert.equal(row.isMajorRelease, false); assert.equal(row.releaseType, "PATCH"); }
});
test("Dice version ordering is numeric, not Asana list/date/Jira release-flag ordering", async () => {
  for (const [names, expected] of [[["9.9.0", "9.10.0"], "9.10.0"], [["9.99.0", "10.0.0"], "10.0.0"], [["9.12.0", "9.11.0"], "9.12.0"]]) {
    const s = source(names.map((name) => version(name)), names.map((name, i) => release(name, i === 0 ? "2026-09-01" : "2026-10-01", { asanaOrder: i })));
    assert.equal((await requestLatestMajorRelease({ game }, s)).version, expected);
  }
});
test("Dice trims names, deduplicates repeated Asana/Jira rows, and keeps exact IDs", async () => {
  const s = source([version(" 9.12.0 "), version(" 9.12.0 "), version("9.12.10")], [release(" 9.12.0 "), release("9.12.0"), release("9.12.10", "2026-11-01")]);
  const result = await requestLatestMajorRelease({ game }, s);
  assert.equal(result.version, "9.12.0"); assert.equal(result.releaseId, "jira-9.12.0"); assert.deepEqual(result.evidence.rolloutDates, ["2026-10-26"]);
});
test("Dice future, archived, missing-date and invalid-date majors do not qualify", async () => {
  const catalog = [version("9.10.0"), version("9.11.0", { archived: true }), version("9.12.0"), version("9.13.0"), version("9.14.0")];
  const rows = [release("9.10.0"), release("9.11.0"), release("9.12.0", null), release("9.13.0", "2999-01-01"), release("9.14.0", "2026-02-30")];
  const result = await requestLatestMajorRelease({ game }, source(catalog, rows));
  assert.equal(result.version, "9.10.0");
  for (const name of ["9.12.10", "9.10.6", "9.12", "develop", "9.12.0.1", "Release 9.12.0"]) {
    const r = await requestLatestMajorRelease({ game }, source([version(name)], [release(name)])); assert.equal(r.availability, "UNAVAILABLE");
  }
});
test("Dice requires Asana rollout evidence, never a Jira date or the selected minor date", async () => {
  const s = source([version("9.12.0", { released: true, releaseDate: "2026-10-26" }), version("9.12.10")], [release("9.12.0", null), release("9.12.10", "2026-11-01")]);
  assert.equal((await requestLatestMajorRelease({ game }, s)).availability, "UNAVAILABLE");
});
test("Dice missing/ambiguous major ID or rollout evidence never substitutes an older major or patch ID", async () => {
  const cases = [
    source(versions.filter((v) => v.name !== "9.12.0")),
    source([...versions, version("9.12.0", { id: "duplicate-id" })]),
    source([...versions, version("9.12.10", { id: "jira-9.12.0" })]),
    source(versions, [...releases, release("9.12.0", "2026-10-27")]),
    source([version("9.12.0", { id: null }), ...versions.filter((v) => v.name !== "9.12.0")]),
  ];
  for (const s of cases) { const result = await requestLatestMajorRelease({ game }, s); assert.equal(result.availability, "UNAVAILABLE"); assert.equal(result.version, null); assert.equal(result.releaseId, null); }
});
test("Dice missing release sources and wrong project provenance fail explicitly", async () => {
  for (const s of [
    { fetchVersions: async () => { throw Error("down"); }, fetchReleaseContext: async () => ({}) },
    { fetchVersions: async () => versions, fetchReleaseContext: async () => { throw Error("Asana down"); } },
    { fetchVersions: async () => versions, fetchReleaseContext: async () => ({ releases: null }) },
    { fetchVersions: async () => versions, fetchReleaseContext: async () => ({ releases, provenance: { asanaProjectId: "other-project" } }) },
  ]) { const result = await requestLatestMajorRelease({ game }, s); assert.equal(result.availability, "UNAVAILABLE"); assert.ok(result.unavailableReasons.length); }
});
test("Dice selected major ID/date feeds both pre/post cohorts and release/lockdown facts", async () => {
  const major = versions[0]; const minor = versions.find((v) => v.name === "9.12.10");
  const issue = (key, created, selected = major) => ({ key, fields: { project: { key: "DICEPROJ" }, issuetype: { name: "Bug" }, status: { name: "Open" }, priority: { name: "Critical" }, components: [], labels: [], versions: [selected], created, updated: created } });
  const s = source(versions, releases, [issue("DICE-PRE", "2026-09-20T10:00:00Z"), issue("DICE-POST", "2026-10-27T10:00:00Z"), issue("DICE-MINOR", "2026-09-20T10:00:00Z", minor)]);
  const selected = await requestLatestMajorRelease({ game }, s);
  for (const [cohort, expected] of [["PRE_RELEASE_DEFECTS", ["DICE-PRE"]], ["POST_RELEASE_DEFECTS", ["DICE-POST"]]]) {
    const r = await requestReleaseIssueSubset({ game, releaseId: selected.releaseId, cohort, asOf: "2026-12-01" }, s);
    assert.equal(r.availability, "AVAILABLE"); assert.equal(r.release.liveDate, selected.liveDate); assert.equal(r.release.releaseDate, selected.liveDate); assert.equal(r.release.isMajorRelease, true); assert.deepEqual(r.includedIssueKeys, expected);
    assert.deepEqual(r.release.evidence.asanaTaskIds, selected.evidence.asanaTaskIds);
  }
  const launch = await requestReleaseDeadlineFacts({ game, releaseId: selected.releaseId, deadline: "RELEASE_DATE" }, s);
  assert.equal(launch.availability, "AVAILABLE"); assert.equal(launch.deadline.date, selected.liveDate); assert.equal(launch.totalIssueCount, 1); assert.equal(launch.resolvedByDeadlineCount, 1);
  assert.equal(launch.release.isMajorRelease, true); assert.equal(launch.evidence.capabilityVersion, "dice-with-buddies.v6");
  const lockdown = await requestReleaseDeadlineFacts({ game, releaseId: selected.releaseId, deadline: "LOCKDOWN_DATE" }, s);
  assert.equal(lockdown.availability, "AVAILABLE"); assert.equal(lockdown.deadline.date, "2026-09-25");
});
test("Dice duplicate source rows use the same unambiguous date resolver in cohorts", async () => {
  const s = source(versions, [...releases, release("9.12.0", "2026-10-27")]);
  const r = await requestReleaseIssueSubset({ game, releaseId: "jira-9.12.0", cohort: "PRE_RELEASE_DEFECTS" }, s);
  assert.equal(r.availability, "UNAVAILABLE");
});
test("Dice capability, strict parameters, configured public call and dispatcher are accessible", async () => {
  assert.equal(getGameCapabilityVersion(game), "dice-with-buddies.v6");
  assert.equal(getGameCapabilityManifest({ game }).capabilities["latest-major-release"].status, "AVAILABLE");
  assert.ok(getSupportedOperations().includes("requestLatestMajorRelease"));
  setConfiguredSourceResolverForTesting(() => source());
  try {
    const direct = await requestLatestMajorRelease({ game });
    assert.deepEqual(await dispatchRequest({ operation: "requestLatestMajorRelease", parameters: { game } }), direct);
    for (const extra of [{ asOf: "2026-12-01" }, { majorOnly: true }, { context: "LIVE" }, { workstreamIds: ["M1"] }]) await assert.rejects(() => requestLatestMajorRelease({ game, ...extra }), TypeError);
  } finally { setConfiguredSourceResolverForTesting(); }
});
test("major response schema distinguishes Dice three-part majors from SG/WOF two-part majors", async () => {
  const response = JSON.parse(await readFile(new URL("../contracts/latest-major-release-response.v1.schema.json", import.meta.url)));
  const dice = response.allOf.find((rule) => rule.if?.properties?.game?.const === game);
  const pattern = new RegExp(dice.then.properties.version.pattern);
  assert.ok(pattern.test("9.12.0")); assert.equal(pattern.test("9.12.10"), false); assert.equal(pattern.test("4.15"), false);
  const others = response.allOf.find((rule) => rule.if?.properties?.game?.enum?.includes("wheel-of-fortune"));
  assert.equal(new RegExp(others.then.properties.version.pattern).test("9.12.0"), false);
});
test("local installed consumer imports and calls Dice latest-major API", async () => {
  const dir = await mkdtemp(join(tmpdir(), "dice-major-consumer-"));
  try {
    await mkdir(join(dir, "node_modules")); await symlink(resolve("."), join(dir, "node_modules", "project-reader"));
    const output = execFileSync(process.execPath, ["--input-type=module", "-e", 'import {requestLatestMajorRelease} from "project-reader";const r=await requestLatestMajorRelease({game:"dice-with-buddies"},{fetchVersions:async()=>[{id:"major-id",name:"9.12.0"}],fetchReleaseContext:async()=>({releases:[{name:"9.12.0",releaseDate:"2026-10-26"}]})});console.log(JSON.stringify({availability:r.availability,version:r.version,releaseId:r.releaseId,liveDate:r.liveDate}));'], { cwd: dir, encoding: "utf8" });
    assert.deepEqual(JSON.parse(output), { availability: "AVAILABLE", version: "9.12.0", releaseId: "major-id", liveDate: "2026-10-26" });
  } finally { await rm(dir, { recursive: true, force: true }); }
});
