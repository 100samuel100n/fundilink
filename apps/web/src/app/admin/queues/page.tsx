'use client';
import React from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import { Card, PageTitle, Skeleton } from '@/components/ui';
import { Icon, type IconName } from '@/components/Icon';

type N = number | null;
/** What needs a human, with live counts. A dash means this staff role cannot read that queue. */
export default function Queues() {
  const n = useAsync(async () => {
    const c = async <R,>(f: () => Promise<R[]>, keep: (r: R) => boolean = () => true): Promise<N> => { try { return (await f()).filter(keep).length; } catch { return null; } };
    const [ver, dis, ref, sup, rep, rev, risk] = await Promise.all([
      c(() => api.admin.verifications('pending')), c(() => api.admin.disputes(), (d: any) => !String(d.status).startsWith('resolved')), c(() => api.admin.refunds(), (r: any) => r.status === 'requested'),
      c(() => api.adminX.tickets('open')), c(() => api.adminX.reports()), c(() => api.adminX.reviews('flagged')), c(() => api.admin.fraudFlags()),
    ]);
    return { ver, dis, ref, sup, rep, rev, risk };
  }, [], { cache: 'adm-counts' });
  const v = n.data;
  const groups: { title: string; items: { href: string; label: string; sub: string; icon: IconName; n: N | undefined }[] }[] = [
    { title: 'Trust & safety', items: [
      { href: '/admin/verification', label: 'Verification', sub: 'Identity, qualification, business', icon: 'badgeCheck', n: v?.ver },
      { href: '/admin/disputes', label: 'Disputes', sub: 'Resolve before the deadline', icon: 'scale', n: v?.dis },
      { href: '/admin/risk', label: 'Fraud & risk flags', sub: 'Human review of automated signals', icon: 'alert', n: v?.risk },
      { href: '/admin/reports', label: 'User reports', sub: 'Users, reviews, bookings, messages', icon: 'flag', n: v?.rep },
      { href: '/admin/reviews', label: 'Flagged reviews', sub: 'Remove only policy breaches', icon: 'star', n: v?.rev },
    ] },
    { title: 'Support & money', items: [
      { href: '/admin/support', label: 'Support desk', sub: 'Tickets handed over by the assistant', icon: 'message', n: v?.sup },
      { href: '/admin/refunds', label: 'Refund requests', sub: 'Approve or review', icon: 'receipt', n: v?.ref },
    ] },
  ];
  return (
    <>
      <PageTitle title="Queues" sub="Work that needs a person, with live counts. Refreshes every time you open this page." />
      {n.loading && !v ? <Skeleton h={80} n={4} /> : groups.map((g) => (
        <section key={g.title} style={{ marginBottom: 24 }}><h2>{g.title}</h2>
          <div className="grid g2">{g.items.map((it) => (
            <Link key={it.href} href={it.href} className="card queue">
              <span className="tile-ico"><Icon name={it.icon} size={20} /></span>
              <span className="bk-body"><strong>{it.label}</strong><span className="small muted">{it.sub}</span></span>
              <span className={`qn${it.n ? ' hot' : ''}`} aria-label={it.n == null ? 'No access' : `${it.n} waiting`}>{it.n == null ? '–' : it.n}</span>
            </Link>
          ))}</div>
        </section>
      ))}
      <Card className="flat"><p className="muted small" style={{ margin: 0 }}>Every action in these queues needs a written reason and is recorded in the <Link href="/admin/audit-logs">audit log</Link>.</p></Card>
    </>
  );
}
