/**
 * Project Q's dashboard-level Reader routing registry.
 *
 * This maps generic dashboard needs to games that currently provide the
 * required Reader facts. It does not contain Jira rules, KPI calculations, or
 * chart transformations; those remain in Reader and Project Q respectively.
 */
const ALL_READER_DASHBOARDS = Object.freeze([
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
]);

const ROUTES = Object.freeze({
  "stumble-guys": Object.freeze({
    dashboards: new Set([...ALL_READER_DASHBOARDS, "player-facing"]),
  }),
  "dice-with-buddies": Object.freeze({
    dashboards: new Set(ALL_READER_DASHBOARDS),
  }),
  // Reader currently publishes all factual Scrabble GO dashboard inputs except
  // Game Areas and player-facing classification. Unsupported facts must stay
  // explicit in Reader mode; Q must never fall back to its legacy Jira path.
  "scrabble-go": Object.freeze({
    dashboards: new Set(ALL_READER_DASHBOARDS.filter((dashboard) => dashboard !== "hotspot-concentration")),
  }),
  // Scrabble 2.0 uses the same Reader factual contract as Scrabble GO while
  // retaining a separate game identifier and source profile in Reader.
  "scrabble-2": Object.freeze({
    dashboards: new Set(ALL_READER_DASHBOARDS.filter((dashboard) => dashboard !== "hotspot-concentration")),
  }),
  // Wheel of Fortune uses the same generic factual routes. Reader has not
  // published Game Area or player-facing facts for this game.
  "wheel-of-fortune": Object.freeze({
    dashboards: new Set(ALL_READER_DASHBOARDS.filter((dashboard) => dashboard !== "hotspot-concentration")),
  }),
});

// A missing Reader fact is different from a disabled Reader source. These
// messages are a public Project Q routing contract: callers can present an
// honest unavailable state instead of attempting the legacy implementation.
const UNSUPPORTED_READER_FACTS = Object.freeze({
  "dice-with-buddies": Object.freeze({
    "player-facing": "Project Reader does not provide Dice with Buddies player-facing facts.",
    "resolution-outcome:LIVE": "Resolution Outcome Health is currently available for DEV only.",
  }),
  "scrabble-go": Object.freeze({
    "hotspot-concentration": "Project Reader does not provide Scrabble GO Game Area facts.",
    "player-facing": "Project Reader does not provide Scrabble GO player-facing facts.",
    "resolution-outcome:LIVE": "Resolution Outcome Health is currently available for DEV only.",
  }),
  "scrabble-2": Object.freeze({
    "hotspot-concentration": "Project Reader does not provide Scrabble 2.0 Game Area facts.",
    "player-facing": "Project Reader does not provide Scrabble 2.0 player-facing facts.",
    "resolution-outcome:LIVE": "Resolution Outcome Health is currently available for DEV only.",
  }),
  "wheel-of-fortune": Object.freeze({
    "hotspot-concentration": "Project Reader does not provide Wheel of Fortune Game Area facts.",
    "player-facing": "Project Reader does not provide Wheel of Fortune player-facing facts.",
    "leakage-risk:DEV": "Project Reader does not provide Wheel of Fortune DEV leakage evidence.",
    "resolution-outcome:LIVE": "Resolution Outcome Health is currently available for DEV only.",
  }),
  "stumble-guys": Object.freeze({
    "leakage-risk:DEV": "Project Reader does not provide an approved Stumble Guys DEV leakage policy.",
    "resolution-outcome:LIVE": "Project Reader provides Stumble Guys Resolution Outcome facts for DEV only.",
  }),
});

export function resolveReaderDashboardRoute({ readerGame, readerEnabled, dashboard, mode }) {
  if (!readerEnabled) return null;
  const normalizedMode = String(mode || "").toUpperCase();
  if (!["DEV", "LIVE"].includes(normalizedMode)) return null;
  const unsupported = UNSUPPORTED_READER_FACTS[readerGame];
  if (unsupported?.[`${dashboard}:${normalizedMode}`] || unsupported?.[dashboard]) return null;
  const route = ROUTES[readerGame];
  if (!route?.dashboards.has(dashboard)) return null;
  return Object.freeze({ provider: readerGame, dashboard, mode: normalizedMode });
}

export function getReaderDashboardSupport(readerGame) {
  const route = ROUTES[readerGame];
  return route ? [...route.dashboards].sort() : [];
}

export function getReaderUnsupportedDashboardReason({ readerGame, readerEnabled, dashboard, mode }) {
  if (!readerEnabled) return null;
  const normalizedMode = String(mode || "").toUpperCase();
  const unsupported = UNSUPPORTED_READER_FACTS[readerGame];
  if (!unsupported) return null;
  return unsupported[`${dashboard}:${normalizedMode}`] || unsupported[dashboard] || null;
}
