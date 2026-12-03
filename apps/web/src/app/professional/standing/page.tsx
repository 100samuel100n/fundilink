'use client';
import React from 'react';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import { Async, Card, PageTitle } from '@/components/ui';
import { IncidentList, STANDING_MEANING, StandingBadge, StandingSummary } from '@/components/StandingView';

export default function Standing() {
  const q = useAsync(() => api.myStanding());
  return (
    <>
      <PageTitle title="Quality standing" sub="How customers and FundiLink see the quality of your work." />
      <Async state={q}>{(s) => (
        <div className="stack" style={{ gap: 16 }}>
          <Card>
            <div className="row wrap-r" style={{ gap: 10 }}><h2 style={{ margin: 0 }}>Your standing</h2><StandingBadge standing={s.standing} /></div>
            <p style={{ marginBottom: 0 }}>{STANDING_MEANING[s.standing]}</p>
            {s.nextStep ? <p className="banner" style={{ marginTop: 12, marginBottom: 0 }}>{s.nextStep}</p> : null}
          </Card>
          <StandingSummary s={s} />
          <Card className="flat"><p className="small muted" style={{ margin: 0 }}>Your <b>honest rating</b> is the plain average of the reviews customers can read. The <b>recommendation rating</b> is what search ranking uses: it adjusts the average for penalty points and for how few reviews you have. Points fade after 90 days and stop counting after 180 days. Problems that were not upheld never count against you.</p></Card>
          <Card><h3>Incidents</h3><IncidentList s={s} /></Card>
          {s.tips?.length ? <Card><h3>How to keep a good standing</h3><ul style={{ margin: 0 }}>{s.tips.map((t) => <li key={t}>{t}</li>)}</ul></Card> : null}
        </div>
      )}</Async>
    </>
  );
}
