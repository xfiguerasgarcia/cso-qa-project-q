import assert from "node:assert/strict";
import test from "node:test";
import {
  getReaderDashboardSupport,
  getReaderUnsupportedDashboardReason,
  resolveReaderDashboardRoute,
} from "../reader-dashboard-routing.mjs";

test("Reader dashboard routing selects a shared enabled provider", () => {
  assert.deepEqual(resolveReaderDashboardRoute({
    readerGame: "dice-with-buddies",
    readerEnabled: true,
    dashboard: "priority",
    mode: "live",
  }), {
    provider: "dice-with-buddies",
    dashboard: "priority",
    mode: "LIVE",
  });
  assert.equal(resolveReaderDashboardRoute({
    readerGame: "dice-with-buddies",
    readerEnabled: false,
    dashboard: "priority",
    mode: "LIVE",
  }), null);
});

test("Reader dashboard routing makes unsupported facts explicit instead of routing them to legacy", () => {
  assert.equal(resolveReaderDashboardRoute({
    readerGame: "dice-with-buddies",
    readerEnabled: true,
    dashboard: "player-facing",
    mode: "LIVE",
  }), null);
  assert.ok(getReaderDashboardSupport("stumble-guys").includes("player-facing"));
});

test("Reader mode publishes explicit unavailable reasons for unsupported facts", () => {
  assert.equal(getReaderUnsupportedDashboardReason({
    readerGame: "scrabble-go",
    readerEnabled: true,
    dashboard: "hotspot-concentration",
    mode: "LIVE",
  }), "Project Reader does not provide Scrabble GO Game Area facts.");
  assert.equal(getReaderUnsupportedDashboardReason({
    readerGame: "dice-with-buddies",
    readerEnabled: true,
    dashboard: "player-facing",
    mode: "LIVE",
  }), "Project Reader does not provide Dice with Buddies player-facing facts.");
  assert.equal(getReaderUnsupportedDashboardReason({
    readerGame: "stumble-guys",
    readerEnabled: true,
    dashboard: "leakage-risk",
    mode: "DEV",
  }), "Project Reader does not provide an approved Stumble Guys DEV leakage policy.");
  assert.equal(getReaderUnsupportedDashboardReason({
    readerGame: "scrabble-go",
    readerEnabled: false,
    dashboard: "hotspot-concentration",
    mode: "LIVE",
  }), null);
});

test("Scrabble GO retains a complete legacy route when Reader is disabled", () => {
  for (const dashboard of [
    "open-defect-load",
    "created-resolved",
    "priority",
    "aging",
    "priority-aging",
    "resolution-speed",
    "fix-quality",
    "resolution-outcome",
    "leakage-risk",
  ]) {
    assert.equal(resolveReaderDashboardRoute({
      readerGame: "scrabble-go",
      readerEnabled: false,
      dashboard,
      mode: "LIVE",
    }), null, `${dashboard} must leave the existing legacy route selected`);
  }

  // Unsupported Reader facts remain unavailable in Reader mode. They are not
  // re-routed to legacy Jira logic merely because a Reader fact is absent.
  assert.equal(resolveReaderDashboardRoute({
    readerGame: "scrabble-go",
    readerEnabled: true,
    dashboard: "hotspot-concentration",
    mode: "LIVE",
  }), null);
});

test("Scrabble 2.0 uses the shared Reader routes while retaining its legacy route when disabled", () => {
  assert.deepEqual(resolveReaderDashboardRoute({
    readerGame: "scrabble-2",
    readerEnabled: true,
    dashboard: "priority",
    mode: "DEV",
  }), { provider: "scrabble-2", dashboard: "priority", mode: "DEV" });
  assert.equal(resolveReaderDashboardRoute({
    readerGame: "scrabble-2",
    readerEnabled: false,
    dashboard: "priority",
    mode: "DEV",
  }), null);
  assert.equal(getReaderUnsupportedDashboardReason({
    readerGame: "scrabble-2",
    readerEnabled: true,
    dashboard: "hotspot-concentration",
    mode: "LIVE",
  }), "Project Reader does not provide Scrabble 2.0 Game Area facts.");
});

test("Wheel of Fortune is registered with the shared Reader factual routes", () => {
  assert.deepEqual(resolveReaderDashboardRoute({
    readerGame: "wheel-of-fortune",
    readerEnabled: true,
    dashboard: "priority",
    mode: "LIVE",
  }), { provider: "wheel-of-fortune", dashboard: "priority", mode: "LIVE" });
  assert.equal(resolveReaderDashboardRoute({
    readerGame: "wheel-of-fortune",
    readerEnabled: false,
    dashboard: "priority",
    mode: "LIVE",
  }), null);
  assert.equal(getReaderUnsupportedDashboardReason({
    readerGame: "wheel-of-fortune",
    readerEnabled: true,
    dashboard: "hotspot-concentration",
    mode: "LIVE",
  }), "Project Reader does not provide Wheel of Fortune Game Area facts.");
});

test("Wheel of Fortune Reader mode makes every unsupported fact explicit", () => {
  const unsupported = [
    ["hotspot-concentration", "LIVE", "Project Reader does not provide Wheel of Fortune Game Area facts."],
    ["player-facing", "LIVE", "Project Reader does not provide Wheel of Fortune player-facing facts."],
    ["leakage-risk", "DEV", "Project Reader does not provide Wheel of Fortune DEV leakage evidence."],
    ["resolution-outcome", "LIVE", "Resolution Outcome Health is currently available for DEV only."],
  ];

  for (const [dashboard, mode, message] of unsupported) {
    assert.equal(resolveReaderDashboardRoute({
      readerGame: "wheel-of-fortune",
      readerEnabled: true,
      dashboard,
      mode,
    }), null, `${dashboard} (${mode}) must never route to legacy`);
    assert.equal(getReaderUnsupportedDashboardReason({
      readerGame: "wheel-of-fortune",
      readerEnabled: true,
      dashboard,
      mode,
    }), message);
  }
});

test("Wheel of Fortune routes every supported DEV and LIVE dashboard through Reader", () => {
  const supportedDashboards = [
    "open-defect-load",
    "created-resolved",
    "priority",
    "aging",
    "priority-aging",
    "resolution-speed",
    "fix-quality",
    "leakage-risk",
  ];

  for (const mode of ["DEV", "LIVE"]) {
    for (const dashboard of supportedDashboards) {
      if (dashboard === "leakage-risk" && mode === "DEV") continue;
      assert.deepEqual(resolveReaderDashboardRoute({
        readerGame: "wheel-of-fortune",
        readerEnabled: true,
        dashboard,
        mode,
      }), { provider: "wheel-of-fortune", dashboard, mode },
      `${dashboard} (${mode}) must stay on the Reader route`);
    }
  }
});

test("Wheel of Fortune legacy mode leaves every dashboard on the complete rollback route", () => {
  const dashboards = [
    "open-defect-load",
    "created-resolved",
    "priority",
    "aging",
    "priority-aging",
    "resolution-speed",
    "fix-quality",
    "resolution-outcome",
    "hotspot-concentration",
    "leakage-risk",
    "player-facing",
  ];

  for (const mode of ["DEV", "LIVE"]) {
    for (const dashboard of dashboards) {
      assert.equal(resolveReaderDashboardRoute({
        readerGame: "wheel-of-fortune",
        readerEnabled: false,
        dashboard,
        mode,
      }), null, `${dashboard} (${mode}) must retain the legacy route when Reader is disabled`);
      assert.equal(getReaderUnsupportedDashboardReason({
        readerGame: "wheel-of-fortune",
        readerEnabled: false,
        dashboard,
        mode,
      }), null, `${dashboard} (${mode}) must not show a Reader-only unavailable state in legacy mode`);
    }
  }
});

test("Scrabble 2.0 legacy mode leaves every dashboard on the existing Project Q route", () => {
  const dashboards = [
    "open-defect-load",
    "created-resolved",
    "priority",
    "aging",
    "priority-aging",
    "resolution-speed",
    "fix-quality",
    "resolution-outcome",
    "hotspot-concentration",
    "leakage-risk",
    "player-facing",
  ];

  for (const mode of ["DEV", "LIVE"]) {
    for (const dashboard of dashboards) {
      assert.equal(resolveReaderDashboardRoute({
        readerGame: "scrabble-2",
        readerEnabled: false,
        dashboard,
        mode,
      }), null, `${dashboard} (${mode}) must use the legacy route when Reader is disabled`);
      assert.equal(getReaderUnsupportedDashboardReason({
        readerGame: "scrabble-2",
        readerEnabled: false,
        dashboard,
        mode,
      }), null, `${dashboard} (${mode}) must not show a Reader-only unavailable state in legacy mode`);
    }
  }
});

test("Scrabble 2.0 Reader mode declares unsupported facts instead of using legacy data", () => {
  const unsupported = [
    ["hotspot-concentration", "Project Reader does not provide Scrabble 2.0 Game Area facts."],
    ["player-facing", "Project Reader does not provide Scrabble 2.0 player-facing facts."],
    ["resolution-outcome", "Resolution Outcome Health is currently available for DEV only."],
  ];

  for (const [dashboard, message] of unsupported) {
    assert.equal(resolveReaderDashboardRoute({
      readerGame: "scrabble-2",
      readerEnabled: true,
      dashboard,
      mode: "LIVE",
    }), null, `${dashboard} must not be routed to a legacy provider`);
    assert.equal(getReaderUnsupportedDashboardReason({
      readerGame: "scrabble-2",
      readerEnabled: true,
      dashboard,
      mode: "LIVE",
    }), message);
  }
});
