'use client';
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { errMsg, usePoll } from '@/lib/hooks';
import { useToast } from '@/lib/toast';
import { Button } from './ui';

/** The room connection. livekit-client is loaded only when a call actually starts, so it never weighs on normal pages. */
export async function joinRoom(url: string, token: string, onEnd: () => void): Promise<{ setMuted: (m: boolean) => Promise<void>; leave: () => Promise<void> }> {
  const lk: any = await import('livekit-client');
  const room = new lk.Room({ adaptiveStream: false });
  const audio = document.createElement('div'); audio.style.display = 'none'; document.body.appendChild(audio);
  room.on(lk.RoomEvent.TrackSubscribed, (track: any) => { if (track.kind === 'audio') audio.appendChild(track.attach()); });
  room.on(lk.RoomEvent.TrackUnsubscribed, (track: any) => { track.detach().forEach((el: HTMLElement) => el.remove()); });
  room.on(lk.RoomEvent.Disconnected, () => { audio.remove(); onEnd(); });
  room.on(lk.RoomEvent.ParticipantDisconnected, () => { room.disconnect(); });
  await room.connect(url, token);
  await room.localParticipant.setMicrophoneEnabled(true);
  return { setMuted: async (m: boolean) => { await room.localParticipant.setMicrophoneEnabled(!m); }, leave: async () => { await room.disconnect(); audio.remove(); } };
}

type Conn = { setMuted: (m: boolean) => Promise<void>; leave: () => Promise<void> };

export function InCallOverlay({ name, callId, conn, onClose }: { name?: string; callId: string; conn: Conn | null; onClose: () => void }) {
  const [muted, setMuted] = useState(false);
  const [secs, setSecs] = useState(0);
  useEffect(() => { const i = setInterval(() => setSecs((s) => s + 1), 1000); return () => clearInterval(i); }, []);
  const end = async () => { try { await conn?.leave(); } catch { /* already left */ } api.endCall(callId).catch(() => {}); onClose(); };
  const mm = String(Math.floor(secs / 60)).padStart(2, '0'), ss = String(secs % 60).padStart(2, '0');
  return (
    <div role="dialog" aria-modal="true" aria-label="Call in progress" style={{ position: 'fixed', inset: 0, zIndex: 90, background: 'rgba(20,42,59,.92)', color: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
      <div style={{ fontSize: '1.4rem', fontWeight: 700 }}>{name ?? 'On a call'}</div>
      <div aria-live="polite">{mm}:{ss}</div>
      <div className="row">
        <Button tone="secondary" onClick={async () => { const n = !muted; try { await conn?.setMuted(n); setMuted(n); } catch { /* ignore */ } }}>{muted ? 'Unmute' : 'Mute'}</Button>
        <Button tone="danger" onClick={end}>End call</Button>
      </div>
      <p className="small" style={{ opacity: 0.8 }}>Your number stays private.</p>
    </div>
  );
}

/** Call the other person on this booking. Hidden when calls are impossible for the whole product; disabled with the reason otherwise. */
export function CallButton({ bookingId }: { bookingId: string }) {
  const t = useToast();
  const [el, setEl] = useState<{ allowed: boolean; reason?: string | null; transports: string[]; peerName?: string; otherName?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'ringing' | 'bridge' | 'live' | 'failed'>('idle');
  const [callId, setCallId] = useState('');
  const [conn, setConn] = useState<Conn | null>(null);
  const [err, setErr] = useState('');
  const connRef = useRef<Conn | null>(null);
  useEffect(() => { api.callEligibility(bookingId).then((e: any) => setEl(e)).catch(() => setEl(null)); }, [bookingId]);

  // while ringing, watch for the other side answering / declining
  usePoll(async () => {
    try {
      const s: any = await api.callStatus(callId);
      if (s.status === 'active' && phase === 'ringing') setPhase('live');
      if (['declined', 'missed', 'ended', 'failed'].includes(s.status)) {
        if (phase === 'ringing' || phase === 'bridge') { setErr(s.status === 'declined' ? 'They could not take the call right now.' : s.status === 'missed' ? 'No answer.' : ''); setPhase(s.status === 'ended' ? 'idle' : 'failed'); }
        if (phase === 'live') { await connRef.current?.leave().catch(() => {}); setPhase('idle'); }
      }
    } catch { /* keep polling */ }
  }, 3000, !!callId && (phase === 'ringing' || phase === 'bridge' || phase === 'live'));

  if (!el) return null;
  const name = el.peerName ?? el.otherName;
  if (!el.allowed && !el.reason) return null;
  if (!el.allowed) return <div><Button small tone="secondary" disabled title={el.reason ?? undefined}>Call {name ?? ''}</Button><span className="small muted" style={{ marginLeft: 8 }}>{el.reason}</span></div>;

  const begin = async () => {
    setBusy(true); setErr('');
    try {
      const s: any = await api.startCall(bookingId);
      setCallId(s.callId ?? s.id);
      if (s.transport === 'phone_bridge') { setPhase('bridge'); return; }
      if (s.transport === 'livekit' && s.url && s.token) {
        setPhase('ringing');
        try {
          const c = await joinRoom(s.url, s.token, () => setPhase('idle'));
          connRef.current = c; setConn(c);
        } catch (e) {
          api.endCall(s.callId ?? s.id, 'client_connect_failed').catch(() => {});
          setPhase('failed'); setErr('We could not start the call on this device.');
        }
        return;
      }
      setPhase('failed'); setErr('We could not connect the call.');
    } catch (e) { setPhase('failed'); setErr(errMsg(e)); }
    finally { setBusy(false); }
  };
  const cancel = async () => { await connRef.current?.leave().catch(() => {}); if (callId) api.endCall(callId).catch(() => {}); connRef.current = null; setConn(null); setPhase('idle'); setCallId(''); };

  return (
    <div className="stack" style={{ gap: 8 }}>
      {phase === 'idle' || phase === 'failed' ? <div><Button small tone="secondary" loading={busy} onClick={begin}>Call {name ?? ''}</Button></div> : null}
      {phase === 'ringing' ? <div className="banner" role="status">Calling {name ?? 'them'}… <Button small tone="ghost" onClick={cancel}>Cancel</Button></div> : null}
      {phase === 'bridge' ? <div className="banner" role="status">We are calling your phone and connecting you. Your number stays private. <Button small tone="ghost" onClick={cancel}>Cancel</Button></div> : null}
      {phase === 'failed' ? <p className="banner warn" role="alert">{err || 'The call did not connect.'} <Link href="#chat" onClick={(e) => { e.preventDefault(); document.getElementById('chat')?.scrollIntoView({ behavior: 'smooth' }); }}>Send a message instead</Link></p> : null}
      {phase === 'live' ? <InCallOverlay name={name} callId={callId} conn={conn} onClose={() => { connRef.current = null; setConn(null); setPhase('idle'); setCallId(''); }} /> : null}
    </div>
  );
}
