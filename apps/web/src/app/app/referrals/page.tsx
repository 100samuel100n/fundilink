'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { errMsg, useAsync } from '@/lib/hooks';
import { useToast } from '@/lib/toast';
import { Async, Badge, Button, Card, PageTitle, Stat, TextField } from '@/components/ui';
import { DataTable, dt } from '@/components/DataTable';

export default function Referrals() {
  const t = useToast();
  const st = useAsync<any>(() => api.myReferrals());
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <><PageTitle title="Invite friends" sub="Share your link or code. You both earn reward points after their first completed job." />
      <Async state={st}>{(d) => {
        const link = `${location.origin}/r/${d.code}`;
        const message = (d.shareMessage as string | undefined)?.replace(d.link ?? '', link) ?? `Join me on FundiLink: ${link} (code ${d.code})`;
        const copy = (text: string, what: string) => navigator.clipboard?.writeText(text).then(() => t.ok(`${what} copied`)).catch(() => t.err('Could not copy'));
        const share = async () => { try { if (navigator.share) await navigator.share({ title: 'FundiLink', text: message, url: link }); else copy(message, 'Invite message'); } catch { /* cancelled */ } };
        return (
          <div className="stack" style={{ gap: 20 }}>
            <Card>
              <div className="muted small">Your referral code</div>
              <div style={{ fontSize: '2rem', fontWeight: 800, letterSpacing: 2 }} className="mono">{d.code}</div>
              <div className="small muted" style={{ margin: '8px 0 12px', wordBreak: 'break-all' }}>{link}</div>
              <div className="row wrap-r"><Button onClick={() => copy(link, 'Link')}>Copy link</Button><Button tone="secondary" onClick={() => copy(d.code, 'Code')}>Copy code</Button><Button tone="secondary" onClick={share}>Share</Button></div>
            </Card>
            <div className="grid g3"><Stat n={d.stats?.invited ?? 0} l="Friends joined" /><Stat n={d.stats?.qualified ?? 0} l="Completed a first job" /><Stat n={d.stats?.pointsEarned ?? 0} l="Points earned" /></div>
            {d.referredBy ? <Card><p style={{ margin: 0 }}>You were invited by <b>{d.referredBy.firstName}</b>. {d.referredBy.rewarded ? 'Rewards were paid.' : 'You both get rewarded after your first completed job.'}</p></Card> : null}
            {d.canClaim ? (
              <Card><h3>Have a friend’s code?</h3><p className="small muted">You can add one in your first {d.claimWindowDays} days, before your first completed job.</p>
                <div className="row" style={{ alignItems: 'flex-end' }}><div style={{ flex: 1 }}><TextField label="Referral code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} /></div>
                  <Button loading={busy} disabled={code.trim().length < 4} style={{ marginBottom: 12 }} onClick={async () => { setBusy(true); try { await api.claimReferral(code.trim()); t.ok('Code added'); setCode(''); st.refresh(); } catch (e) { t.err(errMsg(e)); } setBusy(false); }}>Add code</Button></div></Card>
            ) : null}
            <DataTable rows={(d.referrals ?? []).map((r: any, i: number) => ({ ...r, id: i }))} empty="Nobody has joined with your code yet" cols={[{ h: 'Friend', cell: (r) => r.name }, { h: 'Joined', cell: (r) => dt(r.joinedAt) }, { h: 'Via', cell: (r) => r.via }, { h: 'Status', cell: (r) => <Badge tone={r.status === 'rewarded' ? 'success' : 'neutral'}>{r.status === 'rewarded' ? 'Rewarded' : 'Joined'}</Badge> }]} />
          </div>
        );
      }}</Async></>
  );
}
