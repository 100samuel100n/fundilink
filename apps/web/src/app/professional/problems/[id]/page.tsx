'use client';
import React, { use, useState } from 'react';
import Link from 'next/link';
import { kes, type DisputeView } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { errMsg, useAsync, usePoll } from '@/lib/hooks';
import { useToast } from '@/lib/toast';
import { Async, Button, Card, PageTitle, Select, TextArea, TextField } from '@/components/ui';
import { ClaimCard, Countdown, DecisionCard, EvidenceList, EvidencePicker, ResponseCard, Timeline, kesInput } from '@/components/problems';

export default function ProProblem({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const q = useAsync(() => api.dispute(id), [id]);
  usePoll(() => q.refresh(), 20000, true);
  return <Async state={q}>{(d) => <Inner d={d} reload={q.refresh} />}</Async>;
}

function RespondForm({ d, reload }: { d: DisputeView; reload: () => void }) {
  const t = useToast();
  const [statement, setStatement] = useState('');
  const [offer, setOffer] = useState<'none' | 'refund' | 'rework'>('none');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [keys, setKeys] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const minor = kesInput(amount || '0');
  const amtOk = offer !== 'refund' || (minor > 0 && minor <= d.paid);
  const ok = statement.trim().length >= 10 && amtOk;
  const send = async () => {
    setBusy(true);
    try {
      await api.respondDispute(d.id, { statement: statement.trim(), evidenceKeys: keys, offer: offer === 'none' ? undefined : { kind: offer, amount: offer === 'refund' ? minor : undefined, note: note.trim() || undefined } });
      t.ok('Response sent'); reload();
    } catch (e) { t.err(errMsg(e)); }
    setBusy(false);
  };
  return (
    <Card style={{ borderColor: 'var(--brand)' }}>
      <h3>Your response</h3>
      <p className="small muted">You can only respond once, so say everything that matters. Offering a fix that the customer accepts settles this with no penalty to you.</p>
      <TextArea label="What happened, from your side" hint="At least 10 characters." maxLength={2000} value={statement} onChange={(e) => setStatement(e.target.value)} />
      <Select label="Do you want to offer something?" value={offer} onChange={(e) => setOffer(e.target.value as any)} options={[{ value: 'none', label: 'No offer. Let a reviewer decide.' }, { value: 'refund', label: 'Offer a refund' }, { value: 'rework', label: 'I will redo the work' }]} />
      {offer === 'refund' ? <TextField label={`Refund amount (KSh, up to ${kes(d.paid)})`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} error={amount && !amtOk ? `Enter an amount above zero and no more than ${kes(d.paid)}.` : undefined} /> : null}
      {offer !== 'none' ? <TextField label="Note to the customer (optional)" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /> : null}
      <EvidencePicker keys={keys} onChange={setKeys} />
      <Button loading={busy} disabled={!ok} onClick={send}>Send response</Button>
    </Card>
  );
}

function AppealForm({ d, reload }: { d: DisputeView; reload: () => void }) {
  const t = useToast();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Card>
      <h3>Appeal this decision</h3>
      <p className="small muted">You can appeal once. A different FundiLink officer reviews it. Money already refunded to the customer is never taken back from them.</p>
      <p><Countdown to={d.appealBy} label="Appeal by" /></p>
      <TextArea label="Why should it be looked at again?" hint="At least 20 characters. Add anything new that was missing." maxLength={1500} value={reason} onChange={(e) => setReason(e.target.value)} />
      <Button loading={busy} disabled={reason.trim().length < 20} onClick={async () => { setBusy(true); try { await api.appealDispute(d.id, reason.trim()); t.ok('Appeal sent'); reload(); } catch (e) { t.err(errMsg(e)); } setBusy(false); }}>Send appeal</Button>
    </Card>
  );
}

function Inner({ d, reload }: { d: DisputeView; reload: () => void }) {
  const t = useToast();
  const [more, setMore] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const closed = ['resolved', 'closed'].includes(d.stage);
  return (
    <>
      <PageTitle title="Problem report" sub={`Booking ${d.reference}`} action={<Link className="btn sm secondary" href={`/professional/bookings/${d.bookingId}`}>Open job</Link>} />
      <div className="split ps">
        <div className="stack" style={{ gap: 16 }}>
          {d.canRespond ? <Card><p className="banner" style={{ margin: 0 }}><Countdown to={d.respondBy} label="Time left to respond" /></p></Card> : null}
          <ClaimCard d={d} />
          {d.canRespond ? <RespondForm d={d} reload={reload} /> : <ResponseCard d={d} />}
          {d.stage === 'negotiating' ? <Card><p style={{ margin: 0 }}>You made an offer. We are waiting for the customer to accept or decline.</p></Card> : null}
          {d.stage === 'rework' ? <Card><h3>Redo the work</h3><p style={{ margin: 0 }}>The customer accepted your offer. Complete the work <Countdown to={d.respondBy} label="due" />. They will then confirm it is fixed.</p></Card> : null}
          {d.stage === 'under_review' ? <Card><p style={{ margin: 0 }}>A FundiLink reviewer is reading both sides. You will be notified of the decision. You can still add photos.</p></Card> : null}
          <DecisionCard d={d} />
          {d.canAppeal ? <AppealForm d={d} reload={reload} /> : null}
          {d.stage === 'appealed' ? <Card><p style={{ margin: 0 }}>Your appeal is with a different officer. We will notify you of the outcome.</p></Card> : null}
          <Card><h3>History</h3><Timeline events={d.events} /></Card>
        </div>
        <aside className="stack">
          <Card>
            <h3>Photos and documents</h3>
            <EvidenceList items={d.evidence} />
            {!closed && !d.canRespond ? (
              <div style={{ marginTop: 12 }}>
                <EvidencePicker keys={more} onChange={setMore} />
                {more.length ? <Button small loading={busy} onClick={async () => { setBusy(true); try { await api.addDisputeEvidence(d.id, more); setMore([]); t.ok('Added'); reload(); } catch (e) { t.err(errMsg(e)); } setBusy(false); }}>Send {more.length} to the case</Button> : null}
              </div>
            ) : null}
          </Card>
        </aside>
      </div>
    </>
  );
}
