/**
 * Stale-while-revalidate store for the browser. Pages paint the last known data instantly, then refresh in the background,
 * which makes navigation feel immediate and keeps lists on screen through a flaky connection.
 * Namespaced per signed-in user so one account never sees another's cached data on a shared computer.
 */
const PREFIX = 'fl.cache:';
let scope = 'guest';
export const setCacheScope = (userId: string | null) => { scope = userId ?? 'guest'; };
const k = (key: string) => `${PREFIX}${scope}:${key}`;
const MAX_AGE = 7 * 24 * 3600 * 1000;

export const cache = {
  read<T>(key: string): T | undefined {
    if (typeof window === 'undefined') return undefined;
    try { const raw = window.localStorage.getItem(k(key)); if (!raw) return undefined; const { at, v } = JSON.parse(raw); return Date.now() - at > MAX_AGE ? undefined : (v as T); } catch { return undefined; }
  },
  write(key: string, v: unknown) { if (typeof window === 'undefined') return; try { window.localStorage.setItem(k(key), JSON.stringify({ at: Date.now(), v })); } catch { /* storage full: caching is best-effort */ } },
  clear() { if (typeof window === 'undefined') return; try { const del: string[] = []; for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i); if (key?.startsWith(PREFIX)) del.push(key); } del.forEach((x) => localStorage.removeItem(x)); } catch { /* ignore */ } },
};

export const userIdFromJwt = (jwt?: string | null): string | null => {
  try { return JSON.parse(atob(jwt!.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub ?? null; } catch { return null; }
};
