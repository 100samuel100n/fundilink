'use client';
import React from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import { cache } from '@/lib/cache';
import { useToast } from '@/lib/toast';
import { Button, Card, PageTitle } from '@/components/ui';
import { ThemeToggle } from '@/components/ui2';
import { PhotoUploader } from '@/components/PhotoUploader';

export default function Settings() {
  const { roles, isPro, signOut } = useAuth();
  const t = useToast();
  return (
    <>
      <PageTitle title="Settings" sub="Appearance, this device, and your account." />
      <div className="stack">
        <Card><h3>Profile photo</h3><p className="muted small">Professionals see this on your booking once it is confirmed.</p><PhotoUploader /></Card>
        <Card><h3>Appearance</h3><p className="muted small">Dark mode is easier on the eyes at night. “Match device” follows your computer or phone setting.</p><ThemeToggle /></Card>
        <Card><h3>Shortcuts</h3><p className="muted small" style={{ margin: 0 }}>Press <kbd>Ctrl</kbd> + <kbd>K</kbd> (or <kbd>⌘</kbd> + <kbd>K</kbd>) anywhere to jump to a page, search professionals, or open a booking.</p></Card>
        <Card><h3>On this device</h3><p className="muted small">Lists are saved here so pages open instantly, even on a slow connection. Clearing them is safe; they refill as you browse.</p><Button tone="secondary" onClick={() => { cache.clear(); t.ok('Saved data cleared'); }}>Clear saved data</Button></Card>
        <Card><h3>Account</h3><p className="muted small">Roles: {roles.join(', ')}</p>{isPro ? <Link className="btn secondary" href="/professional">Switch to professional dashboard</Link> : <Link className="btn secondary" href="/professional/onboarding">Become a professional</Link>}
          <p className="small muted" style={{ marginTop: 16 }}>Notification preferences, two-factor authentication and session management will appear here once the API exposes them. Essential alerts (bookings, payments, safety) are always sent.</p>
          <Button tone="danger" onClick={() => signOut()}>Sign out</Button></Card>
      </div>
    </>
  );
}
