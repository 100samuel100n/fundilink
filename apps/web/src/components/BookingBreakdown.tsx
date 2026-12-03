'use client';
import React from 'react';
import { kes } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import { Skeleton } from './ui';

type Line = { key: string; label: string; amount: number; kind?: string; tone?: string; counted: boolean; note?: string };
type Bd = { side: 'customer' | 'professional'; lines: Line[]; total: number; totalLabel: string; headline?: string; notes?: string[]; promo?: { message: string } | null };

/** Role-aware price breakdown. The API decides which view (customer or professional) the caller gets. */
export function BookingBreakdown({ bookingId, side, reloadKey }: { bookingId: string; side?: 'customer' | 'professional'; reloadKey?: string | number }) {
  const st = useAsync<any>(() => api.bookingBreakdown(bookingId), [bookingId, reloadKey]);
  if (st.loading && !st.data) return <Skeleton h={120} />;
  if (st.error && !st.data) return <p className="small muted">Price breakdown is unavailable right now. <button className="btn sm ghost" onClick={st.reload}>Retry</button></p>;
  const r = st.data;
  const bd: Bd | undefined = r?.lines ? r : (side === 'professional' ? r?.professional ?? r?.customer : r?.customer ?? r?.professional);
  if (!bd) return null;
  return (
    <div className="breakdown">
      {bd.headline ? <div className="small muted" style={{ marginBottom: 6 }}>{bd.headline}</div> : null}
      {bd.lines.map((l, i) => {
        const discount = l.amount < 0 && l.counted && (l.kind === 'discount' || l.tone === 'discount');
        const info = !l.counted || l.kind === 'info' || l.tone === 'info';
        return (
          <div key={`${l.key}-${i}`} className={`line${info ? ' muted' : ''}`} style={info ? { fontStyle: 'italic', opacity: 0.85 } : undefined}>
            <span>{l.label}{l.note ? <span className="muted small" style={{ display: 'block' }}>{l.note}</span> : null}{info ? <span className="badge" style={{ marginLeft: 6 }}>info only</span> : null}</span>
            <span style={discount ? { color: 'var(--good-fg)', fontWeight: 600 } : info ? { textDecoration: 'line-through', textDecorationThickness: 1 } : undefined}>{l.amount < 0 ? `− ${kes(Math.abs(l.amount))}` : kes(l.amount)}</span>
          </div>
        );
      })}
      <div className="line total"><span>{bd.totalLabel}</span><span>{kes(bd.total)}</span></div>
      {bd.promo?.message && bd.side === 'professional' ? <p className="small banner good" style={{ marginTop: 8 }}>{bd.promo.message}</p> : null}
      {(bd.notes ?? []).map((n) => <p key={n} className="small muted" style={{ margin: '8px 0 0' }}>{n}</p>)}
    </div>
  );
}
