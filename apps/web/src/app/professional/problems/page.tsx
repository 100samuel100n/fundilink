'use client';
import React from 'react';
import Link from 'next/link';
import { kes, timeAgo } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import { Async, Card, Empty, PageTitle } from '@/components/ui';
import { CATEGORY_LABEL, Countdown, FAULT_LABEL, StageBadge } from '@/components/problems';

export default function ProblemsList() {
  const q = useAsync(() => api.myDisputes());
  return (
    <>
      <PageTitle title="Problems" sub="Customers' problem reports on your jobs. Answer within 48 hours: an agreed fix carries no penalty." />
      <Async state={q}>{(all) => {
        const list = all.filter((d: any) => d.as_customer === false);
        return !list.length ? <Empty title="No problem reports" body="Nothing is open. Photos before and after every job are the best protection." /> : (
          <div className="stack">{list.map((d: any) => (
            <Link key={d.id} href={`/professional/problems/${d.id}`}>
              <Card className="queue">
                <div className="row between wrap-r"><strong>{(CATEGORY_LABEL as any)[d.category] ?? d.category}</strong><StageBadge stage={d.stage} /></div>
                <div className="small muted">Booking {d.reference} · reported {timeAgo(d.created_at)}</div>
                {d.stage === 'awaiting_professional' ? <Countdown to={d.response_due_at} label="Respond within" /> : null}
                {d.fault ? <div className="small">{(FAULT_LABEL as any)[d.fault]}{d.customer_refund ? ` · refund ${kes(d.customer_refund)}` : ''}</div> : null}
              </Card>
            </Link>
          ))}</div>
        );
      }}</Async>
    </>
  );
}
