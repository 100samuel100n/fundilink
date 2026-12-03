'use client';
import React from 'react';
import { kes, type InvoiceRow } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import { useToast } from '@/lib/toast';
import { Async, Button, Card, Empty, PageTitle, Skeleton } from '@/components/ui';
import { StatTile } from '@/components/ui2';
import { Icon } from '@/components/Icon';

const day = (iso: string) => new Date(iso).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
const text = (i: InvoiceRow) => `FundiLink receipt ${i.number}\nBooking ${i.reference}\nIssued ${day(i.issued_at)}\nTotal ${kes(i.total)}\n\nPaid through FundiLink escrow. Keep this for your records.`;

/** Receipts you can print (save as PDF), share, or copy. */
export default function Invoices() {
  const t = useToast();
  const s = useAsync(() => api.myInvoices(), [], { cache: 'invoices' });
  const share = async (i: InvoiceRow) => {
    try { if (navigator.share) await navigator.share({ title: `Receipt ${i.number}`, text: text(i) }); else { await navigator.clipboard.writeText(text(i)); t.ok('Receipt copied'); } } catch { /* dismissed */ }
  };
  const rows = s.data ?? [];
  return (
    <>
      <PageTitle title="Invoices & receipts" sub="Issued automatically when a job is paid." action={rows.length ? <Button tone="secondary" onClick={() => window.print()}><Icon name="printer" size={18} /> Print / save PDF</Button> : undefined} />
      <div className="grid g3" style={{ marginBottom: 20 }}><StatTile label="Invoices" value={rows.length} icon="receipt" /><StatTile label="Total paid" value={kes(rows.reduce((a, r) => a + Number(r.total), 0))} icon="wallet" /></div>
      <Async state={s} skeleton={<Skeleton h={70} n={3} />}>{() => !rows.length ? <Empty title="No invoices yet" body="An invoice is issued automatically when a job is paid." /> : (
        <div className="stack">{rows.map((i) => (
          <Card key={i.id} className="inv">
            <div className="row between wrap-r"><div><strong>{i.number}</strong><div className="small muted">{i.reference} · {day(i.issued_at)}</div></div><div className="row"><strong className="money">{kes(i.total)}</strong><Button small tone="secondary" onClick={() => share(i)}><Icon name="copy" size={16} /> Share</Button></div></div>
          </Card>
        ))}</div>
      )}</Async>
    </>
  );
}
