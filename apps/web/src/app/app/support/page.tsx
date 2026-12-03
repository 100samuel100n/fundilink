'use client';
import Link from 'next/link';
import { AssistantChat } from '@/components/AssistantChat';
import { PageTitle } from '@/components/ui';

export default function Support() {
  return (
    <><PageTitle title="Help assistant" sub="Instant answers first. A person from our team can join any time you ask." />
      <AssistantChat side="customer" />
      <p className="small muted" style={{ marginTop: 12 }}>Prefer a ticket? <Link href="/app/tickets">My support tickets</Link> · <Link href="/help">Help centre</Link></p></>
  );
}
