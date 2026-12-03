'use client';
import { useEffect, useState } from 'react';
import { kes } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { errMsg, useAsync, useDebounced } from '@/lib/hooks';
import { useToast } from '@/lib/toast';
import { Async, Badge, Button, Card, Check, Chip, Select, TextField } from '@/components/ui';
import { DataTable, dt } from '@/components/DataTable';
import { PageTitle } from '@/components/ui';

type Seg = { kind: 'all_customers' } | { kind: 'new_customers' } | { kind: 'professionals_new' } | { kind: 'dormant'; days: number } | { kind: 'county'; county: string } | { kind: 'people'; userIds: string[] };
type Person = { id: string; name: string; hint?: string };
const SEGMENTS = [
  { value: 'new_customers', label: 'New customers (no completed job yet)' }, { value: 'all_customers', label: 'All customers' }, { value: 'dormant', label: 'Dormant customers (no recent bookings)' },
  { value: 'county', label: 'Customers who booked in a county' }, { value: 'professionals_new', label: 'New professionals (no completed job yet)' }, { value: 'people', label: 'Choose specific people' },
];

function Audience({ onSegment, segment }: { onSegment: (s: Seg | null) => void; segment: Seg | null }) {
  const [kind, setKind] = useState<Seg['kind']>('new_customers');
  const [days, setDays] = useState('30');
  const [county, setCounty] = useState('');
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 350);
  const [found, setFound] = useState<Person[]>([]);
  const [picked, setPicked] = useState<Person[]>([]);
  const [count, setCount] = useState<{ n: number; sample: { name: string }[] } | null>(null);
  const [err, setErr] = useState('');

  const seg: Seg | null = kind === 'dormant' ? { kind, days: Math.min(365, Math.max(7, Number(days) || 30)) } : kind === 'county' ? (county.trim().length >= 2 ? { kind, county: county.trim() } : null)
    : kind === 'people' ? (picked.length ? { kind, userIds: picked.map((p) => p.id) } : null) : ({ kind } as Seg);
  const key = JSON.stringify(seg);
  useEffect(() => { onSegment(seg); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // live audience size
    if (!seg) { setCount(null); return; }
    let live = true; setErr('');
    api.previewPromoAudience(seg).then((r) => { if (live) setCount({ n: r.count, sample: r.sample }); }).catch((e) => { if (live) { setCount(null); setErr(errMsg(e)); } });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (kind !== 'people' || dq.trim().length < 2) { setFound([]); return; } api.searchPromoPeople(dq).then(setFound).catch(() => setFound([])); }, [dq, kind]);
  void segment;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <Select label="Who is it for?" value={kind} onChange={(e) => setKind(e.target.value as Seg['kind'])} options={SEGMENTS} />
      {kind === 'dormant' ? <TextField label="No booking in the last (days)" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} /> : null}
      {kind === 'county' ? <TextField label="County" value={county} onChange={(e) => setCounty(e.target.value)} /> : null}
      {kind === 'people' ? (
        <div>
          <TextField label="Search by name, phone or email" value={q} onChange={(e) => setQ(e.target.value)} />
          {found.length ? <div className="stack" style={{ gap: 4, marginBottom: 8 }}>{found.filter((f) => !picked.some((p) => p.id === f.id)).map((p) => <div className="line" key={p.id}><span>{p.name} <span className="small muted">{p.hint}</span></span><Button small tone="secondary" onClick={() => setPicked((l) => [...l, p])}>Add</Button></div>)}</div> : null}
          <div className="chips">{picked.map((p) => <Chip key={p.id} on label={`${p.name} ✕`} onClick={() => setPicked((l) => l.filter((x) => x.id !== p.id))} />)}</div>
        </div>
      ) : null}
      {err ? <p className="banner bad small" role="alert">{err}</p> : null}
      {count ? <p className="banner small" role="status" aria-live="polite"><b>{count.n.toLocaleString()}</b> {count.n === 1 ? 'person' : 'people'} will get this promotion{count.sample.length ? ` (for example ${count.sample.slice(0, 4).map((s) => s.name).join(', ')})` : ''}.</p> : null}
    </div>
  );
}

function NewCampaign({ onCreated }: { onCreated: () => void }) {
  const t = useToast();
  const [f, setF] = useState({ code: '', title: '', description: '', kind: 'percent' as 'percent' | 'fixed', value: '', audience: 'code' as 'code' | 'public' | 'targeted', max: '', perUser: '1', minSubtotal: '', endsAt: '', notify: true });
  const [segment, setSegment] = useState<Seg | null>(null);
  const [busy, setBusy] = useState(false);
  const value = Math.round(Number(f.value) * 100);
  const ok = f.code.length >= 3 && f.title.length >= 3 && value > 0 && !(f.kind === 'percent' && value > 5000) && (f.audience !== 'targeted' || !!segment);
  const create = async () => {
    setBusy(true);
    try {
      const r: any = await api.adminCreatePromotion({
        code: f.code, title: f.title, description: f.description || undefined, kind: f.kind, value, audience: f.audience, segment: f.audience === 'targeted' ? segment : undefined,
        maxRedemptions: f.max ? Number(f.max) : undefined, perUserLimit: Number(f.perUser) || 1, minSubtotal: Math.round(Number(f.minSubtotal || 0) * 100),
        endsAt: f.endsAt ? new Date(`${f.endsAt}T23:59:59`).toISOString() : undefined, notify: f.notify,
      });
      t.ok(`Created${r.notified ? `. ${r.notified} people notified` : ''}`);
      setF({ ...f, code: '', title: '', description: '', value: '', max: '', minSubtotal: '', endsAt: '' }); onCreated();
    } catch (e) { t.err(errMsg(e)); }
    setBusy(false);
  };
  return (
    <Card style={{ maxWidth: 760, marginBottom: 16 }}><h3>New promotion</h3>
      <div className="grid g2">
        <TextField label="Code" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '') })} />
        <TextField label="Title customers see" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <Select label="Discount type" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as 'percent' | 'fixed' })} options={[{ value: 'percent', label: 'Percent off' }, { value: 'fixed', label: 'Fixed KSh off' }]} />
        <TextField label={f.kind === 'percent' ? 'Percent (max 50)' : 'Amount (KSh)'} inputMode="decimal" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} error={f.kind === 'percent' && value > 5000 ? 'At most 50%' : undefined} />
        <TextField label="Max redemptions (optional)" inputMode="numeric" value={f.max} onChange={(e) => setF({ ...f, max: e.target.value })} />
        <TextField label="Uses per person" inputMode="numeric" value={f.perUser} onChange={(e) => setF({ ...f, perUser: e.target.value })} />
        <TextField label="Minimum spend KSh (optional)" inputMode="decimal" value={f.minSubtotal} onChange={(e) => setF({ ...f, minSubtotal: e.target.value })} />
        <TextField label="Ends on (optional)" type="date" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} />
      </div>
      <TextField label="Short description (optional)" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
      <div className="lbl">Audience</div>
      <div className="chips" role="radiogroup" aria-label="Audience type" style={{ marginBottom: 8 }}>
        <Chip label="Code only (hidden)" on={f.audience === 'code'} onClick={() => setF({ ...f, audience: 'code' })} />
        <Chip label="Public (shown to every customer)" on={f.audience === 'public'} onClick={() => setF({ ...f, audience: 'public' })} />
        <Chip label="Targeted (chosen people)" on={f.audience === 'targeted'} onClick={() => setF({ ...f, audience: 'targeted' })} />
      </div>
      {f.audience === 'targeted' ? <Audience segment={segment} onSegment={setSegment} /> : null}
      {f.audience !== 'code' ? <Check label="Notify the audience now" checked={f.notify} onChange={(e) => setF({ ...f, notify: e.target.checked })} /> : null}
      <p className="small muted">Promotions are paid from the platform’s margin; a professional’s earnings never go down.</p>
      <Button loading={busy} disabled={!ok} onClick={create}>Create promotion</Button>
    </Card>
  );
}

function AudienceList({ id }: { id: string }) {
  const st = useAsync<any[]>(() => api.promoAudience(id), [id]);
  return <Async state={st}>{(rows) => <DataTable rows={rows} empty="Nobody in this audience" cols={[{ h: 'Person', cell: (r) => r.name }, { h: 'Notified', cell: (r) => dt(r.notified_at) }, { h: 'Seen', cell: (r) => dt(r.seen_at) }, { h: 'Redeemed', cell: (r) => (r.redeemed ? 'Yes' : 'No') }]} />}</Async>;
}

export default function Promotions() {
  const t = useToast();
  const list = useAsync<any[]>(() => api.adminX.promotions());
  const [view, setView] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  return (
    <><PageTitle title="Promotions & coupons" sub="Discounts are funded from the platform's margin only. Public promotions are shown to every customer; targeted ones only to the people you choose." />
      <NewCampaign onCreated={list.reload} />
      <Async state={list}>{(rows) => <DataTable rows={rows} empty="No promotions yet" cols={[
        { h: 'Code', cell: (c) => <span><b>{c.code}</b>{c.title ? <div className="small muted">{c.title}</div> : null}</span> },
        { h: 'Value', cell: (c) => (c.kind === 'percent' ? `${Number(c.value) / 100}%` : kes(c.value)) },
        { h: 'Audience', cell: (c) => c.audience ?? (String(c.code).startsWith('PUB-') ? 'public' : 'code') },
        { h: 'Redeemed', cell: (c) => `${c.redemptions ?? 0}${c.max_redemptions ? ` / ${c.max_redemptions}` : ''}` }, { h: 'Ends', cell: (c) => dt(c.ends_at) },
        { h: 'Status', cell: (c) => <Badge tone={c.active ? 'success' : 'neutral'}>{c.active ? 'Active' : 'Off'}</Badge> },
        { h: '', cell: (c) => (
          <span className="row wrap-r" style={{ gap: 4 }}>
            <Button small tone="secondary" onClick={async () => { try { await api.adminX.togglePromotion(c.id); list.reload(); } catch (e) { t.err(errMsg(e)); } }}>{c.active ? 'Disable' : 'Enable'}</Button>
            {c.audience && c.audience !== 'code' ? <Button small tone="secondary" onClick={() => setView(view === c.id ? null : c.id)}>Audience</Button> : null}
            {c.audience && c.audience !== 'code' && c.active ? <Button small loading={busy === c.id} onClick={async () => { setBusy(c.id); try { const r: any = await api.notifyPromotion(c.id); t.ok(`${r.notified ?? 0} people notified`); } catch (e) { t.err(errMsg(e)); } setBusy(''); }}>Notify</Button> : null}
          </span>) }]} />}</Async>
      {view ? <Card style={{ marginTop: 16 }}><div className="row between"><h3 style={{ margin: 0 }}>Audience</h3><Button small tone="ghost" onClick={() => setView(null)}>Close</Button></div><AudienceList id={view} /></Card> : null}
    </>
  );
}
