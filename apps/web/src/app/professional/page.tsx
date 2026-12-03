'use client';
import React, { useMemo } from 'react';
import Link from 'next/link';
import { kes } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { errMsg, useAsync } from '@/lib/hooks';
import { useBadges } from '@/lib/badges';
import { useToast } from '@/lib/toast';
import { proInsights } from '@/lib/insights';
import { parseRange } from '@/lib/time';
import { kesShort, sum, weeklyTotals } from '@/lib/series';
import { Async, Badge, Card, Check, PageTitle, Skeleton, Stars } from '@/components/ui';
import { BarChart, Banner, InsightCard, StatTile } from '@/components/ui2';
import { BookingGrid } from '@/components/BookingList';
import { useProProfile } from '@/components/ProArea';

export default function Overview() {
  const t = useToast(); const badges = useBadges(); const profile = useProProfile();
  const o = useAsync(() => api.proOverview(), [], { cache: 'pro-overview' });
  const a = useAsync(() => api.proAnalytics(), [], { cache: 'pro-analytics' });
  const b = useAsync(() => api.bookings('professional'), [], { cache: 'bookings-professional' });
  const inv = useAsync(() => api.proInvoices(), [], { cache: 'pro-invoices' });
  const wal = useAsync(() => api.wallet().catch(() => null), [], { cache: 'wallet' });
  const av = useAsync(() => api.availability(), [], { cache: 'availability' });
  const list = b.data ?? [];
  const pending = list.filter((x) => x.status === 'awaiting_acceptance');
  const today = list.filter((x) => ['confirmed', 'scheduled', 'en_route', 'arrived', 'in_progress'].includes(x.status) && parseRange(x.scheduled_during)?.start.toDateString() === new Date().toDateString());
  const insights = useMemo(() => proInsights({ pending, today, walletLow: !!wal.data?.low && wal.data?.canTakeDirect !== false, walletEmpty: !!wal.data?.low && wal.data?.canTakeDirect === false, inReview: !!profile && profile.status !== 'active', quoteRequests: badges.quoteRequests }), [pending, today, wal.data, profile, badges.quoteRequests]);
  const weeks = useMemo(() => weeklyTotals((inv.data ?? []).map((r) => ({ at: r.issued_at, value: Number(r.professional_net ?? 0) })), 8), [inv.data]);
  const last4 = sum(weeks.slice(-4).map((w) => w.value)); const prev4 = sum(weeks.slice(0, 4).map((w) => w.value));
  const delta = prev4 > 0 ? Math.round(((last4 - prev4) / prev4) * 100) : null;
  const pref = async (k: 'autoAccept' | 'acceptsEmergency', v: boolean) => { try { await api.setPreferences({ [k]: v }); av.refresh(); t.ok(v ? 'Turned on' : 'Turned off'); } catch (e) { t.err(errMsg(e)); } };
  return (
    <>
      <PageTitle title="Overview" sub={o.data ? undefined : 'Your day at a glance.'} action={o.data ? <Stars value={Number(o.data.rating)} count={o.data.reviews} /> : undefined} />
      {insights.length ? <div className="stack" style={{ marginBottom: 20 }}>{insights.map((i) => <InsightCard key={i.id} i={i} />)}</div> : null}
      <Async state={o} skeleton={<Skeleton h={100} />}>{(d) => (
        <>
          {d.status !== 'active' ? <div style={{ marginBottom: 16 }}><Banner tone="info" title={`Account status: ${d.status}`}>{d.status === 'pending' || d.status === 'pending_verification' ? 'Our team is reviewing your profile. You can keep setting up meanwhile.' : ''}</Banner></div> : null}
          <div className="grid g4">
            <StatTile label="Today" value={d.today} hint="bookings" icon="calendar" href="/professional/bookings" />
            <StatTile label="Pending" value={d.pending_requests} hint="need a reply" icon="zap" tone={Number(d.pending_requests) ? 'warn' : undefined} href="/professional/requests" />
            <StatTile label="This month" value={kes(d.month_earnings)} icon="wallet" href="/professional/earnings" trend={delta} />
            <StatTile label="Completed" value={a.data?.completedJobs ?? '—'} hint="jobs" icon="check" href="/professional/analytics" />
          </div>
        </>
      )}</Async>
      <div className="grid g2" style={{ marginTop: 24, alignItems: 'start' }}>
        <Card><div className="row between"><h3 style={{ margin: 0 }}>Your earnings</h3><Link className="small" href="/professional/earnings">Details →</Link></div><p className="muted small">Last 8 weeks, after commission{delta != null ? ` · ${delta >= 0 ? 'up' : 'down'} ${Math.abs(delta)}% vs the previous 4 weeks` : ''}</p>
          {inv.loading && !inv.data ? <Skeleton h={160} /> : sum(weeks.map((w) => w.value)) ? <BarChart data={weeks} format={kesShort} /> : <p className="muted small">Your weekly income chart appears after your first paid job.</p>}</Card>
        <Card><h3>Quick controls</h3>
          <Check label="Urgent jobs: receive emergency requests in your area" checked={!!av.data?.acceptsEmergency} onChange={(e) => pref('acceptsEmergency', e.target.checked)} />
          <Check label="Auto-accept bookings when you are free" checked={!!av.data?.autoAccept} onChange={(e) => pref('autoAccept', e.target.checked)} />
          <p className="muted small" style={{ margin: 0 }}>Fast replies and a complete portfolio raise your visibility. Paying never does.</p></Card>
      </div>
      <h2 style={{ marginTop: 28 }}>Needs your reply</h2>
      <Async state={b} skeleton={<Skeleton h={80} n={2} />}>{() => <BookingGrid list={pending.slice(0, 4)} base="/professional/bookings" empty={<Card className="flat"><p className="muted" style={{ margin: 0 }}>No pending requests. Keep your availability up to date to receive more. <Link href="/professional/availability">Update availability</Link></p></Card>} />}</Async>
      <h2 style={{ marginTop: 28 }}>Latest bookings</h2>
      <Async state={b} skeleton={<Skeleton h={80} n={2} />}>{(l) => <BookingGrid list={l.slice(0, 5)} base="/professional/bookings" empty={<Card className="flat"><p className="muted">No bookings yet. Complete your services and profile so customers can find you. <Link href="/professional/services">Add services</Link></p></Card>} />}</Async>
      {profile?.status === 'active' && (o.data as any)?.licenceGaps?.length ? <Badge tone="warn">Licence needed for some categories</Badge> : null}
    </>
  );
}
