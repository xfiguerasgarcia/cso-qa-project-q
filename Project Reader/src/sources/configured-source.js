import { createJiraSource } from "./jira.js";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readHistoricalVersionStateLedger } from "../historical-version-state-ledger.js";

const profiles = new Map();
const cache = new Map();
let testResolver = null;
let localEnvironmentLoaded = false;

registerConfiguredSourceProfile({
  game: "stumble-guys", sourceType: "jira", projectKey: "SPACE",
  configuration: {
    // Jira credentials are deployment-wide and shared by game adapters.
    // Game-specific policy and metadata stay within the individual adapter.
    baseUrl: "JIRA_BASE_URL",
    email: "JIRA_EMAIL",
    token: "JIRA_API_TOKEN",
    timeout: "JIRA_SOURCE_TIMEOUT_MS",
    lockdownDates: "PROJECT_READER_STUMBLE_GUYS_LOCKDOWN_DATES_JSON",
    historicalVersionStates: "PROJECT_READER_STUMBLE_GUYS_HISTORICAL_VERSION_STATES_JSON",
  },
});

registerConfiguredSourceProfile({
  game: "stfc", sourceType: "jira", projectKey: "ST",
  configuration: { baseUrl: "JIRA_BASE_URL", email: "JIRA_EMAIL", token: "JIRA_API_TOKEN", timeout: "JIRA_SOURCE_TIMEOUT_MS" },
});

for (const profile of [
  { game: "scrabble-go", projectKey: "SCR", kind: "scrabble" },
  { game: "scrabble-2", projectKey: "SCR", kind: "scrabble" },
  { game: "wheel-of-fortune", projectKey: "WOF", kind: "wof" },
]) registerConfiguredSourceProfile({
  ...profile, sourceType: "composite",
  configuration: {
    // Deployment credentials describe access to the shared Atlassian tenant;
    // adapters select their own project, fields, and Confluence page privately.
    baseUrl: "JIRA_BASE_URL",
    email: "JIRA_EMAIL",
    token: "JIRA_API_TOKEN",
    confluenceBaseUrl: "CONFLUENCE_BASE_URL",
    timeout: "JIRA_SOURCE_TIMEOUT_MS",
  },
});

registerConfiguredSourceProfile({
  game: "dice-with-buddies", sourceType: "composite", projectKey: "DICEPROJ",
  configuration: {
    baseUrl: "JIRA_BASE_URL",
    email: "JIRA_EMAIL",
    token: "JIRA_API_TOKEN",
    asanaToken: "ASANA_TOKEN",
    asanaBaseUrl: "ASANA_BASE_URL",
    // Confluence is shared across games; only the glossary page ID is Dice-specific.
    confluenceBaseUrl: "CONFLUENCE_BASE_URL",
    timeout: "JIRA_SOURCE_TIMEOUT_MS",
  },
});

/** Internal deployment boundary; public callers never provide source transport. */
export async function resolveConfiguredSource({ game } = {}) {
  loadReaderLocalEnvironment();
  if (testResolver) return testResolver({ game });
  if (cache.has(game)) return cache.get(game);
  const profile = profiles.get(game);
  if (!profile) return unavailableSource(game, "No configured source profile is registered.");
  const source = typeof profile.createSource === "function" ? await profile.createSource() : profile.sourceType === "jira" ? configuredJiraSource(profile) : profile.sourceType === "composite" && profile.game === "dice-with-buddies" ? configuredDiceSource(profile) : profile.sourceType === "composite" && ["scrabble", "wof"].includes(profile.kind) ? configuredConfluenceSource(profile) : unavailableSource(game, "Configured source type is unavailable.");
  cache.set(game, source);
  return source;
}

/** Safe public readiness metadata; configuration values and secrets never leave Reader. */
export function getConfiguredSourceStatus({ game } = {}) {
  loadReaderLocalEnvironment();
  const profile = profiles.get(game);
  if (!profile) return { game, configured: false, sourceType: null, missingConfiguration: ["source-profile"] };
  const missingConfiguration = requiredConfiguration(profile).filter((name) => !process.env[name]);
  return { game, configured: missingConfiguration.length === 0, sourceType: profile.sourceType, missingConfiguration };
}

// Internal/test registration hooks; deliberately not exported from src/index.js.
export function registerConfiguredSourceProfile(profile) {
  if (!profile?.game || !profile?.sourceType) throw new TypeError("A configured source profile requires game and sourceType.");
  profiles.set(profile.game, Object.freeze({ ...profile, configuration: Object.freeze({ ...(profile.configuration ?? {}) }) }));
  cache.delete(profile.game);
}
export function unregisterConfiguredSourceProfileForTesting(game) { profiles.delete(game); cache.delete(game); }
export function setConfiguredSourceResolverForTesting(resolver = null) { testResolver = resolver; cache.clear(); }

/**
 * Deployment variables always win. This fallback lets a host application that
 * imports Reader use Reader's ignored .env.local without knowing its location.
 * Values are never logged or returned by Reader APIs.
 */
function loadReaderLocalEnvironment() {
  if (localEnvironmentLoaded) return;
  localEnvironmentLoaded = true;
  const localFile = join(dirname(fileURLToPath(import.meta.url)), "..", "..", ".env.local");
  if (!existsSync(localFile)) return;
  for (const line of readFileSync(localFile, "utf8").split(/\r?\n/)) {
    if (!line || line.trimStart().startsWith("#")) continue;
    const match = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match || process.env[match[1]] != null) continue;
    const value = match[2].replace(/^(['"])(.*)\1$/, "$2");
    if (value) process.env[match[1]] = value;
  }
}

function configuredJiraSource(profile) {
  const config = profile.configuration;
  const missing = requiredConfiguration(profile).filter((name) => !process.env[name]);
  if (missing.length) return unavailableSource(profile.game, "Configured source is unavailable.");
  const baseUrl = process.env[config.baseUrl];
  const email = process.env[config.email];
  const token = process.env[config.token];
  const timeoutMs = Number(process.env[config.timeout]) || 15_000;
  const auth = `Basic ${Buffer.from(`${email}:${token}`).toString("base64")}`;
  const request = async (path, init = {}) => {
    const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(`${baseUrl.replace(/\/$/, "")}${path}`, {
        ...init,
        headers: { Accept: "application/json", Authorization: auth, ...(init.headers ?? {}) },
        signal: controller.signal,
      });
      if (!response.ok) { const detail = (await response.text()).replace(/\s+/g, " ").slice(0, 500); const error = new Error(`Configured source request failed (${response.status})${detail ? `: ${detail}` : "."}`); error.status = response.status; const retryAfterSeconds = Number(response.headers.get("retry-after")); if (Number.isFinite(retryAfterSeconds) && retryAfterSeconds >= 0) error.retryAfterMs = retryAfterSeconds * 1000; throw error; }
      return response.json();
    } finally { clearTimeout(timer); }
  };
  const project = encodeURIComponent(profile.projectKey);
  return createJiraSource({
    searchPage: async ({ jql, fields, maxResults, nextPageToken }) => {
      // Jira Cloud retired GET /rest/api/3/search. Its replacement uses an
      // opaque nextPageToken rather than startAt pagination.
      const body = { jql, fields, maxResults };
      if (nextPageToken) body.nextPageToken = nextPageToken;
      const page = await request("/rest/api/3/search/jql", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      return {
        issues: page.issues ?? [],
        nextPageToken: page.nextPageToken,
        isLast: Boolean(page.isLast) || !page.nextPageToken,
      };
    },
    fetchVersions: async () => {
      const response = await request(`/rest/api/3/project/${project}/versions`);
      // Jira Cloud returns a paginated envelope here; Reader adapters consume
      // the version records themselves, not the transport envelope.
      return Array.isArray(response) ? response : response?.values ?? [];
    },
    fetchGameAreas: async () => (await request(`/rest/api/3/project/${project}/components`)).map((component) => ({ id: component.id, name: component.name, status: component.isAssigneeTypeValid === false ? "INACTIVE" : "ACTIVE" })),
    fetchIssueChangelog: async ({ issueKey, pageSize, nextPageToken }) => { const query = new URLSearchParams({ maxResults: String(pageSize), startAt: String(nextPageToken ?? 0) }); const page = await request(`/rest/api/3/issue/${encodeURIComponent(issueKey)}/changelog?${query}`); const next = Number(nextPageToken ?? 0) + (page.values?.length ?? 0); return { histories: page.values ?? [], nextPageToken: next < (page.total ?? 0) ? String(next) : undefined, isLast: next >= (page.total ?? 0) }; },
    fetchLockdownDates: async () => parseConfiguredJson(config.lockdownDates),
    // The durable Reader ledger is the primary source. The JSON setting is
    // retained solely as a backwards-compatible import/source bridge.
    fetchHistoricalVersionStates: async () => mergeHistoricalRecords(
      await readHistoricalVersionStateLedger({ game: profile.game }),
      parseConfiguredJson(config.historicalVersionStates),
    ),
  });
}
function mergeHistoricalRecords(ledgerRecords, configuredRecords) {
  const records = [...(Array.isArray(ledgerRecords) ? ledgerRecords : []), ...(Array.isArray(configuredRecords) ? configuredRecords : [])];
  const unique = new Map();
  for (const record of records) unique.set(`${record?.project_key}|${record?.snapshot_timestamp_utc}|${record?.version_id ?? record?.version_name}`, record);
  return [...unique.values()];
}
function configuredDiceSource(profile) {
  const jira = configuredJiraSource(profile);
  const config = profile.configuration;
  const missing = requiredConfiguration(profile).filter((name) => !process.env[name]);
  if (missing.length) return unavailableSource(profile.game, "Configured source is unavailable.");
  const jiraBaseUrl = process.env[config.baseUrl].replace(/\/$/, "");
  const confluenceBaseUrl = (process.env[config.confluenceBaseUrl] || `${jiraBaseUrl}/wiki`).replace(/\/$/, "");
  const asanaBaseUrl = (process.env[config.asanaBaseUrl] || "https://app.asana.com/api/1.0").replace(/\/$/, "");
  const jiraAuth = `Basic ${Buffer.from(`${process.env[config.email]}:${process.env[config.token]}`).toString("base64")}`;
  const asanaAuth = `Bearer ${process.env[config.asanaToken]}`;
  const timeoutMs = Number(process.env[config.timeout]) || 15_000;
  let cached = null;
  let glossaryCached = null;
  const getJson = async (url, headers) => {
    const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), timeoutMs);
    try { const response = await fetch(url, { headers, signal: controller.signal }); if (!response.ok) throw new Error(`Reader source returned ${response.status}.`); return response.json(); }
    finally { clearTimeout(timer); }
  };
  const asanaCollection = async (path) => {
    const records = []; let url = `${asanaBaseUrl}${path}`;
    while (url) { const page = await getJson(url, { Accept: "application/json", Authorization: asanaAuth }); records.push(...(page.data ?? [])); url = page.next_page?.uri ?? null; }
    return records;
  };
  return {
    ...jira,
    async fetchFeatureGlossary({ refresh = false } = {}) {
      if (!refresh && glossaryCached?.expiresAt > Date.now()) return glossaryCached.value;
      const page = await getJson(`${confluenceBaseUrl}/rest/api/content/484180997?expand=body.storage`, { Accept: "application/json", Authorization: jiraAuth });
      const value = { featureGlossary: parseDiceFeatureGlossary(page?.body?.storage?.value), fetchedAt: new Date().toISOString(), provenance: { confluencePageId: "484180997", source: "Confluence QA Labels Glossary" } };
      glossaryCached = { value, expiresAt: Date.now() + 15 * 60_000 };
      return value;
    },
    async fetchReleaseContext({ refresh = false } = {}) {
      if (!refresh && cached && cached.expiresAt > Date.now()) return cached.value;
      if (!process.env[config.asanaToken]) throw new Error("Dice Asana release source is unavailable: ASANA_TOKEN is missing.");
      const tasks = await asanaCollection("/projects/1209554880845130/tasks?limit=100&opt_fields=name");
      const releaseTasks = tasks.filter((task) => /^\s*RELEASE\b/i.test(String(task.name ?? "")));
      const releases = (await Promise.all(releaseTasks.map(async (task, asanaOrder) => {
        const name = String(task.name ?? "").match(/\b(\d+(?:\.\d+)+)\b/)?.[1]; if (!name) return null;
        const subtasks = await asanaCollection(`/tasks/${encodeURIComponent(task.gid)}/subtasks?limit=100&opt_fields=name,start_on,due_on`);
        const rolloutDates = subtasks.filter((item) => /^(client|full)\s+rollout$/i.test(String(item.name ?? "").trim())).map((item) => dateOnly(item.due_on)).filter(Boolean).sort();
        const createBuild = subtasks.filter((item) => /^create\s+build$/i.test(String(item.name ?? "").trim())).map((item) => dateOnly(item.due_on) ?? dateOnly(item.start_on)).filter(Boolean).sort().at(-1);
        const condensedSweep = subtasks.filter((item) => /^condensed\s+sweep\s+production$/i.test(String(item.name ?? "").trim())).map((item) => dateOnly(item.start_on)).filter(Boolean).sort().at(-1);
        return { name, releaseDate: rolloutDates.at(-1) ?? null, lockdownDate: createBuild ?? condensedSweep ?? null, asanaTaskId: String(task.gid), asanaOrder };
      }))).filter(Boolean).sort((a, b) => a.asanaOrder - b.asanaOrder);
      if (!releases.some((release) => release.releaseDate)) throw new Error("Dice Asana Releases has no valid rollout release records.");
      let featureGlossary = null; let featureGlossaryUnavailableReason = null;
      try { featureGlossary = (await this.fetchFeatureGlossary()).featureGlossary; }
      catch (error) { featureGlossaryUnavailableReason = error.message ?? String(error); }
      const value = { releases, featureGlossary, featureGlossaryUnavailableReason, fetchedAt: new Date().toISOString(), provenance: { asanaProjectId: "1209554880845130", confluencePageId: "484180997" } };
      cached = { value, expiresAt: Date.now() + 15 * 60_000 }; return value;
    },
  };
}
function configuredConfluenceSource(profile) {
  const jira = configuredJiraSource(profile); const config = profile.configuration; const missing = requiredConfiguration(profile).filter((name) => !process.env[name]); if (missing.length) return unavailableSource(profile.game, "Configured source is unavailable.");
  const jiraBaseUrl = process.env[config.baseUrl].replace(/\/$/, ""); const confluenceBaseUrl = (process.env[config.confluenceBaseUrl] || `${jiraBaseUrl}/wiki`).replace(/\/$/, ""); const auth = `Basic ${Buffer.from(`${process.env[config.email]}:${process.env[config.token]}`).toString("base64")}`; const timeoutMs = Number(process.env[config.timeout]) || 15_000; let cached = null;
  const getJson = async (path) => { const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), timeoutMs); const url = /^https?:/i.test(path) ? path : String(path).startsWith("/wiki/") ? `${jiraBaseUrl}${path}` : `${confluenceBaseUrl}${path}`; try { const response = await fetch(url, { headers: { Accept: "application/json", Authorization: auth }, signal: controller.signal }); if (!response.ok) throw new Error(`Confluence returned ${response.status}.`); return response.json(); } finally { clearTimeout(timer); } };
  return { ...jira, async fetchReleaseContext({ refresh = false } = {}) { if (!refresh && cached?.expiresAt > Date.now()) return cached.value; const pageId = profile.kind === "scrabble" ? "1994620992" : "669255125"; const value = profile.kind === "scrabble" ? await fetchScrabbleReleaseDatabase(getJson, pageId) : (() => null)(); if (profile.kind !== "scrabble") { const page = await getJson(`/rest/api/content/${pageId}?expand=body.storage`); const wof = parseWofBuilds(page?.body?.storage?.value); cached = { value: wof, expiresAt: Date.now() + 15 * 60_000 }; return wof; } cached = { value, expiresAt: Date.now() + 15 * 60_000 }; return value; } };
}
async function fetchScrabbleReleaseDatabase(getJson, databaseId) {
  const fields = await pagedConfluence(getJson, `/api/v2/databases/${databaseId}/fields?limit=250`);
  const entries = await pagedConfluence(getJson, `/api/v2/databases/${databaseId}/entries?limit=250`);
  return { releases: parseScrabbleReleaseDatabase(fields, entries), fetchedAt: new Date().toISOString(), provenance: { confluenceDatabaseId: databaseId, source: "Confluence Releases Data" } };
}
async function pagedConfluence(getJson, path) { const rows = []; let next = path; while (next) { const page = await getJson(next); rows.push(...(page?.results ?? page?.values ?? [])); next = page?._links?.next ?? null; } return rows; }
function parseScrabbleReleaseDatabase(fields, entries) {
  const fieldNames = new Map((fields ?? []).map((field) => [String(field.id), String(field.name ?? field.label ?? "").toLowerCase()]));
  return (entries ?? []).map((entry) => {
    const values = Object.fromEntries(Object.entries(entry?.values ?? {}).map(([id, value]) => [fieldNames.get(String(id)) ?? String(id).toLowerCase(), databaseValue(value)]));
    const version = strictVersion(values["version number"]); const product = values.game; const status = String(values.status ?? ""); const actualRelease = dateFromText(values["android rollout start"]); const estimatedRelease = dateFromText(values["release start estimated"]); const actualLockdown = dateFromText(values["cf actual"]); const estimatedLockdown = dateFromText(values["cf estimated"]); const jiraUrl = String(values["jira release"] ?? ""); const jiraVersionId = jiraUrl.match(/\/versions\/(\d+)/)?.[1] ?? null;
    return { id: entry?.id ?? null, product, version, name: version ? `Release ${version}` : "", jiraVersionId, status, releaseDate: actualRelease, estimatedReleaseDate: estimatedRelease, lockdownDate: actualLockdown ?? estimatedLockdown, lockdownDateSource: actualLockdown ? "CF Actual" : estimatedLockdown ? "CF Estimated" : null, releaseDateSource: actualRelease ? "Android Rollout Start" : estimatedRelease ? "Release Start Estimated" : null };
  }).filter((release) => release.product && release.version);
}
function databaseValue(value) { if (Array.isArray(value)) return value.map(databaseValue).join(", "); if (value && typeof value === "object") return value.value ?? value.text ?? value.name ?? value.url ?? value.href ?? ""; return value ?? ""; }
function parseScrabbleReleases(html) { const source = String(html ?? ""); const heading = [...source.matchAll(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi)].find((match) => stripHtml(match[1]).toLowerCase() === "done"); const part = heading ? source.slice((heading.index ?? 0) + heading[0].length) : source; const table = part.match(/<table\b[^>]*>[\s\S]*?<\/table>/i)?.[0]; if (!table) throw new Error("Scrabble Releases Info has no table after Done."); const rows = htmlRows(table); const headers = rows.shift()?.map((value) => value.toLowerCase()) ?? []; const product = headers.findIndex((value) => value.includes("scrabble version")); const version = headers.findIndex((value) => value === "version number"); const dates = headers.findIndex((value) => value.includes("dates")); if ([product, version, dates].some((index) => index < 0)) throw new Error("Scrabble Releases Info lacks required columns."); return rows.map((row) => { const number = String(row[version] ?? "").match(/\b\d+(?:\.\d+)+\b/)?.[0] ?? ""; return { product: row[product], version: number, name: number ? `Release ${number}` : "", lockdownDate: labeledDate(row[dates], "Code\\s*Freeze"), releaseDate: labeledDate(row[dates], "Final\\s*Release\\s*Date") ?? labeledDate(row[dates], "Estimated\\s*Release") }; }).filter((release) => release.product && release.name && release.releaseDate && release.lockdownDate); }
function parseWofBuilds(html) { const table = [...String(html ?? "").matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/gi)].map((match) => match[0]).find((value) => { const text = stripHtml(value).toLowerCase(); return text.includes("branch") && text.includes("live date") && text.includes("status"); }); if (!table) throw new Error("WOF Builds has no expected builds table."); const rows = htmlRows(table).slice(1).map((row) => ({ name: strictVersion(row[0]), iosStatus: String(row[3] ?? "").toUpperCase(), iosLiveDate: dateFromText(row[4]), androidStatus: String(row[8] ?? "").toUpperCase(), androidLiveDate: dateFromText(row[9]) })).filter((row) => row.name); const releases = rows.flatMap((row) => { const liveDates = [row.iosStatus === "LIVE" ? row.iosLiveDate : null, row.androidStatus === "LIVE" ? row.androidLiveDate : null].filter(Boolean).sort(); return liveDates.length ? [{ name: row.name, releaseDate: liveDates[0], lockdownDate: null }] : []; }); const production = [...releases].sort((a, b) => compareVersion(b.name, a.name))[0]; if (!production) throw new Error("WOF Builds has no production LIVE build."); return { latestProduction: production, releases, fetchedAt: new Date().toISOString(), provenance: { confluencePageId: "669255125", source: "Confluence WOF Builds" } }; }
function htmlRows(table) { return [...String(table).matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((row) => [...row[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((cell) => stripHtml(cell[1]))).filter((row) => row.length); }
function labeledDate(value, label) { const match = String(value ?? "").match(new RegExp(`${label}[^0-9]*(\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[\\/-]\\d{1,2}[\\/-]\\d{2,4})`, "i")); return match ? dateFromText(match[1]) : null; }
function dateFromText(value) { const direct = dateOnly(value); if (direct) return direct; const match = String(value ?? "").match(/(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})/); if (!match) return null; const year = match[3].length === 2 ? `20${match[3]}` : match[3]; return `${year}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`; }
function strictVersion(value) { const normalized = String(value ?? "").trim(); return /^\d+(?:\.\d+)+$/.test(normalized) ? normalized : null; }
function requiredConfiguration(profile) { const config = profile.configuration ?? {}; return [config.baseUrl, config.email, config.token].filter(Boolean); }
function parseDiceFeatureGlossary(html) {
  // The live QA Labels Glossary has several tables. Its Feature table currently
  // uses the order "Feature | Labels" (not the formerly assumed heading/order).
  const tables = [...String(html ?? "").matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/gi)].map((match) => htmlRows(match[0]));
  const rows = tables.find((table) => {
    const headers = table[0]?.map((value) => value.toLowerCase()) ?? [];
    return headers.some((value) => value.includes("feature")) && headers.some((value) => value.includes("label"));
  });
  if (!rows) throw new Error("Dice feature glossary lacks a Feature and Labels table.");
  const headers = rows[0].map((value) => value.toLowerCase());
  const labelIndex = headers.findIndex((value) => value.includes("label"));
  const featureIndex = headers.findIndex((value) => value.includes("feature"));
  return rows.slice(1).flatMap((row) => String(row[labelIndex] ?? "").split(/[;,\n]+/).map((label) => ({ label: label.trim(), feature: row[featureIndex]?.trim() ?? "" }))).filter((row) => row.label && row.feature);
}
function stripHtml(value) {
  // Confluence stores date-picker values in a self-closing <time datetime>
  // element. Preserve the date before removing markup so the release parser
  // can use the visible field label plus its canonical ISO date.
  return String(value ?? "")
    .replace(/<time\b[^>]*\bdatetime=["'](\d{4}-\d{2}-\d{2})["'][^>]*\/?\s*>/gi, " $1 ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .trim();
}
function dateOnly(value) { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null; }
function compareVersion(left, right) { const a = String(left).split(".").map(Number); const b = String(right).split(".").map(Number); for (let index = 0; index < Math.max(a.length, b.length); index += 1) { const result = (a[index] ?? 0) - (b[index] ?? 0); if (result) return result; } return String(left).localeCompare(String(right)); }
function parseConfiguredJson(name) { const value = name ? process.env[name] : null; if (!value) return []; try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : []; } catch { throw new Error("Configured source metadata is invalid."); } }
function unavailableSource(game, reason) { const fail = async () => { throw new Error(`Configured source is unavailable for game: ${game}. ${reason}`); }; return { fetchIssues: fail, fetchVersions: fail, fetchLockdownDates: fail, fetchHistoricalVersionStates: fail, fetchGameAreas: fail, fetchIssueChangelog: fail, fetchReleaseContext: fail, hasIssueChangelogTransport: false }; }
