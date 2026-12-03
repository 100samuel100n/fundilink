'use client';
import React, { useEffect, useRef, useState } from 'react';
import { kes, timeAgo, type DisputeCategory, type DisputeEvent, type DisputeView, type Fault } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { errMsg } from '@/lib/hooks';
import { useToast } from '@/lib/toast';
import { Badge, Button, Card } from './ui';

export const CATEGORY_LABEL: Record<DisputeCategory, string> = {
  not_done: 'The work was not done', poor_quality: 'The work was poor or incomplete', damage: 'Something was damaged', no_show: 'The professional did not come',
  overcharge: 'I was charged more than agreed', unsafe: 'Unsafe work or behaviour', conduct: 'Rude or unprofessional conduct', other: 'Something else',
};
export const OUTCOME_LABEL: Record<string, string> = { refund: 'A full refund', partial_refund: 'A partial refund', rework: 'The work redone properly', other: 'Something else' };
export const STAGE_LABEL: Record<string, string> = {
  awaiting_professional: 'Waiting for the professional', negotiating: 'Offer on the table', rework: 'Work being redone', under_review: 'With a FundiLink reviewer',
  awaiting_refund: 'Refund being paid', resolved: 'Decided', appealed: 'Appeal under review', closed: 'Closed',
};
export const STAGE_TONE: Record<string, 'warning' | 'info' | 'success' | 'neutral' | 'danger'> = {
  awaiting_professional: 'warning', negotiating: 'info', rework: 'info', under_review: 'info', awaiting_refund: 'warning', resolved: 'success', appealed: 'warning', closed: 'neutral',
};
export const FAULT_LABEL: Record<Fault, string> = {
  none: 'No fault found', minor: 'Minor fault by the professional', moderate: 'Moderate fault by the professional', major: 'Major fault by the professional', fraud: 'Fraud or serious misconduct', customer: 'Claim not upheld',
};
const EVENT_LABEL: Record<string, string> = {
  opened: 'Problem reported', responded: 'Professional responded', offer: 'Professional made an offer', offer_accepted: 'Offer accepted', offer_declined: 'Offer declined',
  rework_rejected: 'Customer said the work is not fixed', evidence: 'Evidence added', decided: 'Decision made', completed: 'Case closed', pro_silent: 'No response from the professional',
  appeal: 'Appeal sent', appeal_upheld: 'Appeal: decision stands', appeal_overturned: 'Appeal: decision changed',
};
const ROLE_LABEL: Record<string, string> = { customer: 'Customer', professional: 'Professional', staff: 'FundiLink', system: 'FundiLink' };

export const StageBadge = ({ stage }: { stage: string }) => <Badge tone={STAGE_TONE[stage] ?? 'neutral'}>{STAGE_LABEL[stage] ?? stage.replace(/_/g, ' ')}</Badge>;
export const kesInput = (v: string) => Math.round(Number(v) * 100);

/** "1 day 3 h left", or "overdue". */
export function countdown(to?: string | null, now = Date.now()): { text: string; late: boolean } | null {
  if (!to) return null;
  const ms = new Date(to).getTime() - now;
  if (ms <= 0) return { text: 'overdue', late: true };
  const h = Math.floor(ms / 3_600_000);
  const d = Math.floor(h / 24);
  return { text: d >= 1 ? `${d} day${d > 1 ? 's' : ''} ${h % 24} h left` : h >= 1 ? `${h} h ${Math.floor((ms % 3_600_000) / 60_000)} min left` : `${Math.max(1, Math.floor(ms / 60_000))} min left`, late: false };
}
/** Re-renders every minute so countdowns stay honest. */
export function useNow(ms = 60_000) {
  const [n, setN] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setN(Date.now()), ms); return () => clearInterval(id); }, [ms]);
  return n;
}
export function Countdown({ to, label }: { to?: string | null; label: string }) {
  const now = useNow();
  const c = countdown(to, now);
  if (!c) return null;
  return <span className={`small ${c.late ? '' : 'muted'}`} style={c.late ? { color: 'var(--bad-fg)', fontWeight: 700 } : undefined}>{label}: {c.text}</span>;
}

function eventText(e: DisputeEvent): string {
  const d = e.data ?? {};
  if (e.kind === 'decided' && d.fault) return `${FAULT_LABEL[d.fault as Fault] ?? d.fault}. Refund ${kes(d.refund ?? 0)}${d.goodwill ? `, goodwill credit ${kes(d.goodwill)}` : ''}.`;
  if (e.kind === 'offer' && d.kind) return `${d.kind === 'refund' ? `Offered a refund of ${kes(d.amount ?? 0)}` : 'Offered to redo the work'}${e.note ? `: ${e.note}` : ''}`;
  return e.note ?? '';
}
export function Timeline({ events }: { events: DisputeEvent[] }) {
  return (
    <ol className="timeline">{events.map((e) => (
      <li key={e.id}>
        <strong className="small">{EVENT_LABEL[e.kind] ?? e.kind.replace(/_/g, ' ')}</strong> <span className="muted small">{ROLE_LABEL[e.actor_role] ?? e.actor_role} · {timeAgo(e.created_at)}</span>
        {eventText(e) ? <div className="small" style={{ whiteSpace: 'pre-wrap' }}>{eventText(e)}</div> : null}
      </li>
    ))}</ol>
  );
}

export function EvidenceList({ items }: { items: DisputeView['evidence'] }) {
  if (!items.length) return <p className="small muted">No photos or documents yet.</p>;
  return (
    <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
      {items.map((x, i) => <li key={x.id}>Photo {i + 1}{x.mine ? ' (yours)' : ''}{x.note ? `: ${x.note}` : ''} <span className="muted">· {timeAgo(x.created_at)}</span></li>)}
    </ul>
  );
}

/** Photo picker that uploads each chosen file straight away and hands back the storage keys. */
export function EvidencePicker({ keys, onChange, max = 8 }: { keys: string[]; onChange: (k: string[]) => void; max?: number }) {
  const t = useToast();
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!files.length) return;
    setBusy(true);
    const added: string[] = [];
    for (const f of files.slice(0, Math.max(0, max - keys.length))) {
      try { added.push(await api.uploadFile('evidence', f, f.type || 'image/jpeg')); } catch (x) { t.err(`${f.name}: ${errMsg(x)}`); }
    }
    if (added.length) onChange([...keys, ...added]);
    setBusy(false);
  };
  return (
    <div className="field">
      <label>Photos or documents (optional)</label>
      <div className="row wrap-r">
        <Button small tone="secondary" loading={busy} disabled={keys.length >= max} onClick={() => input.current?.click()}>Add photos</Button>
        <span className="small muted">{keys.length ? `${keys.length} added` : 'Clear photos settle problems fastest.'}</span>
        {keys.length ? <Button small tone="ghost" onClick={() => onChange([])}>Clear</Button> : null}
      </div>
      <input ref={input} type="file" multiple accept="image/*,application/pdf" onChange={pick} style={{ display: 'none' }} aria-label="Choose evidence files" />
    </div>
  );
}

/** What was claimed, shown the same way to everyone. */
export function ClaimCard({ d }: { d: DisputeView }) {
  return (
    <Card>
      <div className="row between wrap-r"><h3 style={{ margin: 0 }}>{CATEGORY_LABEL[d.category] ?? d.category}</h3><StageBadge stage={d.stage} /></div>
      <p className="small muted" style={{ margin: '4px 0 10px' }}>Booking {d.reference} · {d.role === 'customer' ? d.proName : `${d.customerName} (customer)`} · reported {timeAgo(d.createdAt)}</p>
      <p style={{ whiteSpace: 'pre-wrap' }}>{d.description}</p>
      <p className="small" style={{ margin: 0 }}><b>Wanted:</b> {OUTCOME_LABEL[d.desiredOutcome] ?? d.desiredOutcome}{d.requestedAmount ? ` (${kes(d.requestedAmount)})` : ''} · <b>Paid for the job:</b> {kes(d.paid)}</p>
    </Card>
  );
}
export function ResponseCard({ d }: { d: DisputeView }) {
  if (!d.proStatement && !d.proOffer) return null;
  const o = d.proOffer;
  return (
    <Card>
      <h3>{d.role === 'professional' ? 'Your response' : `${d.proName}'s response`}</h3>
      {d.proStatement ? <p style={{ whiteSpace: 'pre-wrap' }}>{d.proStatement}</p> : null}
      {o ? <p className="banner" style={{ margin: 0 }}>{o.kind === 'refund' ? `Offer: a refund of ${kes(o.amount ?? 0)}` : 'Offer: to redo the work'}{o.note ? ` · ${o.note}` : ''}</p> : null}
    </Card>
  );
}
export function DecisionCard({ d }: { d: DisputeView }) {
  if (!d.fault || !['resolved', 'appealed', 'awaiting_refund'].includes(d.stage)) return null;
  return (
    <Card style={{ borderColor: 'var(--good)' }}>
      <h3>Decision</h3>
      <p style={{ marginTop: 0 }}><b>{FAULT_LABEL[d.fault]}</b></p>
      <div className="row wrap-r" style={{ gap: 16 }}>
        <span>Refund to customer: <b>{kes(d.customerRefund ?? 0)}</b></span>
        {d.role !== 'professional' && d.goodwillCredit ? <span>FundiLink credit: <b>{kes(d.goodwillCredit)}</b></span> : null}
      </div>
      {d.resolution ? <p className="small" style={{ whiteSpace: 'pre-wrap', marginBottom: 0 }}>{d.resolution}</p> : null}
      {d.appealStatus ? <p className="small muted" style={{ marginBottom: 0 }}>Appeal: {d.appealStatus === 'requested' ? 'waiting for a different reviewer' : d.appealStatus === 'upheld' ? 'reviewed, the decision stands' : 'reviewed, the decision was changed'}.</p> : null}
    </Card>
  );
}
