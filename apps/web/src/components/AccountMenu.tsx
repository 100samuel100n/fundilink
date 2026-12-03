'use client';
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { homeFor } from '@/lib/routes';
import { Icon, type IconName } from './Icon';
import { ThemeToggle } from './ui2';
import { ViewSwitcher } from './ViewSwitcher';
import { PILL_EVENT, pillHidden, setPillHidden } from './LivePill';
import { Avatar } from './ui';
import { useMyPhoto } from './PhotoUploader';
import { soundsEnabled, setSoundsEnabled, playSound } from '@/lib/sounds';

/** Avatar menu: switch between the parts of FundiLink your account can use (one login, up to four modes), theme, sign out. */
export function AccountMenu() {
  const { roles, isCustomer, isPro, isAdmin, isOrg, signOut } = useAuth();
  const { session } = useAuth();
  const me = useMyPhoto(!!session);
  const [open, setOpen] = useState(false);
  const path = usePathname(); const router = useRouter(); const box = useRef<HTMLDivElement>(null);
  useEffect(() => setOpen(false), [path]);
  const [dotOff, setDotOff] = useState(false); const [snd, setSnd] = useState(true);
  useEffect(() => { const f = () => { setDotOff(pillHidden()); setSnd(soundsEnabled()); }; f(); window.addEventListener(PILL_EVENT, f); return () => window.removeEventListener(PILL_EVENT, f); }, [open]);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', esc); };
  }, [open]);
  const modes: { href: string; label: string; icon: IconName; on: boolean }[] = [];
  if (isCustomer) modes.push({ href: '/app', label: 'Customer', icon: 'user', on: path.startsWith('/app') });
  if (isPro) modes.push({ href: '/professional', label: 'Professional', icon: 'wrench', on: path.startsWith('/professional') });
  if (isOrg) modes.push({ href: '/enterprise', label: 'Business', icon: 'building', on: path.startsWith('/enterprise') });
  if (isAdmin) modes.push({ href: '/admin', label: 'Staff console', icon: 'shield', on: path.startsWith('/admin') });
  return (
    <div className="menu" ref={box}>
      <button type="button" className="btn sm secondary" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>{me ? <Avatar name={me.name} src={me.url} size={22} /> : null}My account <Icon name="chevronDown" size={16} /></button>
      {open ? (
        <div className="menu-pop" role="menu">
          <div className="cap">Switch mode</div>
          {modes.map((m) => <Link key={m.href} href={m.href} role="menuitem" className={m.on ? 'on' : undefined}><Icon name={m.icon} size={18} />{m.label}{m.on ? <Icon name="check" size={16} /> : null}</Link>)}
          <div style={{ padding: '4px 10px' }}><ViewSwitcher /></div>
          <div className="sep" />
          <div className="cap">Appearance</div>
          <div style={{ padding: '4px 6px 8px' }}><ThemeToggle /></div>
          <div className="sep" />
          <div className="cap">Journeys & sounds</div>
          <button type="button" role="menuitemcheckbox" aria-checked={!dotOff} className="mi" onClick={() => { setPillHidden(!dotOff); setDotOff(!dotOff); }}><Icon name="navigation" size={18} />Journey dot<span className="mi-state">{dotOff ? 'Off' : 'On'}</span></button>
          <button type="button" role="menuitemcheckbox" aria-checked={snd} className="mi" onClick={() => { setSoundsEnabled(!snd); setSnd(!snd); if (!snd) playSound('notification'); }}><Icon name="bell" size={18} />Soft sounds<span className="mi-state">{snd ? 'On' : 'Off'}</span></button>
          <div className="sep" />
          {isCustomer ? <Link href="/app/settings" role="menuitem"><Icon name="sliders" size={18} />Settings & photo</Link> : isPro ? <Link href="/professional/settings" role="menuitem"><Icon name="sliders" size={18} />Settings & photo</Link> : <Link href={homeFor(roles)} role="menuitem"><Icon name="home" size={18} />Dashboard</Link>}
          <button type="button" role="menuitem" className="mi" onClick={() => signOut().then(() => router.push('/'))}><Icon name="logOut" size={18} />Sign out</button>
        </div>
      ) : null}
    </div>
  );
}
