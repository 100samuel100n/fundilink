'use client';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import { PayoutAccountCard } from '@/components/PayoutAccountCard';
import { Async, Card, Money, PageTitle, Skeleton, Stat } from '@/components/ui';

export default function Earnings() {
  const e = useAsync(() => api.earnings());
  return (
    <><PageTitle title="Earnings & payouts" sub="Money from in-app jobs is held in escrow, then paid to your M-Pesa after the customer confirms." />
      <Async state={e} skeleton={<Skeleton h={90} />}>{(d) => (
        <>
          <div className="grid g4">
            <Stat n={<Money minor={d.inEscrow ?? 0} />} l="In escrow (jobs in progress)" />
            <Stat n={<Money minor={d.pendingSettlement} />} l="Payout on its way" />
            <Stat n={<Money minor={d.settled} />} l="Paid out to you" />
            <Stat n={<Money minor={d.directThisMonth ?? 0} />} l={`Collected on site this month (${d.directJobsThisMonth ?? 0} jobs)`} />
          </div>
          {d.wallet ? <Card style={{ marginTop: 16 }} className="row between wrap-r"><div><b>Wallet {d.wallet.low ? '· running low' : ''}</b><div className="muted small">Pays commission on pay-on-site jobs.</div></div><div className="row"><span className="money-lg"><Money minor={d.wallet.balance} /></span><Link className="btn secondary" href="/professional/wallet">Manage wallet</Link></div></Card> : null}
        </>
      )}</Async>
      <PayoutAccountCard />
      <Card style={{ marginTop: 20 }}><p className="small muted" style={{ margin: 0 }}>Balances come from an immutable ledger. Payouts are sent to your M-Pesa automatically when a job settles. Changing payout details triggers a security alert.</p></Card>
    </>
  );
}
