import test from "node:test";
import assert from "node:assert/strict";
import { requestLatestMajorRelease, requestLatestRelease, requestReleaseIssueSubset, getGameCapabilityVersion, getGameCapabilityManifest } from "project-reader";
import { parseWofBuilds } from "../src/games/wheel-of-fortune-releases.js";
import { setConfiguredSourceResolverForTesting } from "../src/sources/configured-source.js";

const game = "wheel-of-fortune";
const versions = [{ id: "47394", name: "4.15" }, { id: "48563", name: "4.15.2" }, { id: "older", name: "4.10" }];
const build = (branch, iosLiveDate, androidLiveDate = iosLiveDate) => ({ branch, iosLiveDate, androidLiveDate });
const context = (builds = [build("4.15", "2026-11-12"), build("4.15.2", "2026-11-26"), build("4.10", "2026-06-01")]) => ({ builds, latestProduction: { name: "4.15.2", releaseDate: "2026-11-26" }, provenance: { confluencePageId: "669255125" } });
const issue = (key, created, version = versions[0], fields = {}) => ({ key, fields: { project: { key: "WOF" }, issuetype: { name: "Bug" }, versions: [version], created: `${created}T10:00:00Z`, status: { name: "Open" }, priority: { name: "Major" }, ...fields } });
const source = (external = context(), catalog = versions, issues = []) => ({ fetchVersions: async () => catalog, fetchReleaseContext: async () => external, fetchIssues: async () => issues });
const request = (cohort, releaseId = "47394") => ({ game, releaseId, cohort, asOf: "2026-12-01" });

test("major selector ID resolves pre/post cohort dates while current production is a patch", async () => {
  const issues = [issue("WOF-PRE", "2026-11-11"), issue("WOF-LAUNCH", "2026-11-12"), issue("WOF-POST", "2026-11-20"), issue("WOF-ASOF", "2026-12-01"), issue("WOF-FUTURE", "2026-12-02"), issue("WOF-PATCH", "2026-11-27", versions[1]), issue("WOF-WRONG-TYPE", "2026-11-20", versions[0], { issuetype: { name: "Task" } })];
  const s = source(context(), versions, issues);
  const queries = []; s.fetchIssues = async (input) => { queries.push(input); return issues; };
  const latest = await requestLatestMajorRelease({ game }, s);
  const pre = await requestReleaseIssueSubset(request("PRE_RELEASE_DEFECTS", latest.releaseId), s);
  const post = await requestReleaseIssueSubset(request("POST_RELEASE_DEFECTS", latest.releaseId), s);
  assert.equal(pre.availability, "AVAILABLE"); assert.equal(post.availability, "AVAILABLE");
  assert.deepEqual(pre.includedIssueKeys, ["WOF-PRE"]);
  assert.deepEqual(post.includedIssueKeys, ["WOF-LAUNCH", "WOF-POST", "WOF-ASOF"]);
  assert.deepEqual(pre.release, post.release);
  assert.equal(post.release.id, latest.releaseId); assert.equal(post.release.name, latest.version);
  assert.equal(post.release.releaseDate, latest.liveDate); assert.equal(post.release.liveDate, "2026-11-12");
  assert.deepEqual(post.release.platformDates, latest.platformDates);
  assert.deepEqual(post.release.evidence.platformDateEvidence, latest.evidence.platformDateEvidence);
  assert.equal(post.evidence.release.contentId, "669255125");
  for (const q of queries) { assert.match(q.jql, /affectedVersion = "47394"/); assert.doesNotMatch(q.jql, /48563|4\.15\.2/); }
  assert.equal((await requestLatestRelease({ game }, s)).release.id, "48563");
});
test("historical branches and patches resolve their own dates independently of current production", async () => {
  for (const [id, name, date] of [["older", "4.10", "2026-06-01"], ["48563", "4.15.2", "2026-11-26"]]) {
    const result = await requestReleaseIssueSubset(request("PRE_RELEASE_DEFECTS", id), source());
    assert.equal(result.availability, "AVAILABLE"); assert.equal(result.release.name, name); assert.equal(result.release.releaseDate, date);
  }
});
test("cohort date comes from shared deduplicated conflicting platform evidence", async () => {
  const s = source(context([build("4.15", "2026-11-12", null), build("4.15", null, "2026-11-14"), build("4.15", "2026-11-12", null)]), versions, [issue("WOF-BEFORE-COMPLETE", "2026-11-13"), issue("WOF-COMPLETED", "2026-11-14")]);
  const latest = await requestLatestMajorRelease({ game }, s);
  const pre = await requestReleaseIssueSubset(request("PRE_RELEASE_DEFECTS"), s);
  const post = await requestReleaseIssueSubset(request("POST_RELEASE_DEFECTS"), s);
  assert.equal(post.release.releaseDate, latest.liveDate); assert.equal(latest.liveDate, "2026-11-14");
  assert.deepEqual(post.release.platformDates, { ios: "2026-11-12", android: "2026-11-14" });
  assert.deepEqual(post.release.evidence.platformDateEvidence.ios, ["2026-11-12"]);
  assert.deepEqual(pre.includedIssueKeys, ["WOF-BEFORE-COMPLETE"]); assert.deepEqual(post.includedIssueKeys, ["WOF-COMPLETED"]);
});
test("cohorts work with parsed completed rollout evidence even when no build is currently LIVE", async () => {
  const html = '<table><tr><th rowspan="2">Branch</th><th>iOS</th><th>Android</th></tr><tr><th>Live Date</th><th>Live Date</th></tr><tr><td>4.15</td><td><time datetime="2026-11-12"/></td><td><p>50% rollout <time datetime="2026-11-10"/></p><p>100% rollout <time datetime="2026-11-14"/></p></td></tr></table>';
  const s = source(parseWofBuilds(html), versions, [issue("WOF-PRE", "2026-11-13")]);
  const result = await requestReleaseIssueSubset(request("PRE_RELEASE_DEFECTS"), s);
  assert.equal(result.availability, "AVAILABLE"); assert.equal(result.release.releaseDate, "2026-11-14");
  assert.deepEqual(result.includedIssueKeys, ["WOF-PRE"]);
});
test("missing/invalid evidence and ambiguous mappings never borrow dates from current patch or Jira", async () => {
  const cases = [
    source(context([build("4.15", null, null), build("4.15.2", "2026-11-26")])),
    source(context([build("4.15", "2026-02-30", "2026-13-01")])),
    source({ latestProduction: { name: "4.15", releaseDate: "2026-11-12" } }),
    source({ ...context(), provenance: { confluencePageId: "wrong" } }),
    source(context(), [...versions, { id: "ambiguous", name: "4.15" }]),
    source(context(), [...versions, { id: "47394", name: "4.15.1" }]),
    source(context(), [{ id: "47394", name: "4.16", releaseDate: "2026-11-12" }, versions[1]]),
  ];
  for (const s of cases) {
    s.fetchIssues = async () => { assert.fail("Unavailable metadata must stop issue retrieval"); };
    for (const cohort of ["PRE_RELEASE_DEFECTS", "POST_RELEASE_DEFECTS"]) {
      const result = await requestReleaseIssueSubset(request(cohort), s);
      assert.equal(result.availability, "UNAVAILABLE"); assert.equal(result.release.releaseDate, null); assert.ok(result.unavailableReasons.length);
    }
  }
  assert.equal((await requestReleaseIssueSubset(request("PRE_RELEASE_DEFECTS", "unknown"), source())).availability, "UNAVAILABLE");
});
test("cohort source and issue retrieval failures stay unavailable", async () => {
  for (const method of ["fetchVersions", "fetchReleaseContext", "fetchIssues"]) {
    const s = source(); s[method] = async () => { throw Error("fixture failure"); };
    const result = await requestReleaseIssueSubset(request("PRE_RELEASE_DEFECTS"), s);
    assert.equal(result.availability, "UNAVAILABLE"); assert.match(result.unavailableReasons[0], /fixture failure/);
  }
});
test("lockdown cohorts remain explicitly unavailable and post-release still requires asOf", async () => {
  for (const cohort of ["DEV_DEFECTS", "RT_DEFECTS"]) {
    const result = await requestReleaseIssueSubset(request(cohort), source());
    assert.equal(result.availability, "UNAVAILABLE"); assert.match(result.unavailableReasons[0], /lockdown/);
  }
  const result = await requestReleaseIssueSubset({ game, releaseId: "47394", cohort: "POST_RELEASE_DEFECTS" }, source());
  assert.equal(result.availability, "UNAVAILABLE"); assert.match(result.unavailableReasons[0], /asOf/);
});
test("public configured-source consumer can pass selector ID directly into cohorts", async () => {
  setConfiguredSourceResolverForTesting(() => source());
  try {
    const latest = await requestLatestMajorRelease({ game });
    const result = await requestReleaseIssueSubset(request("PRE_RELEASE_DEFECTS", latest.releaseId));
    assert.equal(result.availability, "AVAILABLE"); assert.equal(result.release.releaseDate, latest.liveDate);
    assert.equal(getGameCapabilityVersion(game), "wheel-of-fortune.v5");
    const manifest = getGameCapabilityManifest({ game });
    assert.equal(manifest.adapterCapabilityVersion, "wheel-of-fortune.v5");
    assert.equal(manifest.capabilities["release-cohorts"].status, "PARTIAL");
  } finally { setConfiguredSourceResolverForTesting(); }
});
