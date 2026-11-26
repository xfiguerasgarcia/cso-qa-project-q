/**
 * Reporting windows are calendar-date windows in an IANA timezone. Jira JQL
 * receives the local date text; translated timestamps are compared to the
 * equivalent UTC instants with an inclusive start and exclusive end.
 */
export function resolveReportingWindow({ startDate = null, endDate = null, timezone = "Europe/Madrid", asOfDate = null, extractionTimestamp = null } = {}) {
  assertTimeZone(timezone);
  assertDate(startDate, "startDate");
  assertDate(endDate, "endDate");
  if (startDate && endDate && startDate > endDate) throw new RangeError("startDate must be on or before endDate");
  const extractedAt = extractionTimestamp ?? new Date().toISOString();
  if (Number.isNaN(Date.parse(extractedAt))) throw new RangeError("extractionTimestamp must be a valid timestamp");
  const resolvedAsOfDate = asOfDate ?? dateInTimeZone(extractedAt, timezone);
  assertDate(resolvedAsOfDate, "asOfDate");
  const endExclusiveDate = endDate ? addDays(endDate, 1) : null;
  return {
    timezone,
    asOfDate: resolvedAsOfDate,
    startDate,
    endDate,
    startInclusive: startDate ? localMidnightUtc(startDate, timezone) : null,
    endExclusive: endExclusiveDate ? localMidnightUtc(endExclusiveDate, timezone) : null,
    endExclusiveDate,
    extractionTimestamp: extractedAt,
  };
}

export function isWithinReportingWindow(timestamp, window) {
  const value = Date.parse(timestamp);
  if (Number.isNaN(value)) return false;
  if (window.startInclusive && value < Date.parse(window.startInclusive)) return false;
  if (window.endExclusive && value >= Date.parse(window.endExclusive)) return false;
  return true;
}

function localMidnightUtc(date, timezone) {
  const [year, month, day] = date.split("-").map(Number);
  const wallClockEpoch = Date.UTC(year, month - 1, day, 0, 0, 0);
  let instant = wallClockEpoch - offsetAt(wallClockEpoch, timezone);
  // Re-evaluate after applying the offset so the correct rule is used on a
  // daylight-saving boundary.
  instant = wallClockEpoch - offsetAt(instant, timezone);
  return new Date(instant).toISOString();
}

function offsetAt(instant, timezone) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(new Date(instant));
  const value = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)]));
  return Date.UTC(value.year, value.month - 1, value.day, value.hour, value.minute, value.second) - instant;
}

function dateInTimeZone(timestamp, timezone) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(timestamp));
  const value = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

function addDays(date, days) { const [year, month, day] = date.split("-").map(Number); return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10); }
function assertDate(value, name) { if (value !== null && !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new RangeError(`${name} must be YYYY-MM-DD or null`); }
function assertTimeZone(timezone) { try { new Intl.DateTimeFormat("en", { timeZone: timezone }); } catch { throw new RangeError(`Unsupported reporting timezone: ${timezone}`); } }
