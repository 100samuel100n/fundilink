'use client';
import { useState } from 'react';
import { kes } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { errMsg, useAsync } from '@/lib/hooks';
import { useToast } from '@/lib/toast';
import { Async, Badge, Button, Card, Chip, PageTitle, Stat, TextField } from '@/components/ui';
import { DataTable, dt } from '@/components/DataTable';

const iso = (d: Date) => d.toISOString().slice(0, 10);

function Detail({ cat, label, range, onClose }: { cat: string; label: string; range: { from?: string; to?: string }; onClose: () => void }) {
  const t = useToast();
  const [group, setGroup] = useState<'transaction' | 'payer'>('transaction');
  const [extra, setExtra] = useState<any[]>([]);
  const [cursor, setCursor] = useState<number | null>(null);
  const st = useAsync<any>(async () => { setExtra([]); const r = await api.platformBalanceDetail(cat, { ...range, group: group === 'payer' ? 'payer' : undefined }); setCursor(r.nextCursor ?? null); return r; }, [cat, group, range.from, range.to]);
  const more = async () => {
    try { const r = await api.platformBalanceDetail(cat, { ...range, cursor } as any); setExtra((e) => [...e, ...r.rows]); setCursor(r.nextCursor ?? null); } catch (e) { t.err(errMsg(e)); }
  };
  return (
    <Card style={{ marginTop: 16 }}>
      <div className="row between wrap-r"><h3 style={{ margin: 0 }}>{label}: who paid</h3><Button small tone="ghost" onClick={onClose}>Close</Button></div>
      <div className="chips" style={{ margin: '10px 0' }}><Chip label="Each transaction" on={group === 'transaction'} onClick={() => setGroup('transaction')} /><Chip label="Group by payer" on={group === 'payer'} onClick={() => setGroup('payer')} /></div>
      <Async state={st}>{(d) => d.group === 'payer'
        ? <DataTable rows={d.rows.map((r: any, i: number) => ({ ...r, id: i }))} empty="No payments in this period" cols={[{ h: 'Payer', cell: (r) => r.payer }, { h: 'Type', cell: (r) => r.role }, { h: 'Payments', cell: (r) => r.count }, { h: 'Amount', cell: (r) => kes(r.amount) }]} />
        : <>
          <DataTable rows={[...d.rows, ...extra]} empty="No payments in this period" cols={[{ h: 'When', cell: (r) => dt(r.at) }, { h: 'Reference', cell: (r) => r.reference ?? '—' }, { h: 'Payer', cell: (r) => r.payer }, { h: 'Professional', cell: (r) => r.professional ?? '—' }, { h: 'Amount', cell: (r) => kes(r.amount) }]} />
          {cursor ? <div style={{ marginTop: 10 }}><Button tone="secondary" onClick={more}>Load more</Button></div> : null}
        </>}</Async>
    </Card>
  );
}

export default function Finance() {
  const [from, setFrom] = useState(iso(new Date(Date.now() - 30 * 86400000)));
  const [to, setTo] = useState(iso(new Date()));
  const range = { from, to: iso(new Date(new Date(to).getTime() + 86400000)) }; // `to` is inclusive for the person, exclusive for the API
  const st = useAsync<any>(() => api.platformBalance(range), [from, to]);
  const [open, setOpen] = useState<{ cat: string; label: string } | null>(null);
  return (
    <><PageTitle title="Platform balance" sub="What the platform holds, who it belongs to, and where our revenue came from. Derived from the ledger." />
      <div className="row wrap-r" style={{ alignItems: 'flex-end' }}><TextField label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /><TextField label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
      <Async state={st}>{(d) => (
        <div className="stack" style={{ gap: 20 }}>
          <div className="grid g4">
            <Stat n={kes(d.balance.cashAtPaymentPartner)} l="Cash at payment partner" />
            <Stat n={kes(d.balance.owedToOthers)} l="Owed to others" />
            <Stat n={kes(d.balance.ownedByPlatform)} l="Belongs to the platform" />
            <Stat n={kes(d.balance.difference)} l="Unexplained difference (should be 0)" />
          </div>
          <Card><h3>Owed to others</h3>
            <div className="stack" style={{ gap: 4 }}>{[['Professional earnings not yet paid out', 'professionalEarnings'], ['Professional wallets', 'professionalWallets'], ['Equipment deposits held', 'equipmentDeposits'], ['Unmatched receipts', 'unmatchedReceipts'], ['Tax', 'tax']].map(([l, k]) => <div className="line" key={k}><span>{l}</span><span>{kes(d.balance.owed[k])}</span></div>)}</div></Card>
          <Card><h3>Revenue and costs in this period</h3>
            <div className="grid g3" style={{ marginBottom: 12 }}><Stat n={kes(d.period.income)} l="Income" /><Stat n={kes(d.period.costs)} l="Costs" /><Stat n={kes(d.period.net)} l="Net" /></div>
            <DataTable rows={d.period.categories.map((c: any) => ({ ...c, id: c.category }))} empty="No activity in this period" cols={[
              { h: 'Category', cell: (c) => <span><b>{c.label}</b><div className="small muted">{c.note}</div></span> },
              { h: 'Type', cell: (c) => <Badge tone={c.type === 'income' ? 'success' : 'neutral'}>{c.type}</Badge> },
              { h: 'Count', cell: (c) => c.count }, { h: 'Amount', cell: (c) => kes(c.amount) },
              { h: '', cell: (c) => d.canSeeDetail ? <Button small tone="secondary" onClick={() => setOpen({ cat: c.category, label: c.label })}>See who paid</Button> : <span className="small muted">No detail access</span> }]} /></Card>
          {open ? <Detail cat={open.cat} label={open.label} range={range} onClose={() => setOpen(null)} /> : null}
          <p className="small muted">As of {dt(d.asOf)}. Opening detail is recorded in the audit log.</p>
        </div>
      )}</Async></>
  );
}
