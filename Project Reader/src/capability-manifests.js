import { readFileSync } from "node:fs";

const manifestUrl = new URL("../contracts/capability-manifests.v1.json", import.meta.url);
const manifest = Object.freeze(JSON.parse(readFileSync(manifestUrl, "utf8")));
const statuses = new Set(Object.keys(manifest.statusDefinitions));

/** Returns the resolved, safe capability contract for one registered game. */
export function getCapabilityManifest(game) {
  const gameManifest = manifest.games[game];
  if (!gameManifest) throw new RangeError(`No capability manifest is registered for game: ${game}`);
  const capabilities = Object.fromEntries(Object.entries(manifest.catalog).map(([id, label]) => {
    const declared = gameManifest.capabilities[id];
    return [id, declared ? { id, label, ...declared, requiresReview: declared.status === "PARTIAL" } : {
      id, label, status: "UNSUPPORTED", source: null,
      evidenceRequirement: "No validated Reader rule and supporting source are registered for this capability.",
      limitation: "Reader must not infer this capability.", testEvidence: null, requiresReview: false,
    }];
  }));
  return clone({
    schemaVersion: manifest.schemaVersion,
    owner: gameManifest.owner ?? manifest.owner,
    game,
    adapterCapabilityVersion: gameManifest.adapterCapabilityVersion,
    sources: gameManifest.sources,
    statusDefinitions: manifest.statusDefinitions,
    capabilities,
  });
}

export function getCapabilityManifestCatalog() {
  return clone({ schemaVersion: manifest.schemaVersion, statusDefinitions: manifest.statusDefinitions, catalog: manifest.catalog });
}

/** Used by the conformance suite to keep declarations, implementations, and evidence references aligned. */
export function validateCapabilityManifest(game, adapterOrCapabilities = [], adapterCapabilityVersion = null) {
  const resolved = getCapabilityManifest(game);
  const adapter = Array.isArray(adapterOrCapabilities) ? null : adapterOrCapabilities;
  const declared = new Set(adapter ? adapter.capabilities ?? [] : adapterOrCapabilities);
  const violations = [];
  const capabilityVersion = adapter?.capabilityVersion ?? adapterCapabilityVersion;
  if (capabilityVersion && resolved.adapterCapabilityVersion !== capabilityVersion) violations.push("adapter capability version does not match the manifest");
  for (const capability of Object.values(resolved.capabilities)) {
    if (!statuses.has(capability.status)) violations.push(`${capability.id} has an invalid status`);
    if (!capability.evidenceRequirement) violations.push(`${capability.id} has no evidence requirement`);
    if (capability.status === "PARTIAL" && !capability.limitation) violations.push(`${capability.id} is PARTIAL but has no documented limitation`);
    if (capability.status !== "UNSUPPORTED" && !capability.testEvidence) violations.push(`${capability.id} has no test evidence reference`);
    if (capability.status !== "UNSUPPORTED" && !declared.has(capability.id)) violations.push(`${capability.id} is declared ${capability.status} but is not implemented by the adapter`);
    if (capability.status !== "UNSUPPORTED" && adapter && !hasImplementation(adapter, capability.id)) violations.push(`${capability.id} is declared ${capability.status} but has no matching adapter handler`);
    if (declared.has(capability.id) && capability.status === "UNSUPPORTED") violations.push(`${capability.id} is implemented by the adapter but declared UNSUPPORTED`);
  }
  for (const capability of declared) if (!Object.hasOwn(resolved.capabilities, capability)) violations.push(`${capability} is implemented by the adapter but absent from the catalog`);
  return { valid: violations.length === 0, violations };
}

function hasImplementation(adapter, capability) {
  const handlers = {
    "issue-history": "requestIssueHistory",
    "issue-facts": "requestIssueFacts",
    "lifecycle-facts": "requestLifecycleFacts",
    "cycle-time-facts": "requestCycleTimeFacts",
    "game-areas": "requestGameAreas",
    "workstreams": "requestWorkstreams",
    "release-catalog": "requestReleases",
    "latest-major-release": "requestLatestMajorRelease",
    "release-membership": "requestReleaseIssueSubset",
    "release-cohorts": "requestReleaseIssueSubset",
    "release-deadline-facts": "requestReleaseDeadlineFacts",
  };
  const translatorCapabilities = new Set([
    "issue-eligibility", "priority-criticality", "resolution-outcomes", "lifecycle-events",
    "cycle-time", "component-classification", "feature-classification", "player-facing",
    "release-context", "historical-release-state", "discovery-context",
  ]);
  if (translatorCapabilities.has(capability)) return typeof adapter.translateIssue === "function";
  if (capability === "priority-dimensions") return Array.isArray(adapter.priorityDimensions);
  if (capability === "release-timeline") return true; // Implemented by the generic Reader release-timeline API.
  const handler = handlers[capability];
  return !handler || typeof adapter[handler] === "function";
}

function clone(value) { return JSON.parse(JSON.stringify(value)); }
