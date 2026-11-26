// TEST SUPPORT ONLY: production code enters Project Reader through
// reader-gateway.mjs. These helpers exist solely to inject deterministic raw
// source fixtures into contract tests without using real credentials.
import {
  createJiraSource,
  getGameCapabilityVersion,
  getGameRequestDefinition,
  requestAverageCycleTime,
  requestCycleTimeFacts,
  requestGameAreas,
  requestIssueFacts,
  requestIssueHistory,
  requestInterpretedIssues,
  requestLifecycleFacts,
  requestIssues,
  requestReleaseIssueSubset,
  requestReleases,
  translateIssueLifecycleEvents,
} from "../Project Reader/src/index.js";

export const STUMBLE_GUYS_READER_PROJECT_KEY = "SPACE";
export const STUMBLE_GUYS_READER_CAPABILITY_VERSION = getGameCapabilityVersion("stumble-guys");
const game = "stumble-guys";

/** Test-only injected-source helpers. Production code uses reader-gateway.mjs. */
export async function requestStumbleGuysIssuesForTesting({
  context,
  searchPage = null,
  useCase = "quality-issues",
  includeResolved = false,
  resolvedSince = null,
  asOf = null,
}) {
  return requestIssues({
    game: "stumble-guys",
    useCase,
    context,
    includeResolved,
    resolvedSince,
    asOf,
    // SPACE has a large unresolved backlog. A larger transport page reduces
    // round-trips without changing Reader's eligibility or DEV/LIVE rules.
    pageSize: 500,
  }, searchPage ? createJiraSource({ searchPage }) : undefined);
}

/**
 * Reader supplies bounded, factual cycle-time totals. Project Q may derive
 * presentation averages from those totals but never reconstructs timestamps.
 */
export async function requestStumbleGuysCycleTimeFactsForTesting({
  context,
  from,
  to,
  timezone = "Europe/Madrid",
  granularity = "day",
  classificationPerspective = "CURRENT",
  includeIssueKeys = false,
  pageSize = 500,
  searchPage = null,
}) {
  return requestCycleTimeFacts({
    game: "stumble-guys",
    context,
    from,
    to,
    timezone,
    granularity,
    classificationPerspective,
    includeIssueKeys,
    pageSize,
  }, searchPage ? createJiraSource({ searchPage }) : undefined);
}


/**
 * Project Reader owns release catalog interpretation, including LIVE/DEV
 * eligibility and historical release-state provenance.
 */
export function requestStumbleGuysReleasesForTesting({
  context,
  sourceVersions,
  lockdownDates,
  historicalVersionStates,
  asOf = null,
  historicalMode = "exact",
}) {
  return requestReleases({
    game: "stumble-guys",
    context,
    sourceVersions,
    lockdownDates,
    historicalVersionStates,
    asOf,
    historicalMode,
  });
}


/**
 * Generic, aggregate-only factual history. Reader owns the issue scope,
 * DEV/LIVE context, criticality, age-bucket and Game Area translations.
 * Project Q deliberately supplies only the authorised Jira transport.
 */
export async function requestStumbleGuysIssueFactsForTesting({
  context,
  from,
  to,
  timezone = "Europe/Madrid",
  classificationPerspective = "CURRENT",
  granularity = "day",
  metrics = ["open", "created", "resolved", "priority", "criticality"],
  ageBuckets = [],
  gameAreaIds = null,
  includeIssueKeys = false,
  pageSize = 500,
  searchPage = null,
  fetchVersions = null,
  fetchLockdownDates = null,
  fetchGameAreas = null,
}) {
  return requestIssueFacts({
    game: "stumble-guys",
    context,
    from,
    to,
    granularity,
    timezone,
    classificationPerspective,
    metrics,
    ageBuckets,
    gameAreaIds,
    includeIssueKeys,
    pageSize,
  }, searchPage ? createJiraSource({ searchPage, fetchVersions, fetchLockdownDates, fetchGameAreas }) : undefined);
}

/** Reader owns workflow interpretation and lifecycle event selection. */
export async function requestStumbleGuysLifecycleFactsForTesting({
  context,
  from,
  to,
  timezone = "Europe/Madrid",
  granularity = "day",
  metrics = ["completed", "reopened", "timeToReopen"],
  classificationPerspective = "CURRENT",
  includeIssueKeys = false,
  pageSize = 500,
  changelogPageSize = 100,
  searchPage = null,
  fetchIssueChangelog = null,
}) {
  return requestLifecycleFacts({
    game: "stumble-guys",
    context,
    from,
    to,
    timezone,
    granularity,
    metrics,
    classificationPerspective,
    includeIssueKeys,
    pageSize,
    changelogPageSize,
  }, searchPage ? createJiraSource({ searchPage, fetchIssueChangelog }) : undefined);
}

/**
 * Creates one Reader source for all milestone-cohort requests. Its transport
 * page cache avoids re-reading the same selected-release Jira result for the
 * pre-release and per-day post-release cohort requests.
 */
export function createStumbleGuysReleaseSubsetRequesterForTesting({ searchPage = null, fetchVersions = null, fetchLockdownDates = null, fetchHistoricalVersionStates = null, historicalVersionStates = [] } = {}) {
  const source = searchPage ? createJiraSource({ searchPage, fetchVersions, fetchLockdownDates, fetchHistoricalVersionStates }) : undefined;
  return ({ releaseId, cohort, asOf = null, historicalMode = "last-known" }) => (
    requestReleaseIssueSubset({
      game: "stumble-guys",
      releaseId,
      cohort,
      asOf,
      historicalMode,
      historicalVersionStates,
      pageSize: 500,
    }, source)
  );
}

// Compatibility helpers are intentionally unused by Project Q's application
// code. Reader remains the only supported production source owner; these are
// retained solely for injected-source adapter tests during the transition.
export function translateStumbleGuysLifecycleEventsForTesting(issue, window) {
  return translateIssueLifecycleEvents({ game, issue, ...window });
}

export async function requestAverageCycleTimeForTesting({ game: requestedGame, context, searchPage, from = null, to = null, timezone = null }) {
  return requestAverageCycleTime({ game: requestedGame, context, from, to, timezone, pageSize: 500 }, createJiraSource({ searchPage }));
}

export async function requestStumbleGuysIssueHistoryForTesting({ context, from, to, searchPage, fetchVersions, fetchLockdownDates, timezone = "Europe/Madrid", classificationPerspective = "CURRENT", pageSize = 500 }) {
  return requestIssueHistory({
    game, context, from, to, granularity: "day", metrics: ["open", "created", "resolved", "priority", "criticality"], timezone, classificationPerspective, pageSize,
  }, createJiraSource({ searchPage, fetchVersions, fetchLockdownDates }));
}

export async function requestStumbleGuysGameAreasForTesting({ fetchGameAreas, includeInactive = false }) {
  return requestGameAreas({ game, includeInactive }, createJiraSource({ searchPage: async () => ({ issues: [], isLast: true }), fetchGameAreas }));
}

export function requestStumbleGuysInterpretedIssuesForTesting({ context, sourceIssues, includeResolved = false, asOf = null, historicalVersionStates = [], historicalMode = "exact" }) {
  return requestInterpretedIssues({ game, context, includeResolved, sourceIssues, translationOptions: { asOf, historicalVersionStates, historicalMode } });
}

export function getStumbleGuysReaderRequestDefinitionForTesting(request = {}) {
  return getGameRequestDefinition({ game, ...request });
}

export function summarizeReaderIssues(response) {
  const all = [...response.issues, ...response.unclassifiedIssues];
  const counts = { DEV: 0, LIVE: 0, UNKNOWN: 0 };
  const keys = { DEV: [], LIVE: [], UNKNOWN: [] };

  for (const issue of all) {
    const environment = issue.environment;
    if (Object.hasOwn(counts, environment)) {
      counts[environment] += 1;
      keys[environment].push(issue.source.issueKey);
    }
  }

  return { counts, keys };
}

