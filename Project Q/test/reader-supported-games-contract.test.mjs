import assert from "node:assert/strict";
import test from "node:test";
import {
  createJiraSource,
  getGameCapabilityVersion,
  requestGameAreas,
  requestIssueFacts,
  requestIssues,
  requestPriorityDimensions,
  requestReleases,
} from "../../Project Reader/src/index.js";
import { resolveReaderDashboardRoute } from "../reader-dashboard-routing.mjs";
import { createReaderGameAreaDimensions, createReaderReleaseMarkers } from "../reader-display-dimensions.mjs";

// These are consumer contract tests: Project Q only uses Reader's public,
// game-agnostic APIs. The local source fixtures keep the checks credential-free.
const spaceReleased = { id: "space-live", name: "0.103", released: true, archived: false, releaseDate: "2026-02-01" };
const spaceUnreleased = { id: "space-dev", name: "0.104", released: false, archived: false };
const diceReleased = { id: "dice-live", name: "9.12.0", released: true, archived: false, releaseDate: "2026-02-01" };
const diceUnreleased = { id: "dice-dev", name: "9.12.1", released: false, archived: false };
const scrabbleReleased = { id: "scrabble-live", name: "Release 1.0", released: true, archived: false, releaseDate: "2026-02-01" };
const scrabbleUnreleased = { id: "scrabble-dev", name: "Release 1.1", released: false, archived: false };
const scrabble2Released = { id: "scrabble-2-live", name: "Release 2.0", released: true, archived: false, releaseDate: "2026-02-01" };
const scrabble2Unreleased = { id: "scrabble-2-dev", name: "Release 2.1", released: false, archived: false };
const wofReleased = { id: "wof-live", name: "2.0.0", released: true, archived: false, releaseDate: "2026-02-01" };
const wofUnreleased = { id: "wof-dev", name: "2.1.0", released: false, archived: false };

function spaceIssue(key, versions) {
  return {
    key,
    fields: {
      project: { key: "SPACE" },
      issuetype: { name: "Bug" },
      status: { name: "Open", statusCategory: { name: "To Do" } },
      priority: { name: "P1" },
      versions,
      fixVersions: [],
      components: [{ id: "gameplay", name: "Gameplay" }],
      labels: [],
      created: "2026-02-01T10:00:00.000Z",
      updated: "2026-02-02T10:00:00.000Z",
    },
  };
}

function diceIssue(key, affectedVersions, fixVersions) {
  return {
    key,
    fields: {
      project: { key: "DICEPROJ" },
      issuetype: { name: "Bug" },
      status: { name: "Open", statusCategory: { name: "To Do" } },
      priority: { name: "Blocker" },
      versions: affectedVersions,
      fixVersions,
      components: [],
      labels: ["combat"],
      created: "2026-02-01T10:00:00.000Z",
      updated: "2026-02-02T10:00:00.000Z",
    },
  };
}

function scrabbleIssue(key, versions, product = "Scrabble 1.0") {
  return {
    key,
    fields: {
      project: { key: "SCR" },
      issuetype: { name: "Bug" },
      status: { name: "Open", statusCategory: { name: "To Do" } },
      priority: { name: "P1 / Important" },
      customfield_11095: { value: product },
      versions,
      fixVersions: [],
      components: [],
      labels: [],
      created: "2026-02-01T10:00:00.000Z",
      updated: "2026-02-02T10:00:00.000Z",
    },
  };
}

function wofIssue(key, versions, priority = "Critical") {
  return {
    key,
    fields: {
      project: { key: "WOF" },
      issuetype: { name: "Bug" },
      status: { name: "Open", statusCategory: { name: "To Do" } },
      priority: { name: priority },
      versions,
      fixVersions: [],
      components: [],
      labels: [],
      created: "2026-02-01T10:00:00.000Z",
      updated: "2026-02-02T10:00:00.000Z",
    },
  };
}

const supportedReaderGames = [
  {
    game: "stumble-guys",
    expectedPriorityKey: "P1",
    expectedGameAreaId: "stumble-guys:area:gameplay",
    source: () => createJiraSource({
      searchPage: async () => ({
        issues: [spaceIssue("SPACE-LIVE", [spaceReleased]), spaceIssue("SPACE-DEV", [spaceUnreleased])],
        isLast: true,
      }),
      fetchVersions: async () => [spaceReleased, spaceUnreleased],
      fetchLockdownDates: async () => [],
      fetchHistoricalVersionStates: async () => [],
      fetchGameAreas: async () => [{ id: "gameplay", name: "Gameplay", status: "ACTIVE" }],
    }),
  },
  {
    game: "dice-with-buddies",
    expectedPriorityKey: "BLOCKER",
    expectedGameAreaId: "DICE_FEATURE_COMBAT",
    source: () => createJiraSource({
      searchPage: async () => ({
        issues: [
          diceIssue("DICE-LIVE", [diceReleased], [diceUnreleased]),
          diceIssue("DICE-DEV", [diceUnreleased], [diceReleased]),
        ],
        isLast: true,
      }),
      fetchVersions: async () => [diceReleased, diceUnreleased],
      fetchReleaseContext: async () => ({
        releases: [{ name: "9.12.0", releaseDate: "2026-02-01", lockdownDate: "2026-01-25", asanaOrder: 0 }, { name: "9.12.1", releaseDate: null, asanaOrder: 1 }],
        featureGlossary: [{ label: "combat", feature: "Combat" }],
      }),
    }),
  },
  {
    game: "scrabble-go",
    expectedPriorityKey: "P1 / Important",
    supportsGameAreas: false,
    source: () => createJiraSource({
      searchPage: async () => ({
        issues: [
          scrabbleIssue("SCR-LIVE", [scrabbleReleased]),
          scrabbleIssue("SCR-DEV", [scrabbleUnreleased]),
        ],
        isLast: true,
      }),
      fetchVersions: async () => [scrabbleReleased, scrabbleUnreleased],
      fetchReleaseContext: async () => ({
        releases: [{ product: "Scrabble Go", version: "1.0", name: "Release 1.0", releaseDate: "2026-02-01", lockdownDate: "2026-01-25" }],
      }),
    }),
  },
  {
    game: "scrabble-2",
    expectedPriorityKey: "P1 / Important",
    supportsGameAreas: false,
    source: () => createJiraSource({
      searchPage: async () => ({
        issues: [
          scrabbleIssue("SCR2-LIVE", [scrabble2Released], "Scrabble 2.0"),
          scrabbleIssue("SCR2-DEV", [scrabble2Unreleased], "Scrabble 2.0"),
        ],
        isLast: true,
      }),
      fetchVersions: async () => [scrabble2Released, scrabble2Unreleased],
      fetchReleaseContext: async () => ({
        releases: [{ product: "Scrabble (2.0)", version: "2.0", name: "Release 2.0", releaseDate: "2026-02-01", lockdownDate: "2026-01-25" }],
      }),
    }),
  },
  {
    game: "wheel-of-fortune",
    expectedPriorityKey: "Critical",
    supportsGameAreas: false,
    source: () => createJiraSource({
      searchPage: async () => ({
        issues: [
          wofIssue("WOF-LIVE", [wofReleased]),
          wofIssue("WOF-DEV", [wofUnreleased], "Major"),
        ],
        isLast: true,
      }),
      fetchVersions: async () => [wofReleased, wofUnreleased],
      fetchReleaseContext: async () => ({
        latestProduction: { name: "2.0.0", releaseDate: "2026-02-01" },
      }),
    }),
  },
];

for (const fixture of supportedReaderGames) {
  test(`${fixture.game} satisfies Project Q's shared Reader-mode contract`, async () => {
    const source = fixture.source();
    const request = {
      game: fixture.game,
      context: "LIVE",
      from: "2026-02-02",
      to: "2026-02-02",
      granularity: "day",
    };

    assert.match(getGameCapabilityVersion(fixture.game), /^.+\.v\d+$/);
    assert.deepEqual(resolveReaderDashboardRoute({
      readerGame: fixture.game,
      readerEnabled: true,
      dashboard: "open-defect-load",
      mode: "LIVE",
    }), { provider: fixture.game, dashboard: "open-defect-load", mode: "LIVE" });

    const [issues, facts, releases, areas] = await Promise.all([
      requestIssues({ game: fixture.game, context: "LIVE", includeResolved: true }, source),
      requestIssueFacts({
        ...request,
        metrics: ["open", "priority", "criticality", "aging", "gameArea"],
        ageBuckets: [{ id: "FRESH", minDays: 0, maxDays: 30 }],
        ...(fixture.expectedGameAreaId ? { gameAreaIds: [fixture.expectedGameAreaId] } : {}),
      }, source),
      requestReleases({ game: fixture.game, context: "LIVE" }, source),
      fixture.supportsGameAreas === false
        ? Promise.resolve(null)
        : requestGameAreas({ game: fixture.game }, source),
    ]);

    const priorities = requestPriorityDimensions({ game: fixture.game });
    // A priority catalog is optional: the factual priority counts are the
    // stable cross-game consumer contract. Where Reader publishes dimensions,
    // their IDs must match those factual counts.
    if (priorities.availability === "AVAILABLE") {
      assert.ok(priorities.dimensions.some(({ id }) => id === fixture.expectedPriorityKey));
    }
    assert.equal(issues.issues.length, 1);
    assert.equal(issues.issues[0].environment, "LIVE");
    assert.equal(facts.availability, "AVAILABLE");
    assert.equal(facts.points.length, 1);
    assert.ok(facts.points[0].open);
    assert.ok(facts.points[0].open.agingBuckets);
    assert.ok(Object.hasOwn(facts.points[0].open.priorityCounts, fixture.expectedPriorityKey));
    assert.ok(releases.releases.length >= 1);
    if (fixture.supportsGameAreas === false) {
      assert.equal(areas, null);
    } else {
      // Reader's catalog result is intentionally a dimension collection; some
      // game adapters omit an availability flag when the collection is usable.
      assert.notEqual(areas.availability, "UNAVAILABLE");
      assert.ok(areas.gameAreas.some(({ id }) => id === fixture.expectedGameAreaId));
      const dimensions = createReaderGameAreaDimensions(areas);
      assert.equal(dimensions.byId.get(fixture.expectedGameAreaId).name,
        fixture.game === "dice-with-buddies" ? "Combat" : "Gameplay");
    }
    assert.equal(createReaderReleaseMarkers(releases, {
      from: "2026-02-01",
      to: "2026-02-02",
    }).length, 1);
  });
}

test("Scrabble 2.0 satisfies the shared Reader contract in both DEV and LIVE", async () => {
  const fixture = supportedReaderGames.find(({ game }) => game === "scrabble-2");
  for (const context of ["DEV", "LIVE"]) {
    const source = fixture.source();
    const [issues, facts] = await Promise.all([
      requestIssues({ game: "scrabble-2", context, includeResolved: true }, source),
      requestIssueFacts({
        game: "scrabble-2",
        context,
        from: "2026-02-02",
        to: "2026-02-02",
        granularity: "day",
        metrics: ["open", "priority", "criticality", "aging"],
        ageBuckets: [{ id: "FRESH", minDays: 0, maxDays: 30 }],
      }, source),
    ]);

    assert.deepEqual(resolveReaderDashboardRoute({
      readerGame: "scrabble-2",
      readerEnabled: true,
      dashboard: "open-defect-load",
      mode: context,
    }), { provider: "scrabble-2", dashboard: "open-defect-load", mode: context });
    assert.equal(issues.issues.length, 1, `${context} must receive only its Reader-selected issue set`);
    assert.equal(issues.issues[0].environment, context);
    assert.equal(facts.availability, "AVAILABLE");
    assert.equal(facts.points[0].open.issueCount, 1);
    assert.equal(facts.points[0].open.priorityCounts["P1 / Important"], 1);
  }
});

test("Wheel of Fortune satisfies the shared Reader contract in both DEV and LIVE", async () => {
  const fixture = supportedReaderGames.find(({ game }) => game === "wheel-of-fortune");
  const expectedPriorityByContext = { DEV: "Major", LIVE: "Critical" };

  for (const context of ["DEV", "LIVE"]) {
    const source = fixture.source();
    const [issues, facts] = await Promise.all([
      requestIssues({ game: "wheel-of-fortune", context, includeResolved: true }, source),
      requestIssueFacts({
        game: "wheel-of-fortune",
        context,
        from: "2026-02-02",
        to: "2026-02-02",
        granularity: "day",
        metrics: ["open", "priority", "criticality", "aging"],
        ageBuckets: [{ id: "FRESH", minDays: 0, maxDays: 30 }],
      }, source),
    ]);

    assert.deepEqual(resolveReaderDashboardRoute({
      readerGame: "wheel-of-fortune",
      readerEnabled: true,
      dashboard: "open-defect-load",
      mode: context,
    }), { provider: "wheel-of-fortune", dashboard: "open-defect-load", mode: context });
    assert.equal(issues.issues.length, 1, `${context} must receive only its Reader-selected issue set`);
    assert.equal(issues.issues[0].environment, context);
    assert.equal(facts.availability, "AVAILABLE");
    assert.equal(facts.points[0].open.issueCount, 1);
    assert.equal(facts.points[0].open.priorityCounts[expectedPriorityByContext[context]], 1);
  }
});
