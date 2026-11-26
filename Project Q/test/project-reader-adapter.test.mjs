import assert from "node:assert/strict";
import test from "node:test";
import {
  requestStumbleGuysIssuesForTesting,
  requestAverageCycleTimeForTesting,
  requestStumbleGuysCycleTimeFactsForTesting,
  translateStumbleGuysLifecycleEventsForTesting,
  requestStumbleGuysLifecycleFactsForTesting,
  requestStumbleGuysGameAreasForTesting,
  requestStumbleGuysIssueFactsForTesting,
  requestStumbleGuysIssueHistoryForTesting,
  requestStumbleGuysReleasesForTesting,
  createStumbleGuysReleaseSubsetRequesterForTesting,
  getStumbleGuysReaderRequestDefinitionForTesting,
  STUMBLE_GUYS_READER_CAPABILITY_VERSION,
  summarizeReaderIssues,
} from "../project-reader-adapter.mjs";

const issue = (key, versions) => ({
  key,
  self: `https://scopely.atlassian.net/browse/${key}`,
  fields: {
    status: { name: "In Progress", statusCategory: { name: "In Progress" } },
    priority: { name: "P1" },
    created: "2026-11-03T00:00:00.000+0000",
    updated: "2026-11-03T00:00:00.000+0000",
    versions,
  },
});

test("delegates Stumble Guys affected-version classification to Project Reader", async () => {
  const response = await requestStumbleGuysIssuesForTesting({
    context: "DEV",
    searchPage: async () => ({
      issues: [
        issue("SPACE-DEV", [{ name: "0.105", released: false }]),
        issue("SPACE-LIVE", [{ name: "0.103", released: true }]),
        issue("SPACE-MIXED", [{ name: "0.103", released: true }, { name: "0.105", released: false }]),
        issue("SPACE-UNKNOWN", []),
      ],
      isLast: true,
    }),
  });

  assert.deepEqual(response.issues.map((item) => item.source.issueKey), ["SPACE-DEV"]);
  assert.deepEqual(response.unclassifiedIssues.map((item) => item.source.issueKey), ["SPACE-UNKNOWN"]);
  assert.equal(response.issues[0].priority.criticality, "CRITICAL");
  assert.deepEqual(summarizeReaderIssues(response).counts, { DEV: 1, LIVE: 0, UNKNOWN: 1 });
});

test("includes mixed-version issues in LIVE when an affected version is released and does not hide source failures", async () => {
  const response = await requestStumbleGuysIssuesForTesting({
    context: "LIVE",
    searchPage: async () => ({
      issues: [issue("SPACE-LIVE", [{ name: "0.103", released: true }]), issue("SPACE-MIXED", [{ name: "0.103", released: true }, { name: "0.105", released: false }])],
      isLast: true,
    }),
  });

  assert.deepEqual(response.issues.map((item) => item.source.issueKey), ["SPACE-LIVE", "SPACE-MIXED"]);
  assert.deepEqual(response.unclassifiedIssues.map((item) => item.source.issueKey), []);
  await assert.rejects(
    requestStumbleGuysIssuesForTesting({
      context: "LIVE",
      searchPage: async () => { throw Object.assign(new Error("Jira unavailable"), { status: 400 }); },
    }),
    /Jira unavailable/,
  );
});

test("uses Reader-owned SPACE request definitions and lifecycle translation", async () => {
  const response = await requestStumbleGuysIssuesForTesting({
    context: "DEV",
    useCase: "outcome-snapshot",
    includeResolved: true,
    searchPage: async ({ jql, fields }) => {
      assert.match(jql, /project = SPACE/);
      assert.ok(fields.includes("components"));
      assert.ok(fields.includes("labels"));
      return { issues: [issue("SPACE-OUTCOME", [{ name: "0.105", released: false }])], isLast: true };
    },
  });

  assert.equal(response.capabilityVersion, STUMBLE_GUYS_READER_CAPABILITY_VERSION);
  const lifecycle = translateStumbleGuysLifecycleEventsForTesting({
    changelog: {
      histories: [
        { created: "2026-11-01T09:00:00.000Z", items: [{ field: "status", fromString: "In Progress", toString: "Closed" }] },
        { created: "2026-11-02T09:00:00.000Z", items: [{ field: "status", fromString: "Closed", toString: "In Progress" }] },
      ],
    },
  });
  assert.deepEqual(lifecycle.events.map((event) => event.type), ["COMPLETED", "REOPENED"]);
});

test("delegates Stumble Guys milestone cohorts to Project Reader and leaves leakage arithmetic to Q", async () => {
  const version = { id: "100", name: "0.105", released: true, archived: false, releaseDate: "2026-11-01" };
  const sourceIssues = [
    ["SPACE-DEV", "2026-10-19"],
    ["SPACE-RT", "2026-10-20"],
    ["SPACE-LIVE", "2026-11-02"],
  ].map(([key, created]) => ({
    key,
    fields: {
      project: { key: "SPACE" },
      issuetype: { name: "Bug" },
      status: { name: "Open", statusCategory: { name: "To Do" } },
      components: [], labels: ["cs"], versions: [version], fixVersions: [], priority: { name: "P1" },
      created: `${created}T00:00:00.000Z`,
    },
  }));

  const catalog = requestStumbleGuysReleasesForTesting({
    context: "LIVE", sourceVersions: [version], lockdownDates: [{ version_id: "100", lockdown_date: "2026-10-20" }],
  });
  assert.equal(catalog.releases[0].id, "100");
  const requestSubset = createStumbleGuysReleaseSubsetRequesterForTesting({
    searchPage: async ({ jql }) => {
      assert.match(jql, /affectedVersion = "0.105"/);
      return { issues: sourceIssues, isLast: true };
    },
    fetchVersions: async () => [version],
    fetchLockdownDates: async () => [{ version_id: "100", lockdown_date: "2026-10-20" }],
    fetchHistoricalVersionStates: async () => [{
      snapshot_timestamp_utc: "2026-11-04T06:00:00.000Z",
      snapshot_date: "2026-11-04",
      project_key: "SPACE",
      version_id: "100",
      version_name: "0.105",
      released: true,
      archived: false,
      release_date: "2026-11-01",
    }],
    historicalVersionStates: [{
      snapshot_timestamp_utc: "2026-11-04T06:00:00.000Z",
      snapshot_date: "2026-11-04",
      project_key: "SPACE",
      version_id: "100",
      version_name: "0.105",
      released: true,
      archived: false,
      release_date: "2026-11-01",
    }],
  });
  const [pre, post] = await Promise.all([
    requestSubset({ releaseId: "100", cohort: "PRE_RELEASE_DEFECTS" }),
    requestSubset({ releaseId: "100", cohort: "POST_RELEASE_DEFECTS", asOf: "2026-11-04" }),
  ]);
  assert.deepEqual(pre.includedIssueKeys, ["SPACE-DEV", "SPACE-RT"]);
  assert.deepEqual(post.includedIssueKeys, ["SPACE-LIVE"]);
  assert.equal(post.issues[0].leakage, undefined);
  assert.equal(pre.issues.length, 2);
  assert.equal(
    getStumbleGuysReaderRequestDefinitionForTesting({ useCase: "quality-issues" }).capabilityVersion,
    STUMBLE_GUYS_READER_CAPABILITY_VERSION,
  );
});

test("delegates Stumble Guys daily Open Defect facts to Reader's contextual history request", async () => {
  const liveVersion = { id: "100", name: "0.105", released: true, archived: false, releaseDate: "2026-11-01" };
  const liveIssue = {
    key: "SPACE-HISTORY-LIVE",
    fields: {
      project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], labels: [],
      status: { name: "Open", statusCategory: { name: "To Do" } }, priority: { name: "P1" },
      versions: [liveVersion], created: "2026-11-01T10:00:00.000Z", resolutiondate: null,
    },
  };
  const response = await requestStumbleGuysIssueHistoryForTesting({
    context: "LIVE", from: "2026-11-01", to: "2026-11-01",
    searchPage: async ({ jql }) => {
      assert.match(jql, /created < "2026-11-02 00:00"/);
      return { issues: [liveIssue], isLast: true };
    },
    fetchVersions: async () => [liveVersion],
    fetchLockdownDates: async () => [{ version_id: "100", lockdown_date: "2026-10-20" }],
    fetchHistoricalVersionStates: async () => { throw new Error("CURRENT history must not request historical version states"); },
  });
  assert.equal(response.availability, "AVAILABLE");
  assert.equal(response.classificationPerspective, "CURRENT");
  assert.equal(response.points[0].open.issueCount, 1);
  assert.equal(response.points[0].created.issueCount, 1);
  assert.equal(response.points[0].open.criticalityCounts.critical, 1);
});

test("uses Reader's generic issue facts and Game Area catalog without component-specific consumer logic", async () => {
  const liveVersion = { id: "100", name: "0.105", released: true, archived: false, releaseDate: "2026-11-01" };
  const liveIssue = {
    key: "SPACE-FACTS-LIVE",
    fields: {
      project: { key: "SPACE" }, issuetype: { name: "Bug" },
      components: [{ id: "12", name: "Gameplay" }], labels: [],
      status: { name: "Open", statusCategory: { name: "To Do" } }, priority: { name: "P1" },
      versions: [liveVersion], created: "2026-11-01T10:00:00.000Z", resolutiondate: null,
    },
  };
  const facts = await requestStumbleGuysIssueFactsForTesting({
    context: "LIVE", from: "2026-11-01", to: "2026-11-01",
    searchPage: async () => ({ issues: [liveIssue], isLast: true }),
    fetchVersions: async () => [liveVersion],
    fetchLockdownDates: async () => [],
    fetchGameAreas: async () => [{ id: "12", name: "Gameplay", status: "ACTIVE" }],
  });
  assert.equal(facts.factSet, "issue_facts");
  assert.equal(facts.points[0].open.issueCount, 1);

  const catalog = await requestStumbleGuysGameAreasForTesting({
    fetchGameAreas: async () => [{ id: "12", name: "Gameplay", status: "ACTIVE" }],
  });
  assert.deepEqual(catalog.gameAreas, [{
    id: "stumble-guys:area:12",
    name: "Gameplay",
    status: "ACTIVE",
    source: "READER_INTERNAL",
  }]);
});

test("delegates completed and reopened facts to Reader with paged changelog transport", async () => {
  const liveVersion = { id: "100", name: "0.105", released: true, archived: false, releaseDate: "2026-11-01" };
  const liveIssue = {
    key: "SPACE-LIFECYCLE-LIVE",
    fields: {
      project: { key: "SPACE" }, issuetype: { name: "Bug" }, components: [], labels: [],
      status: { name: "Open", statusCategory: { name: "To Do" } }, priority: { name: "P1" },
      versions: [liveVersion], created: "2026-10-30T10:00:00.000Z", updated: "2026-11-01T12:00:00.000Z",
    },
  };
  const facts = await requestStumbleGuysLifecycleFactsForTesting({
    context: "LIVE", from: "2026-11-01", to: "2026-11-01",
    searchPage: async () => ({ issues: [liveIssue], isLast: true }),
    fetchIssueChangelog: async ({ issueKey, nextPageToken }) => {
      assert.equal(issueKey, "SPACE-LIFECYCLE-LIVE");
      assert.equal(nextPageToken, undefined);
      return {
        histories: [
          { created: "2026-11-01T09:00:00.000Z", items: [{ field: "status", fromString: "In Progress", toString: "Closed" }] },
          { created: "2026-11-01T12:00:00.000Z", items: [{ field: "status", fromString: "Closed", toString: "In Progress" }] },
        ],
        isLast: true,
      };
    },
  });
  assert.equal(facts.availability, "AVAILABLE");
  assert.equal(facts.points[0].completed.issueCount, 1);
  assert.equal(facts.points[0].reopened.issueCount, 1);
  assert.equal(facts.points[0].reopened.timeToReopen.totalHours, 3);
});

test("delegates Stumble Guys cycle-time averages to Reader without treating unavailable values as zero", async () => {
  const closed = issue("SPACE-CYCLE-CLOSED", [{ name: "0.103", released: true }]);
  closed.fields.status = { name: "Closed", statusCategory: { name: "Done" } };
  closed.fields.created = "2026-11-01T00:00:00.000Z";
  closed.fields.resolutiondate = "2026-11-02T12:00:00.000Z";
  const unresolved = issue("SPACE-CYCLE-OPEN", [{ name: "0.103", released: true }]);
  unresolved.fields.created = "2026-11-01T00:00:00.000Z";

  const result = await requestAverageCycleTimeForTesting({
    game: "stumble-guys",
    context: "LIVE",
    from: "2026-11-01",
    to: "2026-11-02",
    searchPage: async ({ jql }) => {
      assert.match(jql, /project = SPACE/);
      return { issues: [closed, unresolved], isLast: true };
    },
  });

  assert.equal(result.measurement, "created_to_final_resolution");
  assert.equal(result.measuredIssueCount, 1);
  assert.equal(result.unavailableIssueCount, 1);
  assert.equal(result.averageHours, 36);
  assert.equal(result.averageDays, 1.5);
  assert.deepEqual(result.includedIssueKeys, ["SPACE-CYCLE-CLOSED"]);
});

test("delegates factual Stumble Guys cycle-time totals to Reader", async () => {
  const closed = issue("SPACE-CYCLE-FACT", [{ name: "0.103", released: true }]);
  closed.fields.project = { key: "SPACE" };
  closed.fields.issuetype = { name: "Bug" };
  closed.fields.components = [];
  closed.fields.status = { name: "Closed", statusCategory: { name: "Done" } };
  closed.fields.created = "2026-11-01T00:00:00.000Z";
  closed.fields.resolutiondate = "2026-11-02T12:00:00.000Z";

  const result = await requestStumbleGuysCycleTimeFactsForTesting({
    context: "LIVE",
    from: "2026-11-01",
    to: "2026-11-02",
    granularity: "day",
    searchPage: async ({ jql }) => {
      assert.match(jql, /resolutiondate >= "2026-11-01 00:00"/);
      assert.match(jql, /resolutiondate < "2026-11-03 00:00"/);
      return { issues: [closed], isLast: true };
    },
  });

  assert.equal(result.factSet, "cycle_time_facts");
  assert.equal(result.measurement, "created_to_final_resolution");
  assert.equal(result.points[1].overall.measuredIssueCount, 1);
  assert.equal(result.points[1].overall.totalHours, 36);
  assert.equal(result.points[1].byPriority.P1.totalHours, 36);
});
