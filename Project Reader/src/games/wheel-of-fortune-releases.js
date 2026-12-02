import { unavailableMajorRelease } from "../latest-major-release.js";
import { WHEEL_OF_FORTUNE } from "../config/wheel-of-fortune.js";

const evidence = { source: "CONFLUENCE", contentId: WHEEL_OF_FORTUNE.confluencePageId };

/** Parse Branch and platform live-date columns independently of current LIVE status. */
export function parseWofBuilds(html) {
  const tables = [...String(html ?? "").matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)];
  for (const table of tables) {
    const rows = tableRows(table[1]);
    const headerEnd = rows.findIndex((row) => row.some((cell) => text(cell).toLowerCase() === "live date"));
    if (headerEnd < 0) continue;
    const headers = rows[headerEnd].map((cell, index) => rows.slice(0, headerEnd + 1).map((row) => text(row[index]).toLowerCase()).join(" "));
    const branchIndex = headers.findIndex((header) => /\bbranch\b/.test(header));
    const iosIndex = headers.findIndex((header) => /\bios\b/.test(header) && /live date/.test(header));
    const androidIndex = headers.findIndex((header) => /\bandroid\b/.test(header) && /live date|100%.*rollout/.test(header));
    if ([branchIndex, iosIndex, androidIndex].some((index) => index < 0)) continue;
    const statusIndex = (platform) => headers.findIndex((header) => header.includes(platform) && /\bstatus\b/.test(header));
    const builds = rows.slice(headerEnd + 1).flatMap((row) => {
      const branch = text(String(row[branchIndex] ?? "").replace(/<[^>]*>/g, ""));
      if (!/^\d+(?:\.\d+)+$/.test(branch)) return [];
      return [{ branch, iosLiveDate: liveDate(row[iosIndex]), androidLiveDate: liveDate(row[androidIndex], true), iosStatus: text(row[statusIndex("ios")]).toUpperCase(), androidStatus: text(row[statusIndex("android")]).toUpperCase() }];
    });
    const releases = builds.flatMap((build) => {
      const dates = [build.iosStatus === "LIVE" ? build.iosLiveDate : null, build.androidStatus === "LIVE" ? build.androidLiveDate : null].filter(Boolean).sort();
      return dates.length ? [{ name: build.branch, releaseDate: dates.at(-1), lockdownDate: null }] : [];
    });
    return { builds, releases, latestProduction: [...releases].sort((a, b) => compareVersions(b.name, a.name))[0] ?? null, fetchedAt: new Date().toISOString(), provenance: { confluencePageId: evidence.contentId, source: "Confluence WOF Builds" } };
  }
  throw new Error("WOF Builds lacks Branch and platform Live Date columns.");
}

/** Shared, status-independent metadata for every numeric Confluence Branch. */
export function resolveWofReleaseCatalog({ sourceVersions, externalContext }) {
  if (!Array.isArray(externalContext?.builds) || externalContext.provenance?.confluencePageId !== evidence.contentId) return { availability: "UNAVAILABLE", releases: [], unavailableReasons: ["Authoritative Confluence Branch/live-date evidence is unavailable."] };
  if (!Array.isArray(sourceVersions)) return { availability: "UNAVAILABLE", releases: [], unavailableReasons: ["Jira version catalogue is unavailable."] };
  const branches = new Map();
  for (const build of externalContext.builds) {
    const branch = String(build.branch ?? "").trim();
    if (!/^\d+(?:\.\d+)+$/.test(branch)) continue;
    const dates = branches.get(branch) ?? { ios: new Set(), android: new Set() };
    if (validDate(build.iosLiveDate)) dates.ios.add(build.iosLiveDate);
    if (validDate(build.androidLiveDate)) dates.android.add(build.androidLiveDate);
    branches.set(branch, dates);
  }
  const releases = [...branches].map(([name, dates]) => {
    const matches = sourceVersions.filter((entry) => String(entry.name ?? "").trim() === name && entry.id != null && String(entry.id).trim());
    const ids = [...new Set(matches.map((entry) => String(entry.id)))];
    const id = ids.length === 1 && !sourceVersions.some((entry) => String(entry.id) === ids[0] && String(entry.name ?? "").trim() !== name) ? ids[0] : null;
    const ios = [...dates.ios].sort(); const android = [...dates.android].sort();
    const releaseDate = [...ios, ...android].sort().at(-1) ?? null;
    return { id, name, releaseDate, liveDate: releaseDate, lockdownDate: null,
      platformDates: { ios: ios.at(-1) ?? null, android: android.at(-1) ?? null },
      evidence: { ...evidence, platformDateEvidence: { ios, android }, jiraVersion: { id, name } },
    };
  }).sort((a, b) => compareVersions(b.name, a.name));
  return { availability: "AVAILABLE", releases, unavailableReasons: [] };
}

/** Resolve only the requested exact Jira ID; never substitute latest production. */
export function resolveWofRelease({ releaseId, ...input }) {
  const catalog = resolveWofReleaseCatalog(input);
  return catalog.releases.find((release) => release.id !== null && release.id === String(releaseId) && release.releaseDate) ?? null;
}

export function selectWofLatestMajorRelease(input) {
  const catalog = resolveWofReleaseCatalog(input);
  if (catalog.availability !== "AVAILABLE") return majorUnavailable(catalog.unavailableReasons[0]);
  const selected = catalog.releases.find((release) => /^\d+\.\d+$/.test(release.name) && release.releaseDate);
  if (!selected) return majorUnavailable("No major Branch with valid live-date evidence is available.");
  if (!selected.id) return majorUnavailable(`An unambiguous Jira release ID mapped exactly to ${selected.name} is unavailable.`);
  return { contractVersion: "1.0", availability: "AVAILABLE", game: WHEEL_OF_FORTUNE.game,
    version: selected.name, liveDate: selected.liveDate, releaseId: selected.id, platformDates: selected.platformDates,
    evidence: { ...selected.evidence, selectionPolicy: "Highest numeric major Branch with valid live dates; completed date is the later platform date." }, unavailableReasons: [],
  };
}

export function majorUnavailable(reason, game = WHEEL_OF_FORTUNE.game) {
  return unavailableMajorRelease(game, reason, game === WHEEL_OF_FORTUNE.game ? { ...evidence } : {});
}

function compareVersions(a, b) {
  const left = a.split(".").map(BigInt); const right = b.split(".").map(BigInt);
  for (let i = 0; i < Math.max(left.length, right.length); i++) { const x = left[i] ?? 0n; const y = right[i] ?? 0n; if (x !== y) return x > y ? 1 : -1; }
  return 0;
}
function validDate(value) { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value; }
function text(html) {
  return String(html ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;|&#xA0;/gi, " ").replace(/&amp;/gi, "&").replace(/\s+/g, " ").trim();
}
function dateIn(html) {
  const value = String(html ?? "");
  const iso = value.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
  if (iso) return validDate(iso) ? iso : null;
  const m = text(value).match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})\b/);
  if (!m) return null;
  const date = `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return validDate(date) ? date : null;
}
function liveDate(html, android = false) {
  const value = String(html ?? "");
  if (android && /\d+\s*%/.test(text(value))) {
    const blocks = [...value.matchAll(/<(?:p|div|li)\b[^>]*>([\s\S]*?)<\/(?:p|div|li)>/gi)].map((m) => m[1]);
    const completed = blocks.filter((block) => /\b100\s*%/.test(text(block)));
    const completedDates = (completed.length ? completed : [value]).map(completedRolloutDate).filter(Boolean);
    return completedDates.sort().at(-1) ?? null;
  }
  return dateIn(value);
}
function completedRolloutDate(html) {
  // Remove rendered date labels so each Confluence <time> contributes one date.
  const plain = text(String(html).replace(/<time\b[^>]*datetime=["']([^"']+)["'][^>]*>(?:[\s\S]*?<\/time>)?/gi, " $1 "));
  const dates = [...plain.matchAll(/\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b/g)];
  const labels = [...plain.matchAll(/\b(\d+)\s*%\s*rollout/gi)];
  const completed = labels.find((label) => label[1] === "100");
  if (!completed || !dates.length) return null;
  // Source rows use either "date percentage" or "percentage date" consistently.
  const dateFirst = dates[0].index < labels[0].index;
  const date = dateFirst ? dates.filter((date) => date.index < completed.index).at(-1) : dates.find((date) => date.index > completed.index);
  return date ? dateIn(date[0]) : null;
}

function tableRows(html) {
  const rows = []; const pending = [];
  for (const match of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const row = []; let col = 0;
    const carry = () => { while (pending[col]?.remaining) { row[col] = pending[col].value; pending[col].remaining--; col++; } };
    for (const cell of match[1].matchAll(/<t[hd]\b([^>]*)>([\s\S]*?)<\/t[hd]>/gi)) {
      carry();
      const colspan = Number(cell[1].match(/colspan=["'](\d+)["']/i)?.[1] ?? 1);
      const rowspan = Number(cell[1].match(/rowspan=["'](\d+)["']/i)?.[1] ?? 1);
      for (let i = 0; i < colspan; i++, col++) { row[col] = cell[2]; if (rowspan > 1) pending[col] = { value: cell[2], remaining: rowspan - 1 }; }
    }
    carry(); rows.push(row);
  }
  return rows;
}
