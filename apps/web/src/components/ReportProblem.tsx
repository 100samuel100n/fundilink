'use client';
import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { BookingDetail, DisputeCategory } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { errMsg, useAsync } from '@/lib/hooks';
import { useToast } from '@/lib/toast';
import { Button, Card, Select, TextArea, TextField } from './ui';
import { CATEGORY_LABEL, EvidencePicker, OUTCOME_LABEL, kesInput } from './problems';

export const PROBLEM_STATUSES = ['in_progress', 'awaiting_completion', 'completed', 'settlement_pending', 'settled'];
const WINDOW_DAYS = 14;

/** Customer-only "Report a problem" on the booking page. Hidden once the 14-day window after completion has passed. */
export function ReportProblem({ b }: { b: BookingDetail }) {
  const t = useToast();
  const router = useRouter();
  const mine = useAsync(() => api.myDisputes(), [b.id]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ category: 'poor_quality' as DisputeCategory, description: '', outcome: 'refund', amount: '' });
  const [keys, setKeys] = useState<string[]>([]);
  if (!PROBLEM_STATUSES.includes(b.status)) return null;
  // after the work is finished the window is 14 days from the last status change
  const done = ['completed', 'settlement_pending', 'settled'].includes(b.status);
  const finished = [...(b.history ?? [])].reverse().find((h) => ['completed', 'settlement_pending', 'settled'].includes(h.to_status))?.created_at ?? (b as any).updated_at;
  if (done && finished && Date.now() - new Date(finished).getTime() > WINDOW_DAYS * 86_400_000) return null;

  const existing = (mine.data ?? []).find((d: any) => d.reference === b.reference && !['resolved', 'closed'].includes(d.stage));
  if (existing) return <Card><h3>A problem is open on this job</h3><p className="muted small">We are working on it. Follow it, answer offers and add details on the problem page.</p><Link className="btn secondary" href={`/app/problems/${existing.id}`}>See the problem</Link></Card>;
  if (!open) return <p className="small"><button type="button" className="btn sm ghost" onClick={() => setOpen(true)}>Report a problem with this job</button></p>;

  const descOk = f.description.trim().length >= 15;
  const amt = f.amount.trim() ? kesInput(f.amount) : undefined;
  const amtOk = amt === undefined || (Number.isFinite(amt) && amt > 0);
  const submit = async () => {
    setBusy(true);
    try {
      const r = await api.openDispute({ bookingId: b.id, category: f.category, description: f.description.trim(), desiredOutcome: f.outcome as any, requestedAmount: amt, evidenceKeys: keys });
      t.ok('Problem reported. The professional has been asked to respond.');
      router.push(`/app/problems/${r.id}`);
    } catch (e) { t.err(errMsg(e)); setBusy(false); }
  };
  return (
    <Card>
      <h3>Report a problem</h3>
      <p className="muted small">Your payment stays safely held while we sort this out. The professional has 48 hours to respond and can offer to fix it or refund part of it. If you cannot agree, a FundiLink reviewer decides, usually within a few days.</p>
      <Select label="What went wrong?" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as DisputeCategory })} options={(Object.keys(CATEGORY_LABEL) as DisputeCategory[]).map((k) => ({ value: k, label: CATEGORY_LABEL[k] }))} />
      <TextArea label="Describe what happened" hint={descOk ? undefined : 'At least 15 characters. Say what you expected and what you got.'} maxLength={2000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
      <Select label="What would put it right?" value={f.outcome} onChange={(e) => setF({ ...f, outcome: e.target.value })} options={Object.entries(OUTCOME_LABEL).map(([value, label]) => ({ value, label }))} />
      {f.outcome === 'partial_refund' || f.outcome === 'refund' ? <TextField label="Amount you are asking for (KSh, optional)" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} error={amtOk ? undefined : 'Enter an amount above zero.'} /> : null}
      <EvidencePicker keys={keys} onChange={setKeys} />
      <div className="row"><Button loading={busy} disabled={!descOk || !amtOk} onClick={submit}>Send problem report</Button><Button tone="ghost" onClick={() => setOpen(false)}>Cancel</Button></div>
    </Card>
  );
}
