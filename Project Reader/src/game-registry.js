import { validateWorkstreamRequest, withWorkstreamEvidence } from "./workstreams.js";
import { requestStumbleGuysWorkstreams, createStumbleGuysWorkstreamFilter } from "./games/stumble-guys-workstreams.js";
import { unavailableMajorRelease } from "./latest-major-release.js";
import { STUMBLE_GUYS_SPACE } from "./config/stumble-guys.js";
import { STFC } from "./config/stfc.js";
import { tripeaksAdapter } from "./games/tripeaks.js";
import { STFC_CAPABILITIES, STFC_CAPABILITY_VERSION, getStfcReleaseTimelineRecords, getStfcRequestDefinition, requestStfcReleases, translateStfcIssue } from "./games/stfc.js";
import { translateStumbleGuysIssue } from "./games/stumble-guys.js";
import {
  STUMBLE_GUYS_SPACE_CAPABILITIES,
  STUMBLE_GUYS_SPACE_CAPABILITY_VERSION,
  getStumbleGuysRequestDefinition,
  translateCycleTime,
  translateLifecycleEvents,
  translateResolutionOutcome,
} from "./games/stumble-guys-space-capabilities.js";
import { selectStumbleGuysLatestMajorRelease, getStumbleGuysReleaseTimelineRecords, requestStumbleGuysReleaseIssueSubset, requestStumbleGuysReleaseIssues, requestStumbleGuysReleases } from "./games/stumble-guys-releases.js";
import { requestStumbleGuysIssueHistory } from "./games/stumble-guys-history.js";
import { requestStumbleGuysIssueFacts } from "./games/stumble-guys-facts.js";
import { requestStumbleGuysLifecycleFacts } from "./games/stumble-guys-lifecycle-facts.js";
import { requestStumbleGuysCycleTimeFacts } from "./games/stumble-guys-cycle-time-facts.js";
import { requestStumbleGuysGameAreas } from "./games/stumble-guys-game-areas.js";
import { requestStumbleGuysReleaseDeadlineFacts } from "./games/stumble-guys-release-deadline-facts.js";
import { DICE_WITH_BUDDIES } from "./config/dice-with-buddies.js";
import { DICE_WITH_BUDDIES_CAPABILITIES, DICE_WITH_BUDDIES_CAPABILITY_VERSION, getDiceWithBuddiesRequestDefinition, translateDiceLifecycleEvents } from "./games/dice-with-buddies-capabilities.js";
import { translateDiceWithBuddiesIssue } from "./games/dice-with-buddies.js";
import { requestDiceWithBuddiesGameAreas } from "./games/dice-with-buddies-game-areas.js";
import { requestDiceWithBuddiesReleaseDeadlineFacts } from "./games/dice-with-buddies-release-deadline-facts.js";
import { SCRABBLE_GO, SCRABBLE_2 } from "./config/scrabble.js";
import { WHEEL_OF_FORTUNE } from "./config/wheel-of-fortune.js";
import { scrabbleAdapter, wheelOfFortuneAdapter } from "./games/other-game-adapters.js";
import { createFactualApis } from "./games/generic-factual-apis.js";
import { selectDiceLatestMajorRelease, diceReleaseContext, getDiceWithBuddiesReleaseTimelineRecords, requestDiceWithBuddiesReleaseIssueSubset, requestDiceWithBuddiesReleases } from "./games/dice-with-buddies-releases.js";
import { getConfiguredSourceStatus as configuredSourceStatus, resolveConfiguredSource } from "./sources/configured-source.js";
import { getCapabilityManifest, getCapabilityManifestCatalog as getManifestCatalog, validateCapabilityManifest } from "./capability-manifests.js";
import { captureHistoricalVersionStateSnapshot as captureLedgerSnapshot, getHistoricalVersionStateCoverage as getLedgerCoverage, importHistoricalVersionStateRecords as importLedgerRecords } from "./historical-version-state-ledger.js";

/**
 * The public Reader surface selects an adapter by game. Adapter names and
 * Jira-field details stay private to this registry, so a consumer never needs
 * a game-specific function name or import path.
 */
const diceGetTranslationOptions = async ({ source, asOf }) => {
  const [sourceVersions, externalContext] = await Promise.all([source.fetchVersions({ game: DICE_WITH_BUDDIES.game }), source.fetchReleaseContext({ game: DICE_WITH_BUDDIES.game })]);
  const releaseContext = diceReleaseContext({ sourceVersions, externalContext, asOf });
  if (!releaseContext) throw new Error("Dice Asana/Jira selected release context is unavailable.");
  return { releaseContext };
};
const diceFactualApis = createFactualApis({ game: DICE_WITH_BUDDIES.game, timezone: DICE_WITH_BUDDIES.reportingTimezone, capabilityVersion: DICE_WITH_BUDDIES_CAPABILITY_VERSION, translateIssue: translateDiceWithBuddiesIssue, getRequestDefinition: getDiceWithBuddiesRequestDefinition, getTranslationOptions: diceGetTranslationOptions, translateLifecycleEvents: translateDiceLifecycleEvents, requestGameAreas: requestDiceWithBuddiesGameAreas, priorityDimensions: DICE_WITH_BUDDIES.priorityDimensions, playerFacingState: "UNSUPPORTED" });

const adapters = Object.freeze({
  stfc: Object.freeze({
    defaultReportingTimezone: STFC.reportingTimezone,
    capabilityVersion: STFC_CAPABILITY_VERSION,
    capabilities: STFC_CAPABILITIES,
    translateIssue: translateStfcIssue,
    getRequestDefinition: getStfcRequestDefinition,
    requestReleases: requestStfcReleases,
    getReleaseTimelineRecords: getStfcReleaseTimelineRecords,
  }),
  "stumble-guys": Object.freeze({
    defaultReportingTimezone: STUMBLE_GUYS_SPACE.reportingTimezone,
    capabilityVersion: STUMBLE_GUYS_SPACE_CAPABILITY_VERSION,
    capabilities: STUMBLE_GUYS_SPACE_CAPABILITIES,
    translateIssue: translateStumbleGuysIssue,
    getRequestDefinition: getStumbleGuysRequestDefinition,
    requestReleases: requestStumbleGuysReleases,
    requestWorkstreams: requestStumbleGuysWorkstreams,
    validateWorkstreamIds: (ids) => { createStumbleGuysWorkstreamFilter(ids); },
    requestLatestMajorRelease: selectStumbleGuysLatestMajorRelease,
    getReleaseTimelineRecords: getStumbleGuysReleaseTimelineRecords,
    requestReleaseIssues: requestStumbleGuysReleaseIssues,
    requestReleaseIssueSubset: requestStumbleGuysReleaseIssueSubset,
    requestReleaseDeadlineFacts: requestStumbleGuysReleaseDeadlineFacts,
    requestIssueHistory: requestStumbleGuysIssueHistory,
    requestIssueFacts: requestStumbleGuysIssueFacts,
    requestLifecycleFacts: requestStumbleGuysLifecycleFacts,
    requestCycleTimeFacts: requestStumbleGuysCycleTimeFacts,
    requestGameAreas: requestStumbleGuysGameAreas,
    translateCycleTime,
    translateLifecycleEvents,
    translateResolutionOutcome,
    needsLockdownDates: true,
    needsHistoricalVersionStates: true,
  }),
  "dice-with-buddies": Object.freeze({
    defaultReportingTimezone: DICE_WITH_BUDDIES.reportingTimezone,
    capabilityVersion: DICE_WITH_BUDDIES_CAPABILITY_VERSION,
    capabilities: DICE_WITH_BUDDIES_CAPABILITIES,
    translateIssue: translateDiceWithBuddiesIssue,
    getRequestDefinition: getDiceWithBuddiesRequestDefinition,
    requestReleases: requestDiceWithBuddiesReleases,
    requestLatestMajorRelease: selectDiceLatestMajorRelease,
    getReleaseTimelineRecords: getDiceWithBuddiesReleaseTimelineRecords,
    requestReleaseIssueSubset: requestDiceWithBuddiesReleaseIssueSubset,
    requestReleaseDeadlineFacts: requestDiceWithBuddiesReleaseDeadlineFacts,
    requestGameAreas: requestDiceWithBuddiesGameAreas,
    priorityDimensions: DICE_WITH_BUDDIES.priorityDimensions,
    translateCycleTime,
    translateLifecycleEvents: translateDiceLifecycleEvents,
    needsReleaseContext: true,
    getTranslationOptions: diceGetTranslationOptions,
    historicalIssueFields: ["Affects Version", "Affects Version/s", "Fix Version", "Fix Version/s"],
    ...diceFactualApis,
  }),
  "scrabble-go": Object.freeze(scrabbleAdapter(SCRABBLE_GO, "scrabble-go.v3")),
  "scrabble-2": Object.freeze(scrabbleAdapter(SCRABBLE_2, "scrabble-2.v3")),
  "wheel-of-fortune": Object.freeze(wheelOfFortuneAdapter),
  tripeaks: tripeaksAdapter,
});

export function getGameAdapter(game) {
  const adapter = adapters[game];
  if (!adapter) throw new RangeError(`Unsupported game: ${game}`);
  return adapter;
}

export function getSupportedGames() {
  return Object.keys(adapters);
}

export function getGameCapabilities(game) {
  return [...getGameAdapter(game).capabilities];
}

export function getGameCapabilityVersion(game) {
  return getGameAdapter(game).capabilityVersion;
}

/** Generic, safe, machine-readable contract for one game's Reader capabilities. */
export function getGameCapabilityManifest({ game } = {}) {
  const adapter = getGameAdapter(game);
  const manifest = getCapabilityManifest(game);
  const validation = validateCapabilityManifest(game, adapter);
  if (!validation.valid) throw new Error(`Capability manifest is out of sync for game: ${game}. ${validation.violations.join("; ")}`);
  return manifest;
}

/** Generic capability vocabulary and status definitions for contract tooling. */
export function getCapabilityManifestCatalog() {
  return getManifestCatalog();
}

export function requestPriorityDimensions({ game } = {}) {
  const dimensions = getGameAdapter(game).priorityDimensions;
  return { game, availability: Array.isArray(dimensions) ? "AVAILABLE" : "UNSUPPORTED", dimensions: Array.isArray(dimensions) ? dimensions.map((item) => ({ ...item })) : [], unavailableReasons: Array.isArray(dimensions) ? [] : ["This game has no validated Reader priority-dimension catalog."] };
}

export function getConfiguredSourceStatus({ game } = {}) {
  getGameAdapter(game);
  return configuredSourceStatus({ game });
}

/** Administrative Reader APIs for durable raw historical version-state evidence. */
export async function captureHistoricalVersionStateSnapshot({ game, ...request } = {}, source) {
  return captureLedgerSnapshot({ game, ...request, source: source ?? await resolveConfiguredSource({ game }) });
}
export async function importHistoricalVersionStateRecords({ game, ...request } = {}) {
  return importLedgerRecords({ game, ...request });
}
export async function getHistoricalVersionStateCoverage({ game, ...request } = {}) {
  return getLedgerCoverage({ game, ...request });
}

export function getGameRequestDefinition({ game, ...request } = {}) {
  return getGameAdapter(game).getRequestDefinition(request);
}

export function requestReleases({ game, ...request } = {}, source) {
  const adapter = getGameAdapter(game);
  if (request.sourceVersions) return adapter.requestReleases(request);
  return (source ? Promise.resolve(source) : resolveConfiguredSource({ game })).then(async (resolved) => {
    const [sourceVersions, lockdownDates, historicalVersionStates, externalContext] = await Promise.all([
      resolved.fetchVersions({ game }), adapter.needsLockdownDates ? resolved.fetchLockdownDates({ game }) : Promise.resolve([]), request.historicalVersionStates ?? (adapter.needsHistoricalVersionStates ? resolved.fetchHistoricalVersionStates({ game }) : Promise.resolve([])), adapter.needsReleaseContext && typeof resolved.fetchReleaseContext === "function" ? resolved.fetchReleaseContext({ game }) : Promise.resolve(null),
    ]);
    const releaseContext = typeof adapter.getTranslationOptions === "function" ? (await adapter.getTranslationOptions({ source: { ...resolved, fetchVersions: async () => sourceVersions, fetchReleaseContext: async () => externalContext }, asOf: request.asOf })).releaseContext : null;
    return adapter.requestReleases({ ...request, sourceVersions, lockdownDates, historicalVersionStates, externalContext, releaseContext });
  }).catch((error) => ({ contractVersion: "1.0", game, request: { context: request.context ?? null, asOf: request.asOf ?? null }, availability: "UNAVAILABLE", releases: [], ineligibleReleases: [], unclassifiedReleases: [], unavailableReasons: [`Release source is unavailable: ${error.message}`] }));
}

export async function getGameTranslationOptions({ game, source, asOf = null } = {}) {
  const adapter = getGameAdapter(game);
  return typeof adapter.getTranslationOptions === "function" ? adapter.getTranslationOptions({ source, asOf }) : {};
}

/** Strict current-only major release API; never delegates to latest-release selection. */
export async function requestLatestMajorRelease(request = {}, source) {
  if (!request || typeof request !== "object" || Array.isArray(request)) throw new TypeError("requestLatestMajorRelease requires an object.");
  const extra = Object.keys(request).filter((key) => key !== "game");
  if (extra.length) throw new TypeError(`Unsupported requestLatestMajorRelease parameters: ${extra.join(", ")}`);
  if (typeof request.game !== "string") throw new TypeError("game is required.");
  const { game } = request;
  const adapter = getGameAdapter(game);
  if (!adapter.capabilities.includes("latest-major-release") || typeof adapter.requestLatestMajorRelease !== "function") return unavailableMajorRelease(game, "Latest major release capability is unavailable for this game.");
  try {
    const resolved = source ?? await resolveConfiguredSource({ game });
    const [sourceVersions, externalContext] = await Promise.all([resolved.fetchVersions({ game }), adapter.needsReleaseContext ? resolved.fetchReleaseContext({ game }) : Promise.resolve(null)]);
    return adapter.requestLatestMajorRelease({ sourceVersions, externalContext });
  } catch {
    return unavailableMajorRelease(game, "Latest major release source is unavailable.");
  }
}

/** Returns the latest eligible live release by Reader-owned release date. */
export async function requestLatestRelease({ game, asOf = null, historicalMode = "exact" } = {}, source) {
  let catalog;
  try { catalog = await requestReleases({ game, context: "LIVE", asOf, historicalMode }, source); }
  catch (error) { return { game, availability: "UNAVAILABLE", release: null, evidence: { selectionPolicy: "Latest eligible LIVE release by releaseDate." }, unavailableReasons: ["Release catalog source is unavailable."] }; }
  const candidates = catalog.releases.filter((release) => typeof release.releaseDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(release.releaseDate));
  if (!candidates.length) return { game, availability: "UNAVAILABLE", release: null, evidence: { selectionPolicy: "Latest eligible LIVE release by releaseDate." }, unavailableReasons: ["No eligible live release with a valid release date is available."] };
  candidates.sort((a, b) => b.releaseDate.localeCompare(a.releaseDate) || String(b.id).localeCompare(String(a.id)));
  return { game, availability: "AVAILABLE", release: candidates[0], evidence: { selectionPolicy: "Latest eligible LIVE release by releaseDate.", catalogContext: "LIVE" }, unavailableReasons: [] };
}

/** Reader-owned dated release list for any configured game source. */
export async function requestReleaseTimeline({ game, from, to, asOf = null, timezone = null } = {}, source) {
  const adapter = getGameAdapter(game);
  if (!date(from) || !date(to) || from > to) return { game, window: { from: from ?? null, to: to ?? null, asOf: asOf ?? null, timezone: timezone ?? adapter.defaultReportingTimezone }, availability: "UNAVAILABLE", releases: [], unavailableReasons: ["from and to must be YYYY-MM-DD, with from on or before to."] };
  const reportingTimezone = timezone ?? adapter.defaultReportingTimezone;
  const effectiveAsOf = asOf ?? todayInTimeZone(reportingTimezone);
  if (!date(effectiveAsOf)) return { game, window: { from, to, asOf: effectiveAsOf, timezone: reportingTimezone }, availability: "UNAVAILABLE", releases: [], unavailableReasons: ["asOf must be YYYY-MM-DD."] };
  try {
    const resolved = source ?? await resolveConfiguredSource({ game });
    const [sourceVersions, externalContext] = await Promise.all([
      resolved.fetchVersions({ game }),
      adapter.needsReleaseContext && typeof resolved.fetchReleaseContext === "function" ? resolved.fetchReleaseContext({ game }) : Promise.resolve(null),
    ]);
    if (typeof adapter.getReleaseTimelineRecords !== "function") throw new TypeError("Adapter does not provide an authoritative release timeline.");
    const provider = adapter.getReleaseTimelineRecords({ sourceVersions, externalContext, asOf: effectiveAsOf });
    if (provider?.availability !== "AVAILABLE") return { game, window: { from, to, asOf: effectiveAsOf, timezone: reportingTimezone }, availability: "UNAVAILABLE", releases: [], evidence: { releaseProvider: provider?.evidence ?? null }, unavailableReasons: provider?.unavailableReasons ?? ["Authoritative release timeline is unavailable."] };
    const dated = provider.records
      .map((record) => ({ ...record, releaseDate: dateOnly(record?.releaseDate) }))
      .filter((record) => record.releaseDate && record.releaseDate >= from && record.releaseDate <= to);
    const releasedDates = dated.filter((version) => version.releaseDate <= effectiveAsOf).map((version) => version.releaseDate);
    const latestDate = releasedDates.length ? releasedDates.sort().at(-1) : null;
    const releases = dated.sort((a, b) => a.releaseDate.localeCompare(b.releaseDate) || String(a.id).localeCompare(String(b.id))).map((record) => ({
      id: record.id ?? null, name: record.name ?? null, releaseDate: record.releaseDate, lockdownDate: record.lockdownDate ?? null,
      status: record.releaseDate > effectiveAsOf ? "NOT_RELEASED" : record.releaseDate === latestDate ? "LIVE" : "RELEASED",
      evidence: [...(record.evidence ?? []), { sourceField: "Timeline asOf", observedValue: effectiveAsOf, interpretation: "APPLIED" }],
    }));
    return { game, window: { from, to, asOf: effectiveAsOf, timezone: reportingTimezone }, availability: "AVAILABLE", releases, evidence: { selectionPolicy: "Adapter-owned authoritative dated releases inside the requested window; latest date on or before asOf is LIVE.", releaseProvider: provider.evidence }, unavailableReasons: [] };
  } catch {
    return { game, window: { from, to, asOf: effectiveAsOf, timezone: reportingTimezone }, availability: "UNAVAILABLE", releases: [], unavailableReasons: ["Release timeline source is unavailable."] };
  }
}
function date(value) { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value); }
function dateOnly(value) { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null; }
function todayInTimeZone(timezone) { const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()); const part = (type) => parts.find((item) => item.type === type)?.value; return `${part("year")}-${part("month")}-${part("day")}`; }

export function requestReleaseIssues({ game, ...request } = {}) {
  return getGameAdapter(game).requestReleaseIssues(request);
}

/** Reader-owned discovery; consumers never construct workstream rules. */
export function requestWorkstreams(request = {}) {
  if (!request || typeof request !== "object" || Array.isArray(request) || Object.keys(request).some((key) => key !== "game")) throw new TypeError("requestWorkstreams accepts only { game }.");
  if (typeof request.game !== "string") throw new TypeError("game is required.");
  const adapter = getGameAdapter(request.game);
  return typeof adapter.requestWorkstreams === "function" ? adapter.requestWorkstreams() : { game: request.game, availability: "UNAVAILABLE", workstreams: [], unavailableReasons: ["No validated workstream taxonomy is registered for this game."], evidence: {} };
}

export async function requestReleaseIssueSubset({ game, ...request } = {}, source) {
  const adapter = getGameAdapter(game);
  if (typeof adapter.requestReleaseIssueSubset !== "function") throw new RangeError(`Release issue subsets are not configured for game: ${game}`);
  validateWorkstreamRequest(adapter, game, request.workstreamIds);
  const result = await adapter.requestReleaseIssueSubset(request, source ?? await resolveConfiguredSource({ game }));
  return withWorkstreamEvidence(result, adapter, request.workstreamIds);
}

/** Factual selected-release completion state at a Reader-owned milestone. */
export async function requestReleaseDeadlineFacts({ game, ...request } = {}, source) {
  const adapter = getGameAdapter(game);
  if (typeof adapter.requestReleaseDeadlineFacts !== "function") throw new RangeError(`Release deadline facts are not configured for game: ${game}`);
  validateWorkstreamRequest(adapter, game, request.workstreamIds);
  const result = await adapter.requestReleaseDeadlineFacts(request, source ?? await resolveConfiguredSource({ game }));
  return withWorkstreamEvidence(result, adapter, request.workstreamIds);
}

export async function requestIssueHistory({ game, ...request } = {}, source) {
  const adapter = getGameAdapter(game);
  if (typeof adapter.requestIssueHistory !== "function") throw new RangeError(`Issue history is not configured for game: ${game}`);
  return adapter.requestIssueHistory(request, source ?? await resolveConfiguredSource({ game }));
}

export async function requestIssueFacts({ game, ...request } = {}, source) {
  const adapter = getGameAdapter(game);
  if (typeof adapter.requestIssueFacts !== "function") throw new RangeError(`Issue facts are not configured for game: ${game}`);
  validateWorkstreamRequest(adapter, game, request.workstreamIds);
  const result = await adapter.requestIssueFacts(request, source ?? await resolveConfiguredSource({ game }));
  return withWorkstreamEvidence(result, adapter, request.workstreamIds);
}

export async function requestLifecycleFacts({ game, ...request } = {}, source) {
  const adapter = getGameAdapter(game);
  if (typeof adapter.requestLifecycleFacts !== "function") throw new RangeError(`Lifecycle facts are not configured for game: ${game}`);
  return adapter.requestLifecycleFacts(request, source ?? await resolveConfiguredSource({ game }));
}

export async function requestCycleTimeFacts({ game, ...request } = {}, source) {
  const adapter = getGameAdapter(game);
  if (typeof adapter.requestCycleTimeFacts !== "function") throw new RangeError(`Cycle Time facts are not configured for game: ${game}`);
  validateWorkstreamRequest(adapter, game, request.workstreamIds);
  const result = await adapter.requestCycleTimeFacts(request, source ?? await resolveConfiguredSource({ game }));
  return withWorkstreamEvidence(result, adapter, request.workstreamIds);
}

export async function requestGameAreas({ game, ...request } = {}, source) {
  const adapter = getGameAdapter(game);
  if (typeof adapter.requestGameAreas !== "function") throw new RangeError(`Game Areas are not configured for game: ${game}`);
  return adapter.requestGameAreas(request, source ?? await resolveConfiguredSource({ game }));
}

export function translateIssueLifecycleEvents({ game, issue, from = null, to = null } = {}) {
  return getGameAdapter(game).translateLifecycleEvents(issue, { from, to });
}

export function translateIssueResolutionOutcome({ game, issue } = {}) {
  return getGameAdapter(game).translateResolutionOutcome(issue);
}

export function translateIssueCycleTime({ game, issue } = {}) {
  return getGameAdapter(game).translateCycleTime(issue);
}
