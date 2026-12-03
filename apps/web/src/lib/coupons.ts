/** Loyalty redemptions produce a single-use code. Keep them in this browser so they appear as one-click chips at checkout. */
const KEY = 'fl.coupons';
export interface Coupon { code: string; value: number; at: number }
const read = (): Coupon[] => { try { return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as Coupon[]).filter((c) => Date.now() - c.at < 89 * 864e5); } catch { return []; } };
export const coupons = {
  list: read,
  add(code: string, value: number) { try { localStorage.setItem(KEY, JSON.stringify([{ code, value, at: Date.now() }, ...read().filter((x) => x.code !== code)].slice(0, 10))); } catch { /* ignore */ } },
  remove(code: string) { try { localStorage.setItem(KEY, JSON.stringify(read().filter((x) => x.code !== code))); } catch { /* ignore */ } },
};
export const reviewedIds = {
  all(): Set<string> { try { return new Set(JSON.parse(localStorage.getItem('fl.reviewed') ?? '[]')); } catch { return new Set(); } },
  mark(id: string) { try { const s = reviewedIds.all(); s.add(id); localStorage.setItem('fl.reviewed', JSON.stringify([...s].slice(-200))); } catch { /* ignore */ } },
};
