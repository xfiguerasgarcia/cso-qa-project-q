import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, mkdir, symlink, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { requestLatestMajorRelease, requestLatestRelease, dispatchRequest, getSupportedOperations, getGameCapabilityManifest, getGameCapabilityVersion } from "project-reader";
import { parseWofBuilds } from "../src/games/wheel-of-fortune-releases.js";
import { setConfiguredSourceResolverForTesting } from "../src/sources/configured-source.js";

const game = "wheel-of-fortune";
const row = (branch, ios = "2026-11-12", android = ios, status = "Supported") => `<tr><th>${branch}</th><td>27180</td><td>Release 15</td><td>${status}</td><td>${ios}</td><td></td><td>27180</td><td>Release 15</td><td>${status}</td><td>${android}</td></tr>`;
const table = (...rows) => `<table><tr><th>Branch</th><th colspan="4">iOS</th><th></th><th colspan="4">Android</th></tr><tr>${["", "Build", "Purpose", "Status", "Live Date", "", "Build", "Purpose", "Status", "Live Date"].map((h) => `<th>${h}</th>`).join("")}</tr>${rows.join("")}</table>`;
const versions = ["4.9", "4.10", "4.15", "4.15.1", "4.15.2", "4.15.3", "4.16"].map((name) => ({ id: `jira-${name}`, name }));
const source = (html, catalog = versions) => ({ fetchVersions: async () => catalog, fetchReleaseContext: async () => parseWofBuilds(html) });

test("public major operation selects formatted 4.15 Branch over patches and develop, while latest release still returns patch", async () => {
  const s = source(table(row("develop"), row("<strong>&nbsp;4.15&nbsp;</strong>"), row("4.15.1", "2026-11-15"), row("4.15.2", "2026-11-26", "2026-11-26", "LIVE"), row("4.15.3", "2026-11-30")));
  const result = await requestLatestMajorRelease({ game }, s);
  assert.equal(result.version, "4.15"); assert.equal(result.releaseId, "jira-4.15"); assert.equal(result.liveDate, "2026-11-12");
  assert.equal(result.evidence.source, "CONFLUENCE"); assert.equal(result.evidence.contentId, "669255125");
  assert.equal((await requestLatestRelease({ game }, s)).release.name, "4.15.2");
});
test("major numeric ordering selects 4.10 over 4.9 despite earlier date", async () => {
  assert.equal((await requestLatestMajorRelease({ game }, source(table(row("4.9", "2026-11-20"), row("4.10", "2026-11-01"))))).version, "4.10");
});
test("duplicate branches merge platform evidence deterministically and preserve conflicting dates", async () => {
  const rows = [row("4.15", "2026-11-12", ""), row("4.15", "", "2026-11-14"), row("4.15", "2026-11-12", "")];
  const a = await requestLatestMajorRelease({ game }, source(table(...rows)));
  const b = await requestLatestMajorRelease({ game }, source(table(...rows.reverse())));
  assert.deepEqual(a, b); assert.equal(a.liveDate, "2026-11-14");
  assert.deepEqual(a.platformDates, { ios: "2026-11-12", android: "2026-11-14" });
  assert.deepEqual(a.evidence.platformDateEvidence.ios, ["2026-11-12"]);
});
test("Android uses 100% rollout rather than first 50% date; Confluence time elements work", async () => {
  for (const android of [
    '<p>50% rollout <time datetime="2026-11-10" /></p><p>100% rollout <time datetime="2026-11-12" /></p>',
    '<p><time datetime="2026-11-10" /> 50% rollout</p><p><time datetime="2026-11-12" /> 100% rollout</p>',
    '50% rollout 2026-11-10 100% rollout 2026-11-12',
    '<p>50% rollout 2026-11-10<br/>100% rollout 2026-11-12</p>',
    '<p>2026-11-10 50% rollout<br/>2026-11-12 100% rollout</p>',
    '2026-11-10 50% rollout 2026-11-12 100% rollout',
  ]) {
    const result = await requestLatestMajorRelease({ game }, source(table(row("4.15", "", android))));
    assert.equal(result.liveDate, "2026-11-12");
  }
});
test("missing, partial-rollout-only, invalid and patch-only evidence cannot produce a major release", async () => {
  for (const html of [table(row("4.15", "", "")), table(row("4.15", "", "50% rollout 2026-11-10")), table(row("4.15", "2026-02-30", "2026-13-01")), table(row("develop"), row("4.15.2"))]) {
    const result = await requestLatestMajorRelease({ game }, source(html));
    assert.equal(result.availability, "UNAVAILABLE"); assert.equal(result.releaseId, null);
  }
  assert.equal((await requestLatestMajorRelease({ game }, source(table(row("4.15"), row("4.16", "", ""))))).version, "4.15");
});
test("major ID requires exact unambiguous mapping and never borrows a patch ID or older release", async () => {
  for (const catalog of [versions.filter((v) => v.name !== "4.15"), [...versions, { id: "other-major-id", name: "4.15" }]]) {
    assert.equal((await requestLatestMajorRelease({ game }, source(table(row("4.10"), row("4.15")), catalog))).availability, "UNAVAILABLE");
  }
});
test("source failures and missing Branch evidence return explicit unavailable", async () => {
  for (const s of [source("<p>No table</p>"), { fetchVersions: async () => { throw Error("source down"); }, fetchReleaseContext: async () => ({}) }, { fetchVersions: async () => versions, fetchReleaseContext: async () => ({ latestProduction: { name: "4.15.2" }, releases: [{ name: "4.15", releaseDate: "2026-11-12" }] }) }]) {
    const result = await requestLatestMajorRelease({ game }, s); assert.equal(result.availability, "UNAVAILABLE"); assert.ok(result.unavailableReasons.length);
  }
});
test("manifest, configured single-argument call, dispatcher, registry and strict request validation", async () => {
  assert.equal(getGameCapabilityVersion(game), "wheel-of-fortune.v5");
  assert.equal(getGameCapabilityManifest({ game }).capabilities["latest-major-release"].status, "AVAILABLE");
  assert.ok(getSupportedOperations().includes("requestLatestMajorRelease"));
  setConfiguredSourceResolverForTesting(() => source(table(row("4.15"))));
  try {
    assert.equal((await requestLatestMajorRelease({ game })).releaseId, "jira-4.15");
    assert.equal((await dispatchRequest({ operation: "requestLatestMajorRelease", parameters: { game } })).version, "4.15");
    for (const request of [{ game, asOf: "2026-12-01" }, { game, majorOnly: true }, { game, sourceVersions: [] }, {}, null]) await assert.rejects(() => requestLatestMajorRelease(request), TypeError);
    await assert.rejects(() => requestLatestMajorRelease({ game: "unknown" }), RangeError);
    assert.equal((await requestLatestMajorRelease({ game: "stfc" })).availability, "UNAVAILABLE");
    assert.throws(() => dispatchRequest({ operation: "requestLatestMajorRelease" }), TypeError);
    assert.throws(() => dispatchRequest({ operation: "unknown", parameters: { game } }), RangeError);
    await assert.rejects(() => dispatchRequest({ operation: "requestLatestMajorRelease", parameters: { game, context: "LIVE" } }), TypeError);
    const schema = JSON.parse(await readFile(new URL("../contracts/latest-major-release-request.v1.schema.json", import.meta.url)));
    assert.equal(schema.additionalProperties, false); assert.deepEqual(schema.required, ["game"]);
    const envelope = JSON.parse(await readFile(new URL("../contracts/request.v1.schema.json", import.meta.url)));
    assert.deepEqual(envelope.properties.operation.enum, getSupportedOperations());
  } finally { setConfiguredSourceResolverForTesting(); }
});
test("installed local package consumer imports public API through package entry point", async () => {
  const dir = await mkdtemp(join(tmpdir(), "reader-consumer-"));
  try {
    await mkdir(join(dir, "node_modules")); await symlink(resolve("."), join(dir, "node_modules", "project-reader"));
    const output = execFileSync(process.execPath, ["--input-type=module", "-e", 'import {requestLatestMajorRelease,dispatchRequest} from "project-reader"; const s={fetchVersions:async()=>[{id:"major-id",name:"4.15"}],fetchReleaseContext:async()=>({builds:[{branch:"4.15",iosLiveDate:"2026-11-12"}],provenance:{confluencePageId:"669255125"}})}; console.log((await requestLatestMajorRelease({game:"wheel-of-fortune"},s)).releaseId); console.log((await dispatchRequest({operation:"requestLatestMajorRelease",parameters:{game:"wheel-of-fortune"}},s)).version);'], { cwd: dir, encoding: "utf8" });
    assert.equal(output.trim(), "major-id\n4.15");
  } finally { await rm(dir, { recursive: true, force: true }); }
});
