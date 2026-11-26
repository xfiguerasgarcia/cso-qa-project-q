/**
 * Shared factual context consumed by Project Q's health-card scoring layer.
 *
 * The context deliberately contains no KPI score, threshold, severity, or
 * display wording. Reader provides translated facts; Project Q combines those
 * facts into its existing scoring and visual experience.
 */
export const READER_HEALTH_CARD_CONTEXT_VERSION = "project-q-reader-health-context.v1";

export function createReaderHealthCardContext({
  game,
  projectKey,
  mode,
  today,
  openBugCount,
  readerIssues = [],
  createdResolved = [],
  priorityLatest = null,
  ageDistributionLatest = null,
  priorityAgeLatest = null,
  resolutionSpeedLatest = null,
  fixQuality = [],
  resolutionOutcome = [],
  componentHotspotLatest = null,
  leakageRiskLatest = null,
  playerFacingLatest = null,
  facts = {},
}) {
  const normalizedMode = String(mode || "").toUpperCase();
  if (!["DEV", "LIVE"].includes(normalizedMode)) {
    throw new Error("Reader health-card contexts require DEV or LIVE mode.");
  }

  return {
    source: "PROJECT_READER",
    contextVersion: READER_HEALTH_CARD_CONTEXT_VERSION,
    game,
    projectKey,
    mode: normalizedMode,
    today,
    openBugCount: Math.max(0, Math.round(Number(openBugCount) || 0)),
    readerIssues: Array.isArray(readerIssues) ? readerIssues : [],
    createdResolved: Array.isArray(createdResolved) ? createdResolved : [],
    priorityLatest,
    ageDistributionLatest,
    priorityAgeLatest,
    resolutionSpeedLatest,
    fixQuality: Array.isArray(fixQuality) ? fixQuality : [],
    resolutionOutcome: Array.isArray(resolutionOutcome) ? resolutionOutcome : [],
    componentHotspotLatest,
    leakageRiskLatest,
    playerFacingLatest,
    // Optional Reader evidence stays factual and is not rendered directly.
    facts,
  };
}
