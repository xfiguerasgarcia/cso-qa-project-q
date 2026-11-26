import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const readerRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const supportedGames = new Map([["stumble-guys", { projectKey: "SPACE", timezone: "Europe/Madrid" }]]);

/**
 * Reader-owned append-only ledger of observed Jira version states.  The file
 * deliberately contains raw observations, not a derived DEV/LIVE decision.
 */
export async function readHistoricalVersionStateLedger({ game, storePath } = {}) {
  const profile = profileFor(game);
  const path = ledgerPath(game, storePath);
  if (!existsSync(path)) return [];
  const lines = (await readFile(path, "utf8")).split(/\r?\n/).filter(Boolean);
  const records = [];
  for (const line of lines) {
    try {
      const record = normalizeRecord(JSON.parse(line), profile);
      if (record) records.push(record);
    } catch { /* A corrupt line is not evidence; preserve valid observations. */ }
  }
  return records.sort(compareObservation);
}

/** Imports existing trusted raw observations into Reader's ledger. */
export async function importHistoricalVersionStateRecords({ game, records, storePath } = {}) {
  const profile = profileFor(game);
  if (!Array.isArray(records)) throw new TypeError("records must be an array of raw version-state observations.");
  const normalized = records.map((record) => normalizeRecord({
    ...record,
    provenance: record?.provenance ?? { system: "Imported raw version-state observation" },
  }, profile)).filter(Boolean);
  const existing = await readHistoricalVersionStateLedger({ game, storePath });
  const merged = deduplicate([...existing, ...normalized]);
  await writeLedger(ledgerPath(game, storePath), merged);
  return importResult(game, normalized.length, existing.length, merged.length);
}

/** Captures all current Jira version states for a reporting-calendar date. */
export async function captureHistoricalVersionStateSnapshot({ game, source, snapshotDate = null, capturedAt = new Date(), storePath } = {}) {
  const profile = profileFor(game);
  if (!source || typeof source.fetchVersions !== "function") throw new TypeError("A Reader Jira source with fetchVersions is required.");
  const timestamp = isoTimestamp(capturedAt);
  const date = snapshotDate ?? dateInTimeZone(capturedAt, profile.timezone);
  if (!dateOnly(date)) throw new RangeError("snapshotDate must be YYYY-MM-DD.");
  const versions = await source.fetchVersions({ game, projectKey: profile.projectKey });
  if (!Array.isArray(versions)) throw new TypeError("Jira version source did not return an array.");
  const records = versions.map((version) => normalizeRecord({
    snapshot_timestamp_utc: timestamp,
    snapshot_date: date,
    project_key: profile.projectKey,
    version_id: version?.id ?? null,
    version_name: version?.name ?? null,
    released: version?.released,
    archived: version?.archived,
    release_date: dateOnly(version?.releaseDate),
    description: version?.description ?? null,
    query_definition_version: "jira-project-versions.v1",
    provenance: { system: "Jira", endpoint: `/rest/api/3/project/${profile.projectKey}/versions`, fetched_at_utc: timestamp },
  }, profile)).filter(Boolean);
  const existing = await readHistoricalVersionStateLedger({ game, storePath });
  const merged = deduplicate([...existing, ...records]);
  await writeLedger(ledgerPath(game, storePath), merged);
  return {
    game, projectKey: profile.projectKey, availability: "AVAILABLE", snapshotDate: date,
    snapshotTimestampUtc: timestamp, versionCount: records.length, storedRecordCount: merged.length,
    evidence: { source: "Jira project versions", queryDefinitionVersion: "jira-project-versions.v1", store: "Reader historical version-state ledger" },
    unavailableReasons: [],
  };
}

/** Safe coverage report; it exposes no credentials or raw version metadata. */
export async function getHistoricalVersionStateCoverage({ game, from = null, to = null, storePath } = {}) {
  const profile = profileFor(game);
  if ((from && !dateOnly(from)) || (to && !dateOnly(to)) || (from && to && from > to)) throw new RangeError("from and to must be YYYY-MM-DD, with from on or before to.");
  const records = await readHistoricalVersionStateLedger({ game, storePath });
  const dates = [...new Set(records.map((record) => record.snapshot_date))].sort();
  const scoped = records.filter((record) => (!from || record.snapshot_date >= from) && (!to || record.snapshot_date <= to));
  const snapshotDates = [...new Set(scoped.map((record) => record.snapshot_date))].sort();
  const missingSnapshotDates = from && to ? datesBetween(from, to).filter((date) => !snapshotDates.includes(date)) : [];
  const byDate = Object.fromEntries(snapshotDates.map((date) => [date, scoped.filter((record) => record.snapshot_date === date).length]));
  return {
    game, projectKey: profile.projectKey, window: { from, to },
    availability: records.length ? (missingSnapshotDates.length ? "PARTIALLY_AVAILABLE" : "AVAILABLE") : "UNAVAILABLE",
    totalRecordCount: records.length, snapshotDateCount: dates.length,
    earliestSnapshotDate: dates[0] ?? null, latestSnapshotDate: dates.at(-1) ?? null,
    recordsBySnapshotDate: byDate, missingSnapshotDates,
    evidence: { store: "Reader historical version-state ledger", exactMode: "requires an observation dated exactly on the requested date" },
    unavailableReasons: records.length ? (missingSnapshotDates.length ? ["One or more requested dates have no exact version-state observation."] : []) : ["No Reader-owned historical version-state observations are stored."],
  };
}

export function defaultHistoricalVersionStateLedgerPath(game) {
  profileFor(game);
  return ledgerPath(game);
}

function profileFor(game) {
  const profile = supportedGames.get(game);
  if (!profile) throw new RangeError(`Historical version-state ledger is not configured for game: ${game}`);
  return profile;
}
function ledgerPath(game, explicitPath) {
  if (explicitPath) return resolve(explicitPath);
  const directory = process.env.PROJECT_READER_STATE_STORE_DIR || join(readerRoot, "data");
  return join(directory, `${game}-historical-version-states.ndjson`);
}
async function writeLedger(path, records) {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, records.map((record) => JSON.stringify(record)).join("\n") + (records.length ? "\n" : ""), "utf8");
  await rename(temporary, path);
}
function normalizeRecord(record, profile) {
  if (!record || record.project_key !== profile.projectKey || !dateOnly(record.snapshot_date)) return null;
  if (record.version_id == null && !record.version_name) return null;
  const timestamp = isoTimestamp(record.snapshot_timestamp_utc ?? record.snapshot_date);
  if (!timestamp || typeof record.released !== "boolean") return null;
  return {
    snapshot_timestamp_utc: timestamp, snapshot_date: record.snapshot_date,
    project_key: profile.projectKey, version_id: record.version_id == null ? null : String(record.version_id),
    version_name: record.version_name == null ? null : String(record.version_name), released: record.released,
    archived: typeof record.archived === "boolean" ? record.archived : null,
    release_date: dateOnly(record.release_date), description: record.description ?? null,
    query_definition_version: record.query_definition_version ?? null, provenance: record.provenance ?? null,
  };
}
function deduplicate(records) {
  const values = new Map();
  for (const record of records) values.set(`${record.project_key}|${record.snapshot_timestamp_utc}|${record.version_id ?? `name:${record.version_name}`}`, record);
  return [...values.values()].sort(compareObservation);
}
function compareObservation(a, b) { return a.snapshot_timestamp_utc.localeCompare(b.snapshot_timestamp_utc) || String(a.version_id ?? a.version_name).localeCompare(String(b.version_id ?? b.version_name)); }
function importResult(game, importedRecordCount, existingRecordCount, storedRecordCount) { return { game, availability: "AVAILABLE", importedRecordCount, existingRecordCount, storedRecordCount, evidence: { store: "Reader historical version-state ledger", importPolicy: "Only valid raw version-state observations are stored." }, unavailableReasons: [] }; }
function dateOnly(value) { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null; }
function isoTimestamp(value) { const date = new Date(value); return Number.isNaN(date.valueOf()) ? null : date.toISOString(); }
function dateInTimeZone(value, timezone) { const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(value); const part = (type) => parts.find((item) => item.type === type)?.value; return `${part("year")}-${part("month")}-${part("day")}`; }
function datesBetween(from, to) { const output = []; const cursor = new Date(`${from}T12:00:00.000Z`); const end = new Date(`${to}T12:00:00.000Z`); while (cursor <= end) { output.push(cursor.toISOString().slice(0, 10)); cursor.setUTCDate(cursor.getUTCDate() + 1); } return output; }
