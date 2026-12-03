'use client';
import React, { useState } from 'react';
import { api } from '@/lib/api';
import { errMsg, useAsync } from '@/lib/hooks';
import { useToast } from '@/lib/toast';
import { Async, Button, Card, PageTitle, Skeleton } from '@/components/ui';
import { Banner, Dialog, useReason } from '@/components/ui2';
import { dt } from '@/components/DataTable';

const show = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v, null, 2));

/** Platform-wide settings (JSON values). Each change needs a written reason and is audited. */
export default function PlatformSettings() {
  const t = useToast(); const { node, ask } = useReason();
  const s = useAsync(() => api.adminX.settings(), [], { cache: 'adm-settings' });
  const [sel, setSel] = useState<any | null>(null); const [val, setVal] = useState('');
  const save = async () => {
    let parsed: unknown; try { parsed = JSON.parse(val); } catch { parsed = val; }
    const cur = sel; setSel(null);
    const reason = await ask({ title: `Change ${cur.key}`, confirm: 'Save setting' });
    if (!reason) { setSel(cur); return; }
    try { await api.adminX.setSetting(cur.key, parsed, reason); t.ok('Saved'); s.reload(); } catch (e) { t.err(errMsg(e)); }
  };
  return (
    <>
      <PageTitle title="Platform settings" sub="Global switches and values." />
      <Banner tone="warn">Changes affect everyone. Values are JSON; plain text is stored as a string.</Banner>
      <div style={{ height: 14 }} />
      <Async state={s} skeleton={<Skeleton h={70} n={4} />}>{(rows) => (
        <div className="stack">{rows.map((r: any) => (
          <Card key={r.key}><div className="row between wrap-r"><div style={{ minWidth: 0 }}><strong className="mono">{r.key}</strong>{r.country_code ? <span className="muted small"> · {r.country_code}</span> : null}<pre className="small" style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{show(r.value)}</pre><div className="muted small">Updated {dt(r.updated_at)}</div></div><Button small tone="secondary" onClick={() => { setSel(r); setVal(show(r.value)); }}>Edit</Button></div></Card>
        ))}</div>
      )}</Async>
      <Dialog open={!!sel} onClose={() => setSel(null)} title={sel?.key ?? ''} footer={<><Button tone="ghost" onClick={() => setSel(null)}>Cancel</Button><Button onClick={save}>Continue</Button></>}>
        <div className="field"><label htmlFor="ps-val">Value</label><textarea id="ps-val" data-autofocus value={val} onChange={(e) => setVal(e.target.value)} spellCheck={false} style={{ minHeight: 160, fontFamily: 'ui-monospace, monospace' }} /></div>
      </Dialog>
      {node}
    </>
  );
}
