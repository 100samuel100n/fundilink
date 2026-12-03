'use client';
import React, { useEffect, useState } from 'react';
import { kes, type Booking } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { errMsg } from '@/lib/hooks';
import { useToast } from '@/lib/toast';
import { Button } from './ui';
import { Banner, Dialog } from './ui2';

/** Statuses where a customer can ask for money back (in-app payments only: pay-on-site money never passed through us). */
export const refundable = (b: Pick<Booking, 'status' | 'payment_mode'>) => ['completed', 'settlement_pending', 'settled', 'cancelled', 'declined'].includes(b.status) && b.payment_mode !== 'direct';

export function RefundDialog({ booking, open, onClose, onDone }: { booking: Pick<Booking, 'id' | 'reference' | 'total'>; open: boolean; onClose: () => void; onDone?: () => void }) {
  const t = useToast();
  const max = Number(booking.total) / 100;
  const [amount, setAmount] = useState(String(max)); const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setAmount(String(max)); setReason(''); } }, [open, max]);
  const n = Number(amount); const bad = !n || n <= 0 || n > max;
  const submit = async () => {
    setBusy(true);
    try { await api.requestRefund({ bookingId: booking.id, amount: Math.round(n * 100), reason: reason.trim() }); t.ok('Refund requested. We will review it.'); onDone?.(); onClose(); } catch (e) { t.err(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} title="Request a refund" footer={<><Button tone="ghost" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={bad || reason.trim().length < 5} onClick={submit}>Submit request</Button></>}>
      <Banner tone="info">Booking {booking.reference}. You paid {kes(booking.total)}. Refunds go back to the method you paid with once approved.</Banner>
      <div className="field" style={{ marginTop: 14 }}><label htmlFor="rf-amt">Amount (KSh)</label><input id="rf-amt" data-autofocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} aria-invalid={n > max} />{n > max ? <span className="error">Cannot exceed KSh {max.toLocaleString('en-KE')}</span> : null}</div>
      <div className="row" style={{ marginBottom: 12 }}><Button tone="secondary" small onClick={() => setAmount(String(max))}>Full amount</Button><Button tone="secondary" small onClick={() => setAmount(String(Math.round(max / 2)))}>Half</Button></div>
      <div className="field"><label htmlFor="rf-why">What went wrong?</label><textarea id="rf-why" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="At least a few words, so our team can review it quickly." /></div>
      <p className="small muted">If you and the professional disagree about the work itself, raising a dispute on the booking is usually faster.</p>
    </Dialog>
  );
}
