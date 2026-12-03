'use client';
import React, { useState } from 'react';
import { FEATURES, GROUPS, kes } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { errMsg, useAsync } from '@/lib/hooks';
import { useToast } from '@/lib/toast';
import { Async, Badge, Button, Card, Check, PageTitle, Select, TextField } from '@/components/ui';
import { Dialog, useReason } from '@/components/ui2';
import { DataTable, dt } from '@/components/DataTable';

/** Full control of plans: price, copy, trial, availability and every entitlement; comps and revokes; and an enforcement switch. Everything is audited with a written reason. */
export default function Subs() {
  const t = useToast(); const s = useAsync(() => api.adminX.plansAdmin()); const act = useAsync(() => api.adminX.activationPayments());
  const { ask, node } = useReason();
  const [edit, setEdit] = useState<any | null>(null); const [f, setF] = useState<any>({}); const [ent, setEnt] = useState<Record<string, any>>({});
  const [g, setG] = useState({ identifier: '', plan: 'professional_plus', days: '30' }); const [grant, setGrant] = useState(false);

  const open = (p: any) => { setEdit(p); setF({ name: p.name, tagline: p.tagline, price: String(Number(p.monthly_amount) / 100), trial: String(p.trial_days), active: p.active, highlight: p.highlight });
    setEnt(Object.fromEntries(FEATURES.filter((x) => !x.locked).map((x) => [x.key, x.kind === 'flag' ? !!p.entitlements[x.key] : String(p.entitlements[x.key])]))); };
  const save = async () => {
    const cur = edit; const reason = await ask({ title: `Save ${cur.name}`, label: 'Reason for this change (audited)', confirm: 'Save plan' }); if (!reason) return;
    const features = Object.fromEntries(Object.entries(ent).map(([k, v]) => [k, typeof v === 'boolean' ? v : Math.max(-1, Math.floor(Number(v) || 0))]));
    try { await api.adminX.editPlan(cur.code, { name: f.name, tagline: f.tagline, monthlyAmount: Math.round(Number(f.price || 0) * 100), trialDays: Number(f.trial || 0), active: f.active, highlight: f.highlight, features, reason }); t.ok('Plan saved'); setEdit(null); s.reload(); }
    catch (e) { t.err(errMsg(e)); }
  };
  return (
    <><PageTitle title="Plans & subscriptions" sub="Plans sell business tools and capacity, never ranking or access to jobs." action={<Button onClick={() => setGrant(true)}>Grant a plan</Button>} />
      <Async state={s}>{(d) => (<div className="stack" style={{ gap: 20 }}>
        <div className="grid g3">
          <div className="stat"><div className="n">{kes(d.mrr)}</div><div className="l">Monthly recurring revenue</div></div>
          <div className="stat"><div className="n">{d.paying}</div><div className="l">Paying subscribers</div></div>
          <Card><div className="row between"><div><b>Enforce plan limits</b><p className="muted small" style={{ margin: 0 }}>{d.enforced ? 'Active across the app and website.' : 'OFF: every feature is open to everyone.'}</p></div>
            <Button small tone={d.enforced ? 'secondary' : undefined} onClick={async () => { const next = !d.enforced; const reason = await ask({ title: next ? 'Turn plan limits ON' : 'Turn plan limits OFF', label: 'Reason (audited)', confirm: 'Confirm' }); if (!reason) return; try { await api.adminX.setPlanEnforcement({ enforce: next, reason }); s.reload(); } catch (e) { t.err(errMsg(e)); } }}>{d.enforced ? 'Turn off' : 'Turn on'}</Button></div></Card>
        </div>
        <div className="grid g3">{d.plans.map((p: any) => (
          <Card key={p.code}><div className="row between"><h3 style={{ margin: 0 }}>{p.name}</h3><b>{Number(p.monthly_amount) ? `${kes(p.monthly_amount)}/mo` : 'Free'}</b></div>
            <p className="muted small">{p.tagline}</p>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>{!p.active ? <Badge tone="warning">Hidden</Badge> : null}{p.highlight ? <Badge tone="success">Popular</Badge> : null}{p.trial_days ? <Badge tone="info">{p.trial_days}-day trial</Badge> : null}</div>
            <Button small tone="secondary" onClick={() => open(p)}>Edit plan & features</Button></Card>))}</div>
        <Card><h3>Subscribers</h3><DataTable rows={d.subscriptions} empty="No subscriptions yet" cols={[
          { h: 'Person', cell: (x: any) => <>{x.full_name ?? 'Unknown'}<div className="muted small">{x.phone ?? x.email ?? ''}</div></> },
          { h: 'Plan', cell: (x: any) => x.plan.replace('_', ' ') }, { h: 'Source', cell: (x: any) => x.source },
          { h: 'Status', cell: (x: any) => <Badge tone={x.status === 'active' ? 'success' : 'neutral'}>{x.status}</Badge> }, { h: 'Ends', cell: (x: any) => dt(x.current_period_end) },
          { h: '', cell: (x: any) => new Date(x.current_period_end) > new Date() ? <Button small tone="danger" onClick={async () => { const reason = await ask({ title: 'End this subscription now', label: 'Reason', confirm: 'End now' }); if (!reason) return; try { await api.adminX.revokePlan({ id: x.id, reason }); s.reload(); } catch (e) { t.err(errMsg(e)); } }}>End now</Button> : null }]} /></Card>
      </div>)}</Async>
      <Card style={{ marginTop: 20 }}><h3>Activation fee payments</h3><Async state={act}>{(rows) => <DataTable rows={rows} empty="No activation payments yet" cols={[{ h: 'Professional', cell: (x) => x.display_name }, { h: 'Amount', cell: (x) => (x.amount ? kes(x.amount) : 'Waived') }, { h: 'Paid', cell: (x) => dt(x.paid_at) }]} />}</Async></Card>

      <Dialog wide open={!!edit} onClose={() => setEdit(null)} title={edit ? `Edit ${edit.name}` : ''} footer={<><Button tone="ghost" onClick={() => setEdit(null)}>Cancel</Button><Button onClick={save} disabled={!f.name || isNaN(Number(f.price))}>Save…</Button></>}>
        <div className="grid g2">
          <TextField label="Name" value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} /><TextField label="Tagline" value={f.tagline ?? ''} onChange={(e) => setF({ ...f, tagline: e.target.value })} />
          <TextField label="Monthly price (KSh)" inputMode="decimal" value={f.price ?? ''} disabled={edit?.code === 'free'} onChange={(e) => setF({ ...f, price: e.target.value.replace(/[^0-9.]/g, '') })} />
          <TextField label="Free trial days (0 = none)" inputMode="numeric" value={f.trial ?? ''} onChange={(e) => setF({ ...f, trial: e.target.value.replace(/\D/g, '') })} />
        </div>
        {edit?.code !== 'free' ? <Check label="Available to buy" checked={!!f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> : null}
        <Check label="Highlight as most popular" checked={!!f.highlight} onChange={(e) => setF({ ...f, highlight: e.target.checked })} />
        {GROUPS.filter((gr) => gr.id !== 'core').map((gr) => (
          <div key={gr.id}><h4 style={{ margin: '18px 0 8px' }}>{gr.title}</h4>
            <div className="grid g2">{FEATURES.filter((x) => x.group === gr.id).map((x) => x.kind === 'flag'
              ? <Check key={x.key} label={x.label} checked={!!ent[x.key]} onChange={(e) => setEnt({ ...ent, [x.key]: e.target.checked })} />
              : <TextField key={x.key} label={`${x.label} (${x.unit})`} hint="0 = none, -1 = unlimited" inputMode="numeric" value={String(ent[x.key] ?? '')} onChange={(e) => setEnt({ ...ent, [x.key]: e.target.value.replace(/[^0-9-]/g, '') })} />)}</div></div>))}
        <p className="muted small" style={{ marginTop: 14 }}>Core features (bookings, escrow, tracking, chat) are always included and cannot be changed. Lowering a limit never deletes anything a person already has.</p>
      </Dialog>

      <Dialog open={grant} onClose={() => setGrant(false)} title="Grant a plan" footer={<><Button tone="ghost" onClick={() => setGrant(false)}>Cancel</Button><Button disabled={g.identifier.trim().length < 5 || !Number(g.days)} onClick={async () => { const reason = await ask({ title: 'Grant plan', label: 'Why (audited; the person is notified)', confirm: 'Grant' }); if (!reason) return; try { await api.adminX.grantPlan({ identifier: g.identifier.trim(), plan: g.plan as any, days: Number(g.days), reason }); t.ok('Plan granted'); setGrant(false); setG({ ...g, identifier: '' }); s.reload(); } catch (e) { t.err(errMsg(e)); } }}>Continue</Button></>}>
        <TextField label="Phone or email of the account" value={g.identifier} onChange={(e) => setG({ ...g, identifier: e.target.value })} />
        <Select label="Plan" value={g.plan} onChange={(e) => setG({ ...g, plan: e.target.value })} options={[{ value: 'professional_plus', label: 'Professional Plus' }, { value: 'business_pro', label: 'Business Pro' }]} />
        <TextField label="Days" inputMode="numeric" value={g.days} onChange={(e) => setG({ ...g, days: e.target.value.replace(/\D/g, '') })} />
      </Dialog>
      {node}
    </>
  );
}
