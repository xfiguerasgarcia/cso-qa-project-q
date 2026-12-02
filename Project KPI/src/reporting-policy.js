export const MAJOR_RELEASE_COUNT = 3;

export function isDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

export function reportingDate(timestamp) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(timestamp));
  const part = (type) => parts.find((value) => value.type === type).value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** Three calendar months, clamping month ends; Reader treats both dates as inclusive. */
export function threeMonthWindow(asOf) {
  if (!isDate(asOf)) throw new RangeError("asOf must be a valid YYYY-MM-DD date");
  const end = new Date(`${asOf}T00:00:00Z`);
  const start = new Date(end);
  start.setUTCDate(1);
  start.setUTCMonth(start.getUTCMonth() - 3);
  const lastDay = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();
  start.setUTCDate(Math.min(end.getUTCDate(), lastDay));
  return { from: start.toISOString().slice(0, 10), to: asOf };
}

/** Only consume Reader's major classification; never parse game version names. */
export function selectMajorReleases(catalog, asOf) {
  const unavailable = (reason) => ({ availability: "UNAVAILABLE", releases: [], unavailableReasons: [reason] });
  if (!catalog || (catalog.availability && catalog.availability !== "AVAILABLE") || !Array.isArray(catalog.releases)) {
    return unavailable(catalog?.unavailableReasons?.[0] || "Project Reader did not provide a complete release catalog.");
  }
  if (catalog.unclassifiedReleases?.length) return unavailable("Project Reader could not establish eligibility for every release in its catalog.");
  const candidates = [];
  const unknown = [];
  const seen = new Set();
  for (const release of catalog.releases) {
    if (release?.eligibility?.value !== "ELIGIBLE") return unavailable("Project Reader did not establish release eligibility.");
    if (isDate(release.releaseDate) && release.releaseDate > asOf) continue;
    if (typeof release.isMajorRelease !== "boolean") { unknown.push(release); continue; }
    if (!release.isMajorRelease) continue;
    if (release.id == null || !String(release.id).trim() || !isDate(release.releaseDate)) return unavailable("Project Reader did not provide a major release ID and valid release date.");
    if (seen.has(String(release.id))) return unavailable("Project Reader returned duplicate major release identities.");
    seen.add(String(release.id));
    candidates.push(release);
  }
  candidates.sort((a, b) => b.releaseDate.localeCompare(a.releaseDate) || String(b.id).localeCompare(String(a.id)));
  if (candidates.length < MAJOR_RELEASE_COUNT && unknown.length) {
    return unavailable("Project Reader must identify major releases before the available release sample can be established.");
  }
  if (!candidates.length) return unavailable("Project Reader provided no eligible major releases.");
  const selected = candidates.slice(0, MAJOR_RELEASE_COUNT);
  const oldestDate = selected.at(-1).releaseDate;
  if (unknown.some((release) => !isDate(release.releaseDate) || release.releaseDate >= oldestDate)) {
    return unavailable("Project Reader must identify major releases among the latest release candidates.");
  }
  return { availability: "AVAILABLE", releases: selected, unavailableReasons: [] };
}

/** Equal weight per release, with rounding only after averaging full-precision rates. */
export function averageReleaseResults(selection, releases, rawPercent) {
  const expectedReleaseCount = MAJOR_RELEASE_COUNT;
  if (selection.availability !== "AVAILABLE") return { state: "UNAVAILABLE", valuePercent: null, reason: selection.unavailableReasons[0], releases: [], releaseCount: 0, expectedReleaseCount, limitations: [] };
  const selectedCount = selection.releases.length;
  const limitations = selectedCount > 0 && selectedCount < expectedReleaseCount ? [{
    code: "INSUFFICIENT_RELEASE_HISTORY",
    message: `Based on only ${selectedCount} of the standard ${expectedReleaseCount} major releases; limited release history.`,
    actualReleaseCount: selectedCount,
    expectedReleaseCount,
  }] : [];
  const sample = { releases, releaseCount: releases.length, expectedReleaseCount, limitations };
  const incomplete = releases.find((result) => result.state !== "AVAILABLE" || !Number.isFinite(result.valuePercent));
  if (selectedCount < 1 || selectedCount > expectedReleaseCount || releases.length !== selectedCount || incomplete) {
    return { state: incomplete?.state === "PARTIALLY_AVAILABLE" ? "PARTIALLY_AVAILABLE" : "UNAVAILABLE", valuePercent: null,
      reason: incomplete?.reason || "Complete KPI facts for every selected major release are required.", ...sample };
  }
  const mean = releases.reduce((sum, result) => sum + rawPercent(result), 0) / selectedCount;
  return { state: "AVAILABLE", valuePercent: Math.round(mean * 100) / 100, ...sample };
}
