'use client';
import React, { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { errMsg, usePoll } from '@/lib/hooks';
import { useToast } from '@/lib/toast';
import { Button } from './ui';
import { InCallOverlay, joinRoom } from './CallButton';

type Conn = { setMuted: (m: boolean) => Promise<void>; leave: () => Promise<void> };

/** Staff rings the customer from an assistant chat they own. Same room connection and in-call overlay as booking calls. */
export function SupportCallButton({ conversationId, customer }: { conversationId: string; customer?: string }) {
  const t = useToast();
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'ringing' | 'bridge' | 'live'>('idle');
  const [callId, setCallId] = useState('');
  const [conn, setConn] = useState<Conn | null>(null);
  const [msg, setMsg] = useState('');
  const ref = useRef<Conn | null>(null);
  const reset = () => { ref.current = null; setConn(null); setPhase('idle'); setCallId(''); };

  usePoll(async () => {
    try {
      const s: any = await api.callStatus(callId);
      if (s.status === 'active' && phase === 'ringing') setPhase('live');
      if (['declined', 'missed', 'ended', 'failed'].includes(s.status)) {
        if (phase === 'ringing' || phase === 'bridge') { setMsg(s.status === 'declined' ? 'The customer declined the call.' : s.status === 'missed' ? 'No answer.' : s.status === 'failed' ? 'The call could not connect.' : ''); }
        await ref.current?.leave().catch(() => {}); reset();
      }
    } catch { /* keep polling */ }
  }, 3000, !!callId && phase !== 'idle');

  const begin = async () => {
    setBusy(true); setMsg('');
    try {
      const s: any = await api.staffCallUser(conversationId);
      const id = s.callId ?? s.id; setCallId(id);
      if (s.transport === 'phone_bridge') { setPhase('bridge'); setMsg(s.message ?? 'Calling the customer now. Their number stays private.'); return; }
      if (s.transport === 'livekit' && s.url && s.token) {
        setPhase('ringing');
        try { const c = await joinRoom(s.url, s.token, reset); ref.current = c; setConn(c); }
        catch { api.endCall(id, 'client_connect_failed').catch(() => {}); reset(); setMsg('Could not start the call on this device. Keep helping in chat.'); }
        return;
      }
      setMsg('Could not connect the call. Keep helping in chat.');
    } catch (e) { t.err(errMsg(e)); }
    finally { setBusy(false); }
  };
  const cancel = async () => { await ref.current?.leave().catch(() => {}); if (callId) api.endCall(callId).catch(() => {}); reset(); };

  return (
    <div className="stack" style={{ gap: 6 }}>
      {phase === 'idle' ? <div><Button small tone="secondary" loading={busy} onClick={begin}>Call customer</Button></div> : null}
      {phase === 'ringing' ? <div className="banner" role="status">Ringing {customer ?? 'the customer'} in the app… <Button small tone="ghost" onClick={cancel}>Cancel</Button></div> : null}
      {phase === 'bridge' ? <div className="banner" role="status">{msg} <Button small tone="ghost" onClick={cancel}>Cancel</Button></div> : null}
      {phase === 'idle' && msg ? <p className="small muted" role="status" style={{ margin: 0 }}>{msg}</p> : null}
      {phase === 'live' ? <InCallOverlay name={customer ?? 'Customer'} callId={callId} conn={conn} onClose={reset} /> : null}
    </div>
  );
}
