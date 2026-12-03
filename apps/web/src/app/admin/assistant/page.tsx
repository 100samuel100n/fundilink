'use client';
import React, { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { errMsg, useAsync, usePoll } from '@/lib/hooks';
import { useToast } from '@/lib/toast';
import { Async, Badge, Button, Card, PageTitle } from '@/components/ui';
import { timeAgo } from '@fundilink/sdk';
import { SupportCallButton } from '@/components/SupportCallButton';

type Q = { callRequested?: boolean; callWindow?: string | null; id: string; customer: string; topic: string; urgency: string; summary?: string | null; ticket?: string | null; since?: string };
type Msg = { id: number; role: string; body: string; at?: string };
const URG: Record<string, 'danger' | 'warning' | 'neutral'> = { urgent: 'danger', high: 'warning', normal: 'neutral', low: 'neutral' };

function Thread({ id, onChanged, call }: { id: string; onChanged: () => void; call?: { requested?: boolean; window?: string | null } }) {
  const t = useToast();
  const [conv, setConv] = useState<any>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const last = useRef(0);
  const end = useRef<HTMLDivElement>(null);
  const load = async (reset = false) => {
    try {
      const c: any = await api.staffAssistantConversation(id, reset ? 0 : last.current);
      setConv(c);
      const add: Msg[] = c.messages ?? [];
      if (reset) setMsgs(add); else if (add.length) setMsgs((cur) => { const seen = new Set(cur.map((m) => m.id)); return [...cur, ...add.filter((m) => !seen.has(m.id))]; });
      if (add.length) { last.current = Math.max(last.current, ...add.map((m) => m.id)); setTimeout(() => end.current?.scrollIntoView({ block: 'end' }), 50); }
    } catch (e) { if (reset) t.err(errMsg(e)); }
  };
  useEffect(() => { last.current = 0; setMsgs([]); setConv(null); load(true); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  usePoll(() => load(), 3000, true);
  const act = async (fn: () => Promise<unknown>, ok: string) => { setBusy(true); try { await fn(); t.ok(ok); await load(true); onChanged(); } catch (e) { t.err(errMsg(e)); } setBusy(false); };
  const send = async (e: React.FormEvent) => { e.preventDefault(); const b = text.trim(); if (!b) return; setBusy(true); try { await api.staffAssistantReply(id, b); setText(''); await load(); } catch (x) { t.err(errMsg(x)); } setBusy(false); };
  if (!conv) return <Card><p className="muted">Loading conversation…</p></Card>;
  const mine = !!conv.mine && conv.status === 'human';
  return (
    <Card>
      <div className="row between wrap-r"><h3 style={{ margin: 0 }}>{conv.customer} · {conv.topic}</h3><span className="row" style={{ gap: 6 }}><Badge tone={URG[conv.urgency] ?? 'neutral'}>{conv.urgency}</Badge><Badge>{conv.status.replace(/_/g, ' ')}</Badge>{call?.requested ? <Badge tone="warning">Call requested</Badge> : null}</span></div>
      {call?.requested ? <p className="small" style={{ margin: '8px 0' }}>The customer asked for a call{call.window ? `: ${call.window}` : ''}.</p> : null}
      {conv.summary ? <p className="small muted" style={{ margin: '8px 0' }}><b>Summary:</b> {conv.summary}</p> : null}
      <div className="chat" role="log" aria-live="polite" style={{ maxHeight: '45vh', overflowY: 'auto' }}>
        {msgs.map((m) => (
          <div key={m.id} style={{ display: 'flex', flexDirection: 'column', alignItems: m.role === 'agent' || m.role === 'staff' ? 'flex-end' : 'flex-start' }}>
            <span className="small muted">{m.role === 'user' ? conv.customer : m.role === 'assistant' ? 'Assistant' : m.role === 'system' ? 'System' : 'Staff'}</span>
            <div className={`bubble${m.role === 'agent' || m.role === 'staff' ? ' me' : ''}`}>{m.body}</div>
          </div>
        ))}<div ref={end} />
      </div>
      {conv.status === 'waiting_human' ? <Button loading={busy} onClick={() => act(() => api.staffAssistantClaim(id), 'You took this conversation')}>Claim this conversation</Button> : null}
      {mine ? (
        <>
          <form className="row" onSubmit={send} style={{ marginTop: 10 }}><input aria-label="Reply" placeholder="Write a reply…" value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} /><Button type="submit" loading={busy} disabled={!text.trim()}>Send</Button></form>
          <div className="row wrap-r" style={{ marginTop: 8 }}><SupportCallButton conversationId={id} customer={conv.customer} /><Button small tone="ghost" onClick={() => act(() => api.staffAssistantClose(id), 'Conversation closed')}>Resolve and close</Button></div>
        </>
      ) : null}
      {conv.status === 'human' && !conv.mine ? <p className="small muted">Another team member has this conversation.</p> : null}
      {conv.status === 'closed' ? <p className="small muted">Closed.</p> : null}
    </Card>
  );
}

export default function Assistant() {
  const t = useToast();
  const st = useAsync<any>(() => api.staffAssistantQueue());
  usePoll(() => st.refresh(), 5000, true);
  const [sel, setSel] = useState<string | null>(null);
  const setPresence = async (status: 'online' | 'away' | 'offline') => { try { await api.staffAssistantPresence({ status }); st.refresh(); t.ok(status === 'online' ? 'You are online: new conversations can be assigned to you' : `You are ${status}`); } catch (e) { t.err(errMsg(e)); } };
  const row = (q: Q, claimable: boolean) => (
    <button key={q.id} type="button" className="card queue" style={{ textAlign: 'left', width: '100%', borderColor: sel === q.id ? 'var(--brand)' : undefined }} onClick={() => setSel(q.id)}>
      <span className="bk-body"><strong>{q.customer} · {q.topic}</strong><span className="small muted">{q.summary ?? 'No summary'}</span><span className="small muted">{q.since ? `Waiting ${timeAgo(q.since)}` : ''}{q.ticket ? ` · ticket ${q.ticket}` : ''}</span></span>
      <span className="row" style={{ gap: 6 }}>{q.callRequested ? <Badge tone="warning">Call requested</Badge> : null}<Badge tone={URG[q.urgency] ?? 'neutral'}>{claimable ? q.urgency : 'mine'}</Badge></span>
    </button>
  );
  return (
    <><PageTitle title="Assistant queue" sub="People who asked for a team member. Go online to be assigned conversations, or claim one from the queue." />
      <Async state={st}>{(d) => (
        <div className="stack" style={{ gap: 16 }}>
          <Card className="row between wrap-r"><span><b>Your status:</b> <Badge tone={d.presence.status === 'online' ? 'success' : 'neutral'}>{d.presence.status}</Badge> <span className="small muted">Keeping this page open also keeps you marked as active.</span></span>
            <span className="row" style={{ gap: 6 }}>{(['online', 'away', 'offline'] as const).map((s) => <Button key={s} small tone={d.presence.status === s ? undefined : 'secondary'} onClick={() => setPresence(s)}>{s}</Button>)}</span></Card>
          <div className="split ps">
            <div className="stack" style={{ gap: 10 }}>
              <h3 style={{ margin: 0 }}>Mine ({d.mine.length})</h3>
              {d.mine.length ? d.mine.map((q: Q) => row(q, false)) : <p className="small muted">Nothing assigned to you.</p>}
              <h3 style={{ margin: '12px 0 0' }}>Waiting ({d.waiting.length})</h3>
              {d.waiting.length ? d.waiting.map((q: Q) => row(q, true)) : <p className="small muted">Nobody is waiting.</p>}
            </div>
            <div>{sel ? <Thread id={sel} onChanged={st.refresh} call={(() => { const r: Q | undefined = [...d.mine, ...d.waiting].find((x: Q) => x.id === sel); return { requested: r?.callRequested, window: r?.callWindow }; })()} /> : <Card><p className="muted">Select a conversation to read it.</p></Card>}</div>
          </div>
        </div>
      )}</Async></>
  );
}
