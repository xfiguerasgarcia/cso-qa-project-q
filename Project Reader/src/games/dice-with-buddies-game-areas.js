import { DICE_WITH_BUDDIES } from "../config/dice-with-buddies.js";
import { diceGameArea } from "./dice-with-buddies.js";

/** Reader-issued Dice Feature/Game Area catalog from the Confluence QA Labels Glossary. */
export async function requestDiceWithBuddiesGameAreas({ includeInactive = false } = {}, source) {
  if (!source || (typeof source.fetchFeatureGlossary !== "function" && typeof source.fetchReleaseContext !== "function")) return unavailable("An authorized Dice source with Confluence glossary transport is required.");
  try {
    const context = typeof source.fetchFeatureGlossary === "function"
      ? await source.fetchFeatureGlossary({ game: DICE_WITH_BUDDIES.game })
      : await source.fetchReleaseContext({ game: DICE_WITH_BUDDIES.game });
    if (!Array.isArray(context?.featureGlossary)) {
      return unavailable(`Dice Confluence feature glossary is unavailable${context?.featureGlossaryUnavailableReason ? `: ${context.featureGlossaryUnavailableReason}` : "."}`);
    }
    const seen = new Set();
    const gameAreas = context.featureGlossary.map((entry) => diceGameArea({ normalized: entry.feature, evidence: [{ sourceField: "Confluence Dice feature glossary", observedValue: entry, interpretation: "CATALOG_ENTRY" }] })).filter((area) => area.state === "ASSIGNED" && !seen.has(area.id) && seen.add(area.id)).map((area) => ({ ...area, status: "ACTIVE", provenance: { source: "Confluence", pageId: DICE_WITH_BUDDIES.featureGlossaryPageId, fetchedAt: context.fetchedAt ?? null } }));
    return { game: DICE_WITH_BUDDIES.game, availability: "AVAILABLE", gameAreas, evidence: { source: "Confluence", pageId: DICE_WITH_BUDDIES.featureGlossaryPageId }, unavailableReasons: [] };
  } catch (error) { return unavailable(`Dice Confluence feature glossary is unavailable: ${error.message}`); }
}
function unavailable(reason) { return { game: DICE_WITH_BUDDIES.game, availability: "UNAVAILABLE", gameAreas: [], evidence: { source: "Confluence", pageId: DICE_WITH_BUDDIES.featureGlossaryPageId }, unavailableReasons: [reason] }; }
