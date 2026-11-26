export const NORMALIZED_ISSUE_SCHEMA_VERSION = "1.0";
const environments = new Set(["DEV", "LIVE", "UNKNOWN"]);
const criticalities = new Set(["CRITICAL", "NON_CRITICAL", "UNKNOWN"]);
const statuses = new Set(["OPEN", "RESOLVED", "UNKNOWN"]);

/** Minimal runtime guard matching contracts/normalized-issue.v1.schema.json. */
export function isNormalizedIssue(value) {
  return Boolean(value && value.schemaVersion === NORMALIZED_ISSUE_SCHEMA_VERSION && typeof value.game === "string" && value.source?.system === "jira" && (typeof value.source.issueKey === "string" || value.source.issueKey === null) && (typeof value.source.reference === "string" || value.source.reference === null) && statuses.has(value.status?.normalized) && criticalities.has(value.priority?.criticality) && environments.has(value.environment) && value.classification?.environment === value.environment && Object.hasOwn(value.timestamps ?? {}, "createdAt") && Object.hasOwn(value.timestamps ?? {}, "updatedAt") && Object.hasOwn(value.timestamps ?? {}, "resolvedAt") && ["AVAILABLE", "UNAVAILABLE"].includes(value.lifecycle?.cycleTime?.state) && Array.isArray(value.translation?.evidence) && Array.isArray(value.translation?.notes));
}

export function assertNormalizedIssue(value) {
  if (!isNormalizedIssue(value)) throw new TypeError("Value does not satisfy normalized-issue contract v1.0.");
  return value;
}
