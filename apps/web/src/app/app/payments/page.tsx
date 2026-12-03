'use client';
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { kes, type Booking } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import { Async, Button, Card, Empty, Money, PageTitle, Skeleton, StatusBadge } from '@/components/ui';
import { Segmented, StatTile } from '@/components/ui2';
import { refundable, RefundDialog } from '@/components/RefundDialog';

const NOT_PAID = ['draft', 'pending_payment', 'awaiting_acceptance', 'declined'];

export default function Payments() {
  const b = useAsync(() => api.bookings('customer'), [], { cache: 'bookings-customer' });
  const [tab, setTab] = useState<'all' | 'app' | 'site'>('all');
  const [refund, setRefund] = useState<Booking | null>(null);
  const paid = useMemo(() => (b.data ?? []).filter((x) => !NOT_PAID.includes(x.status) || x.status === 'refunded'), [b.data]);
  const live = (x: Booking) => !['cancelled', 'refunded'].includes(x.status);
  const inApp = paid.filter((x) => x.payment_mode !== 'direct' && live(x)).reduce((s, x) => s + Number(x.total), 0);
  const onSite = paid.filter((x) => x.payment_mode === 'direct' && live(x)).reduce((s, x) => s + Number(x.total), 0);
  const rows = paid.filter((x) => tab === 'all' || (tab === 'site' ? x.payment_mode === 'direct' : x.payment_mode !== 'direct'));
  return (
    <>
      <PageTitle title="Payments & refunds" sub="Every paid booking, how it was paid, and a one-click refund request where allowed." />
      <div className="grid g3"><StatTile label="Paid in app" value={kes(inApp)} icon="shield" hint="Protected by escrow" /><StatTile label="Paid on site" value={kes(onSite)} icon="wallet" /><StatTile label="Receipts" value="View" icon="receipt" href="/app/invoices" hint="Invoices & receipts" /></div>
      <div style={{ margin: '20px 0 14px' }}><Segmented label="Payment type" value={tab} onChange={setTab} options={[{ value: 'all', label: 'All' }, { value: 'app', label: 'In app' }, { value: 'site', label: 'On site' }]} /></div>
      <Async state={b} skeleton={<Skeleton h={70} n={4} />}>{() => !rows.length ? <Empty title="No payments yet" body="Receipts for every paid booking will appear here." /> : (
        <div className="stack">{rows.map((x) => (
          <Card key={x.id}>
            <div className="row between wrap-r"><div><strong><Link href={`/app/bookings/${x.id}`}>{x.reference}</Link></strong><div className="small muted">{new Date(x.created_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })} · {x.payment_mode === 'direct' ? 'Paid on site' : 'Paid in app'}</div></div><div className="row"><StatusBadge status={x.status} /><strong><Money minor={x.total} /></strong></div></div>
            {refundable(x) ? <div style={{ marginTop: 10 }}><Button small tone="ghost" onClick={() => setRefund(x)}>Request a refund</Button></div> : null}
          </Card>
        ))}</div>
      )}</Async>
      {refund ? <RefundDialog booking={refund} open onClose={() => setRefund(null)} onDone={b.reload} /> : null}
    </>
  );
}
