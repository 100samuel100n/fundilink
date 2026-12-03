'use client';
import React, { useMemo } from 'react';
import Link from 'next/link';
import { kes } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import { useOrg } from '@/components/Org';
import { sum, kesShort } from '@/lib/series';
import { Async, Card, PageTitle, Skeleton } from '@/components/ui';
import { Banner, BarChart, StatTile } from '@/components/ui2';

const PENDING = ['pending', 'pending_approval', 'submitted'];
const CLOSED = ['completed', 'cancelled', 'rejected', 'declined'];

/** Spend, approvals and activity at a glance. Approvers see what is waiting for sign-off first. */
export default function Overview() {
  const org = useOrg()!;
  const canApprove = ['owner', 'admin', 'approver', 'manager'].includes(org.role);
  const spend = useAsync(() => api.orgSpend(org.id), [org.id], { cache: 'org-spend' });
  const reqs = useAsync(() => api.maintenanceRequests(org.id), [org.id], { cache: 'org-requests' });
  const props = useAsync(() => api.properties(org.id), [org.id], { cache: 'org-properties' });
  const rows = useMemo(() => (Array.isArray(spend.data) ? spend.data : []).map((r: any) => ({ month: String(r.month), jobs: Number(r.jobs), spend: Number(r.spend) })), [spend.data]);
  const series = useMemo(() => [...rows].slice(0, 6).reverse().map((r) => ({ label: new Date(r.month).toLocaleDateString('en-KE', { month: 'short' }), value: r.spend })), [rows]);
  const thisMonth = rows[0] && new Date(rows[0].month).getMonth() === new Date().getMonth() ? rows[0] : null;
  const pending = (reqs.data ?? []).filter((r: any) => PENDING.includes(r.status));
  const open = (reqs.data ?? []).filter((r: any) => !CLOSED.includes(r.status)).length;
  return (
    <>
      <PageTitle title={org.name} sub="Spend and maintenance activity" action={<Link className="btn" href="/enterprise/requests">New request</Link>} />
      {canApprove && pending.length ? <div style={{ marginBottom: 16 }}><Banner tone="warn" title={`${pending.length} request${pending.length > 1 ? 's' : ''} awaiting approval`} action={<Link className="btn sm" href="/enterprise/requests">Review now</Link>}>{kes(sum(pending.map((r: any) => Number(r.estimated_cost ?? 0))))} estimated spend waiting for your sign-off.</Banner></div> : null}
      <Async state={spend} skeleton={<Skeleton h={100} n={2} />}>{() => (
        <>
          <div className="grid g4">
            <StatTile label="This month" value={kes(thisMonth?.spend ?? 0)} hint={`${thisMonth?.jobs ?? 0} jobs`} icon="wallet" />
            <StatTile label="Open requests" value={open} hint={`${pending.length} to approve`} icon="hammer" tone={pending.length ? 'warn' : undefined} href="/enterprise/requests" />
            <StatTile label="All-time spend" value={kes(sum(rows.map((r) => r.spend)))} icon="trendingUp" href="/enterprise/statements" />
            <StatTile label="Properties" value={(props.data ?? []).length} icon="building" href="/enterprise/properties" />
          </div>
          <Card style={{ marginTop: 20 }}><h3>Monthly spend</h3><p className="muted small">Completed and settled work</p>{series.length ? <BarChart data={series} format={kesShort} /> : <p className="muted small">Spend appears here once work is completed.</p>}</Card>
        </>
      )}</Async>
    </>
  );
}
