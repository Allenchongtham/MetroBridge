/**
 * Formatting helpers (brief 6.7): plain words, "~" for estimates, 24 h times, "6 min" durations.
 * All simulation timestamps are ISO strings with an IST offset (+05:30).
 */
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** "~1,240" for estimates. */
export function formatEstimate(value: number): string {
  return `~${Math.round(value).toLocaleString('en-IN')}`;
}

export function formatCount(value: number): string {
  return Math.round(value).toLocaleString('en-IN');
}

/** "+120/min" or "−40/min"; "Stable" when ~0. */
export function formatTrend(perMin: number): string {
  const v = Math.round(perMin);
  if (v === 0) return 'Stable';
  return v > 0 ? `+${v}/min` : `−${Math.abs(v)}/min`;
}

export function formatMinutes(min: number): string {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}

/** Convert epoch ms to IST wall-clock parts. */
function istParts(ms: number) {
  const d = new Date(ms + IST_OFFSET_MS);
  return {
    y: d.getUTCFullYear(),
    mo: d.getUTCMonth() + 1,
    d: d.getUTCDate(),
    h: d.getUTCHours(),
    m: d.getUTCMinutes(),
    s: d.getUTCSeconds(),
  };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "18:36:05" (IST) from an ISO timestamp or epoch ms. */
export function formatClock(ts: string | number, withSeconds = true): string {
  const ms = typeof ts === 'number' ? ts : Date.parse(ts);
  if (Number.isNaN(ms)) return '--:--';
  const p = istParts(ms);
  return withSeconds ? `${pad(p.h)}:${pad(p.m)}:${pad(p.s)}` : `${pad(p.h)}:${pad(p.m)}`;
}

/** ISO string with +05:30 offset, e.g. "2026-11-28T18:36:00+05:30". */
export function toIstIso(ms: number): string {
  const p = istParts(ms);
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.m)}:${pad(p.s)}+05:30`;
}

/** Epoch ms for a date + IST wall-clock time ("18:25:00"). */
export function istTimeToMs(date: string, time: string): number {
  return Date.parse(`${date}T${time}+05:30`);
}

/** Minutes between two ISO timestamps (b − a). */
export function minutesBetween(a: string, b: string): number {
  return (Date.parse(b) - Date.parse(a)) / 60000;
}

/** "3 s ago", "4 min ago" relative to the simulation clock. */
export function formatAge(ts: string | undefined, nowTs: string | undefined): string {
  if (!ts || !nowTs) return 'unknown';
  const sec = Math.max(0, Math.round((Date.parse(nowTs) - Date.parse(ts)) / 1000));
  if (sec < 60) return `${sec} s ago`;
  const min = Math.round(sec / 60);
  return `${min} min ago`;
}

export function formatPercent(v: number): string {
  return `${Math.round(v)}%`;
}
