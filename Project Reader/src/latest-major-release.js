/** Shared unavailable response for the public major-release operation. */
export function unavailableMajorRelease(game, reason, evidence = {}) {
  return { contractVersion: "1.0", availability: "UNAVAILABLE", game, version: null, liveDate: null, releaseId: null, platformDates: { ios: null, android: null }, evidence, unavailableReasons: [reason] };
}
