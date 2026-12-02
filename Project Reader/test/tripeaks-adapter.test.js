import test from "node:test";
import assert from "node:assert/strict";
import { getConfiguredSourceStatus, getGameCapabilityManifest, getGameRequestDefinition, isNormalizedIssue, requestInterpretedIssues, requestIssues, requestLatestMajorRelease, requestPriorityDimensions, requestReleases, translateIssue } from "../src/index.js";
import { TRIPEAKS } from "../src/config/tripeaks.js";
import { setConfiguredSourceResolverForTesting } from "../src/sources/configured-source.js";

// Selected raw fields observed on TP-78177, read-only validation 2026-12-02.
const issue = (overrides = {}) => ({ key: "TP-78177", fields: {
  project: { id: "11024", key: "TP", name: "TriPeaks Solitaire" },
  issuetype: { id: "10010", name: "Bug" },
  components: [{ id: "13430", name: "Features" }],
  priority: { id: "10000", name: "Blocker" },
  status: { id: "10014", name: "To Do", statusCategory: { key: "new", name: "To Do" } },
  created: "2026-12-01T07:28:17.403+0000", updated: "2026-12-01T17:38:17.130+0000",
  versions: [{ id: "34629", name: "17.4.0", archived: false, released: false, releaseDate: "2027-01-18" }],
  fixVersions: [{ id: "34629", name: "17.4.0", archived: false, released: false, releaseDate: "2027-01-18" }],
  ...overrides,
} });
const translate = (fields) => translateIssue({ game: "tripeaks", issue: issue(fields) });

test("Tripeaks exact component exclusion never broadens to WebStore prefixes", () => {
  for (const components of [[], [{ name: "Features" }], [{ name: "WebStore Admin" }], [{ id: "13421", name: "WebStore Frontend " }]]) {
    assert.equal(translate({ components }).eligibility.value, "ELIGIBLE");
  }
  for (const components of [[{ name: "WebStore" }], [{ id: "13411" }], [{ name: "Features" }, { id: "13411", name: "WebStore" }]]) {
    assert.equal(translate({ components }).eligibility.value, "INELIGIBLE");
  }
  for (const fields of [{ components: null }, { components: [{}] }, { project: null }, { issuetype: null }]) assert.equal(translate(fields).eligibility.value, "UNKNOWN");
  assert.equal(translate({ project: { key: "WOF" }, components: null }).eligibility.value, "INELIGIBLE");
  assert.equal(translate({ issuetype: { name: "Task" } }).eligibility.value, "INELIGIBLE");
  assert.equal(translate({ labels: ["archived"], status: { name: "Cancelled" } }).eligibility.value, "ELIGIBLE");
});

test("Tripeaks maps all approved priorities and preserves original raw evidence", () => {
  for (const [name, criticality] of [["Blocker", "CRITICAL"], ["High", "CRITICAL"], ["Medium", "NON_CRITICAL"], ["Minor", "NON_CRITICAL"], ["Low", "NON_CRITICAL"], ["Undefined", "UNKNOWN"], ["Critical", "UNKNOWN"], [null, "UNKNOWN"]]) {
    const output = translate({ priority: name ? { name } : null });
    assert.equal(isNormalizedIssue(output), true);
    assert.deepEqual(output.priority, { original: name, criticality });
  }
  const dimensions = requestPriorityDimensions({ game: "tripeaks" });
  assert.equal(dimensions.availability, "AVAILABLE");
  assert.deepEqual(dimensions.dimensions.map((d) => d.label), ["Blocker", "High", "Medium", "Minor", "Low", "Undefined", "Unknown"]);
  dimensions.dimensions[0].label = "changed";
  assert.equal(requestPriorityDimensions({ game: "tripeaks" }).dimensions[0].label, "Blocker");
});

test("Tripeaks never infers rollout confirmation, cycle time or outcome rules", () => {
  for (const versions of [[], null, [{ released: true }], [{ released: false }], [{ released: true }, { released: false }]]) {
    const result = translate({ versions, resolutiondate: "2026-12-02T00:00:00Z" });
    assert.equal(result.environment, "UNKNOWN");
    assert.equal(result.lifecycle.cycleTime.state, "UNAVAILABLE");
    assert.deepEqual(result.translation.evidence.find((e) => e.sourceField === "Affects versions").observedValue, versions);
  }
  for (const name of ["16.4.0", "16.5.0"]) assert.equal(TRIPEAKS.majorVersionPattern.test(name), true);
  for (const name of ["16.3.2", "16.4.10", "16.4", "Webstore 16.4.0", "16.4.0-beta"]) assert.equal(TRIPEAKS.majorVersionPattern.test(name), false);
});

test("Tripeaks approved rollout policy handles mixed, missing and uncertain evidence", () => {
  const live = { id: "live", name: "16.4.0" };
  const internal = { id: "internal", name: "16.5.0" };
  const unknown = { id: "unknown", name: "16.6.0", released: true };
  const rolloutStates = [
    { versionId: "live", rolloutState: "PLAYER_ROLLOUT", sourceReference: "fixture:rollouts/16.4.0" },
    { versionId: "internal", rolloutState: "INTERNAL_ONLY", sourceReference: "fixture:rollouts/16.5.0" },
  ];
  const classify = (versions, states = rolloutStates) => translateIssue({ game: "tripeaks", issue: issue({ versions }), options: { releaseContext: { rolloutStates: states } } });
  for (const versions of [[live], [live, internal], [internal, live], [live, unknown], [unknown, live], [live, {}]]) {
    const result = classify(versions);
    assert.equal(result.environment, "LIVE");
    assert.equal(result.classification.status, "translated");
    assert.ok(result.translation.evidence.some((e) => e.sourceField === "Confirmed affected-version rollout states" && e.interpretation === "LIVE"));
  }
  assert.equal(classify([internal]).environment, "DEV");
  for (const versions of [null, [], [unknown], [internal, unknown], [internal, {}], [{ name: "16.4.0" }]]) assert.equal(classify(versions).environment, "UNKNOWN");
  for (const states of [null, {}, [], [{ versionId: "live", rolloutState: "PLAYER_ROLLOUT" }], [{ versionId: "live", rolloutState: "PLAYER_ROLLOUT", sourceReference: " " }], [{ versionId: "live", rolloutState: "PLANNED", sourceReference: "fixture:planned" }], [...rolloutStates, { versionId: "live", rolloutState: "INTERNAL_ONLY", sourceReference: "fixture:conflict" }]]) {
    assert.equal(classify([live], states).environment, "UNKNOWN");
  }
  assert.equal(classify([live], [...rolloutStates, rolloutStates[0]]).environment, "LIVE");
  assert.equal(classify([], rolloutStates).environment, "UNKNOWN", "Fix Versions must not establish context");

  for (const [context, versions, expected, unclassified] of [["LIVE", [live, unknown], 1, 0], ["DEV", [internal], 1, 0], ["DEV", [live, internal], 0, 0], ["LIVE", [internal, unknown], 0, 1]]) {
    const result = requestInterpretedIssues({ game: "tripeaks", context, sourceIssues: [issue({ versions })], translationOptions: { releaseContext: { rolloutStates } } });
    assert.equal(result.issues.length, expected);
    assert.equal(result.unclassifiedIssues.length, unclassified);
  }
});

test("Tripeaks generic requests keep all bug statuses when requested and reject unsupported dates", async () => {
  const definition = getGameRequestDefinition({ game: "tripeaks", context: "ALL", includeResolved: true });
  assert.equal(definition.jql, 'project = TP AND issuetype = Bug AND (component IS EMPTY OR component NOT IN ("WebStore"))');
  assert.match(getGameRequestDefinition({ game: "tripeaks", context: "ALL" }).jql, /statusCategory != Done/);
  assert.throws(() => getGameRequestDefinition({ game: "tripeaks", asOf: "2026-01-01" }), /unsupported/);
  assert.throws(() => getGameRequestDefinition({ game: "tripeaks", useCase: "cycle-time" }), /Unsupported/);
  const source = { fetchIssues: async ({ jql }) => { assert.equal(jql, definition.jql); return [issue(), issue({ components: [{ name: "WebStore" }] })]; } };
  setConfiguredSourceResolverForTesting(async ({ game }) => { assert.equal(game, "tripeaks"); return source; });
  try {
    const result = await requestIssues({ game: "tripeaks", context: "ALL", includeResolved: true });
    assert.equal(result.issues.length, 1);
    assert.equal(result.issues[0].source.issueKey, "TP-78177");
  } finally { setConfiguredSourceResolverForTesting(); }
  for (const context of ["DEV", "LIVE"]) {
    const result = requestInterpretedIssues({ game: "tripeaks", context, sourceIssues: [issue()] });
    assert.equal(result.issues.length, 0);
    assert.equal(result.unclassifiedIssues.length, 1);
  }
});

test("Tripeaks manifest separates support from source readiness and release gaps", async () => {
  const manifest = getGameCapabilityManifest({ game: "tripeaks" });
  assert.equal(manifest.adapterCapabilityVersion, "tripeaks.v2");
  assert.deepEqual(Object.values(manifest.capabilities).filter((c) => c.status === "AVAILABLE").map((c) => c.id), ["issue-eligibility", "priority-criticality", "priority-dimensions"]);
  assert.equal(getConfiguredSourceStatus({ game: "tripeaks" }).sourceType, "jira");
  const major = await requestLatestMajorRelease({ game: "tripeaks" }, { fetchVersions: () => { throw new Error("Must not infer from Jira versions"); } });
  assert.equal(major.availability, "UNAVAILABLE");
  const catalog = requestReleases({ game: "tripeaks", sourceVersions: [{ id: "1", name: "16.5.0", released: true, releaseDate: "2026-01-01" }] });
  assert.equal(catalog.availability, "UNAVAILABLE");
  assert.deepEqual(catalog.releases, []);
});
