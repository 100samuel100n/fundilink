/** scheduled_during arrives as a Postgres tstzrange string: ["2026-11-29 09:00:00+03","2026-11-29 11:00:00+03") */
export function parseRange(r: string | null | undefined): { start: Date; end: Date } | null {
  if (!r) return null;
  const m = /[\[(]"?([^",]+)"?,\s*"?([^")\]]+)"?[\])]/.exec(r);
  if (!m) return null;
  // Postgres prints offsets as "+03" (hours only) or "+0530"; ISO needs "+03:00". Normalise before parsing.
  const iso = (v: string) => v.trim().replace(' ', 'T').replace(/([+-]\d{2})(\d{2})$/, '$1:$2').replace(/([+-]\d{2})$/, '$1:00');
  const s = new Date(iso(m[1])), e = new Date(iso(m[2]));
  return isNaN(+s) || isNaN(+e) ? null : { start: s, end: e };
}
export const fmtDateTime = (d: Date) => d.toLocaleString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const fmtDay = (d: Date) => d.toLocaleDateString('en-KE', { weekday: 'long', day: 'numeric', month: 'long' });
export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const dayLabel = (iso: string) => { const d = new Date(iso), t = new Date(), y = new Date(Date.now() - 864e5); return d.toDateString() === t.toDateString() ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : d.toLocaleDateString('en-KE', { weekday: 'long', day: 'numeric', month: 'short' }); };
