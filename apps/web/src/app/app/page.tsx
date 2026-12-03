'use client';
import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { kes } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import { reviewedIds } from '@/lib/coupons';
import { customerInsights } from '@/lib/insights';
import { ACTIVE, BookingGrid } from '@/components/BookingList';
import { CatIcon, Icon } from '@/components/Icon';
import { InsightCard, StatTile } from '@/components/ui2';
import { Async, Avatar, Card, Chip, Empty, PageTitle, Skeleton } from '@/components/ui';
import { timeAgo } from '@fundilink/sdk';

const PROBLEMS: [string, string][] = [['Leaking pipe?', 'I have a leaking pipe and need a plumber today'], ['Deep clean?', 'I need a deep clean for my home'], ['Moving house?', 'I need movers for moving house'], ['Power problem?', 'I need an electrician for a power fault'], ['Repainting?', 'I need a painter for a three-bedroom apartment']];
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

export default function Dashboard() {
  const router = useRouter();
  const [text, setText] = useState('');
  const b = useAsync(() => api.bookings('customer'), [], { cache: 'bookings-customer' });
  const n = useAsync(() => api.notifications(), [], { cache: 'notifications' });
  const cats = useAsync(() => api.categories(), [], { cache: 'categories' });
  const saved = useAsync(() => api.savedPros(), [], { cache: 'saved-pros' });
  const promos = useAsync(() => api.publicPromos().catch(() => []), [], { cache: 'promos' });
  const loy = useAsync(() => api.loyalty().catch(() => null), [], { cache: 'loyalty' });
  const [done, setDone] = useState<Set<string>>(new Set());
  useEffect(() => { setDone(reviewedIds.all()); }, [b.data]);
  const list = b.data ?? [];
  const insights = useMemo(() => customerInsights(list, done), [list, done]);
  const live = list.find((x) => ['en_route', 'arrived'].includes(x.status));
  const active = list.filter((x) => ACTIVE.includes(x.status));
  const action = list.filter((x) => ['pending_payment', 'awaiting_completion'].includes(x.status)).length;
  const ask = (nl: string) => router.push(`/explore?nl=${encodeURIComponent(nl)}`);
  return (
    <>
      <PageTitle title={greeting()} sub="Here is what needs your attention." action={<Link className="btn" href="/explore">Find a professional</Link>} />

      <Card className="ask-card">
        <label htmlFor="ask" className="lbl">What needs fixing?</label>
        <div className="row ask-row">
          <input id="ask" value={text} onChange={(e) => setText(e.target.value)} placeholder="Describe it, e.g. leak under my kitchen sink in Kilimani tomorrow morning" onKeyDown={(e) => { if (e.key === 'Enter' && text.trim().length > 2) ask(text.trim()); }} />
          <button type="button" className="btn" disabled={text.trim().length < 3} onClick={() => ask(text.trim())}><Icon name="sparkles" size={18} /> Find help</button>
        </div>
        <div className="chips" style={{ marginTop: 12 }}>{PROBLEMS.map(([t, nl]) => <Chip key={t} label={t} onClick={() => ask(nl)} />)}</div>
      </Card>

      {live ? <div style={{ marginTop: 16 }}><Link href={`/app/track/${live.id}`} className="banner brand" style={{ color: 'inherit' }}><span className="banner-ico"><Icon name="navigation" size={20} /></span><div className="banner-body"><strong>{live.status === 'arrived' ? 'Your professional has arrived' : 'Your professional is on the way'}</strong><div className="small">{live.reference}. Tap to follow them live on the map.</div></div><span className="btn sm">Track live</span></Link></div> : null}

      {insights.length ? (<><h2 style={{ marginTop: 28 }}>For you</h2><div className="stack">{insights.map((i) => <InsightCard key={i.id} i={i} />)}</div></>) : null}

      <div className="grid g4" style={{ marginTop: 24 }}>
        <StatTile label="Active bookings" value={active.length} icon="calendar" href="/app/bookings" />
        <StatTile label="Need your action" value={action} icon="zap" tone={action ? 'warn' : undefined} href="/app/bookings" hint={action ? 'Pay or confirm' : 'All clear'} />
        <StatTile label="Reward points" value={loy.data?.points ?? 0} icon="gift" href="/app/loyalty" hint="1 point per KSh 100" />
        <StatTile label="Saved pros" value={(saved.data ?? []).length} icon="heart" href="/app/saved" />
      </div>

      {(promos.data ?? []).length ? (
        <>
          <h2 style={{ marginTop: 28 }}>Offers</h2>
          <div className="grid g3">{(promos.data ?? []).map((p) => <div key={p.code} className="banner brand"><span className="banner-ico"><Icon name="tag" size={20} /></span><div className="banner-body"><strong className="mono">{p.code}</strong><div className="small">{p.kind === 'percent' ? `${Number(p.value) / 100}% off` : `${kes(p.value)} off`}{p.ends_at ? ` · until ${new Date(p.ends_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })}` : ''}. Use at checkout.</div></div></div>)}</div>
        </>
      ) : null}

      <h2 style={{ marginTop: 28 }}>Active bookings</h2>
      <Async state={b} skeleton={<Skeleton h={96} n={2} />}>{() => <BookingGrid list={active.slice(0, 4)} base="/app/bookings" empty={<Empty title="No active bookings" body="Search for a professional to get started." action={<Link className="btn" href="/explore">Browse</Link>} />} />}</Async>
      {active.length > 4 ? <p><Link href="/app/bookings">See all {active.length} active bookings →</Link></p> : null}

      <h2 style={{ marginTop: 28 }}>Popular services</h2>
      <Async state={cats} skeleton={<Skeleton h={90} />}>{(c) => <div className="grid g4">{c.slice(0, 8).map((k) => <Link key={k.id} href={`/explore?category=${k.slug}`} className="card cat-tile"><span className="tile-ico"><CatIcon slug={k.slug} size={20} /></span><strong>{k.name}</strong></Link>)}</div>}</Async>

      {(saved.data ?? []).length ? (<><h2 style={{ marginTop: 28 }}>Your saved professionals</h2><div className="row wrap-r" style={{ gap: 18 }}>{(saved.data ?? []).slice(0, 8).map((p) => <Link key={p.id} href={`/professionals/${p.slug}`} className="saved-pro"><Avatar name={p.display_name} size={56} /><span className="small">{p.display_name.split(' ')[0]}</span></Link>)}</div></>) : null}

      <h2 style={{ marginTop: 28 }}>Recent activity</h2>
      <Async state={n} skeleton={<Skeleton h={60} n={2} />}>{(l) => l.length ? <div className="stack">{l.slice(0, 4).map((x) => <Card key={x.id} className="flat"><div className="row between"><strong>{x.title}</strong><span className="muted small">{timeAgo(x.created_at)}</span></div><p className="muted small" style={{ margin: 0 }}>{x.body}</p></Card>)}<Link href="/app/notifications">All notifications →</Link></div> : <p className="muted">Nothing new.</p>}</Async>
    </>
  );
}
