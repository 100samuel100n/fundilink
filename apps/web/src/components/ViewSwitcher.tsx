'use client';
import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { Organization } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const VIEW_KEY = 'fl.view';
const ORG_KEY = 'fl.org'; // same key OrgProvider reads (JSON string)
const read = (k: string) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked */ } };

/** "View as: Personal / <Business>". Works both ways: Personal is always offered to anyone with a customer account, so nobody is stuck in business view. */
export function ViewSwitcher({ compact }: { compact?: boolean }) {
  const { session, isCustomer } = useAuth();
  const path = usePathname();
  const router = useRouter();
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [stored, setStored] = useState<string>('personal');
  useEffect(() => { setStored(read(VIEW_KEY) ?? 'personal'); }, []);
  useEffect(() => {
    if (!session) { setOrgs([]); return; }
    let live = true;
    api.orgs().then((l) => { if (live) setOrgs(l); }).catch(() => { if (live) setOrgs([]); });
    return () => { live = false; };
  }, [session?.accessToken]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!session || !orgs.length) return null;
  const inBusiness = path.startsWith('/enterprise');
  const inPersonal = path.startsWith('/app');
  const orgId = read(ORG_KEY) as string | null;
  const activeOrg = orgs.find((o) => o.id === orgId) ?? orgs[0];
  const current = inBusiness ? activeOrg.id : inPersonal ? 'personal' : (stored === 'personal' || !orgs.some((o) => o.id === stored) ? 'personal' : stored);
  const options = [...(isCustomer || !orgs.length ? [{ value: 'personal', label: 'Personal' }] : []), ...orgs.map((o) => ({ value: o.id, label: o.name }))];

  const change = (v: string) => {
    write(VIEW_KEY, v); setStored(v);
    if (v === 'personal') router.push('/app');
    else { write(ORG_KEY, v); router.push('/enterprise'); window.dispatchEvent(new Event('fl:view')); }
  };
  return (
    <label className="small" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      {compact ? null : <span className="muted hide-s">View as:</span>}
      <select aria-label="View as" value={current} onChange={(e) => change(e.target.value)} style={{ padding: '4px 8px', borderRadius: 8, maxWidth: 170 }}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.value === 'personal' ? 'Personal' : `Business: ${o.label}`}</option>)}
      </select>
    </label>
  );
}
