'use client';
import React, { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { errMsg, useAsync } from '@/lib/hooks';
import { useToast } from '@/lib/toast';
import { Async, Badge, Button, Card, Chip, Select, Skeleton, TextField } from './ui';
import { dt } from './DataTable';
import { kes } from '@fundilink/sdk';

type View = {
  current: { id: string; kind: string; provider: string; accountName: string; masked: string; since: string; verified: boolean } | null;
  pending: { provider: string; masked: string; accountName: string; effectiveAt: string; hoursLeft: number } | null;
  canChange: boolean; lock: { reason: string; until?: string } | null; cooldownHours: number;
  payoutsWaiting: { amount: number; count: number; needsAccount: boolean };
  methods: { key: string; kind: 'bank' | 'mobile_money'; label: string }[];
  banks: { code: string; name: string }[]; accountNameHint?: string;
  history: { id: string; provider: string; masked: string; status: string; at: string; endedAt?: string }[];
};

function Countdown({ to }: { to: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(i); }, []);
  const m = Math.max(0, Math.round((new Date(to).getTime() - now) / 60000));
  if (m <= 0) return <b>any moment now</b>;
  return <b>{m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`}</b>;
}

/** The one place a professional sees and changes where their money goes. Used on Earnings and Settings. */
export function PayoutAccountCard() {
  const t = useToast();
  const st = useAsync<View>(() => api.payoutAccount() as Promise<View>);
  const [view, setView] = useState<View | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ to?: string; devCode?: string } | null>(null);
  const [f, setF] = useState({ kind: 'mobile_money' as 'mobile_money' | 'bank', accountRef: '', accountName: '', bankCode: '', otp: '' });
  const [done, setDone] = useState('');
  const v = view ?? st.data ?? null;
  useEffect(() => { if (v && !f.accountName && v.accountNameHint) setF((x) => ({ ...x, accountName: v.accountNameHint ?? '' })); }, [v?.accountNameHint]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } catch (e) { t.err(errMsg(e)); } setBusy(false); };
  const sendCode = () => run(async () => { const r: any = await api.requestPayoutOtp(); setSent({ to: r.sentTo, devCode: r.devCode }); if (r.devCode) setF((x) => ({ ...x, otp: r.devCode })); t.ok('We sent a 6-digit code'); });
  const save = () => run(async () => {
    const r: any = await api.setPayoutAccount({ kind: f.kind, accountRef: f.accountRef.replace(/\s/g, ''), accountName: f.accountName.trim(), bankCode: f.kind === 'bank' ? f.bankCode : undefined, otp: f.otp });
    const nv = (r?.view ?? r) as View; setView(nv); setEditing(false); setSent(null); setF((x) => ({ ...x, accountRef: '', otp: '' }));
    setDone(r?.immediate === false ? `Change requested. The new account takes over ${dt(r.effectiveAt)}. Until then payouts use your current account.` : 'Payout account saved. Payouts now go here.');
    t.ok('Payout account updated'); st.refresh();
  });
  const cancel = () => run(async () => { const nv = (await api.cancelPayoutChange()) as View; setView(nv); setDone('Pending change cancelled. Your current account is unchanged.'); t.ok('Change cancelled'); });

  return (
    <Card style={{ marginTop: 20 }} id="payout-account">
      <div className="row between wrap-r"><h3 style={{ margin: 0 }}>Payout account</h3>{v?.current ? <Badge tone="success">Active</Badge> : <Badge tone="warning">Not set</Badge>}</div>
      <Async state={st} skeleton={<Skeleton h={90} />}>{() => v ? (
        <div className="stack" style={{ gap: 14, marginTop: 10 }}>
          {done ? <p className="banner good" role="status">{done}</p> : null}
          {v.payoutsWaiting?.needsAccount ? <p className="banner warn" role="alert">{v.payoutsWaiting.count} payout(s) worth {kes(v.payoutsWaiting.amount)} are waiting for you to add an account.</p> : null}
          {v.current ? (
            <div className="line"><span><b>{v.current.provider}</b> <span className="mono">{v.current.masked}</span><div className="small muted">{v.current.accountName}{v.current.verified ? ' · name verified' : ''}</div></span><span className="small muted">Active since {dt(v.current.since)}</span></div>
          ) : <p className="muted small" style={{ margin: 0 }}>Add where we should send your earnings. Your first account is active immediately.</p>}

          {v.pending ? (
            <div className="banner warn" role="status">
              <b>Change pending:</b> {v.pending.provider} <span className="mono">{v.pending.masked}</span> takes over in <Countdown to={v.pending.effectiveAt} /> ({dt(v.pending.effectiveAt)}). Until then payouts go to your current account.
              <div style={{ marginTop: 8 }}><Button small tone="danger" loading={busy} onClick={cancel}>Cancel this change</Button> <span className="small muted">Not you? Cancel and contact support.</span></div>
            </div>
          ) : null}

          {!editing ? (
            <div>
              <Button tone="secondary" disabled={!v.canChange} onClick={() => { setEditing(true); setDone(''); }}>{v.current ? 'Change payout account' : 'Add payout account'}</Button>
              {v.lock ? <p className="small muted" style={{ margin: '8px 0 0' }}>{v.lock.reason}{v.lock.until ? ` Available again ${dt(v.lock.until)}.` : ''}</p> : null}
              {v.current && v.canChange ? <p className="small muted" style={{ margin: '8px 0 0' }}>A changed account waits {v.cooldownHours} hours before it takes over, and you confirm it with a code sent to your phone.</p> : null}
            </div>
          ) : (
            <div className="stack" style={{ gap: 8 }}>
              <div className="chips" role="group" aria-label="Account type">
                {(v.methods.length ? v.methods : [{ key: 'mpesa', kind: 'mobile_money' as const, label: 'M-Pesa' }]).map((m) => <Chip key={m.key} label={m.label} on={f.kind === m.kind} onClick={() => setF({ ...f, kind: m.kind })} />)}
              </div>
              {f.kind === 'bank' ? (v.banks.length
                ? <Select label="Bank" value={f.bankCode} onChange={(e) => setF({ ...f, bankCode: e.target.value })} options={[{ value: '', label: 'Choose your bank…' }, ...v.banks.map((b) => ({ value: b.code, label: b.name }))]} />
                : <TextField label="Bank code" value={f.bankCode} maxLength={4} onChange={(e) => setF({ ...f, bankCode: e.target.value })} />) : null}
              <TextField label={f.kind === 'bank' ? 'Account number' : 'M-Pesa phone number'} inputMode="tel" placeholder={f.kind === 'bank' ? '' : '0712 345 678'} value={f.accountRef} onChange={(e) => setF({ ...f, accountRef: e.target.value })} />
              <TextField label="Account holder name" hint="Must match the name on your FundiLink profile." value={f.accountName} onChange={(e) => setF({ ...f, accountName: e.target.value })} />
              <div className="row" style={{ alignItems: 'flex-end' }}>
                <div style={{ flex: 1 }}><TextField label="6-digit confirmation code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={f.otp} onChange={(e) => setF({ ...f, otp: e.target.value.replace(/\D/g, '') })} hint={sent ? `Sent${sent.to ? ` to ${sent.to}` : ''}.${sent.devCode ? ` Demo code: ${sent.devCode}` : ''}` : 'We send a code to confirm it is you.'} /></div>
                <Button tone="secondary" loading={busy} onClick={sendCode} style={{ marginBottom: 12 }}>{sent ? 'Resend code' : 'Send code'}</Button>
              </div>
              <div className="row"><Button loading={busy} disabled={f.accountRef.replace(/\s/g, '').length < 6 || f.accountName.trim().length < 2 || f.otp.length !== 6 || (f.kind === 'bank' && !f.bankCode)} onClick={save}>Save payout account</Button><Button tone="ghost" onClick={() => setEditing(false)}>Cancel</Button></div>
            </div>
          )}

          {v.history?.length ? (
            <details><summary className="small" style={{ cursor: 'pointer', fontWeight: 600 }}>Account history</summary>
              <div className="stack" style={{ gap: 4, marginTop: 8 }}>{v.history.map((h) => <div className="line muted small" key={h.id}><span>{h.provider} <span className="mono">{h.masked}</span> · {h.status}</span><span>{dt(h.endedAt ?? h.at)}</span></div>)}</div>
            </details>
          ) : null}
        </div>
      ) : null}</Async>
    </Card>
  );
}
