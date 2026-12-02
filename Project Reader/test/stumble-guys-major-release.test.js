import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, symlink, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { requestLatestMajorRelease, requestLatestRelease, requestReleases, requestReleaseIssueSubset, getGameCapabilityManifest, getGameCapabilities, getGameCapabilityVersion, dispatchRequest, getSupportedOperations } from "project-reader";
import { setConfiguredSourceResolverForTesting } from "../src/sources/configured-source.js";

const game = "stumble-guys";
const version = (name, extra = {}) => ({ id: `id-${name.trim()}`, name, released: true, archived: false, releaseDate: "2026-11-02", ...extra });
const source = (versions, issues = []) => ({ fetchVersions: async () => versions, fetchIssues: async () => issues, fetchLockdownDates: async () => [], fetchHistoricalVersionStates: async () => [] });

test("Stumble Guys screenshot examples classify major and patch versions through public catalog", async () => {
  const names = ["1.105", "1.00", "0.101", "0.100", "0.104", "0.99", "0.105.5", "0.104.1", "0.101.5", "develop"];
  const catalog = await requestReleases({ game, context: "LIVE" }, source(names.map((name) => version(name))));
  for (const release of catalog.releases) {
    const major = ["1.105", "1.00", "0.101", "0.100", "0.104", "0.99"].includes(release.name);
    assert.equal(release.isMajorRelease, release.name === "develop" ? null : major);
    assert.equal(release.releaseType, release.name === "develop" ? "UNKNOWN" : major ? "MAJOR" : "PATCH");
  }
  for (const name of ["1.105", "1.00", "0.101", "0.100"]) {
    const result = await requestLatestMajorRelease({ game }, source([version(name)]));
    assert.equal(result.version, name); assert.equal(result.availability, "AVAILABLE");
  }
});
test("Stumble Guys latest major excludes released patches and unreleased higher majors", async () => {
  const s = source([version("0.104"), version("0.104.1", { releaseDate: "2026-11-04" }), version("0.101.5"), version("0.105.5", { released: false }), version("0.108", { released: false }), version("1.00", { released: false }), version("develop")]);
  const result = await requestLatestMajorRelease({ game }, s);
  assert.equal(result.version, "0.104"); assert.equal(result.releaseId, "id-0.104"); assert.equal(result.liveDate, "2026-11-02");
  assert.equal(result.evidence.source, "JIRA"); assert.equal(result.evidence.projectKey, "SPACE");
  assert.deepEqual(result.evidence.jiraVersion, { id: "id-0.104", name: "0.104" });
  assert.equal((await requestLatestRelease({ game }, s)).release.name, "0.104.1");
});
test("Stumble Guys numeric version order handles digit lengths and major component changes", async () => {
  for (const [names, expected] of [[["0.99", "0.100", "0.101"], "0.101"], [["0.9", "0.10"], "0.10"], [["0.108", "1.00"], "1.00"], [["1.9", "1.105"], "1.105"]]) {
    const result = await requestLatestMajorRelease({ game }, source(names.map((name, i) => version(name, { releaseDate: i === 0 ? "2026-11-20" : "2026-11-02" }))));
    assert.equal(result.version, expected);
  }
});
test("Stumble Guys trims whitespace, preserves leading zeroes, and deduplicates identical rows", async () => {
  const row = version(" 1.00 ");
  const a = await requestLatestMajorRelease({ game }, source([row, { ...row }, version("0.108")]));
  const b = await requestLatestMajorRelease({ game }, source([version("0.108"), row, { ...row }]));
  assert.deepEqual(a, b); assert.equal(a.version, "1.00"); assert.equal(a.releaseId, "id-1.00");
});
test("Stumble Guys missing state, archive exclusions, invalid dates and patch-only catalogs fail explicitly", async () => {
  for (const rows of [[version("0.104", { released: false })], [version("0.104", { released: undefined })], [version("0.104", { archived: true })], [version("0.104", { releaseDate: null })], [version("0.104", { releaseDate: "2026-02-30" })], [version("0.104", { releaseDate: "2026-13-01" })], [version("0.104.1")], [version("develop"), version("Release 0.104")], []]) {
    const result = await requestLatestMajorRelease({ game }, source(rows));
    assert.equal(result.availability, "UNAVAILABLE"); assert.equal(result.releaseId, null); assert.equal(result.liveDate, null); assert.ok(result.unavailableReasons.length);
  }
  const result = await requestLatestMajorRelease({ game }, source([version("0.103"), version("0.104", { releaseDate: null }), version("0.105", { archived: true })]));
  assert.equal(result.version, "0.103");
});
test("Stumble Guys ambiguous ID/date evidence cannot borrow a patch or older major identity", async () => {
  for (const rows of [[version("0.104", { id: null })], [version("0.104"), version("0.104", { id: "different-id" })], [version("0.104"), version("0.104", { releaseDate: "2026-11-03" })], [version("0.104"), version("0.104.1", { id: "id-0.104" })]]) {
    const result = await requestLatestMajorRelease({ game }, source([...rows, version("0.103")]));
    assert.equal(result.availability, "UNAVAILABLE"); assert.equal(result.releaseId, null);
  }
});
test("Stumble Guys major source requires only Jira versions and preserves source failures", async () => {
  const minimal = { fetchVersions: async () => [version("0.104")], fetchReleaseContext: async () => assert.fail("Stumble Guys does not require Confluence"), fetchLockdownDates: async () => assert.fail("Major selector does not require lockdown evidence") };
  assert.equal((await requestLatestMajorRelease({ game }, minimal)).availability, "AVAILABLE");
  for (const s of [{ fetchVersions: async () => { throw Error("fixture failure"); } }, { fetchVersions: async () => null }]) {
    const result = await requestLatestMajorRelease({ game }, s); assert.equal(result.availability, "UNAVAILABLE"); assert.ok(result.unavailableReasons.length);
  }
});
test("Stumble Guys selector ID/date flows directly into existing pre/post exact-version cohorts", async () => {
  const selected = version("0.104"); const patch = version("0.104.1");
  const issue = (key, date, affects = selected) => ({ key, fields: { project: { key: "SPACE" }, issuetype: { name: "Bug" }, status: { name: "Open" }, components: [], labels: [], priority: { name: "P1" }, versions: [affects], created: `${date}T10:00:00Z` } });
  const s = source([selected, patch], [issue("SPACE-PRE", "2026-11-01"), issue("SPACE-LAUNCH", "2026-11-02"), issue("SPACE-AFTER", "2026-11-03"), issue("SPACE-PATCH", "2026-11-03", patch)]);
  const latest = await requestLatestMajorRelease({ game }, s);
  const pre = await requestReleaseIssueSubset({ game, releaseId: latest.releaseId, cohort: "PRE_RELEASE_DEFECTS" }, s);
  const post = await requestReleaseIssueSubset({ game, releaseId: latest.releaseId, cohort: "POST_RELEASE_DEFECTS", asOf: "2026-12-01" }, s);
  for (const cohort of [pre, post]) { assert.equal(cohort.availability, "AVAILABLE"); assert.equal(cohort.release.releaseDate, latest.liveDate); assert.equal(cohort.release.liveDate, latest.liveDate); assert.equal(cohort.release.isMajorRelease, true); }
  assert.deepEqual(pre.includedIssueKeys, ["SPACE-PRE"]); assert.deepEqual(post.includedIssueKeys, ["SPACE-LAUNCH", "SPACE-AFTER"]);
});
test("Stumble Guys public export, manifest, schema, dispatcher and configured call share the operation", async () => {
  assert.equal(getGameCapabilityVersion(game), "stumble-guys-space.v35");
  assert.ok(getGameCapabilities(game).includes("latest-major-release"));
  assert.equal(getGameCapabilityManifest({ game }).capabilities["latest-major-release"].status, "AVAILABLE");
  assert.ok(getSupportedOperations().includes("requestLatestMajorRelease"));
  const schema = JSON.parse(await readFile(new URL("../contracts/latest-major-release-request.v1.schema.json", import.meta.url)));
  assert.ok(schema.properties.game.enum.includes(game)); assert.equal(schema.additionalProperties, false);
  setConfiguredSourceResolverForTesting(() => source([version("0.104")]));
  try {
    const direct = await requestLatestMajorRelease({ game });
    assert.deepEqual(await dispatchRequest({ operation: "requestLatestMajorRelease", parameters: { game } }), direct);
    for (const extra of [{ asOf: "2026-12-01" }, { majorOnly: true }, { context: "LIVE" }, { releaseId: "id-0.104" }]) await assert.rejects(() => requestLatestMajorRelease({ game, ...extra }), TypeError);
  } finally { setConfiguredSourceResolverForTesting(); }
});
test("external local package consumer imports and calls Stumble Guys major operation", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sg-reader-consumer-"));
  try {
    await mkdir(join(dir, "node_modules")); await symlink(resolve("."), join(dir, "node_modules", "project-reader"));
    const result = execFileSync(process.execPath, ["--input-type=module", "-e", 'import {requestLatestMajorRelease} from "project-reader"; const r=await requestLatestMajorRelease({game:"stumble-guys"},{fetchVersions:async()=>[{id:"major-id",name:"1.00",released:true,archived:false,releaseDate:"2026-11-02"}]}); console.log(JSON.stringify({version:r.version,releaseId:r.releaseId,liveDate:r.liveDate}));'], { cwd: dir, encoding: "utf8" });
    assert.deepEqual(JSON.parse(result), { version: "1.00", releaseId: "major-id", liveDate: "2026-11-02" });
  } finally { await rm(dir, { recursive: true, force: true }); }
});
