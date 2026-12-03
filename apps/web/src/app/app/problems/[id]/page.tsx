'use client';
import React, { use, useState } from 'react';
import Link from 'next/link';
import { kes } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { errMsg, useAsync, usePoll } from '@/lib/hooks';
import { useToast } from '@/lib/toast';
import { Async, Button, Card, PageTitle, TextField } from '@/components/ui';
import { ClaimCard, Countdown, DecisionCard, EvidenceList, EvidencePicker, ResponseCard, Timeline } from '@/components/problems';
import type { DisputeView } from '@fundilink/sdk';

const NEXT: Record<string, string> = {
  awaiting_professional: 'The professional has been asked to respond within 48 hours. They can explain, send photos and offer to fix it or refund part of the money. Your payment stays held meanwhile. If they do not answer in time, a FundiLink reviewer takes over.',
  negotiating: 'The professional made an offer. If you accept, it is settled straight away. If you decline, a FundiLink reviewer looks at both sides and decides, usually within 3 to 5 working days.',
  rework: 'You agreed to let the professional redo the work. They have 7 days. When it is done, tell us whether it is fixed. If you say it is not, a FundiLink reviewer steps in.',
  under_review: 'A FundiLink reviewer is reading both sides and the photos. You will get a notification with the decision, usually within 3 to 5 working days. You can still add photos below.',
  awaiting_refund: 'A decision was made and your refund is being paid. M-Pesa refunds can take a little while to arrive. The case closes automatically once the money has moved.',
  resolved: 'This is finished. Any refund has been paid back to you. If we added a credit, its code is in your notification.',
  appealed: 'The professional asked for the decision to be looked at again by a different reviewer. Money already refunded to you is never taken back.',
};

export default function ProblemDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const q = useAsync(() => api.dispute(id), [id]);
  usePoll(() => q.refresh(), 20000, true);
  return <Async state={q}>{(d) => <Inner d={d} reload={q.refresh} />}</Async>;
}

function Inner({ d, reload }: { d: DisputeView; reload: () => void }) {
  const t = useToast();
  const [busy, setBusy] = useState('');
  const [more, setMore] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const run = async (k: string, fn: () => Promise<unknown>, ok: string) => { setBusy(k); try { await fn(); t.ok(ok); reload(); } catch (e) { t.err(errMsg(e)); } setBusy(''); };
  const o = d.proOffer;
  const closed = ['resolved', 'closed'].includes(d.stage);
  return (
    <>
      <PageTitle title="Problem report" sub={`Booking ${d.reference}`} action={<Link className="btn sm secondary" href={`/app/bookings/${d.bookingId}`}>Open booking</Link>} />
      <div className="split ps">
        <div className="stack" style={{ gap: 16 }}>
          <ClaimCard d={d} />
          <ResponseCard d={d} />

          {d.canAnswerOffer && o ? (
            <Card style={{ borderColor: 'var(--brand)' }}>
              <h3>{d.proName} made you an offer</h3>
              <p>{o.kind === 'refund' ? <>A refund of <b>{kes(o.amount ?? 0)}</b> of the {kes(d.paid)} you paid.</> : <>To <b>redo the work</b> within 7 days.</>}</p>
              <p className="small muted">Accepting settles this {o.kind === 'refund' ? 'and the refund is paid to you' : 'once you confirm the work is fixed'}. Declining sends it to a FundiLink reviewer.</p>
              <TextField label="Add a note (optional)" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
              <div className="row wrap-r"><Button loading={busy === 'yes'} onClick={() => run('yes', () => api.answerDisputeOffer(d.id, true, note || undefined), 'Offer accepted')}>Accept offer</Button><Button tone="secondary" loading={busy === 'no'} onClick={() => run('no', () => api.answerDisputeOffer(d.id, false, note || undefined), 'Offer declined. A reviewer will decide.')}>Decline</Button></div>
            </Card>
          ) : null}

          {d.canConfirmRework ? (
            <Card style={{ borderColor: 'var(--brand)' }}>
              <h3>Has the work been fixed?</h3>
              <p className="small muted">The professional agreed to redo the work. Tell us how it turned out.</p>
              <div className="row wrap-r"><Button loading={busy === 'fixed'} onClick={() => run('fixed', () => api.confirmDisputeRework(d.id, true), 'Thanks. This problem is settled.')}>Confirm it is fixed</Button><Button tone="secondary" loading={busy === 'notfixed'} onClick={() => run('notfixed', () => api.confirmDisputeRework(d.id, false), 'Sent to a reviewer')}>Not fixed</Button></div>
            </Card>
          ) : null}

          <DecisionCard d={d} />
          <Card><h3>What happens next</h3><p style={{ margin: 0 }}>{NEXT[d.stage] ?? 'We will keep you updated by notification.'}</p>{d.stage === 'awaiting_professional' ? <p style={{ margin: '8px 0 0' }}><Countdown to={d.respondBy} label="Professional's time to respond" /></p> : null}</Card>

          <Card><h3>History</h3><Timeline events={d.events} /></Card>
        </div>
        <aside className="stack">
          <Card>
            <h3>Photos and documents</h3>
            <EvidenceList items={d.evidence} />
            {!closed ? (
              <div style={{ marginTop: 12 }}>
                <EvidencePicker keys={more} onChange={setMore} />
                {more.length ? <Button small loading={busy === 'ev'} onClick={() => run('ev', async () => { await api.addDisputeEvidence(d.id, more); setMore([]); }, 'Added')}>Send {more.length} to the case</Button> : null}
              </div>
            ) : null}
          </Card>
        </aside>
      </div>
    </>
  );
}
