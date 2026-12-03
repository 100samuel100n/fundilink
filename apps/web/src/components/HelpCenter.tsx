'use client';
import React, { useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import { Icon } from './Icon';
import { SearchInput } from './ui2';

const FAQ: [string, string][] = [
  ['How do I book a professional?', 'Find one, choose a service, pick a date and address, review the price breakdown, then pay. The professional confirms your booking.'],
  ['How do refunds work?', 'If a booking is cancelled or the work is disputed, request a refund from the booking page or Payments. Refunds go back through your original payment method after review.'],
  ['How do I cancel?', 'Open the booking and choose Cancel. Fees depend on how close the appointment is and whether the professional is already travelling.'],
  ['Where is my professional?', 'Once they accept and start their journey, open the booking and choose Track to see them live on the map.'],
  ['Can I use a promo or reward code?', 'Yes. Enter it in the “Promo or reward code” box when you review your booking. Codes you redeem from your reward points appear there as one-click suggestions.'],
  ['The price changed. What now?', 'A professional cannot raise the price without your approval. You will see a revision with the reason and extra costs, and you can approve or decline it.'],
  ['What if the work is not right?', 'Do not confirm completion. Raise an issue on the booking, or file a warranty claim if the problem appears later.'],
  ['How do I become verified?', 'Register as a professional, upload your ID and any certificates. Our team reviews them; identity, qualification and business badges are separate.'],
];

/** Searchable quick answers plus the published guides and policies from our CMS. */
export function HelpCenter() {
  const [q, setQ] = useState('');
  const pages = useAsync(() => api.content().catch(() => []), [], { cache: 'content' });
  const needle = q.trim().toLowerCase();
  const list = FAQ.filter(([a, b]) => !needle || `${a} ${b}`.toLowerCase().includes(needle));
  return (
    <>
      <SearchInput value={q} onChange={setQ} placeholder="Search help" />
      <h2 style={{ marginTop: 24 }}>Quick answers</h2>
      {list.map(([a, b]) => <details key={a} className="card flat" style={{ marginBottom: 8 }}><summary style={{ fontWeight: 700, cursor: 'pointer' }}>{a}</summary><p style={{ marginTop: 8 }}>{b}</p></details>)}
      {!list.length ? <p className="muted">No match. Try the assistant below.</p> : null}
      {(pages.data ?? []).length ? (
        <>
          <h2 style={{ marginTop: 28 }}>Guides & policies</h2>
          <div className="grid g2">{(pages.data ?? []).map((p: any) => <Link key={p.slug} href={`/help/${p.slug}`} className="card queue"><span className="tile-ico"><Icon name="book" size={20} /></span><span className="bk-body"><strong>{p.title}</strong><span className="small muted">{p.kind}</span></span><Icon name="chevronRight" size={18} /></Link>)}</div>
        </>
      ) : null}
      <p style={{ marginTop: 24 }}><Link className="btn" href="/app/support">Ask the assistant</Link> <Link className="btn ghost" href="/app/tickets">My support tickets</Link> <Link className="btn ghost" href="/contact">Contact us</Link></p>
    </>
  );
}
