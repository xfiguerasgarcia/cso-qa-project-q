/**
 * Reader-issued dimensions converted into neutral Project Q display models.
 * Reader owns release and Game Area names/IDs; Q only groups and renders them.
 */
export function createReaderReleaseMarkers(releaseCatalog, { from, to } = {}) {
  const byDate = new Map();
  for (const release of releaseCatalog?.releases || []) {
    const date = typeof release?.releaseDate === "string" ? release.releaseDate : null;
    if (!date || (from && date < from) || (to && date > to)) continue;
    const releases = byDate.get(date) || [];
    releases.push({
      id: String(release?.id || ""),
      name: String(release?.name || ""),
      label: String(release?.displayName || release?.name || ""),
    });
    byDate.set(date, releases);
  }
  return [...byDate.entries()].map(([date, releases]) => ({
    date,
    label: releases.map((release) => release.label).filter(Boolean).join(", "),
    versions: releases.map(({ id, name }) => ({ name, jiraVersionId: id })),
  })).sort((left, right) => left.date.localeCompare(right.date));
}

export function createReaderGameAreaDimensions(gameAreaCatalog) {
  const hasCatalog = Array.isArray(gameAreaCatalog?.gameAreas);
  if (gameAreaCatalog?.availability === "UNAVAILABLE" || !hasCatalog) {
    return {
      availability: "UNAVAILABLE",
      byId: new Map(),
      unavailableReasons: Array.isArray(gameAreaCatalog?.unavailableReasons)
        ? gameAreaCatalog.unavailableReasons
        : ["Project Reader did not provide a Game Area catalog."],
    };
  }
  const byId = new Map((gameAreaCatalog.gameAreas || []).map((area) => [
    String(area.id || ""),
    Object.freeze({
      id: String(area.id || ""),
      name: String(area.displayName || area.name || "Unassigned"),
      status: String(area.status || "ACTIVE"),
    }),
  ]).filter(([id]) => id));
  return { availability: "AVAILABLE", byId, unavailableReasons: [] };
}

export function getReaderGameAreaDisplayName(dimensions, area) {
  const id = String(area?.id || "");
  return dimensions?.byId?.get(id)?.name || String(area?.name || "Unassigned");
}
