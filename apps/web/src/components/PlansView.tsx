'use client';
import React, { useMemo, useState } from 'react';
import { FEATURES, GROUPS, PLAN_RANK, describeValue, kes, limitOf, newIdempotencyKey, type PlanCode, type PlanView } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { errMsg, useAsync } from '@/lib/hooks';
import { useToast } from '@/lib/toast';
import { Async, Badge, Button, Card, Select, TextField } from './ui';
import { Dialog, ProgressBar } from './ui2';
import { Icon } from './Icon';

const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const daysLeft = (iso: string | null) => (iso ? Math.max(0, Math.ceil((+new Date(iso) - Date.now()) / 86_400_000)) : 0);
const cell = (def: (typeof FEATURES)[number], v: boolean | number | undefined) => {
  if (def.kind === 'flag') return v ? <span className="cmp-yes" aria-label="Included"><Icon name="check" size={16} /></span> : <span className="cmp-no" aria-label="Not included">–</span>;
  const n = typeof v === 'number' ? v : 0; return n < 0 ? <b>Unlimited</b> : n === 0 ? <span className="cmp-no" aria-label="Not included">–</span> : <b>{n}</b>;
};

/** Plans for everyone: your plan and usage, three plans side by side, a full comparison, free trial and M-Pesa checkout. */
export function PlansView({ activation }: { activation?: React.ReactNode }) {
  const t = useToast();
  const cat = useAsync(() => api.plans()); const mine = useAsync(() => api.mySubscription());
  const [pay, setPay] = useState<PlanView | null>(null);
  const [phone, setPhone] = useState(''); const [method, setMethod] = useState<'mpesa' | 'card'>('mpesa'); const [busy, setBusy] = useState(false);
  const refresh = () => mine.reload();
  const groups = useMemo(() => GROUPS.map((g) => ({ g, rows: FEATURES.filter((f) => f.group === g.id) })), []);

  const trial = async (p: PlanView) => { try { await api.startTrial(p.code as any); t.ok(`Your ${p.trial_days}-day trial of ${p.name} has started`); refresh(); } catch (e) { t.err(errMsg(e)); } };
  const checkout = async () => {
    if (!pay) return; setBusy(true);
    try { await api.subscribe({ plan: pay.code as any, method, phone: phone || undefined, idempotencyKey: newIdempotencyKey() }); t.ok(method === 'mpesa' ? 'Approve the payment on your phone' : 'Payment started'); setPay(null); setTimeout(refresh, 4000); }
    catch (e) { t.err(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <Async state={cat}>{(c) => (
      <Async state={mine}>{(m) => {
        const rank = PLAN_RANK[m.plan];
        const status = m.source === 'trial' ? `Free trial · ${daysLeft(m.periodEnd)} days left` : m.source === 'admin_grant' ? `Complimentary until ${fmtDate(m.periodEnd)}` : m.status === 'cancelled' ? `Ends ${fmtDate(m.periodEnd)}` : m.status === 'active' ? `Renews ${fmtDate(m.periodEnd)}` : 'Free for ever';
        const meters = FEATURES.filter((f) => f.kind === 'limit' && m.usage?.[f.key] !== undefined && limitOf(m.entitlements, f.key) !== Infinity && limitOf(m.entitlements, f.key) > 0);
        return (
          <div className="plans">
            <div className="plan-hero">
              <div><span className="eyebrow">Your plan</span><h2>{m.name}</h2><p>{status}</p>
                {m.pendingPayment ? <p className="small" style={{ color: '#F3C879' }}>A payment is waiting for your M-Pesa PIN.</p> : null}</div>
              <div className="row" style={{ gap: 8 }}>
                {m.plan !== 'free' && m.source === 'paid' ? (m.cancelAtEnd
                  ? <Button small tone="secondary" onClick={async () => { try { await api.resumeSubscription(); refresh(); } catch (e) { t.err(errMsg(e)); } }}>Resume plan</Button>
                  : <Button small tone="ghost" onClick={async () => { if (!confirm('Cancel your plan? You keep every paid feature until the end of the period you paid for. Nothing is deleted.')) return; try { await api.cancelSubscription(); t.ok('Cancelled. Active until the period ends.'); refresh(); } catch (e) { t.err(errMsg(e)); } }}>Cancel plan</Button>) : null}
              </div>
            </div>

            {meters.length ? <Card><h3>Your usage</h3><div className="meters">{meters.map((f) => { const used = m.usage[f.key] ?? 0; const lim = limitOf(m.entitlements, f.key) as number; return (
              <div key={f.key}><div className="row between small"><span>{f.label}</span><b>{used} / {lim}</b></div><ProgressBar value={used / lim} tone={used >= lim ? 'warn' : 'good'} /></div>); })}</div></Card> : null}

            <div className="plan-grid">{c.plans.map((p) => {
              const cur = p.code === m.plan; const lower = PLAN_RANK[p.code] < rank;
              const perks = FEATURES.filter((f) => !f.locked && ((f.kind === 'flag' && p.entitlements[f.key]) || (f.kind === 'limit' && p.entitlements[f.key] !== 0))).slice(0, 8);
              return (
                <div key={p.code} className={`plan-card${p.highlight ? ' featured' : ''}${cur ? ' current' : ''}`}>
                  {p.highlight ? <span className="plan-flag">Most popular</span> : null}
                  <h3>{p.name}</h3><p className="muted small">{p.tagline}</p>
                  <p className="plan-price"><span>{p.monthly_amount ? kes(p.monthly_amount) : 'KSh 0'}</span><small>{p.monthly_amount ? ' / month' : ' for ever'}</small></p>
                  <ul className="plan-perks">{perks.map((f) => <li key={f.key}><Icon name="check" size={16} /><span>{f.label}{f.kind === 'limit' ? <b> · {describeValue(f, p.entitlements[f.key] as number)}</b> : null}</span></li>)}</ul>
                  <div className="plan-cta">
                    {cur ? <Button tone="secondary" disabled block>Your current plan</Button>
                      : lower || p.code === 'free' ? null
                      : <>{p.trial_days > 0 && !m.trialUsed ? <Button block onClick={() => trial(p)}>Start {p.trial_days}-day free trial</Button> : null}
                        <Button block tone={p.trial_days > 0 && !m.trialUsed ? 'secondary' : undefined} onClick={() => setPay(p)}>Subscribe · {kes(p.monthly_amount)}/month</Button></>}
                  </div>
                </div>);
            })}</div>

            <Card className="cmp-card"><h3>Compare plans</h3><p className="muted small">Everything, side by side. Prices and limits are shown exactly as they apply to you.</p>
              <div className="tablewrap"><table className="cmp">
                <thead><tr><th scope="col"><span className="sr-only">Feature</span></th>{c.plans.map((p) => <th key={p.code} scope="col" className={p.code === m.plan ? 'cur' : ''}><div>{p.name}</div><small>{p.monthly_amount ? `${kes(p.monthly_amount)}/mo` : 'Free'}</small></th>)}</tr></thead>
                <tbody>{groups.map(({ g, rows }) => (
                  <React.Fragment key={g.id}>
                    <tr className="cmp-group"><th colSpan={1 + c.plans.length} scope="colgroup">{g.title}<small>{g.blurb}</small></th></tr>
                    {rows.map((f) => <tr key={f.key}><th scope="row">{f.label}{f.hint ? <small>{f.hint}</small> : null}</th>{c.plans.map((p) => <td key={p.code} className={p.code === m.plan ? 'cur' : ''}>{cell(f, p.entitlements[f.key])}</td>)}</tr>)}
                  </React.Fragment>))}</tbody>
              </table></div></Card>

            <Card className="promise"><h3>Our promise</h3><ul>{c.principles.map((x) => <li key={x}><Icon name="shield" size={16} />{x}</li>)}</ul></Card>
            {activation}

            <Dialog open={!!pay} onClose={() => setPay(null)} title={pay ? `Subscribe to ${pay.name}` : ''} footer={<><Button tone="ghost" onClick={() => setPay(null)}>Not now</Button><Button loading={busy} disabled={method === 'mpesa' && phone.length < 9} onClick={checkout}>Pay {pay ? kes(pay.monthly_amount) : ''}</Button></>}>
              {pay ? <><p>{kes(pay.monthly_amount)} a month, renewing until you cancel. Cancel any time; your plan stays active until the end of the period.</p>
                <Select label="Pay with" value={method} onChange={(e) => setMethod(e.target.value as any)} options={[{ value: 'mpesa', label: 'M-Pesa' }, { value: 'card', label: 'Card' }]} />
                {method === 'mpesa' ? <TextField label="M-Pesa phone" placeholder="07XX XXX XXX" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" /> : null}</> : null}
            </Dialog>
          </div>);
      }}</Async>
    )}</Async>
  );
}
