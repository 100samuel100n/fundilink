'use client';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { Booking } from '@fundilink/sdk';
import { api } from './api';
import { useAuth } from './auth';
import { usePoll } from './hooks';
import { playSound, soundForTemplate } from './sounds';

const CUSTOMER_ACTION = ['pending_payment', 'awaiting_completion'];
const LIVE = ['en_route', 'arrived'];
interface Badges { promos: number; notifs: number; action: number; requests: number; quoteRequests: number; live: Booking | null; side: 'customer' | 'professional' | null; refresh: () => void }
const zero: Badges = { promos: 0, notifs: 0, action: 0, requests: 0, quoteRequests: 0, live: null, side: null, refresh: () => {} };
const Ctx = createContext<Badges>(zero);
export const useBadges = () => useContext(Ctx);
const parse = (d: any) => { if (typeof d === 'string') { try { return JSON.parse(d); } catch { return {}; } } return d ?? {}; };

/** One shared poll (every 45 s, and when the tab regains focus) feeds the bell, sidebar counts and the live-journey pill. */
export function BadgeProvider({ children }: { children: React.ReactNode }) {
  const { session, isCustomer, isPro } = useAuth();
  const path = usePathname();
  const side: 'customer' | 'professional' | null = path.startsWith('/professional') ? (isPro ? 'professional' : null) : isCustomer ? 'customer' : isPro ? 'professional' : null;
  const [b, setB] = useState<Omit<Badges, 'refresh' | 'side'>>({ promos: 0, notifs: 0, action: 0, requests: 0, quoteRequests: 0, live: null });
  const seen = useRef<Set<string> | null>(null); // ids already heard; null until the first load so opening the site is silent
  const load = useCallback(async () => {
    if (!session) { seen.current = null; setB({ promos: 0, notifs: 0, action: 0, requests: 0, quoteRequests: 0, live: null }); return; }
    try {
      const [n, bk, pr] = await Promise.all([api.notifications().catch(() => []), side ? api.bookings(side).catch(() => [] as Booking[]) : Promise.resolve([] as Booking[]), side === 'customer' ? api.myPromotions().catch(() => [] as any[]) : Promise.resolve([] as any[])]);
      const unread = n.filter((x) => !x.read_at);
      if (seen.current) {
        const fresh = unread.filter((x) => !seen.current!.has(String(x.id)));
        if (fresh.length) { const picks = fresh.map((x) => soundForTemplate(x.template)); const order = ['request', 'arrived', 'success', 'journey_start', 'message', 'notification'] as const; playSound(order.find((o) => picks.includes(o)) ?? 'notification'); }
      }
      seen.current = new Set(unread.map((x) => String(x.id)));
      setB({
        promos: (pr as any[]).filter((x) => x.isNew).length,
        notifs: unread.length,
        action: side === 'customer' ? bk.filter((x) => CUSTOMER_ACTION.includes(x.status)).length : 0,
        requests: side === 'professional' ? bk.filter((x) => x.status === 'awaiting_acceptance').length : 0,
        quoteRequests: side === 'professional' ? unread.filter((x) => x.template === 'quote_request').length : 0,
        live: bk.find((x) => LIVE.includes(x.status)) ?? null,
      });
    } catch { /* badges are best-effort */ }
  }, [session, side]);
  useEffect(() => { load(); }, [load]);
  usePoll(load, 45_000, !!session);
  useEffect(() => { const on = () => { if (document.visibilityState === 'visible') load(); }; document.addEventListener('visibilitychange', on); return () => document.removeEventListener('visibilitychange', on); }, [load]);
  const value = useMemo(() => ({ ...b, side, refresh: load }), [b, side, load]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
