import { kes, type Booking } from '@fundilink/sdk';
import type { IconName } from '@/components/Icon';
import { fmtDateTime, parseRange } from './time';

export interface Insight { id: string; icon: IconName; tone: 'info' | 'warn' | 'danger' | 'brand'; title: string; body: string; cta: string; route: string }
const DONE = ['completed', 'settlement_pending', 'settled'];
const isToday = (d: Date) => d.toDateString() === new Date().toDateString();

/** "For you" cards for a customer: what needs a decision first, then what is coming up. A pure function of data the page already loaded. */
export function customerInsights(bookings: Booking[], reviewed: Set<string>): Insight[] {
  const out: Insight[] = [];
  for (const b of bookings) {
    const go = `/app/bookings/${b.id}`;
    if (b.status === 'pending_payment' && b.payment_mode !== 'direct') out.push({ id: `pay-${b.id}`, icon: 'wallet', tone: 'warn', title: `Finish paying for ${b.reference}`, body: `${kes(b.total)} secures your booking. It is held safely until you confirm the work.`, cta: 'Pay now', route: go });
    else if (b.status === 'awaiting_completion') out.push({ id: `confirm-${b.id}`, icon: 'check', tone: 'warn', title: `Is ${b.reference} finished?`, body: 'Your professional says the work is done. Confirm to release payment, or raise an issue.', cta: 'Review work', route: go });
    else if (b.status === 'awaiting_acceptance') out.push({ id: `wait-${b.id}`, icon: 'clock', tone: 'info', title: `Waiting on ${b.reference}`, body: b.request_expires_at ? `The professional has until ${fmtDateTime(new Date(b.request_expires_at))} to reply. We will notify you.` : 'We will notify you as soon as they reply.', cta: 'View', route: go });
    else if (['confirmed', 'scheduled'].includes(b.status)) {
      const r = parseRange(b.scheduled_during);
      if (r && r.end > new Date() && (isToday(r.start) || r.start.getTime() - Date.now() < 36 * 3600e3)) out.push({ id: `soon-${b.id}`, icon: 'calendar', tone: 'brand', title: isToday(r.start) ? `Today at ${r.start.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })}` : `Coming up: ${fmtDateTime(r.start)}`, body: `${b.reference}. Keep your phone nearby: you get a start PIN when they arrive.`, cta: 'Details', route: go });
    } else if (DONE.includes(b.status) && !reviewed.has(b.id) && (Date.now() - new Date(b.created_at).getTime()) / 864e5 < 14) out.push({ id: `rate-${b.id}`, icon: 'star', tone: 'info', title: 'How did it go?', body: `Rate ${b.reference} to help others choose well. It takes ten seconds.`, cta: 'Rate', route: go });
  }
  const rank: Record<string, number> = { warn: 0, danger: 0, brand: 1, info: 2 };
  return out.sort((a, z) => rank[a.tone] - rank[z.tone]).slice(0, 4);
}

export interface ProSignals { pending: Booking[]; today: Booking[]; walletLow: boolean; walletEmpty: boolean; inReview: boolean; quoteRequests: number }
export function proInsights(s: ProSignals): Insight[] {
  const out: Insight[] = [];
  if (s.pending.length) { const soon = s.pending.map((b) => b.request_expires_at).filter(Boolean).sort()[0]; out.push({ id: 'pending', icon: 'zap', tone: 'warn', title: `${s.pending.length} request${s.pending.length > 1 ? 's' : ''} waiting`, body: soon ? `Reply before ${fmtDateTime(new Date(soon as string))}. Fast replies lift your visibility.` : 'Fast replies lift your visibility.', cta: 'Reply now', route: '/professional/requests' }); }
  if (s.quoteRequests) out.push({ id: 'quotes', icon: 'fileCheck', tone: 'info', title: `${s.quoteRequests} quotation request${s.quoteRequests > 1 ? 's' : ''}`, body: 'Customers nearby asked for quotes. Be among the first to respond.', cta: 'View', route: '/professional/quotations' });
  if (s.today.length) out.push({ id: 'today', icon: 'calendar', tone: 'brand', title: `${s.today.length} job${s.today.length > 1 ? 's' : ''} today`, body: 'Tap Start journey when you leave so the customer can follow you live.', cta: 'Open', route: `/professional/bookings/${s.today[0].id}` });
  if (s.walletEmpty) out.push({ id: 'wallet0', icon: 'wallet', tone: 'danger', title: 'Wallet empty', body: 'Customers cannot choose pay-on-site with you until you top up.', cta: 'Top up', route: '/professional/wallet' });
  else if (s.walletLow) out.push({ id: 'walletlow', icon: 'wallet', tone: 'warn', title: 'Wallet running low', body: 'Top up to keep receiving pay-on-site jobs.', cta: 'Top up', route: '/professional/wallet' });
  if (s.inReview) out.push({ id: 'review', icon: 'badgeCheck', tone: 'info', title: 'Verification in progress', body: 'Finish your services, prices and availability while we check your documents.', cta: 'Complete profile', route: '/professional/verification' });
  return out.slice(0, 4);
}
