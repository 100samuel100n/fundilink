'use client';
import { useState } from 'react';
import { kes, newIdempotencyKey } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { errMsg, useAsync } from '@/lib/hooks';
import { useToast } from '@/lib/toast';
import { Async, Button, Card, PageTitle, Select, TextField } from '@/components/ui';
import { PlansView } from '@/components/PlansView';

function Activation() {
  const t = useToast(); const act = useAsync(() => api.activation());
  const [phone, setPhone] = useState(''); const [method, setMethod] = useState<'mpesa' | 'card'>('mpesa'); const [key2] = useState(newIdempotencyKey());
  return (
    <Async state={act}>{(a) => a.paid || !a.enabled || a.founding ? null : (
      <Card><h3>Activation</h3><p>{a.terms} Fee: <b>{kes(a.amount)}</b>, refundable within {a.refundableDays} days in the circumstances set out in the terms.</p>
        <Select label="Pay with" value={method} onChange={(e) => setMethod(e.target.value as any)} options={[{ value: 'mpesa', label: 'M-Pesa' }, { value: 'card', label: 'Card' }]} />{method === 'mpesa' && <TextField label="M-Pesa phone" value={phone} onChange={(e) => setPhone(e.target.value)} />}
        <Button onClick={async () => { try { await api.payActivation({ method, phone: phone || undefined, idempotencyKey: key2 }); t.ok('Check your phone to approve the payment'); act.reload(); } catch (e) { t.err(errMsg(e)); } }}>Pay activation fee</Button></Card>)}</Async>
  );
}
export default function Plan() {
  return <><PageTitle title="Plan & activation" sub="Plans buy business tools and capacity. They never buy ranking, jobs, ratings or verification." /><PlansView activation={<Activation />} /></>;
}
