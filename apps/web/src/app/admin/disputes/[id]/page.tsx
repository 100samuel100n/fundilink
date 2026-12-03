'use client';
import React, { use, useState } from 'react';
import Link from 'next/link';
import { kes, type DisputeView, type Fault } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { errMsg, useAsync } from '@/lib/hooks';
import { useToast } from '@/lib/toast';
import { Async, Badge, Button, Card, PageTitle, Select, TextArea, TextField } from '@/components/ui';
import { ClaimCard, Countdown, DecisionCard, EvidenceList, FAULT_LABEL, ResponseCard, Timeline, kesInput } from '@/components/problems';
import { IncidentList, StandingBadge, StandingSummary } from '@/components/StandingView';

export default function AdminDispute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const q = useAsync(() => api.staffDispute(id), [id]);
  return <Async state={q}>{(d) => <Inner d={d} reload={q.reload} />}</Async>;
}

function ResolvePanel({ d, reload }: { d: DisputeView; reload: () => void }) {
  const t = useToast();
  const plans = d.plans ?? [];
  const [fault, setFault] = useState<Fault | ''>('');
  const [override, setOverride] = useState('');
  const [why, setWhy] = useState('');
  const [text, setText] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const plan = plans.find((p) => p.fault === fault);
  const direct = d.paidState === 'direct';
  const hasOverride = override.trim() !== '';
  const refundMinor = hasOverride ? kesInput(override) : plan?.customerRefund ?? 0;
  const differs = !!plan && hasOverride && refundMinor !== plan.customerRefund;
  const overrideBad = hasOverride && (!Number.isFinite(refundMinor) || refundMinor < 0 || refundMinor > d.paid);
  const whyOk = !differs || why.trim().length >= 10;
  const ready = !!plan && text.trim().length >= 10 && whyOk && !overrideBad && !(direct && refundMinor > 0);

  const submit = async () => {
    if (!plan) return;
    setBusy(true);
    try {
      await api.resolveDispute(d.id, { fault: plan.fault, refundOverride: differs ? refundMinor : undefined, overrideReason: differs ? why.trim() : undefined, resolution: text.trim() });
      t.ok('Decision recorded'); setConfirm(false); reload();
    } catch (e) { t.err(errMsg(e)); setConfirm(false); }
    setBusy(false);
  };
  return (
    <Card>
      <h3>Decide this case</h3>
      <p className="small muted">Choose how much fault lies with the professional. The refund, the platform goodwill credit and the penalty points follow from that level. Changing the refund needs a written reason.</p>
      <div role="radiogroup" aria-label="Fault level" className="stack" style={{ gap: 8 }}>
        {plans.map((p) => (
          <label key={p.fault} className="card flat" style={{ padding: 12, cursor: 'pointer', borderColor: fault === p.fault ? 'var(--brand)' : undefined, display: 'block' }}>
            <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
              <input type="radio" name="fault" checked={fault === p.fault} onChange={() => { setFault(p.fault); setOverride(''); setWhy(''); }} style={{ marginTop: 4 }} />
              <div style={{ flex: 1 }}>
                <div><b>{p.label}</b></div>
                <div className="small muted">{p.explain}</div>
                <div className="small row wrap-r" style={{ gap: 12, marginTop: 4 }}>
                  <span>Customer refund: <b>{kes(p.customerRefund)}</b></span>
                  <span>Professional keeps: <b>{kes(p.professionalKeeps)}</b></span>
                  <span>Goodwill credit: <b>{kes(p.goodwillCredit)}</b></span>
                  <span>Penalty: <b>{p.penaltyPoints} pts</b></span>
                  {!p.reviewCounts ? <span>Review stops counting</span> : null}
                  {p.customerStrike ? <span>Counts against the customer</span> : null}
                </div>
              </div>
            </div>
          </label>
        ))}
      </div>
      {plan ? (
        <div style={{ marginTop: 12 }}>
          <TextField label="Refund override (KSh, optional)" hint={`Leave empty for the standard ${kes(plan.customerRefund)}. The customer paid ${kes(d.paid)}.`} inputMode="decimal" value={override} onChange={(e) => setOverride(e.target.value)} error={overrideBad ? `Enter an amount between 0 and ${kes(d.paid)}.` : undefined} />
          {differs ? <TextArea label="Why is the refund different from standard?" hint="Required, at least 10 characters. This is kept in the audit log." value={why} onChange={(e) => setWhy(e.target.value)} /> : null}
          <TextArea label="Resolution shown to both people" hint="At least 10 characters. Plain language: what was decided and why." maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
          {direct ? <p className="banner warn">This job was paid directly to the professional, so there is nothing held to refund. Choose a level with no refund, or set the override to 0.</p> : null}
          <Button disabled={!ready} onClick={() => setConfirm(true)}>Review and confirm</Button>
        </div>
      ) : null}
      {confirm && plan ? (
        <div role="alertdialog" aria-modal="true" aria-label="Confirm decision" style={{ position: 'fixed', inset: 0, zIndex: 90, background: 'rgba(20,42,59,.6)', display: 'grid', placeItems: 'center', padding: 16 }}>
          <Card style={{ maxWidth: 480, width: '100%' }}>
            <h3>Confirm this decision</h3>
            <p><b>{FAULT_LABEL[plan.fault]}</b> for booking {d.reference}.</p>
            <ul>
              <li><b>{kes(refundMinor)}</b> will be refunded to the customer from the {kes(d.paid)} paid{d.paidState === 'paid_out' ? ' (already paid out: recovered from the professional)' : ''}.</li>
              <li>The professional keeps <b>{kes(Math.max(0, d.paid - refundMinor))}</b> (before commission).</li>
              <li>{plan.goodwillCredit > 0 ? <>FundiLink funds a <b>{kes(plan.goodwillCredit)}</b> credit code for the customer.</> : 'No goodwill credit.'}</li>
              <li>{plan.penaltyPoints > 0 ? <>The professional gets <b>{plan.penaltyPoints}</b> penalty point{plan.penaltyPoints === 1 ? '' : 's'} and may appeal within 7 days.</> : 'No penalty for the professional.'}</li>
              {plan.customerStrike ? <li>The claim is recorded as not upheld against the customer.</li> : null}
            </ul>
            <p className="small muted">This cannot be undone except through an appeal.</p>
            <div className="row"><Button loading={busy} onClick={submit}>Confirm and move money</Button><Button tone="ghost" disabled={busy} onClick={() => setConfirm(false)}>Back</Button></div>
          </Card>
        </div>
      ) : null}
    </Card>
  );
}

function AppealPanel({ d, reload }: { d: DisputeView; reload: () => void }) {
  const t = useToast();
  const [decision, setDecision] = useState<'uphold' | 'overturn'>('uphold');
  const [newFault, setNewFault] = useState<Fault>('none');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const current = d.plans?.find((p) => p.fault === newFault);
  return (
    <Card style={{ borderColor: 'var(--warn)' }}>
      <h3>Decide the appeal</h3>
      <p className="banner warn">A different officer from the one who decided the case must decide the appeal. If you made the original decision, ask a colleague.</p>
      <Select label="Decision" value={decision} onChange={(e) => setDecision(e.target.value as any)} options={[{ value: 'uphold', label: 'Uphold: the original decision stands' }, { value: 'overturn', label: 'Overturn: change the fault level' }]} />
      {decision === 'overturn' ? (
        <>
          <Select label="New fault level" value={newFault} onChange={(e) => setNewFault(e.target.value as Fault)} options={(d.plans ?? []).map((p) => ({ value: p.fault, label: `${p.label} (${p.penaltyPoints} pts)` }))} />
          {current ? <p className="small muted">Penalty becomes {current.penaltyPoints} point{current.penaltyPoints === 1 ? '' : 's'}. The customer is never asked to return money already refunded; FundiLink absorbs any difference and restores it to the professional.</p> : null}
        </>
      ) : null}
      <TextArea label="Reasons (shown in the audit log)" hint="At least 10 characters." value={note} onChange={(e) => setNote(e.target.value)} />
      <Button loading={busy} disabled={note.trim().length < 10} onClick={async () => { setBusy(true); try { await api.decideAppeal(d.id, { decision, newFault: decision === 'overturn' ? newFault : undefined, note: note.trim() }); t.ok('Appeal decided'); reload(); } catch (e) { t.err(errMsg(e)); } setBusy(false); }}>Record appeal decision</Button>
    </Card>
  );
}

function Inner({ d, reload }: { d: DisputeView; reload: () => void }) {
  const h = d.customerHistory;
  const canDecide = ['under_review', 'awaiting_professional', 'negotiating', 'rework'].includes(d.stage);
  const appeal = d.stage === 'appealed' && d.appealStatus === 'requested';
  const appealEv = [...d.events].reverse().find((e) => e.kind === 'appeal');
  return (
    <>
      <PageTitle title={`Dispute ${d.reference}`} sub={`${d.customerName} vs ${d.proName} · paid ${kes(d.paid)} (${String(d.paidState ?? '').replace(/_/g, ' ')})`} action={<Link className="btn sm secondary" href="/admin/disputes">All disputes</Link>} />
      <div className="split ps">
        <div className="stack" style={{ gap: 16 }}>
          {d.riskNote ? <p className="banner" role="status">{d.riskNote}</p> : null}
          {canDecide && d.stage === 'awaiting_professional' ? <p className="banner" role="status">The professional still has time to respond (<Countdown to={d.respondBy} label="respond by" />). Deciding now skips their right to answer first: only do that if it is urgent.</p> : null}
          <ClaimCard d={d} />
          <ResponseCard d={d} />
          {appeal && appealEv ? <Card><h3>Professional's appeal</h3><p style={{ whiteSpace: 'pre-wrap', marginBottom: 0 }}>{appealEv.note}</p></Card> : null}
          <DecisionCard d={d} />
          {appeal ? <AppealPanel d={d} reload={reload} /> : null}
          {canDecide ? <ResolvePanel d={d} reload={reload} /> : null}
          {d.stage === 'awaiting_refund' ? <Card><p style={{ margin: 0 }}>Decision recorded. Waiting for the refund to be paid out; the case closes automatically.</p></Card> : null}
          {d.overrideReason ? <Card className="flat"><p className="small" style={{ margin: 0 }}><b>Override reason:</b> {d.overrideReason}</p></Card> : null}
          <Card><h3>Timeline</h3><Timeline events={d.events} /></Card>
        </div>
        <aside className="stack">
          <Card><h3>Evidence</h3><EvidenceList items={d.evidence} /></Card>
          {h ? (
            <Card>
              <h3>Customer history</h3>
              <p className="small" style={{ margin: 0 }}>{h.claims} earlier claim{h.claims === 1 ? '' : 's'} · {h.upheld} upheld · <span style={h.not_upheld >= 2 ? { color: 'var(--bad-fg)', fontWeight: 700 } : undefined}>{h.not_upheld} not upheld</span></p>
            </Card>
          ) : null}
          {d.professionalStanding ? (
            <Card>
              <div className="row between"><h3 style={{ margin: 0 }}>Professional's standing</h3><StandingBadge standing={d.professionalStanding.standing} /></div>
              <div style={{ margin: '10px 0' }}><StandingSummary s={d.professionalStanding} /></div>
              <IncidentList s={{ ...d.professionalStanding, incidents: d.professionalStanding.incidents.slice(0, 5) }} />
            </Card>
          ) : null}
          <Badge>{d.penaltyPoints != null ? `Penalty recorded: ${d.penaltyPoints} pts` : 'No decision yet'}</Badge>
        </aside>
      </div>
    </>
  );
}
