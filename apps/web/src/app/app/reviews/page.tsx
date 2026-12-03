'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import { reviewedIds } from '@/lib/coupons';
import { Async, Button, Card, Empty, PageTitle, Skeleton } from '@/components/ui';
import { Banner, Dialog } from '@/components/ui2';
import { ReviewForm } from '@/components/ReviewForm';

const DONE = ['completed', 'settlement_pending', 'settled'];

/** Finished jobs you have not rated yet come first. Reviews are verified: one per completed booking. */
export default function Reviews() {
  const b = useAsync(() => api.bookings('customer'), [], { cache: 'bookings-customer' });
  const [done, setDone] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { setDone(reviewedIds.all()); }, [b.data, open]);
  return (
    <>
      <PageTitle title="Rate your jobs" sub="Honest reviews help other customers choose well." />
      <Async state={b} skeleton={<Skeleton h={80} n={3} />}>{(l) => {
        const fin = l.filter((x) => DONE.includes(x.status)); const todo = fin.filter((x) => !done.has(x.id)); const rated = fin.filter((x) => done.has(x.id));
        if (!fin.length) return <Empty title="Nothing to rate yet" body="Completed jobs will appear here." action={<Link className="btn" href="/explore">Find a professional</Link>} />;
        const row = (x: (typeof fin)[number], action?: React.ReactNode) => <Card key={x.id}><div className="row between wrap-r"><div><strong><Link href={`/app/bookings/${x.id}`}>{x.reference}</Link></strong><div className="small muted">{x.description?.slice(0, 90)}</div></div>{action}</div></Card>;
        return (
          <>
            <Banner tone="info">You can rate a job once, after it is completed.</Banner>
            <h2 style={{ marginTop: 22 }}>Waiting for your rating <span className="muted small">({todo.length})</span></h2>
            <div className="stack">{todo.map((x) => row(x, <Button small onClick={() => setOpen(x.id)}>Rate this job</Button>))}{!todo.length ? <Empty title="All caught up" body="You have rated every finished job." /> : null}</div>
            {rated.length ? (<><h2 style={{ marginTop: 22 }}>Rated</h2><div className="stack">{rated.map((x) => row(x))}</div></>) : null}
          </>
        );
      }}</Async>
      <Dialog open={!!open} onClose={() => setOpen(null)} title="Rate this job">{open ? <ReviewForm bookingId={open} onDone={() => { setOpen(null); b.reload(); }} /> : null}</Dialog>
    </>
  );
}
