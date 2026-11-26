const GAME = "stumble-guys";

export function translateStumbleGuysGameArea(issue = {}, eligibility = null) {
  if (eligibility?.value !== "ELIGIBLE") return { state: "UNASSIGNED", id: null, name: null, evidence: [{ interpretation: "INELIGIBLE_ISSUE_NOT_MAPPED" }] };
  const components = issue.fields?.components;
  const primary = Array.isArray(components) ? components[0] : null;
  const name = typeof primary === "string" ? primary : primary?.name;
  if (!name) return { state: "UNASSIGNED", id: null, name: "Unassigned", evidence: [{ interpretation: "NO_USABLE_PRIMARY_GAME_AREA_SOURCE" }] };
  const sourceId = typeof primary === "object" ? primary.id : null;
  return { state: "ASSIGNED", id: gameAreaId(sourceId, name), name, evidence: [{ observedValue: { id: sourceId ?? null, name }, interpretation: "PRIMARY_GAME_AREA_MAPPED" }] };
}

export async function requestStumbleGuysGameAreas({ includeInactive = false } = {}, source) {
  if (!source || typeof source.fetchGameAreas !== "function") throw new TypeError("source must provide fetchGameAreas");
  const raw = await source.fetchGameAreas({ game: GAME, includeInactive });
  if (!Array.isArray(raw)) throw new TypeError("game area source must return an array");
  return {
    game: GAME,
    gameAreas: raw.filter((area) => includeInactive || area?.status !== "INACTIVE").map((area) => ({ id: gameAreaId(area?.id ?? null, area?.name), name: area?.name ?? null, status: area?.status ?? "ACTIVE", source: "READER_INTERNAL" })),
    evidence: { mappingPolicy: "Reader maps the primary game-specific source value to one stable Game Area; the source mechanism is adapter-private." },
  };
}

function gameAreaId(sourceId, name) { return sourceId ? `${GAME}:area:${sourceId}` : `${GAME}:area:name:${String(name).trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`; }
