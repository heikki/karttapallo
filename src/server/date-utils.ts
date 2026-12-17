/**
 * Shared date and timezone parsing utilities for server-side code.
 */

export const exifDatePattern =
  /^(?<yr>\d{4}):(?<mo>\d{2}):(?<dy>\d{2}) (?<hr>\d{2}):(?<mi>\d{2}):(?<sc>\d{2})$/v;

function pad(n: number) {
  return String(n).padStart(2, '0');
}

/**
 * The six fields of "YYYY:MM:DD HH:MM:SS", month counted from 0, in the order
 * `new Date(...)` and `Date.UTC(...)` take them. Null when it isn't one.
 */
function exifFields(
  dateStr: string
): [number, number, number, number, number, number] | null {
  const g = exifDatePattern.exec(dateStr)?.groups;
  if (g === undefined) return null;
  return [
    Number(g.yr),
    Number(g.mo) - 1,
    Number(g.dy),
    Number(g.hr),
    Number(g.mi),
    Number(g.sc)
  ];
}

/**
 * Apply an hour offset to an EXIF date string. Runs on the host's local clock,
 * as the client's preview of the same edit does.
 */
export function applyHourOffset(dateStr: string, hours: number) {
  if (hours === 0) return dateStr;
  const fields = exifFields(dateStr);
  if (fields === null) return dateStr;
  const d = new Date(...fields);
  d.setTime(d.getTime() + Math.round(hours * 3600000));
  return `${d.getFullYear()}:${pad(d.getMonth() + 1)}:${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** Convert local date + tz offset to UTC sortable string. */
export function dateToUtc(dateStr: string, tz: string | null) {
  if (tz === null || tz === '') return dateStr;
  const localEpoch = localEpochFromExif(dateStr);
  if (localEpoch === null) return dateStr;
  return exifFromLocalEpoch(localEpoch - tzOffsetToSeconds(tz));
}

/** Get timezone offset in fractional hours. "+03:00" -> 3, "-05:30" -> -5.5 */
export function tzOffsetHours(tz: string | null) {
  if (tz === null || tz === '') return 0;
  return tzOffsetToSeconds(tz) / 3600;
}

/** Convert UTC offset string like "+03:00" to seconds. */
export function tzOffsetToSeconds(offset: string) {
  const sign = offset.startsWith('+') ? 1 : -1;
  const h = parseInt(offset.slice(1, 3), 10);
  const m = parseInt(offset.slice(4, 6), 10);
  return sign * (h * 3600 + m * 60);
}

/** Inverse of tzOffsetToSeconds: 10800 -> "+03:00", -18000 -> "-05:00". */
export function secondsToTzOffset(seconds: number) {
  const sign = seconds >= 0 ? '+' : '-';
  const abs = Math.abs(seconds);
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  return `${sign}${pad(h)}:${pad(m)}`;
}

/**
 * Format an EXIF local date "YYYY:MM:DD HH:MM:SS" from an epoch-seconds value
 * whose UTC components already spell the desired local wall clock (i.e. the
 * instant already shifted by the local offset). Reads UTC getters so the host
 * timezone never leaks in.
 */
export function exifFromLocalEpoch(localEpochSec: number) {
  const d = new Date(localEpochSec * 1000);
  return `${d.getUTCFullYear()}:${pad(d.getUTCMonth() + 1)}:${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

/**
 * Inverse of exifFromLocalEpoch: parse "YYYY:MM:DD HH:MM:SS" into the
 * epoch-seconds value whose UTC components spell that wall clock. Subtract the
 * zone's offset from the result to recover the true UTC instant. Returns null
 * if the string isn't an EXIF date.
 */
export function localEpochFromExif(dateStr: string): number | null {
  const fields = exifFields(dateStr);
  return fields === null ? null : Date.UTC(...fields) / 1000;
}

/**
 * Get the system (OS) timezone offset in fractional hours at the date given
 * by an EXIF date string. DST-aware: uses the actual offset for that date.
 *
 * e.g. "2024:07:01 12:00:00" in Finland → +3 (EEST)
 *      "2024:01:15 12:00:00" in Finland → +2 (EET)
 */
export function systemTzOffsetHours(dateStr: string) {
  const fields = exifFields(dateStr);
  const d =
    fields === null ? new Date() : new Date(fields[0], fields[1], fields[2]);
  return -d.getTimezoneOffset() / 60;
}
