/** Public boundary helpers: taxonomy and interpretation remain inside each game adapter. */
export function validateWorkstreamRequest(adapter, game, ids) {
  if (ids === undefined) return;
  if (typeof adapter.validateWorkstreamIds !== "function") throw new TypeError(`Workstream filtering is unavailable for game: ${game}`);
  adapter.validateWorkstreamIds(ids);
}
export function withWorkstreamEvidence(response, adapter, ids) {
  const nested = response.evidence?.releaseSubset;
  const supplied = response.evidence?.workstreamFilter ?? nested?.evidence?.workstreamFilter ?? nested?.workstreamFilter;
  const definition = typeof adapter.requestWorkstreams === "function" ? adapter.requestWorkstreams().evidence : null;
  const evidence = supplied ?? { applied: ids !== undefined, selectedIds: ids === undefined ? null : [...new Set(ids)].sort(),
    availability: "UNAVAILABLE", taxonomyVersion: definition?.id ?? null, taxonomy: definition,
    candidateIssueCount: null, includedIssueCount: null, excludedIssueCount: null, excludedCountsByReason: {},
    reason: definition ? "No evaluated workstream candidate set is available for this response." : "No validated workstream taxonomy is registered; no workstream filter was applied.",
  };
  return { ...response, evidence: { ...response.evidence, workstreamFilter: evidence } };
}
export function combineAvailability(original, scope) {
  if (original === "UNAVAILABLE" || scope === "UNAVAILABLE") return "UNAVAILABLE";
  return original === "PARTIALLY_AVAILABLE" || scope === "PARTIALLY_AVAILABLE" ? "PARTIALLY_AVAILABLE" : original;
}
