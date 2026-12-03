'use client';
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { errMsg, usePoll } from '@/lib/hooks';
import { useToast } from '@/lib/toast';
import { Button, Card } from './ui';

type Act = { label: string; action?: string; href?: string; kind?: string; bookingId?: string };
type Msg = { id: number; role: 'user' | 'assistant' | 'agent' | 'staff' | 'system'; body: string; actions?: Act[]; at?: string; createdAt?: string };
type Queue = { position: number; ahead: number; agentsOnline: number; estimatedWaitMinutes: number | null; callRequested: boolean; message: string };
type Status = 'ai' | 'waiting_human' | 'human' | 'closed' | string;

const hrefFor = (a: Act, side: 'customer' | 'professional'): string | null => {
  if (a.href) return a.href;
  const home = side === 'professional' ? '/professional' : '/app';
  switch (a.action) {
    case 'open_booking': return a.bookingId ? `${home}/bookings/${a.bookingId}` : `${home}/bookings`;
    case 'open_payments': return side === 'professional' ? '/professional/earnings' : '/app/payments';
    case 'open_payout': return '/professional/earnings#payout-account';
    case 'open_referrals': return side === 'professional' ? '/professional/marketing' : '/app/referrals';
    case 'open_promotions': return '/app/promotions';
    case 'open_settings': return side === 'professional' ? '/professional/settings' : '/app/settings';
    default: return null;
  }
};
const isStaff = (r: string) => r === 'agent' || r === 'staff';

export function AssistantChat({ side = 'customer', bookingId }: { side?: 'customer' | 'professional'; bookingId?: string }) {
  const t = useToast();
  const [convId, setConvId] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>('ai');
  const [agent, setAgent] = useState<string | null>(null);
  const [queue, setQueue] = useState<Queue | null>(null);
  const [callOpen, setCallOpen] = useState(false);
  const [callWin, setCallWin] = useState('');
  const [callAsked, setCallAsked] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [rating, setRating] = useState(0);
  const [rated, setRated] = useState(false);
  const last = useRef(0);
  const end = useRef<HTMLDivElement>(null);

  const merge = (incoming: Msg[]) => {
    if (!incoming.length) return;
    setMsgs((cur) => { const seen = new Set(cur.map((m) => m.id)); const add = incoming.filter((m) => !seen.has(m.id)); return add.length ? [...cur, ...add] : cur; });
    last.current = Math.max(last.current, ...incoming.map((m) => m.id));
    setTimeout(() => end.current?.scrollIntoView({ block: 'end' }), 50);
  };

  // resume the most recent open conversation
  useEffect(() => {
    api.assistantConversations().then(async (l: any[]) => {
      const open = l.find((c) => c.status !== 'closed');
      if (!open) return;
      const c: any = await api.assistantConversation(open.id, 0);
      setConvId(c.conversationId ?? open.id); setStatus(c.status); setAgent(c.agentName ?? null); setQueue(c.queue ?? null); merge(c.messages ?? []);
    }).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // while a person may answer (or is joining), keep the thread fresh
  usePoll(async () => {
    if (!convId) return;
    try { const c: any = await api.assistantConversation(convId, last.current); setStatus(c.status); setAgent(c.agentName ?? null); setQueue(c.queue ?? null); merge(c.messages ?? []); } catch { /* retry next tick */ }
  }, 3000, !!convId && (status === 'waiting_human' || status === 'human'));

  const send = async (e?: React.FormEvent, override?: string): Promise<string | null> => {
    e?.preventDefault(); const m = (override ?? text).trim(); if (!m || busy || status === 'closed') return null;
    setText(''); setBusy(true);
    const optimistic: Msg = { id: -Date.now(), role: 'user', body: m };
    setMsgs((l) => [...l, optimistic]);
    try {
      const r: any = await api.assistantSend(m, { conversationId: convId ?? undefined, bookingId });
      setConvId(r.conversationId); setStatus(r.status); setQueue(r.queue ?? null);
      setMsgs((l) => l.filter((x) => x.id !== optimistic.id));
      // the server returns the saved user message and the reply
      setMsgs((l) => { const seen = new Set(l.map((x) => x.id)); return [...l, ...(r.messages ?? []).filter((x: Msg) => !seen.has(x.id))]; });
      last.current = Math.max(last.current, ...(r.messages ?? []).map((x: Msg) => x.id), 0);
      setTimeout(() => end.current?.scrollIntoView({ block: 'end' }), 50);
      setBusy(false); return r.conversationId as string;
    } catch (x) { setMsgs((l) => l.filter((y) => y.id !== optimistic.id)); setText(m); t.err(errMsg(x)); }
    setBusy(false); return null;
  };
  const human = async () => {
    let id = convId;
    if (!id) { id = await send(undefined, 'I would like to talk to a person.'); if (!id) return; }
    setBusy(true);
    try { const r: any = await api.assistantHuman(id); setStatus(r.status); setQueue(r.queue ?? null); merge(r.messages ?? []); } catch (x) { t.err(errMsg(x)); }
    setBusy(false);
  };
  const requestCall = async () => {
    let id = convId;
    if (!id) { id = await send(undefined, 'I would like a call from a person.'); if (!id) return; }
    setBusy(true);
    try { const r: any = await api.assistantRequestCall(id, callWin.trim() || undefined); setStatus(r.status ?? status); setQueue(r.queue ?? null); merge(r.messages ?? []); setCallAsked(true); setCallOpen(false); t.ok('We will ring you in the app'); } catch (x) { t.err(errMsg(x)); }
    setBusy(false);
  };
  const close = async () => { if (!convId) return; try { await api.assistantClose(convId); setStatus('closed'); } catch (x) { t.err(errMsg(x)); } };
  const rate = async (n: number) => { setRating(n); if (!convId) return; try { await api.assistantRate(convId, n); setRated(true); t.ok('Thanks for your feedback'); } catch (x) { t.err(errMsg(x)); } };

  const closed = status === 'closed';
  const intro: Msg = { id: 0, role: 'assistant', body: side === 'professional' ? 'Hi! I can help with jobs, payouts, your account and promotions. For anything sensitive I will hand you to a person.' : 'Hi! I can help with bookings, payments, refunds, promotions and tracking. For payment problems or safety issues I will hand you to a person.' };
  const all = msgs.length ? msgs : [intro];

  return (
    <Card>
      {status === 'waiting_human' ? <p className="banner" role="status">You are in the queue for a person from our team. Stay on this page: they will reply here as soon as they are free. {agent ? '' : 'You can keep typing details meanwhile.'}</p> : null}
      {status === 'waiting_human' && queue ? (
        <div className="card flat" role="status" style={{ padding: 12, margin: '8px 0' }}>
          <div><b>Your place in line: {queue.position}</b>{queue.estimatedWaitMinutes != null ? <span className="muted"> · about {queue.estimatedWaitMinutes} min</span> : null}</div>
          <div className="small muted">{queue.message}{queue.agentsOnline > 0 ? ` ${queue.agentsOnline} team member${queue.agentsOnline === 1 ? ' is' : 's are'} online.` : ''}</div>
          {queue.callRequested || callAsked ? <div className="small" style={{ marginTop: 4 }}><b>We will ring you in the app.</b> Keep FundiLink open so you do not miss the call.</div> : null}
        </div>
      ) : null}
      {status === 'human' ? <p className="banner good" role="status">{agent ? `${agent} from FundiLink support is with you.` : 'A person from our team is with you.'}</p> : null}
      <div className="chat" role="log" aria-live="polite" style={{ maxHeight: '52vh', overflowY: 'auto' }}>
        {all.map((m) => {
          const staff = isStaff(m.role);
          if (m.role === 'system') return <div key={m.id} className="small muted center" style={{ padding: '4px 0' }}>{m.body}</div>;
          return (
            <div key={m.id} style={{ display: 'flex', flexDirection: 'column', alignItems: m.role === 'user' ? 'flex-end' : 'flex-start' }}>
              {staff ? <span className="small" style={{ fontWeight: 700, color: 'var(--good-fg)' }}>{agent ?? 'Support team'} · FundiLink team</span> : null}
              <div className={`bubble${m.role === 'user' ? ' me' : ''}`} style={staff ? { borderLeft: '4px solid var(--good)', background: 'var(--good-bg, var(--surface-2))' } : undefined}>{m.body}</div>
              {m.actions?.length ? (
                <div className="row wrap-r" style={{ marginTop: 4 }}>{m.actions.map((a, i) => {
                  if (a.action === 'call_support') return <Button key={i} small tone="secondary" disabled={status === 'human' || status === 'waiting_human' || closed} onClick={human}>{a.label || 'Talk to a person'}</Button>;
                  const h = hrefFor(a, side);
                  return h ? <Link key={i} className="btn sm secondary" href={h}>{a.label}</Link> : null;
                })}</div>
              ) : null}
            </div>
          );
        })}
        {busy ? <div className="muted small">Thinking…</div> : null}
        <div ref={end} />
      </div>

      {closed ? (
        <div style={{ marginTop: 12 }}>
          <p><b>This conversation is closed.</b> {rated ? 'Thanks for rating it.' : 'How was it?'}</p>
          {!rated ? <div className="row" role="radiogroup" aria-label="Rate this conversation">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" className={`chip ${rating >= n ? 'on' : ''}`} role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={() => rate(n)}>{'★'}</button>)}</div> : null}
          <div style={{ marginTop: 8 }}><Button onClick={() => { setConvId(null); setMsgs([]); setStatus('ai'); setAgent(null); setQueue(null); setCallAsked(false); setCallOpen(false); setRated(false); setRating(0); last.current = 0; }}>Start a new chat</Button></div>
        </div>
      ) : (
        <>
          <form className="row" onSubmit={send} style={{ marginTop: 12 }}>
            <input aria-label="Your message" placeholder="Ask a question…" value={text} maxLength={1500} onChange={(e) => setText(e.target.value)} />
            <Button type="submit" loading={busy} disabled={!text.trim()}>Send</Button>
          </form>
          <div className="row wrap-r" style={{ marginTop: 8 }}>
            {status === 'ai' ? <Button small tone="secondary" disabled={busy} onClick={human}>Talk to a person</Button> : null}
            {(status === 'ai' || status === 'waiting_human') && !(queue?.callRequested || callAsked) ? <Button small tone="secondary" disabled={busy} onClick={() => setCallOpen(!callOpen)}>Call me instead</Button> : null}
            {convId ? <Button small tone="ghost" onClick={close}>End chat</Button> : null}
          </div>
          {callOpen ? (
            <div className="card flat" style={{ padding: 12, marginTop: 8 }}>
              <p className="small muted" style={{ marginTop: 0 }}>A team member will ring you inside the app. Your number stays private.</p>
              <input aria-label="When suits you (optional)" placeholder="When suits you? (optional, e.g. after 5pm)" value={callWin} maxLength={120} onChange={(e) => setCallWin(e.target.value)} />
              <div className="row" style={{ marginTop: 8 }}><Button small loading={busy} onClick={requestCall}>Request a call</Button><Button small tone="ghost" onClick={() => setCallOpen(false)}>Cancel</Button></div>
            </div>
          ) : null}
        </>
      )}
    </Card>
  );
}
