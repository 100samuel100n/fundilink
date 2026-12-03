'use client';
import React from 'react';
import Link from 'next/link';
import { kes, timeAgo } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import { Async, Card, Empty, PageTitle } from '@/components/ui';
import { CATEGORY_LABEL, StageBadge, FAULT_LABEL } from '@/components/problems';

export default function Problems() {
  const q = useAsync(() => api.myDisputes());
  return (
    <>
      <PageTitle title="My problems" sub="Problems you reported on a job, and where each one stands." />
      <Async state={q} empty={(l) => !l.length}>{(all) => {
        const list = all.filter((d: any) => d.as_customer !== false);
        return !list.length ? <Empty title="No problems reported" body="If something goes wrong on a job, open the booking and choose “Report a problem”." /> : (
          <div className="stack">{list.map((d: any) => (
            <Link key={d.id} href={`/app/problems/${d.id}`}>
              <Card className="queue">
                <div className="row between wrap-r"><strong>{(CATEGORY_LABEL as any)[d.category] ?? d.category}</strong><StageBadge stage={d.stage} /></div>
                <div className="small muted">Booking {d.reference} · reported {timeAgo(d.created_at)}</div>
                {d.fault ? <div className="small">{(FAULT_LABEL as any)[d.fault]}{d.customer_refund ? ` · refund ${kes(d.customer_refund)}` : ''}</div> : null}
              </Card>
            </Link>
          ))}</div>
        );
      }}</Async>
    </>
  );
}
