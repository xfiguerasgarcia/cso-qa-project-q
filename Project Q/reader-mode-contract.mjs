/**
 * Project Q's internal contract for Reader-backed data retrieval.
 *
 * Reader owns source access and all source interpretation. Project Q sends
 * only a game identifier plus factual filters, then owns KPI calculations and
 * presentation. Keeping this contract separate from the adapter makes the
 * same integration path reusable by every game that opts into Reader mode.
 */
export const READER_MODE_CONTRACT_VERSION = "project-q-reader-mode.v1";

export const READER_MODE_OPERATIONS = Object.freeze({
  SOURCE_STATUS: "source-status",
  PRIORITY_DIMENSIONS: "priority-dimensions",
  RELEASES: "releases",
  RELEASE_ISSUE_SUBSET: "release-issue-subset",
  ISSUES: "issues",
  ISSUE_FACTS: "issue-facts",
  CYCLE_TIME_FACTS: "cycle-time-facts",
  LIFECYCLE_FACTS: "lifecycle-facts",
  GAME_AREAS: "game-areas",
});

export const READER_MODE_BOUNDARIES = Object.freeze({
  readerOwns: Object.freeze([
    "source access",
    "Jira queries and field mappings",
    "issue eligibility",
    "DEV/LIVE classification",
    "priority, criticality, lifecycle, release and Game Area translation",
  ]),
  projectQOwns: Object.freeze([
    "KPI formulae",
    "thresholds and ratings",
    "health-card and dashboard presentation",
  ]),
});

const CONTEXTS = new Set(["DEV", "LIVE", "ALL"]);
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const FORBIDDEN_SOURCE_FIELDS = new Set([
  "jql",
  "projectKey",
  "jiraProjectKey",
  "searchPage",
  "fetchVersions",
  "fetchLockdownDates",
  "fetchHistoricalVersionStates",
  "fetchGameAreas",
  "fetchIssueChangelog",
  "jiraSource",
]);

function assertNoSourceImplementation(request) {
  for (const field of FORBIDDEN_SOURCE_FIELDS) {
    if (request[field] !== undefined) {
      throw new Error(`Reader-mode ${request.operation} requests must not include ${field}; Project Reader owns source access and interpretation.`);
    }
  }
}

function normalizeGame(game) {
  if (typeof game !== "string" || !game.trim()) {
    throw new Error("Reader-mode requests require a non-empty Reader game identifier.");
  }
  return game.trim();
}

function normalizeContext(context, { required = true } = {}) {
  if (context == null && !required) return undefined;
  const normalized = String(context || "").trim().toUpperCase();
  if (!CONTEXTS.has(normalized)) {
    throw new Error(`Reader-mode requests require context DEV, LIVE, or ALL; received ${context ?? "none"}.`);
  }
  return normalized;
}

function normalizeDate(value, field, { required = false } = {}) {
  if (value == null && !required) return null;
  if (typeof value !== "string" || !DATE_KEY_PATTERN.test(value)) {
    throw new Error(`Reader-mode ${field} must be a YYYY-MM-DD date.`);
  }
  return value;
}

function normalizeWindow({ from, to }, { required = false } = {}) {
  const normalizedFrom = normalizeDate(from, "from", { required });
  const normalizedTo = normalizeDate(to, "to", { required });
  if ((normalizedFrom == null) !== (normalizedTo == null)) {
    throw new Error("Reader-mode date windows require both from and to, or neither.");
  }
  if (normalizedFrom && normalizedFrom > normalizedTo) {
    throw new Error("Reader-mode date window from must not be after to.");
  }
  return { from: normalizedFrom, to: normalizedTo };
}

/**
 * Creates a transport-neutral request for the shared Reader gateway.
 * This deliberately accepts no Jira transport, JQL, project key, or
 * game-specific field configuration.
 */
export function createReaderModeRequest({ operation, game, context, from, to, ...request }) {
  if (!Object.values(READER_MODE_OPERATIONS).includes(operation)) {
    throw new Error(`Unsupported Reader-mode operation: ${operation}.`);
  }

  const normalized = {
    operation,
    game: normalizeGame(game),
    ...request,
  };

  if (context !== undefined) normalized.context = normalizeContext(context);
  const window = normalizeWindow({ from, to });
  if (window.from) Object.assign(normalized, window);
  assertNoSourceImplementation(normalized);
  return Object.freeze(normalized);
}

export function createReaderModeFactRequest({ operation, game, context, from, to, ...request }) {
  const normalized = createReaderModeRequest({ operation, game, context, from, to, ...request });
  if (!normalized.context || normalized.context === "ALL") {
    throw new Error(`Reader-mode ${operation} facts require a DEV or LIVE context.`);
  }
  if (!normalized.from || !normalized.to) {
    throw new Error(`Reader-mode ${operation} facts require a bounded from/to window.`);
  }
  return normalized;
}

export function createReaderModeReleaseSubsetRequest({ game, releaseId, cohort, asOf = null, pageSize = 500 }) {
  if (typeof releaseId !== "string" && typeof releaseId !== "number") {
    throw new Error("Reader-mode release-subset requests require a releaseId.");
  }
  if (typeof cohort !== "string" || !cohort.trim()) {
    throw new Error("Reader-mode release-subset requests require a cohort.");
  }
  return createReaderModeRequest({
    operation: READER_MODE_OPERATIONS.RELEASE_ISSUE_SUBSET,
    game,
    releaseId: String(releaseId),
    cohort,
    asOf: normalizeDate(asOf, "asOf"),
    pageSize,
  });
}

/** Removes Project Q's internal operation tag before calling Reader's API. */
export function toReaderRequestPayload({ operation, ...request }) {
  return request;
}
