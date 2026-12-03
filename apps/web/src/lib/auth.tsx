'use client';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Session } from '@fundilink/sdk';
import { api, onSessionLost, store } from './api';
import { cache, setCacheScope, userIdFromJwt } from './cache';

interface Auth {
  ready: boolean; session: Session | null; roles: string[];
  isCustomer: boolean; isPro: boolean; isAdmin: boolean; isOrg: boolean; userId: string | null;
  signOut: () => Promise<void>;
}
const Ctx = createContext<Auth>(null as any);
export const useAuth = () => useContext(Ctx);

const ADMIN = ['super_admin', 'platform_admin', 'operations_manager', 'verification_officer', 'finance_officer', 'support_agent', 'dispute_officer', 'content_manager', 'marketing_manager', 'analyst'];

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const load = useCallback(async () => { const s = await store.get(); setCacheScope(userIdFromJwt(s?.accessToken)); setSession(s); setReady(true); }, []);
  useEffect(() => {
    onSessionLost(() => setSession(null));
    load();
    window.addEventListener('fl:session', load);
    window.addEventListener('storage', load);
    return () => { window.removeEventListener('fl:session', load); window.removeEventListener('storage', load); };
  }, [load]);
  const signOut = useCallback(async () => { cache.clear(); await api.logout(); setCacheScope(null); setSession(null); }, []);
  const value = useMemo<Auth>(() => {
    const roles = session?.roles ?? [];
    return {
      ready, session, roles, signOut, userId: userIdFromJwt(session?.accessToken),
      isCustomer: roles.includes('customer'),
      isPro: roles.some((r) => r === 'professional' || r === 'business_member'),
      isAdmin: roles.some((r) => ADMIN.includes(r)),
      isOrg: roles.includes('customer') || roles.includes('org_member'),
    };
  }, [ready, session, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
