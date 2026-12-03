'use client';
import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { timeAgo } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import { useBadges } from '@/lib/badges';
import { dayLabel } from '@/lib/time';
import { Async, Button, Empty, PageTitle, Skeleton } from './ui';
import { Icon, type IconName } from './Icon';
import { Segmented } from './ui2';

const parse = (d: unknown): Record<string, any> => { if (typeof d === 'string') { try { return JSON.parse(d); } catch { return {}; } } return (d as Record<string, any>) ?? {}; };
const iconFor = (t: string): IconName => /pay|refund|wallet|settle/.test(t) ? 'wallet' : /message|chat/.test(t) ? 'message' : /quote|project|milestone/.test(t) ? 'fileCheck' : /warrant/.test(t) ? 'shield' : /review/.test(t) ? 'star' : /verif|document/.test(t) ? 'badgeCheck' : /pin|arriv|journey|route/.test(t) ? 'navigation' : /book|request|job/.test(t) ? 'calendar' : 'bell';

/** Grouped by day, filterable, with mark-all-read and a deep link on every row. Shared by the customer and professional portals. */
export function NotificationsView({ side }: { side: 'customer' | 'professional' }) {
  const router = useRouter(); const badges = useBadges();
  const [tab, setTab] = useState<'all' | 'unread'>('all');
  const q = useAsync(() => api.notifications(), [], { cache: 'notifications' });
  const list = q.data ?? [];
  const unread = list.filter((n) => !n.read_at).length;
  const groups = useMemo(() => { const m = new Map<string, typeof list>(); for (const n of list.filter((x) => tab === 'all' || !x.read_at)) { const k = dayLabel(n.created_at); m.set(k, [...(m.get(k) ?? []), n]); } return [...m.entries()]; }, [list, tab]);
  const href = (data: Record<string, any>): string | null => {
    const base = side === 'professional' ? '/professional' : '/app';
    if (data.conversationId) return `${base}/messages?c=${data.conversationId}`;
    if (data.bookingId) return `${base}/bookings/${data.bookingId}`;
    if (data.warrantyId || data.claimId) return `${base}/warranty`;
    if (data.ticketId) return '/app/tickets';
    if (data.quotationId) return side === 'professional' ? `/professional/quotations/${data.quotationId}` : `/app/quotations/${data.quotationId}`;
    if (data.projectId) return `/app/quotations/${data.projectId}`;
    return null;
  };
  const open = (n: (typeof list)[number]) => { if (!n.read_at) api.markRead(n.id).then(() => { q.refresh(); badges.refresh(); }).catch(() => {}); const h = href(parse(n.data)); if (h) router.push(h); };
  const readAll = async () => { await Promise.all(list.filter((n) => !n.read_at).map((n) => api.markRead(n.id).catch(() => {}))); q.refresh(); badges.refresh(); };
  return (
    <>
      <PageTitle title="Notifications" action={<Button tone="secondary" disabled={!unread} onClick={readAll}>Mark all read</Button>} />
      <div style={{ marginBottom: 12 }}><Segmented label="Filter" value={tab} onChange={setTab} options={[{ value: 'all', label: 'All' }, { value: 'unread', label: 'Unread', count: unread }]} /></div>
      <Async state={q} skeleton={<Skeleton h={70} n={4} />}>{() => !groups.length ? <Empty title={tab === 'unread' ? 'Nothing unread' : 'You are all caught up'} body="Booking updates, payments and messages show up here." /> : (
        <>{groups.map(([day, items]) => (
          <section key={day}><div className="day">{day}</div>
            <div className="stack">{items.map((n) => (
              <button key={n.id} type="button" className={`notif${n.read_at ? '' : ' new'}`} onClick={() => open(n)}>
                <span className="bk-ico" aria-hidden><Icon name={iconFor(String(n.template))} size={18} /></span>
                <span className="bk-body"><span className="row between"><strong>{n.title}</strong><span className="muted small">{timeAgo(n.created_at)}</span></span><span className="muted small">{n.body}</span></span>
                {!n.read_at ? <span className="unread-dot" aria-label="Unread" /> : null}
              </button>
            ))}</div>
          </section>
        ))}</>
      )}</Async>
    </>
  );
}
