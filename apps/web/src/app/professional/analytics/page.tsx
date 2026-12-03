'use client';
import React, { useMemo } from 'react';
import { kes } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import { sum, weeklyTotals } from '@/lib/series';
import { Async, Card, PageTitle, Skeleton } from '@/components/ui';
import { Banner, BarChart, HBars, ProgressBar, StatTile } from '@/components/ui2';

/** Performance in plain language: what customers experience, and what to do about it. Response time genuinely feeds the ranking score. */
export default function Analytics() {
  const an = useAsync(() => api.proAnalytics(), [], { cache: 'pro-analytics' });
  const ov = useAsync(() => api.proOverview(), [], { cache: 'pro-overview' });
  const jobs = useAsync(() => api.bookings('professional'), [], { cache: 'bookings-professional' });
  const list = jobs.data ?? []; const a = an.data;
  const requests = list.filter((b) => !['draft', 'pending_payment'].includes(b.status));
  const answered = requests.filter((b) => b.status !== 'awaiting_acceptance').length;
  const accepted = requests.filter((b) => !['awaiting_acceptance', 'declined'].includes(b.status)).length;
  const acceptRate = answered ? accepted / answered : null;
  const weekly = useMemo(() => weeklyTotals(list.filter((b) => ['completed', 'settlement_pending', 'settled'].includes(b.status)).map((b) => ({ at: b.created_at, value: 1 })), 8), [list]);
  const kinds = useMemo(() => { const m = new Map<string, number>(); for (const b of list) { const k = b.kind === 'emergency' ? 'Urgent jobs' : b.kind === 'instant' ? 'Instant bookings' : 'Scheduled bookings'; m.set(k, (m.get(k) ?? 0) + 1); } return [...m.entries()].map(([label, value]) => ({ label, value })); }, [list]);
  const tips: string[] = [];
  if (a?.responseMinutes != null && a.responseMinutes > 30) tips.push(`Your average reply takes ${a.responseMinutes} minutes. Replying faster raises where you appear in search.`);
  if (Number(a?.cancellationRate ?? 0) > 10) tips.push('Your cancellation rate is high. Keep your calendar and time off up to date so you only accept jobs you can do.');
  if (acceptRate != null && acceptRate < 0.6) tips.push('You decline many requests. Narrow your services or travel distance so you only receive work you want.');
  if (Number(ov.data?.rating) > 0 && Number(ov.data?.rating) < 4.3) tips.push('Ask happy customers for a review after each job. A few recent 5-star ratings move your score quickly.');
  if (!tips.length && a) tips.push('You are doing well. Keep replying quickly and finishing jobs on time.');
  return (
    <>
      <PageTitle title="Performance" sub="Response time, reliability and trends." />
      <Async state={an} skeleton={<Skeleton h={100} n={2} />}>{(d) => (
        <>
          <div className="grid g4">
            <StatTile label="Completed" value={d.completedJobs} hint="jobs" icon="check" />
            <StatTile label="Avg booking" value={kes(d.avg_value)} icon="wallet" />
            <StatTile label="Reply time" value={d.responseMinutes != null ? `${d.responseMinutes} min` : '—'} icon="clock" />
            <StatTile label="Cancellations" value={`${Number(d.cancellationRate ?? 0).toFixed(1)}%`} icon="x" tone={Number(d.cancellationRate ?? 0) > 10 ? 'bad' : undefined} />
          </div>
          {acceptRate != null ? <Card style={{ marginTop: 16 }}><div className="row between"><h3 style={{ margin: 0 }}>Request acceptance</h3><strong>{Math.round(acceptRate * 100)}%</strong></div><ProgressBar value={acceptRate} tone={acceptRate > 0.7 ? 'good' : 'warn'} /><p className="muted small" style={{ margin: '8px 0 0' }}>{accepted} accepted of {answered} answered requests.</p></Card> : null}
        </>
      )}</Async>
      <div className="grid g2" style={{ marginTop: 20, alignItems: 'start' }}>
        <Card><h3>Jobs completed</h3><p className="muted small">Per week, last 8 weeks</p>{sum(weekly.map((w) => w.value)) ? <BarChart data={weekly} /> : <p className="muted small">Charts appear once you complete jobs.</p>}</Card>
        <Card><h3>Types of job</h3>{kinds.length ? <HBars rows={kinds} /> : <p className="muted small">No jobs yet.</p>}</Card>
      </div>
      <h2 style={{ marginTop: 28 }}>What to do next</h2>
      <div className="stack">{tips.map((t) => <Banner key={t} tone="brand">{t}</Banner>)}</div>
      <Card style={{ marginTop: 16 }}><p className="muted small" style={{ margin: 0 }}>Ranking balances quality, reliability, location, availability and price. A paid plan or activation fee never changes your ranking.</p></Card>
    </>
  );
}
