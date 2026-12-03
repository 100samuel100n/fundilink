'use client';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Booking, Category } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cache } from '@/lib/cache';
import { useDebounced } from '@/lib/hooks';
import { useTheme } from '@/lib/theme';
import { Icon, catIconName, type IconName } from './Icon';

interface Item { id: string; group: string; label: string; hint?: string; icon: IconName; run: () => void; keywords?: string }
const Ctx = createContext<{ open: () => void }>({ open: () => {} });
export const useCommand = () => useContext(Ctx);

const CUSTOMER: [string, string, IconName][] = [['Home', '/app', 'home'], ['Bookings', '/app/bookings', 'calendar'], ['Quotations', '/app/quotations', 'fileCheck'], ['Messages', '/app/messages', 'message'], ['Payments & refunds', '/app/payments', 'wallet'], ['Invoices & receipts', '/app/invoices', 'receipt'], ['Notifications', '/app/notifications', 'bell'], ['Saved professionals', '/app/saved', 'heart'], ['Saved locations', '/app/locations', 'pin'], ['Property history', '/app/properties', 'building'], ['Recurring services', '/app/recurring', 'repeat'], ['Rewards & referrals', '/app/loyalty', 'gift'], ['Warranty claims', '/app/warranty', 'shield'], ['Hire equipment', '/app/equipment', 'hammer'], ['Support tickets', '/app/tickets', 'inbox'], ['Settings & appearance', '/app/settings', 'sliders']];
const PRO: [string, string, IconName][] = [['Dashboard', '/professional', 'home'], ['Requests', '/professional/requests', 'zap'], ['Bookings', '/professional/bookings', 'calendar'], ['Quotations', '/professional/quotations', 'fileCheck'], ['Availability & calendar', '/professional/availability', 'clock'], ['Earnings', '/professional/earnings', 'wallet'], ['Analytics', '/professional/analytics', 'trendingUp'], ['Wallet', '/professional/wallet', 'wallet'], ['Customers', '/professional/customers', 'users'], ['Services & prices', '/professional/services', 'toolbox'], ['Reviews', '/professional/reviews', 'star'], ['Grow & share', '/professional/marketing', 'tag'], ['Verification', '/professional/verification', 'badgeCheck'], ['Team', '/professional/team', 'users']];
const ORG: [string, string, IconName][] = [['Business overview', '/enterprise', 'building'], ['Properties', '/enterprise/properties', 'building'], ['Maintenance requests', '/enterprise/requests', 'hammer'], ['Recurring contracts', '/enterprise/contracts', 'repeat'], ['Statements', '/enterprise/statements', 'receipt'], ['Team & permissions', '/enterprise/team', 'users']];
const ADMIN: [string, string, IconName][] = [['Staff overview', '/admin', 'trendingUp'], ['Queues', '/admin/queues', 'inbox'], ['Verification', '/admin/verification', 'badgeCheck'], ['Disputes', '/admin/disputes', 'scale'], ['Refunds', '/admin/refunds', 'receipt'], ['Support desk', '/admin/support', 'message'], ['Customers', '/admin/customers', 'users'], ['Professionals', '/admin/professionals', 'user'], ['Bookings', '/admin/bookings', 'calendar'], ['Transactions', '/admin/transactions', 'swap'], ['Commission & fees', '/admin/commission', 'sliders'], ['Analytics', '/admin/analytics', 'trendingUp'], ['Audit logs', '/admin/audit-logs', 'list'], ['Platform settings', '/admin/platform-settings', 'sliders']];
const PUBLIC: [string, string, IconName][] = [['Find a professional', '/explore', 'search'], ['Services', '/services', 'toolbox'], ['Urgent help', '/emergency', 'zap'], ['Help centre', '/help', 'book']];

export function CommandProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o); } };
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on);
  }, []);
  const value = useMemo(() => ({ open: () => setOpen(true) }), []);
  return <Ctx.Provider value={value}>{children}{open ? <Palette onClose={() => setOpen(false)} /> : null}</Ctx.Provider>;
}

/** ⌘K / Ctrl+K: jump to any page, find a professional or service, or open one of your bookings, from anywhere. */
function Palette({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { session, isCustomer, isPro, isAdmin, isOrg, signOut } = useAuth();
  const { cycle } = useTheme();
  const [q, setQ] = useState(''); const dq = useDebounced(q.trim(), 250);
  const [act, setAct] = useState(0);
  const [pros, setPros] = useState<{ slug: string; name: string; sub: string }[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const [cats, setCats] = useState<Category[]>(() => cache.read<Category[]>('categories:[]') ?? []);
  const bookings = useMemo(() => (session ? cache.read<Booking[]>('bookings-customer:[]') ?? [] : []), [session]);
  useEffect(() => { inputRef.current?.focus(); api.categories().then(setCats).catch(() => {}); }, []);
  useEffect(() => {
    if (dq.length < 2) { setPros([]); return; }
    let live = true;
    api.search({ q: dq, limit: 5 } as any).then((r) => live && setPros(r.results.map((p) => ({ slug: p.slug, name: p.businessName ?? p.name, sub: [p.county, p.rating ? `${p.rating.toFixed(1)}★` : 'New'].filter(Boolean).join(' · ') })))).catch(() => live && setPros([]));
    return () => { live = false; };
  }, [dq]);

  const go = useCallback((href: string) => () => { onClose(); router.push(href); }, [onClose, router]);
  const items: Item[] = useMemo(() => {
    const out: Item[] = [];
    const pages = [...(isCustomer ? CUSTOMER : []), ...(isPro ? PRO : []), ...(isOrg && session ? ORG : []), ...(isAdmin ? ADMIN : []), ...PUBLIC];
    const needle = q.trim().toLowerCase();
    for (const [label, href, icon] of pages) if (!needle || label.toLowerCase().includes(needle)) out.push({ id: `p-${href}`, group: 'Go to', label, icon, run: go(href) });
    if (needle.length >= 2) {
      for (const p of pros) out.push({ id: `pro-${p.slug}`, group: 'Professionals', label: p.name, hint: p.sub, icon: 'user', run: go(`/professionals/${p.slug}`) });
      for (const c of cats.filter((k) => `${k.name} ${(k.services ?? []).map((s) => s.name).join(' ')}`.toLowerCase().includes(needle)).slice(0, 4)) out.push({ id: `c-${c.id}`, group: 'Services', label: c.name, hint: `${c.services?.length ?? 0} services`, icon: catIconName(c.slug), run: go(`/explore?category=${c.slug}`) });
      for (const b of bookings.filter((x) => `${x.reference} ${x.description}`.toLowerCase().includes(needle)).slice(0, 4)) out.push({ id: `b-${b.id}`, group: 'Your bookings', label: b.reference, hint: b.description, icon: 'calendar', run: go(`/app/bookings/${b.id}`) });
      out.push({ id: 'ask', group: 'Ask', label: `Find help for “${q.trim()}”`, hint: 'Describe the problem in your own words', icon: 'sparkles', run: go(`/explore?nl=${encodeURIComponent(q.trim())}`) });
    }
    if (!needle || 'theme dark light appearance'.includes(needle)) out.push({ id: 'theme', group: 'Actions', label: 'Change theme (light / dark / device)', icon: 'moon', run: () => { cycle(); onClose(); } });
    if (session && (!needle || 'sign out logout'.includes(needle))) out.push({ id: 'out', group: 'Actions', label: 'Sign out', icon: 'logOut', run: () => { onClose(); signOut().then(() => router.push('/')); } });
    return out;
  }, [q, pros, cats, bookings, isCustomer, isPro, isOrg, isAdmin, session, go, cycle, onClose, signOut, router]);
  useEffect(() => setAct(0), [q, pros.length]);

  const key = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAct((a) => Math.min(items.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAct((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); items[act]?.run(); }
    else if (e.key === 'Escape') onClose();
  };
  useEffect(() => { document.getElementById(`cmdk-${act}`)?.scrollIntoView({ block: 'nearest' }); }, [act]);
  let last = '';
  return (
    <div className="cmdk-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cmdk" role="dialog" aria-modal="true" aria-label="Search and commands" onKeyDown={key}>
        <div className="cmdk-in"><Icon name="search" size={20} /><input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search pages, professionals, services, bookings…" aria-label="Search" role="combobox" aria-expanded aria-controls="cmdk-list" aria-activedescendant={`cmdk-${act}`} /><kbd>Esc</kbd></div>
        <div className="cmdk-list" id="cmdk-list" role="listbox">
          {items.map((it, i) => {
            const head = it.group !== last ? <div className="cmdk-grp" key={`g-${it.group}`}>{it.group}</div> : null; last = it.group;
            return (<React.Fragment key={it.id}>{head}<button id={`cmdk-${i}`} role="option" aria-selected={i === act} type="button" className={`cmdk-i${i === act ? ' act' : ''}`} onMouseMove={() => setAct(i)} onClick={it.run}><span className="ci"><Icon name={it.icon} size={18} /></span><span style={{ flex: 1, minWidth: 0 }}><strong style={{ fontWeight: 600 }}>{it.label}</strong>{it.hint ? <small>{it.hint}</small> : null}</span><Icon name="chevronRight" size={16} /></button></React.Fragment>);
          })}
          {!items.length ? <div className="cmdk-grp" style={{ padding: 24 }}>No results. Try a service or a place.</div> : null}
        </div>
        <div className="cmdk-foot"><span><kbd>↑</kbd> <kbd>↓</kbd> to move</span><span><kbd>Enter</kbd> to open</span><span style={{ marginLeft: 'auto' }}><kbd>Ctrl</kbd> + <kbd>K</kbd> anywhere</span></div>
      </div>
    </div>
  );
}
