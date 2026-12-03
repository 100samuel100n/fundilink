'use client';
import React, { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { errMsg, usePoll } from '@/lib/hooks';
import { useToast } from '@/lib/toast';
import { Button } from './ui';
import { InCallOverlay, joinRoom } from './CallButton';

type Incoming = { callId: string; callerName?: string; reference?: string | null; bookingId?: string | null; kind?: 'booking' | 'support' };

/** Mounted once in each signed-in layout: shows a ringing banner while somebody is calling about a booking. */
export function IncomingCall() {
  const { session } = useAuth();
  const t = useToast();
  const [ring, setRing] = useState<Incoming | null>(null);
  const [live, setLive] = useState<{ id: string; name?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const conn = useRef<{ setMuted: (m: boolean) => Promise<void>; leave: () => Promise<void> } | null>(null);
  const handled = useRef<Set<string>>(new Set());

  const check = async () => {
    if (live || busy) return;
    try {
      const r: any = await api.incomingCall();
      const list: any[] = Array.isArray(r) ? r : r ? [r] : [];
      const first = list.map((x) => ({ callId: x.callId ?? x.id, callerName: x.callerName ?? x.peerName, reference: x.reference ?? null, bookingId: x.bookingId ?? x.booking_id ?? null, kind: x.kind === 'support' || (!x.bookingId && !x.booking_id && x.conversationId) ? 'support' : 'booking' })).find((x) => x.callId && !handled.current.has(x.callId));
      setRing(first ?? null);
    } catch { /* offline: try again at the next tick */ }
  };
  usePoll(check, 4000, !!session);

  if (!session) return null;
  const answer = async () => {
    if (!ring) return;
    setBusy(true); handled.current.add(ring.callId);
    try {
      const s: any = await api.answerCall(ring.callId);
      conn.current = await joinRoom(s.url, s.token, () => { setLive(null); conn.current = null; });
      setLive({ id: ring.callId, name: ring.kind === 'support' ? 'FundiLink Support' : s.peerName ?? ring.callerName }); setRing(null);
    } catch (e) { t.err(`Could not answer: ${errMsg(e)}`); api.endCall(ring.callId, 'client_connect_failed').catch(() => {}); setRing(null); }
    setBusy(false);
  };
  const decline = async () => { if (!ring) return; handled.current.add(ring.callId); const id = ring.callId; setRing(null); api.declineCall(id).catch(() => {}); };

  return (
    <>
      {ring ? (
        <div role="alertdialog" aria-label="Incoming call" className="pop" style={{ position: 'fixed', left: 12, right: 12, bottom: 16, zIndex: 95, maxWidth: 420, margin: '0 auto', background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 16, boxShadow: '0 12px 32px rgba(0,0,0,.25)', padding: 16 }}>
          <div style={{ fontWeight: 700 }}>{ring.kind === 'support' ? 'FundiLink Support is calling' : `${ring.callerName ?? 'Someone'} is calling`}</div>
          {ring.kind === 'support' ? <div className="small muted">About your help request. Your number stays private.</div> : null}
          {ring.kind !== 'support' && ring.reference ? <div className="small muted">About booking {ring.reference}</div> : null}
          <div className="row" style={{ marginTop: 10 }}><Button loading={busy} onClick={answer}>Answer</Button><Button tone="danger" onClick={decline}>Decline</Button></div>
        </div>
      ) : null}
      {live ? <InCallOverlay name={live.name} callId={live.id} conn={conn.current} onClose={() => { conn.current = null; setLive(null); }} /> : null}
    </>
  );
}
