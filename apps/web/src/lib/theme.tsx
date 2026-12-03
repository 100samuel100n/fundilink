'use client';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type ThemePref = 'system' | 'light' | 'dark';
const KEY = 'fl.theme';

interface ThemeCtx { pref: ThemePref; resolved: 'light' | 'dark'; setPref: (p: ThemePref) => void; cycle: () => void }
const Ctx = createContext<ThemeCtx>({ pref: 'system', resolved: 'light', setPref: () => {}, cycle: () => {} });
export const useTheme = () => useContext(Ctx);

/**
 * Boot script, inlined in <head> BEFORE first paint so a saved choice never flashes the wrong colours.
 * 'system' leaves the attribute off so the CSS media query follows the OS; 'light'/'dark' force it.
 */
export const THEME_BOOT = `try{var t=localStorage.getItem('${KEY}');if(t==='light'||t==='dark')document.documentElement.setAttribute('data-theme',t)}catch(e){}`;

const sysDark = () => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [pref, setPrefState] = useState<ThemePref>('system');
  const [os, setOs] = useState<'light' | 'dark'>('light');
  useEffect(() => {
    try { const t = localStorage.getItem(KEY); if (t === 'light' || t === 'dark') setPrefState(t); } catch { /* private mode */ }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = () => setOs(mq.matches ? 'dark' : 'light'); on();
    mq.addEventListener('change', on); return () => mq.removeEventListener('change', on);
  }, []);
  const setPref = useCallback((p: ThemePref) => {
    setPrefState(p);
    const el = document.documentElement;
    if (p === 'system') el.removeAttribute('data-theme'); else el.setAttribute('data-theme', p);
    try { if (p === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, p); } catch { /* ignore */ }
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', (p === 'system' ? (sysDark() ? 'dark' : 'light') : p) === 'dark' ? '#060D17' : '#142A3B');
  }, []);
  const cycle = useCallback(() => setPref(pref === 'system' ? 'light' : pref === 'light' ? 'dark' : 'system'), [pref, setPref]);
  const value = useMemo<ThemeCtx>(() => ({ pref, resolved: pref === 'system' ? os : pref, setPref, cycle }), [pref, os, setPref, cycle]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
