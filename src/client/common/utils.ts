import type { ExpressionSpecification } from 'maplibre-gl';

import type { Photo } from './types';

/**
 * One colour per Location precision. Everything that draws or names the
 * classification reads these — markers, the route editor's points, the
 * Location filter and the Help panel's legend — so the legend cannot describe
 * a colour the map no longer uses.
 */
export const GPS_COLORS = {
  exif: '#3b82f6',
  inferred: '#f59e0b',
  user: '#22c55e',
  none: '#9ca3af'
} as const;

/** MapLibre paint expression picking the colour for a feature's `gps` property. */
export const gpsColorExpression = [
  'match',
  ['get', 'gps'],
  'exif',
  GPS_COLORS.exif,
  'user',
  GPS_COLORS.user,
  'inferred',
  GPS_COLORS.inferred,
  GPS_COLORS.none
] satisfies ExpressionSpecification;

/**
 * A paint value that scales with zoom: the given values at zooms 2, 8 and 14,
 * linear in between. Markers and route points share these stops.
 */
export function byZoom(
  atZ2: number | ExpressionSpecification,
  atZ8: number | ExpressionSpecification,
  atZ14: number | ExpressionSpecification
): ExpressionSpecification {
  return ['interpolate', ['linear'], ['zoom'], 2, atZ2, 8, atZ8, 14, atZ14];
}

export function getYear(photo: Photo): string | null {
  if (photo.date === '') return null;
  return photo.date.split(':')[0] ?? null;
}

export function toUtcSortKey(date: string, tz: string | null) {
  const iso = date
    .replace(/^(?<y>\d{4}):(?<m>\d{2}):(?<d>\d{2})/v, '$1-$2-$3')
    .replace(' ', 'T');
  return new Date(iso + (tz ?? 'Z')).toISOString();
}

/**
 * "YYYY:MM:DD HH:MM:SS" -> "D.M.YYYY HH:MM:SS". The time is optional and may
 * lack seconds. Null when the date part can't be read.
 */
function finnishDate(exifDate: string): string | null {
  const [datePart = '', timePart = ''] = exifDate.split(' ');
  const [year, month, day] = datePart.split(':');
  if (year === undefined || month === undefined || day === undefined) {
    return null;
  }
  const date = `${parseInt(day, 10)}.${parseInt(month, 10)}.${year}`;
  const [h, m, sec] = timePart.split(':');
  if (h === undefined || h === '' || m === undefined) return date;
  return sec === undefined ? `${date} ${h}:${m}` : `${date} ${h}:${m}:${sec}`;
}

const tzPattern = /^(?<sign>[+-])(?<h>\d{2}):(?<m>\d{2})$/;

function formatTz(tz: string) {
  // "+03:00" -> "+3", "-05:30" -> "-5:30", "+00:00" -> "UTC"
  const match = tzPattern.exec(tz);
  if (match === null) return tz;
  const hours = parseInt(match.groups!.h!, 10);
  const minutes = match.groups!.m!;
  if (hours === 0 && minutes === '00') return 'UTC';
  const short = `${match.groups!.sign!}${hours}`;
  if (minutes === '00') return short;
  return `${short}:${minutes}`;
}

export function formatDate(dateStr: string, tz?: string | null) {
  if (dateStr === '') return 'Unknown date';
  const local = finnishDate(dateStr);
  if (local === null) return dateStr;
  if (tz === undefined || tz === null || tz === '') return local;
  return `${local} ${formatTz(tz)}`;
}

export function editableDateStr(exifDate: string) {
  return finnishDate(exifDate) ?? '';
}

export function isVideo(item: Photo) {
  return item.type === 'video';
}

function toDMS(decimal: number) {
  const abs = Math.abs(decimal);
  const deg = Math.floor(abs);
  const min = (abs - deg) * 60;
  return `${deg}°${min.toFixed(1)}'`;
}

export function formatCoords(coords: { lat: number; lon: number } | null) {
  if (coords !== null) {
    const ns = coords.lat >= 0 ? 'N' : 'S';
    const ew = coords.lon >= 0 ? 'E' : 'W';
    return `${toDMS(coords.lat)}${ns}, ${toDMS(coords.lon)}${ew}`;
  }
  return 'No location';
}

export function getVideoUrl(photo: Photo) {
  return `video/${photo.uuid}`;
}

const exifDatePattern =
  /^(?<yr>\d{4}):(?<mo>\d{2}):(?<dy>\d{2}) (?<hr>\d{2}):(?<mi>\d{2}):(?<sc>\d{2})$/;

export function parseExifDate(dateStr: string): Date | null {
  const match = exifDatePattern.exec(dateStr);
  if (match?.groups === undefined) return null;
  const { yr, mo, dy, hr, mi, sc } = match.groups;
  return new Date(
    parseInt(yr!, 10),
    parseInt(mo!, 10) - 1,
    parseInt(dy!, 10),
    parseInt(hr!, 10),
    parseInt(mi!, 10),
    parseInt(sc!, 10)
  );
}

/** Hours from an EXIF date to `target`, or null when the EXIF date is unreadable. */
export function offsetHoursTo(exifDate: string, target: Date): number | null {
  const orig = parseExifDate(exifDate);
  if (orig === null) return null;
  return (target.getTime() - orig.getTime()) / 3600000;
}

const userDatePattern =
  /^(?<dy>\d{1,2})\.(?<mo>\d{1,2})\.(?<yr>\d{4})?\s*(?<tm>\d{1,2}:\d{2}(?::\d{2})?)?$/;

// The offset is computed through `new Date`, which would roll 32.13. over
// into the next year rather than refuse it — so range-check before it gets there.
function isRealDay(year: number, month: number, day: number) {
  const daysInMonth = new Date(year, month, 0).getDate();
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth;
}

function isRealTime(time: string) {
  const [hr = 0, mi = 0, sc = 0] = time.split(':').map(Number);
  return hr <= 23 && mi <= 59 && sc <= 59;
}

function timeParts(typed: string | undefined, original: Date): number[] {
  if (typed === undefined) {
    return [original.getHours(), original.getMinutes(), original.getSeconds()];
  }
  return typed.split(':').map(Number);
}

/**
 * Read a date typed as "D.M.[YYYY] [HH:MM[:SS]]". The year and the time are
 * optional and come from `original` when left out. Typed seconds default to 0.
 */
export function parseUserDatetime(input: string, original: Date): Date | null {
  const match = userDatePattern.exec(input.trim());
  if (match?.groups === undefined) return null;
  const { dy, mo, yr, tm } = match.groups;
  const day = parseInt(dy!, 10);
  const month = parseInt(mo!, 10);
  // An optional group that matched nothing is undefined.
  const year = yr === undefined ? original.getFullYear() : parseInt(yr, 10);
  if (!isRealDay(year, month, day)) return null;
  if (tm !== undefined && !isRealTime(tm)) return null;
  const [hr = 0, mi = 0, sc = 0] = timeParts(tm, original);
  return new Date(year, month - 1, day, hr, mi, sc);
}

/**
 * A number property of a map feature. MapLibre gives the properties as any,
 * so the function checks the type.
 */
export function numberProp(
  properties: Record<string, unknown> | null | undefined,
  key: string
): number | undefined {
  const value = properties?.[key];
  return typeof value === 'number' ? value : undefined;
}
