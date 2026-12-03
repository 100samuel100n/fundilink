'use client';
import React, { useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { errMsg, useAsync } from '@/lib/hooks';
import { Button } from './ui';

/** Shown when the Terms or Privacy Policy changed since the person last accepted. They can read both first. */
export function LegalGate() {
  const { session } = useAuth();
  const st = useAsync(() => (session ? api.legalStatus() : Promise.resolve(null)), [session?.accessToken]);
  const [ok, setOk] = useState(false);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!session || ok || !st.data?.needsAcceptance) return null;
  const accept = async () => { setBusy(true); setErr(''); try { await api.acceptLegal(); setOk(true); } catch (e) { setErr(errMsg(e)); } setBusy(false); };
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="legal-h" style={{ position: 'fixed', inset: 0, zIndex: 100, background: 'rgba(20,42,59,.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div className="card pop" style={{ maxWidth: 480, width: '100%' }}>
        <h2 id="legal-h" style={{ marginTop: 0 }}>We have updated our terms</h2>
        <p className="muted">Please review and accept the updated <Link href="/terms" target="_blank">Terms of Service</Link> (version {st.data.current.terms}) and <Link href="/privacy" target="_blank">Privacy Policy</Link> (version {st.data.current.privacy}) to keep using FundiLink.</p>
        <label className="check"><input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />I have read and accept the Terms of Service and the Privacy Policy.</label>
        {err ? <p role="alert" style={{ color: 'var(--bad-fg)' }}>{err}</p> : null}
        <Button block loading={busy} disabled={!checked} onClick={accept}>Accept and continue</Button>
      </div>
    </div>
  );
}
