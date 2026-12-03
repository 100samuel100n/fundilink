'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { DEFAULT_PLAN_META, kes, type PlanRequiredPayload } from '@fundilink/sdk';
import { PLAN_EVENT } from '@/lib/api';
import { Dialog } from './ui2';
import { Button } from './ui';
import { Icon } from './Icon';

/** The one upgrade prompt: opens whenever the server refuses something because of the person's plan, wherever they are on the site. */
export function PlanPrompt() {
  const [p, setP] = useState<PlanRequiredPayload | null>(null); const path = usePathname();
  useEffect(() => { const f = (e: Event) => setP((e as CustomEvent<PlanRequiredPayload>).detail); window.addEventListener(PLAN_EVENT, f); return () => window.removeEventListener(PLAN_EVENT, f); }, []);
  const plan = p?.minPlan ? DEFAULT_PLAN_META[p.minPlan] : null;
  const href = path.startsWith('/professional') ? '/professional/plan' : path.startsWith('/enterprise') ? '/enterprise/plan' : '/app/plan';
  return (
    <Dialog open={!!p} onClose={() => setP(null)} title="" footer={<><Button tone="ghost" onClick={() => setP(null)}>Not now</Button><Link className="btn" href={href} onClick={() => setP(null)}>Compare plans</Link></>}>
      <div className="upsell"><span className="upsell-ic"><Icon name="shield" size={28} /></span><h3>{p?.label ?? 'Upgrade to unlock'}</h3><p>{p?.message}</p>
        {plan ? <div className="upsell-plan"><small>Included from</small><b>{plan.name}{plan.monthlyMinor ? ` · ${kes(plan.monthlyMinor)}/month` : ''}</b></div> : null}
        <p className="small muted">Everything you have today stays exactly as it is. Plans never affect your ranking or the jobs you receive.</p></div>
    </Dialog>
  );
}
