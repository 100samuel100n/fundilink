const KEY = 'fl.ref';
export const cleanRef = (c: string) => c.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
export const storedRef = (): { code: string; source: 'link' | 'code' } | null => { try { const v = localStorage.getItem(KEY); return v ? JSON.parse(v) : null; } catch { return null; } };
export const storeRef = (code: string, source: 'link' | 'code') => { try { localStorage.setItem(KEY, JSON.stringify({ code: cleanRef(code), source })); } catch { /* storage blocked */ } };
export const clearRef = () => { try { localStorage.removeItem(KEY); } catch { /* ignore */ } };
