/** Sum `value` into the last `weeks` Monday-based weeks (income and activity charts). */
export function weeklyTotals(rows: { at: string; value: number }[], weeks = 8): { label: string; value: number }[] {
  const mondayOf = (d: Date) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  const start = mondayOf(new Date()); start.setDate(start.getDate() - 7 * (weeks - 1));
  const buckets = Array.from({ length: weeks }, (_, i) => { const d = new Date(start); d.setDate(d.getDate() + 7 * i); return { d, value: 0 }; });
  for (const r of rows) {
    const t = new Date(r.at); if (isNaN(+t) || t < start) continue;
    const idx = Math.min(weeks - 1, Math.floor((+mondayOf(t) - +start) / (7 * 864e5)));
    if (idx >= 0) buckets[idx].value += r.value;
  }
  return buckets.map((b) => ({ label: b.d.toLocaleDateString('en-KE', { day: 'numeric', month: 'short' }), value: b.value }));
}
export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
export const kesShort = (minor: number) => `KSh ${Math.round(minor / 100).toLocaleString('en-KE')}`;
