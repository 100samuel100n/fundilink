'use client';
import React from 'react';
import Link from 'next/link';
import type { Booking } from '@fundilink/sdk';
import { Button, Card, Money, StatusBadge } from './ui';
import { Icon, type IconName } from './Icon';
import { useBookAgain } from './useBookAgain';
import { parseRange } from '@/lib/time';

export const ACTIVE = ['awaiting_acceptance', 'confirmed', 'scheduled', 'en_route', 'arrived', 'in_progress', 'awaiting_completion', 'pending_payment'];
export const DONE = ['completed', 'settlement_pending', 'settled'];
const ICON: Record<string, IconName> = { pending_payment: 'wallet', awaiting_acceptance: 'clock', confirmed: 'check', scheduled: 'calendar', en_route: 'navigation', arrived: 'pin', in_progress: 'wrench', awaiting_completion: 'check', completed: 'badgeCheck', settled: 'badgeCheck', settlement_pending: 'badgeCheck', cancelled: 'x', declined: 'x', disputed: 'alert', refunded: 'repeat' };

export function BookingRow({ b, base, canRebook }: { b: Booking; base: string; canRebook?: boolean }) {
  const r = parseRange(b.scheduled_during);
  const { bookAgain, busy } = useBookAgain();
  const finished = [...DONE, 'cancelled', 'declined'].includes(b.status);
  return (
    <div className="card booking-row">
      <Link href={`${base}/${b.id}`} className="bk-main">
        <span className="bk-ico" aria-hidden><Icon name={ICON[b.status] ?? 'list'} size={20} /></span>
        <span className="bk-body">
          <span className="row between wrap-r"><strong>{b.reference}</strong><StatusBadge status={b.status} /></span>
          <span className="bk-desc">{b.description?.slice(0, 120)}</span>
          <span className="row between small muted"><span>{b.kind === 'emergency' ? 'Urgent request' : r ? r.start.toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' }) : ''}</span><Money minor={b.total} bold /></span>
        </span>
      </Link>
      {canRebook && finished ? <div className="row bk-act"><Button small tone="secondary" loading={busy === b.id} onClick={() => bookAgain(b.id)}><Icon name="repeat" size={16} /> Book again</Button>{DONE.includes(b.status) ? <Link className="btn sm ghost" href="/app/invoices"><Icon name="receipt" size={16} /> Receipt</Link> : null}</div> : null}
    </div>
  );
}
export const BookingGrid = ({ list, base, empty, canRebook }: { list: Booking[]; base: string; empty: React.ReactNode; canRebook?: boolean }) => list.length ? <div className="stack">{list.map((b) => <BookingRow key={b.id} b={b} base={base} canRebook={canRebook} />)}</div> : <>{empty}</>;
export { Card };
