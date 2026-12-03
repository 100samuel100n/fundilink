'use client';
import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { kes } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import { useToast } from '@/lib/toast';
import { useBadges } from '@/lib/badges';
import { Async, Badge, Button, Card, Empty, PageTitle } from '@/components/ui';
import { dt } from '@/components/DataTable';

type Promo = { id: string; code: string; title: string; description?: string | null; kind: string; value: number; endsAt?: string | null; minSubtotal: number; personal: boolean; isNew: boolean };
const off = (p: Promo) => (p.kind === 'percent' ? `${p.value / 100}% off` : `${kes(p.value)} off`);

export default function Promotions() {
  const t = useToast();
  const { refresh } = useBadges();
  const st = useAsync<Promo[]>(() => api.myPromotions());
  const marked = useRef(false);
  // opening the page counts as seeing them: clear the unread badge
  useEffect(() => {
    if (!st.data || marked.current) return;
    marked.current = true;
    const unseen = st.data.filter((p) => p.isNew);
    if (unseen.length) Promise.all(unseen.map((p) => api.markPromotionSeen(p.id).catch(() => {}))).then(() => refresh());
  }, [st.data]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <><PageTitle title="Promotions" sub="Offers open to everyone and ones made just for you. Applied at checkout or with the code." />
      <Async state={st}>{(list) => !list.length ? <Empty title="No promotions right now" body="New offers appear here and in your notifications." /> : (
        <div className="grid g2">{list.map((p) => (
          <Card key={p.id}>
            <div className="row between wrap-r"><h3 style={{ margin: 0 }}>{p.title}</h3><span className="row" style={{ gap: 6 }}>{p.personal ? <Badge tone="info">Just for you</Badge> : <Badge>Public</Badge>}{p.isNew ? <Badge tone="success">New</Badge> : null}</span></div>
            <p className="money-lg" style={{ margin: '8px 0' }}>{off(p)}</p>
            {p.description ? <p className="muted small">{p.description}</p> : null}
            <p className="small muted">{p.minSubtotal ? `Minimum spend ${kes(p.minSubtotal)}. ` : ''}{p.endsAt ? `Ends ${dt(p.endsAt)}.` : 'No end date.'}</p>
            <div className="row wrap-r"><span className="mono" style={{ fontWeight: 700 }}>{p.code}</span><Button small tone="secondary" onClick={() => navigator.clipboard?.writeText(p.code).then(() => t.ok('Code copied')).catch(() => t.err('Could not copy'))}>Copy code</Button><Link className="btn sm" href="/explore">Book a professional</Link></div>
          </Card>
        ))}</div>
      )}</Async></>
  );
}
