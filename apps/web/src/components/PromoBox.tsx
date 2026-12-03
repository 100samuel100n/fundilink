'use client';
import React, { useEffect, useState } from 'react';
import { kes } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { coupons } from '@/lib/coupons';
import { errMsg } from '@/lib/hooks';
import { useToast } from '@/lib/toast';
import { Badge, Button, Chip } from './ui';
import { Icon } from './Icon';

export interface AppliedPromo { code: string; discount: number }

/**
 * Promo / reward code entry. Validates on the server so the discount shown is the discount applied (coupons are funded from platform margin
 * and can never reduce a professional's payout). Public offers and your redeemed rewards appear as one-click chips.
 */
export function PromoBox({ subtotal, value, onChange }: { subtotal: number; value: AppliedPromo | null; onChange: (p: AppliedPromo | null) => void }) {
  const t = useToast();
  const [code, setCode] = useState(''); const [busy, setBusy] = useState(false);
  const [offers, setOffers] = useState<{ code: string; label: string }[]>([]);
  useEffect(() => {
    let live = true;
    const mine = coupons.list().map((x) => ({ code: x.code, label: `${x.code} · ${kes(x.value)} off` }));
    api.publicPromos().then((l) => l.map((p) => ({ code: p.code, label: p.kind === 'percent' ? `${p.code} · ${Number(p.value) / 100}% off` : `${p.code} · ${kes(p.value)} off` }))).catch(() => []).then((pub) => { if (live) setOffers([...mine, ...pub]); });
    return () => { live = false; };
  }, []);
  const apply = async (raw: string) => {
    const k = raw.trim().toUpperCase(); if (k.length < 3) return;
    setBusy(true);
    try { const r = await api.validatePromo(k, Math.max(1, Math.round(subtotal))); onChange({ code: r.code ?? k, discount: Number(r.discount) }); setCode(''); t.ok(`Code applied: ${kes(r.discount)} off`); }
    catch (e) { t.err(errMsg(e)); } finally { setBusy(false); }
  };
  if (value) return (
    <div className="row between" style={{ margin: '14px 0' }}>
      <div><Badge tone="good"><Icon name="tag" size={12} /> {value.code} applied</Badge><div className="small muted" style={{ marginTop: 4 }}>You save {kes(value.discount)}. The final total is confirmed before you pay.</div></div>
      <Button tone="ghost" small onClick={() => onChange(null)}>Remove</Button>
    </div>
  );
  return (
    <div style={{ margin: '14px 0' }}>
      <label className="lbl" htmlFor="promo-code">Promo or reward code</label>
      <div className="row" style={{ marginTop: 6 }}>
        <input id="promo-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="e.g. LOY-AB12CD" autoCapitalize="characters" autoComplete="off" onKeyDown={(e) => { if (e.key === 'Enter') apply(code); }} />
        <Button tone="secondary" loading={busy} disabled={code.trim().length < 3} onClick={() => apply(code)}>Apply</Button>
      </div>
      {offers.length ? <div className="chips" style={{ marginTop: 8 }}>{offers.slice(0, 5).map((o) => <Chip key={o.code} label={o.label} onClick={() => apply(o.code)} />)}</div> : null}
    </div>
  );
}
