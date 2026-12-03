'use client';
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import { Async, Empty, PageTitle, Skeleton } from '@/components/ui';
import { Segmented, SearchInput } from '@/components/ui2';
import { ACTIVE, BookingGrid } from '@/components/BookingList';

export default function Bookings() {
  const b = useAsync(() => api.bookings('customer'), [], { cache: 'bookings-customer' });
  const [tab, setTab] = useState<'active' | 'past'>('active');
  const [q, setQ] = useState('');
  const all = b.data ?? [];
  const rows = useMemo(() => all.filter((x) => (tab === 'active' ? ACTIVE.includes(x.status) : !ACTIVE.includes(x.status))).filter((x) => !q.trim() || `${x.reference} ${x.description}`.toLowerCase().includes(q.trim().toLowerCase())), [all, tab, q]);
  return (
    <>
      <PageTitle title="My bookings" sub="Track jobs, pay, message and book again." action={<Link className="btn" href="/explore">Find a professional</Link>} />
      <div className="row wrap-r" style={{ marginBottom: 16 }}>
        <Segmented label="Booking filter" value={tab} onChange={setTab} options={[{ value: 'active', label: 'Active', count: all.filter((x) => ACTIVE.includes(x.status)).length }, { value: 'past', label: 'Past' }]} />
        <div style={{ flex: 1, minWidth: 220 }}><SearchInput value={q} onChange={setQ} placeholder="Search by reference or job" /></div>
      </div>
      <Async state={b} skeleton={<Skeleton h={96} n={3} />}>{() => <BookingGrid list={rows} base="/app/bookings" canRebook empty={<Empty title={q ? 'No matches' : tab === 'active' ? 'No active bookings' : 'No past bookings yet'} body={q ? 'Try a different reference or word.' : 'Find a professional and book in a few clicks.'} action={q ? undefined : <Link className="btn" href="/explore">Browse</Link>} />} />}</Async>
    </>
  );
}
