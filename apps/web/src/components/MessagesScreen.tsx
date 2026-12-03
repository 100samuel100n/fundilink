'use client';
import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { timeAgo, type Booking, type Message } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAsync } from '@/lib/hooks';
import { Async, Avatar, Empty, PageTitle, Skeleton } from './ui';
import { ChatBox } from './ChatBox';
import { SearchInput } from './ui2';

type Preview = { convId: string; last?: Message };
const HIDE = ['draft', 'pending_payment'];

/**
 * One inbox for customers and professionals. Conversations are tied to bookings and the API has no list endpoint, so previews load lazily for the
 * 12 most recent threads, three at a time, while the list is already usable. Split view: threads on the left, the open chat on the right.
 */
function Inbox() {
  const path = usePathname(); const side: 'customer' | 'professional' = path.startsWith('/professional') ? 'professional' : 'customer';
  const pre = useSearchParams().get('c');
  const { userId } = useAuth();
  const q = useAsync(() => api.bookings(side), [side], { cache: `bookings-${side}` });
  const [find, setFind] = useState(''); const [prev, setPrev] = useState<Record<string, Preview>>({}); const [open, setOpen] = useState<string | null>(null);
  const rows = useMemo(() => (q.data ?? []).filter((b) => !HIDE.includes(b.status)).filter((b) => !find.trim() || `${b.reference} ${b.description}`.toLowerCase().includes(find.trim().toLowerCase())), [q.data, find]);
  const loaded = useRef<Set<string>>(new Set()); const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);
  useEffect(() => {
    const todo = rows.slice(0, 12).filter((b) => !loaded.current.has(b.id));
    (async () => {
      for (let i = 0; i < todo.length; i += 3) {
        await Promise.all(todo.slice(i, i + 3).map(async (b) => {
          loaded.current.add(b.id);
          try { const conv = await api.openConversation(b.id); const m = await api.messages(conv.id); if (mounted.current) setPrev((p) => ({ ...p, [b.id]: { convId: conv.id, last: m[m.length - 1] } })); } catch { /* row still opens on click */ }
        }));
      }
    })();
  }, [rows]);
  const sel = rows.find((b) => b.id === open);
  return (
    <>
      <PageTitle title="Messages" sub="Conversations are tied to your bookings." />
      {pre && !open ? <div className="card" style={{ marginBottom: 16 }}><ChatBox conversationId={pre} /></div> : null}
      <Async state={q} skeleton={<Skeleton h={72} n={4} />}>{() => !q.data?.length ? <Empty title="No conversations yet" body={side === 'customer' ? 'You can message a professional once you have sent a booking request.' : 'Customers can message you once they book.'} /> : (
        <div className="inbox">
          <div className={open ? 'pane-hide' : undefined}>
            <SearchInput value={find} onChange={setFind} placeholder="Search conversations" />
            <div className="inbox-list" style={{ marginTop: 10 }}>
              {rows.map((b: Booking) => {
                const p = prev[b.id]?.last; const theirs = !!p && p.sender_id !== userId;
                return (
                  <button key={b.id} type="button" className={`thread${open === b.id ? ' on' : ''}`} onClick={() => setOpen(b.id)}>
                    <Avatar name={b.reference} size={44} />
                    <span className="t"><div className="row between"><strong>{b.reference}</strong><span className="muted small" style={{ flex: 'none' }}>{p ? timeAgo(p.created_at) : ''}</span></div><div className="small muted" style={theirs ? { color: 'var(--ink)', fontWeight: 700 } : undefined}>{p ? `${p.sender_id === userId ? 'You: ' : ''}${p.body}` : b.description}</div></span>
                    {theirs ? <span className="unread" aria-label="New message" /> : null}
                  </button>
                );
              })}
            </div>
          </div>
          <div className={!open ? 'pane-hide card' : 'card'}>
            {sel ? (<><div className="row between" style={{ marginBottom: 10 }}><strong>{sel.reference}</strong><button type="button" className="btn sm ghost" onClick={() => setOpen(null)}>Back</button></div><ChatBox key={sel.id} bookingId={sel.id} /></>) : <div className="muted center" style={{ padding: 60 }}>Select a conversation to read and reply.</div>}
          </div>
        </div>
      )}</Async>
    </>
  );
}
export default function MessagesScreen() { return <Suspense><Inbox /></Suspense>; }
