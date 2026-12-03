'use client';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useBadges } from '@/lib/badges';
import { Icon } from './Icon';

export const PILL_KEY = 'fl.livedot';
export const PILL_EVENT = 'fl:livedot';
export const pillHidden = () => { try { return localStorage.getItem(PILL_KEY) === 'off'; } catch { return false; } };
export const setPillHidden = (off: boolean) => { try { off ? localStorage.setItem(PILL_KEY, 'off') : localStorage.removeItem(PILL_KEY); window.dispatchEvent(new Event(PILL_EVENT)); } catch { /* storage blocked */ } };

/**
 * A live journey needs a shortcut, not a banner: a small pulsing dot in the corner. Hover or focus it to see what it says; the X hides it for this
 * journey, and "Journey dot" in the account menu switches it off for good.
 */
export function LivePill() {
  const { live, side } = useBadges();
  const path = usePathname();
  const [off, setOff] = useState(false); const [hid, setHid] = useState<string | null>(null);
  useEffect(() => { const f = () => setOff(pillHidden()); f(); window.addEventListener(PILL_EVENT, f); window.addEventListener('storage', f); return () => { window.removeEventListener(PILL_EVENT, f); window.removeEventListener('storage', f); }; }, []);
  useEffect(() => { try { setHid(sessionStorage.getItem('fl.livedot.hid')); } catch { /* ignore */ } }, [live?.id]);
  if (!live || !side || off || hid === live.id || /\/track\//.test(path) || path === '/login' || path === '/register') return null;
  const mine = side === 'professional'; const arrived = live.status === 'arrived';
  const label = mine ? (arrived ? 'You have arrived. Enter the PIN' : 'Journey live. Open navigation') : arrived ? 'Your professional has arrived' : 'Your professional is on the way';
  return (
    <div className={`live-dot${arrived ? ' arrived' : ''}`}>
      <Link href={mine ? `/professional/track/${live.id}` : `/app/track/${live.id}`} className="ld-main" aria-label={`${label}. Open live tracking`}>
        <span className="ld-pulse" aria-hidden><i /><b /></span>
        <span className="ld-label">{label}<Icon name="navigation" size={14} /></span>
      </Link>
      <button type="button" className="ld-x" aria-label="Hide for this journey" title="Hide for this journey" onClick={() => { try { sessionStorage.setItem('fl.livedot.hid', live.id); } catch { /* ignore */ } setHid(live.id); }}><Icon name="x" size={12} /></button>
    </div>
  );
}
