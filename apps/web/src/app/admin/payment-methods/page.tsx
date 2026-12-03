'use client';
import { useState } from 'react';
import { kes } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { errMsg, useAsync } from '@/lib/hooks';
import { useToast } from '@/lib/toast';
import { Async, Badge, Button, Card, Check, PageTitle, TextField } from '@/components/ui';

type M = { key: 'mpesa' | 'bank' | 'card'; label: string; description: string | null; enabled: boolean; is_primary: boolean; collect: boolean; payout: boolean; min_minor: number; max_minor: number; disabled_reason: string | null; ready: boolean; readyForPayout: boolean; problems: string[]; provider: string };

function MethodCard({ m, onSaved }: { m: M; onSaved: () => void }) {
  const t = useToast();
  const [min, setMin] = useState(String(m.min_minor / 100));
  const [max, setMax] = useState(String(m.max_minor / 100));
  const [payout, setPayout] = useState(m.payout);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState('');
  const save = async (label: string, body: Parameters<typeof api.updatePaymentMethod>[1]) => {
    setBusy(label);
    try { await api.updatePaymentMethod(m.key, body); t.ok('Saved'); setReason(''); onSaved(); } catch (e) { t.err(errMsg(e)); }
    setBusy('');
  };
  return (
    <Card>
      <div className="row between wrap-r"><h3 style={{ margin: 0 }}>{m.label}</h3>
        <span className="row" style={{ gap: 6 }}>{m.is_primary ? <Badge tone="info">Primary</Badge> : null}<Badge tone={m.enabled ? 'success' : 'neutral'}>{m.enabled ? 'On' : 'Off'}</Badge><Badge tone={m.ready ? 'success' : 'warning'}>{m.ready ? 'Provider ready' : 'Not configured'}</Badge></span></div>
      <p className="small muted">Provider: {m.provider}. {m.description ?? ''}</p>
      {m.problems?.length ? <p className="banner warn small">Missing: {m.problems.join(', ')}</p> : null}
      {!m.enabled && m.disabled_reason ? <p className="small muted">Switched off: {m.disabled_reason}</p> : null}
      <div className="grid g2">
        <TextField label="Minimum per payment (KSh)" inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} />
        <TextField label="Maximum per payment (KSh)" inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} />
      </div>
      <Check label="Also use for professional payouts" checked={payout} onChange={(e) => setPayout(e.target.checked)} />
      <TextField label="Reason (required when switching off; customers may see it)" value={reason} onChange={(e) => setReason(e.target.value)} />
      <div className="row wrap-r">
        <Button small loading={busy === 'limits'} onClick={() => save('limits', { minMinor: Math.round(Number(min) * 100), maxMinor: Math.round(Number(max) * 100), payout })}>Save limits</Button>
        {m.enabled
          ? <Button small tone="danger" loading={busy === 'off'} disabled={reason.trim().length < 3} onClick={() => save('off', { enabled: false, reason })}>Switch off</Button>
          : <Button small loading={busy === 'on'} onClick={() => save('on', { enabled: true })}>Switch on</Button>}
        {!m.is_primary ? <Button small tone="secondary" loading={busy === 'primary'} disabled={!m.enabled} onClick={() => save('primary', { isPrimary: true })}>Make primary</Button> : null}
      </div>
      <p className="small muted" style={{ marginBottom: 0 }}>Limits now: {kes(m.min_minor)} to {kes(m.max_minor)}. At least one method must stay on.</p>
    </Card>
  );
}

function Integrations() {
  const st = useAsync(() => api.integrationsStatus());
  return (
    <Card style={{ marginTop: 20 }}><h3>Integrations</h3><p className="small muted">Shows only the names of missing settings, never their values.</p>
      <Async state={st}>{(d) => <div className="stack" style={{ gap: 6 }}>{d.items.map((i) => (
        <div className="line" key={i.id}><span><b>{i.label}</b>{i.note ? <span className="small muted"> · {i.note}</span> : null}{!i.configured && i.missing.length ? <div className="small muted">Missing: {i.missing.join(', ')}</div> : null}</span><Badge tone={i.configured ? 'success' : 'warning'}>{i.configured ? 'Configured' : 'Not configured'}</Badge></div>
      ))}</div>}</Async>
    </Card>
  );
}

function ConfirmBank() {
  const t = useToast();
  const [f, setF] = useState({ id: '', ref: '', amount: '' });
  const pend = useAsync<{ waiting: any[]; recentCredits: any[] }>(() => api.bankPending());
  const [busy, setBusy] = useState(false);
  const ok = f.id.trim().length > 8 && f.ref.trim().length >= 4 && Number(f.amount) > 0;
  return (
    <Card style={{ marginTop: 20 }}><h3>Confirm a bank transfer by hand</h3>
      <p className="small muted">Deposits that did not match a payment automatically (wrong amount or unknown reference) are parked, not guessed at. Find the payment id in Transactions, check your bank statement, then confirm it here. Every confirmation is audited.</p>
      <Async state={pend}>{(d) => d.waiting.length === 0 ? <p className="small muted">No bank transfers are waiting for money.</p> : (
        <div style={{ marginBottom: 12 }}><div className="small muted">Waiting for money ({d.waiting.length}). Tap one to fill the form:</div>
          {d.waiting.map((w) => <div key={w.id} className="row between" style={{ padding: '6px 0', cursor: 'pointer' }} onClick={() => setF({ id: w.id, ref: '', amount: String(Number(w.amount) / 100) })}>
            <span><b>{w.reference}</b> · {w.payer} · {w.booking_reference ?? ''}</span><span>{kes(Number(w.amount))}</span></div>)}
        </div>)}</Async>
      <TextField label="Payment id" value={f.id} onChange={(e) => setF({ ...f, id: e.target.value })} />
      <div className="grid g2"><TextField label="Bank reference on the statement" value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} /><TextField label="Amount received (KSh)" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></div>
      <Button loading={busy} disabled={!ok} onClick={async () => {
        if (!confirm(`Confirm that ${kes(Math.round(Number(f.amount) * 100))} was received with reference ${f.ref}?`)) return;
        setBusy(true);
        try { await api.confirmBankPayment(f.id.trim(), { bankReference: f.ref.trim(), amount: Math.round(Number(f.amount) * 100) } as any); t.ok('Payment confirmed'); setF({ id: '', ref: '', amount: '' }); pend.refresh(); } catch (e) { t.err(errMsg(e)); }
        setBusy(false);
      }}>Confirm payment</Button></Card>
  );
}

export default function PaymentMethods() {
  const st = useAsync<M[]>(() => api.adminPaymentMethods());
  return (
    <><PageTitle title="Payment methods" sub="What customers can pay with. A method is offered only when it is on, configured and the amount is within its limits." />
      <Async state={st}>{(rows) => <div className="grid g2">{rows.map((m) => <MethodCard key={`${m.key}:${m.enabled}:${m.is_primary}:${m.min_minor}:${m.max_minor}`} m={m} onSaved={st.refresh} />)}</div>}</Async>
      <Integrations />
      <ConfirmBank />
    </>
  );
}
