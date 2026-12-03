'use client';
import React, { useState } from 'react';
import { api } from '@/lib/api';
import { errMsg, useAsync } from '@/lib/hooks';
import { useToast } from '@/lib/toast';
import { Async, Badge, Button, Card, Empty, PageTitle, Select, TextArea, TextField } from '@/components/ui';
import { DataTable } from '@/components/DataTable';
import { IncidentList, StandingBadge, StandingSummary } from '@/components/StandingView';
import type { ProStanding } from '@fundilink/sdk';

const KINDS = [['no_show', 'No-show'], ['late_cancel', 'Late cancellation'], ['safety', 'Safety concern'], ['off_platform', 'Moved a job off the platform'], ['manual', 'Other (manual)']] as const;

function Drawer({ id, name, onClose, onChanged }: { id: string; name: string; onClose: () => void; onChanged: () => void }) {
  const t = useToast();
  const q = useAsync<ProStanding>(() => api.trustProfessional(id), [id]);
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>('manual');
  const [points, setPoints] = useState('1');
  const [note, setNote] = useState('');
  const [rev, setRev] = useState<{ id: string; reason: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const pts = Number(points);
  const ptsOk = Number.isFinite(pts) && pts >= 0.5 && pts <= 12;
  const done = (msg: string) => { t.ok(msg); q.reload(); onChanged(); };
  return (
    <div role="dialog" aria-modal="true" aria-label={`Quality standing: ${name}`} style={{ position: 'fixed', top: 0, right: 0, bottom: 0, width: 'min(520px, 100%)', zIndex: 80, background: 'var(--bg)', borderLeft: '1px solid var(--line)', boxShadow: '-12px 0 32px rgba(0,0,0,.2)', overflowY: 'auto', padding: 16 }}>
      <div className="row between"><h2 style={{ margin: 0 }}>{name}</h2><Button small tone="ghost" onClick={onClose}>Close</Button></div>
      <Async state={q}>{(s) => (
        <div className="stack" style={{ gap: 14, marginTop: 12 }}>
          <div><StandingBadge standing={s.standing} /></div>
          <StandingSummary s={s} />
          <Card>
            <h3>Incidents</h3>
            <IncidentList s={s} action={(i) => !i.reversed_at ? <Button small tone="ghost" onClick={() => setRev({ id: i.id, reason: '' })}>Reverse</Button> : null} />
            {rev ? (
              <div style={{ marginTop: 12 }}>
                <TextArea label="Why is this incident being reversed?" hint="Required, at least 10 characters. Kept in the audit log." value={rev.reason} onChange={(e) => setRev({ ...rev, reason: e.target.value })} />
                <div className="row"><Button loading={busy} disabled={rev.reason.trim().length < 10} onClick={async () => { setBusy(true); try { await api.reverseIncident(rev.id, rev.reason.trim()); setRev(null); done('Incident reversed'); } catch (e) { t.err(errMsg(e)); } setBusy(false); }}>Reverse incident</Button><Button tone="ghost" onClick={() => setRev(null)}>Cancel</Button></div>
              </div>
            ) : null}
          </Card>
          <Card>
            <h3>Add an incident</h3>
            <Select label="Kind" value={kind} onChange={(e) => setKind(e.target.value as any)} options={KINDS.map(([value, label]) => ({ value, label }))} />
            <TextField label="Penalty points" inputMode="decimal" hint="0.5 to 12. Points fade after 90 days." value={points} onChange={(e) => setPoints(e.target.value)} error={ptsOk ? undefined : 'Enter 0.5 to 12.'} />
            <TextArea label="Reason" hint="Required, at least 10 characters. Kept in the audit log and visible to the professional." value={note} onChange={(e) => setNote(e.target.value)} />
            <Button loading={busy} disabled={!ptsOk || note.trim().length < 10} onClick={async () => { setBusy(true); try { await api.addIncident(id, { kind, points: pts, note: note.trim() }); setNote(''); done('Incident added'); } catch (e) { t.err(errMsg(e)); } setBusy(false); }}>Add incident</Button>
          </Card>
        </div>
      )}</Async>
    </div>
  );
}

export default function Trust() {
  const q = useAsync(() => api.trustOverview());
  const [sel, setSel] = useState<{ id: string; name: string } | null>(null);
  return (
    <>
      <PageTitle title="Trust & quality" sub="Professionals who are not in good standing, and customers whose claims need extra evidence." />
      <Async state={q}>{(d) => (
        <div className="stack" style={{ gap: 20 }}>
          <section><h2>Professionals</h2>
            {!d.professionals.length ? <Empty title="Everyone is in good standing" /> : (
              <DataTable rows={d.professionals} cols={[
                { h: 'Professional', cell: (r: any) => r.display_name },
                { h: 'Standing', cell: (r: any) => <StandingBadge standing={r.standing} /> },
                { h: 'Points', cell: (r: any) => Number(r.penalty).toFixed(1) },
                { h: 'Rating', cell: (r: any) => (r.rating_count ? `${Number(r.avg).toFixed(2)} (${r.rating_count})` : 'New') },
                { h: '', cell: (r: any) => <Button small tone="secondary" onClick={() => setSel({ id: r.id, name: r.display_name })}>Open</Button> },
              ]} />
            )}
          </section>
          <section><h2>Customers with claim risk</h2>
            {!d.customers.length ? <Empty title="No customers flagged" /> : (
              <DataTable rows={d.customers} cols={[
                { h: 'Customer', cell: (r: any) => r.first_name },
                { h: 'Claim risk', cell: (r: any) => <Badge tone={r.claim_risk === 'restricted' ? 'danger' : 'warning'}>{r.claim_risk}</Badge> },
                { h: 'What it means', cell: (r: any) => (r.claim_risk === 'restricted' ? 'Must add photo evidence to open a claim; no goodwill credit.' : 'Several recent claims were not upheld. Reviewers see a note.') },
              ]} />
            )}
          </section>
        </div>
      )}</Async>
      {sel ? <Drawer id={sel.id} name={sel.name} onClose={() => setSel(null)} onChanged={q.refresh} /> : null}
    </>
  );
}
