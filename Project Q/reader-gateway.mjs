import {
  getConfiguredSourceStatus,
  requestCycleTimeFacts,
  requestGameAreas,
  requestIssueFacts,
  requestIssues,
  requestLifecycleFacts,
  requestPriorityDimensions,
  requestReleaseIssueSubset,
  requestReleases,
} from "../Project Reader/src/index.js";
import {
  READER_MODE_OPERATIONS,
  createReaderModeFactRequest,
  createReaderModeReleaseSubsetRequest,
  createReaderModeRequest,
  toReaderRequestPayload,
} from "./reader-mode-contract.mjs";

/**
 * The sole shared gateway from Project Q into Project Reader's public,
 * game-agnostic APIs. This module accepts factual requests only; it contains
 * no Jira transport, JQL, project key, or game-specific field knowledge.
 */
export function getReaderSourceStatus(game) {
  const request = createReaderModeRequest({
    operation: READER_MODE_OPERATIONS.SOURCE_STATUS,
    game,
  });
  return getConfiguredSourceStatus({ game: request.game });
}

export function getReaderPriorityDimensions(game) {
  const request = createReaderModeRequest({
    operation: READER_MODE_OPERATIONS.PRIORITY_DIMENSIONS,
    game,
  });
  return requestPriorityDimensions({ game: request.game });
}

export function getReaderReleases({ game, context, asOf = null, historicalMode = "exact" }) {
  const request = createReaderModeRequest({
    operation: READER_MODE_OPERATIONS.RELEASES,
    game,
    context,
    asOf,
    historicalMode,
  });
  return requestReleases(toReaderRequestPayload(request));
}

export function getReaderReleaseIssueSubset({ game, releaseId, cohort, asOf = null, pageSize = 500 }) {
  const request = createReaderModeReleaseSubsetRequest({ game, releaseId, cohort, asOf, pageSize });
  return requestReleaseIssueSubset(toReaderRequestPayload(request));
}

export async function getReaderIssues({ game, context, useCase = "quality-issues", includeResolved = false, resolvedSince = null, asOf = null, pageSize = 500 }) {
  const request = createReaderModeRequest({
    operation: READER_MODE_OPERATIONS.ISSUES,
    game,
    context,
    useCase,
    includeResolved,
    resolvedSince,
    asOf,
    pageSize,
  });
  return requestIssues(toReaderRequestPayload(request));
}

export async function getReaderIssueFacts({ game, context, from, to, timezone = "Europe/Madrid", granularity = "day", metrics, ageBuckets = [], gameAreaIds = null, classificationPerspective = "CURRENT", includeIssueKeys = false, pageSize = 500 }) {
  const request = createReaderModeFactRequest({
    operation: READER_MODE_OPERATIONS.ISSUE_FACTS,
    game,
    context,
    from,
    to,
    timezone,
    granularity,
    metrics,
    ageBuckets,
    gameAreaIds,
    classificationPerspective,
    includeIssueKeys,
    pageSize,
  });
  return requestIssueFacts(toReaderRequestPayload(request));
}

export async function getReaderCycleTimeFacts({ game, context, from, to, timezone = "Europe/Madrid", granularity = "day", classificationPerspective = "CURRENT", includeIssueKeys = false, pageSize = 500 }) {
  const request = createReaderModeFactRequest({
    operation: READER_MODE_OPERATIONS.CYCLE_TIME_FACTS,
    game,
    context,
    from,
    to,
    timezone,
    granularity,
    classificationPerspective,
    includeIssueKeys,
    pageSize,
  });
  return requestCycleTimeFacts(toReaderRequestPayload(request));
}

export async function getReaderLifecycleFacts({ game, context, from, to, timezone = "Europe/Madrid", granularity = "day", metrics, classificationPerspective = "CURRENT", includeIssueKeys = false, pageSize = 500, changelogPageSize = 100 }) {
  const request = createReaderModeFactRequest({
    operation: READER_MODE_OPERATIONS.LIFECYCLE_FACTS,
    game,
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
  });
  return requestLifecycleFacts(toReaderRequestPayload(request));
}

export async function getReaderGameAreas({ game, includeInactive = false }) {
  const request = createReaderModeRequest({
    operation: READER_MODE_OPERATIONS.GAME_AREAS,
    game,
    includeInactive,
  });
  return requestGameAreas(toReaderRequestPayload(request));
}
