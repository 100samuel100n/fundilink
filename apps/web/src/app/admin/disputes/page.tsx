'use client';
import React, { useState } from 'react';
import Link from 'next/link';
import { kes } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { useAsync, usePoll } from '@/lib/hooks';
import { Async, Badge, Card, Chip, Empty, PageTitle } from '@/components/ui';
import { dt } from '@/components/DataTable';
import { CATEGORY_LABEL, StageBadge } from '@/components/problems';

const STAGES: [string, string][] = [['', 'Open cases'], ['under_review', 'Needs a decision'], ['appealed', 'Appeals'], ['awaiting_professional', 'Awaiting professional'], ['negotiating', 'Negotiating'], ['rework', 'Rework'], ['awaiting_refund', 'Refund in progress'], ['resolved', 'Decided']];

export default function Disputes() {
  const [stage, setStage] = useState('');
  const q = useAsync(() => api.staffDisputeQueue(stage || undefined), [stage]);
  usePoll(() => q.refresh(), 30000, true);
  return (
    <>
      <PageTitle title="Disputes" sub="Every problem has a resolution deadline so money is never locked indefinitely. Appeals come first." />
      <div className="chips" role="group" aria-label="Filter by stage" style={{ marginBottom: 12 }}>{STAGES.map(([v, l]) => <Chip key={v} label={l} on={stage === v} onClick={() => setStage(v)} />)}</div>
      <Async state={q}>{(rows) => !rows.length ? <Empty title="Nothing here" body="No cases at this stage." /> : (
        <div className="stack">{rows.map((x: any) => (
          <Link key={x.id} href={`/admin/disputes/${x.id}`}>
            <Card className="queue">
              <div className="row between wrap-r">
                <strong>{x.reference} · {(CATEGORY_LABEL as any)[x.category] ?? x.category}</strong>
                <span className="row wrap-r" style={{ gap: 6 }}>
                  {x.appeal_status === 'requested' ? <Badge tone="warning">Appeal requested</Badge> : null}
                  {x.overdue && x.stage !== 'resolved' ? <Badge tone="danger">Overdue</Badge> : null}
                  <StageBadge stage={x.stage} />
                </span>
              </div>
              <div className="small muted">{x.customer_first} vs {x.pro_name} · {kes(x.paid_amount ?? 0)} paid ({String(x.funds_state ?? '').replace(/_/g, ' ')}) · decide by {dt(x.resolution_due_at)}</div>
              {x.risk_note ? <div className="small" style={{ color: 'var(--warn-fg)' }}>{x.risk_note}</div> : null}
            </Card>
          </Link>
        ))}</div>
      )}</Async>
    </>
  );
}
