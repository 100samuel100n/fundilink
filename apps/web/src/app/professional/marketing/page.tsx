'use client';
import { kes } from '@fundilink/sdk';
import { api } from '@/lib/api';
import { useToast } from '@/lib/toast';
import { useAsync } from '@/lib/hooks';
import { Async, Button, Card, PageTitle } from '@/components/ui';
import { ShareCard } from '@/components/ShareCard';
import { DataTable, dt } from '@/components/DataTable';

export default function Marketing() {
  const t = useToast(); const m = useAsync(() => api.marketing()); const inv = useAsync(() => api.proInvoices());
  const copy = async (s: string) => { try { await navigator.clipboard.writeText(s); t.ok('Copied'); } catch { t.err('Copy failed'); } };
  return (
    <><PageTitle title="Grow & invoices" sub="Your public page is a business asset that search engines can index." />
      <Async state={m}>{(x) => <div className="grid g2">
        <ShareCard icon="externalLink" eyebrow="Your public page" title="Book me on FundiLink" value={x.shareUrl} message={`Book me on FundiLink: ${x.shareUrl}`} caption="Customers who book through your link are yours to keep. Search engines can index this page." />
        <ShareCard icon="gift" kind="code" eyebrow="Your referral code" title="Invite a fundi or customer" value={x.referralCode} message={`Join FundiLink with my code ${x.referralCode}`} caption="Rewards are issued only after the referred account completes its first real job." /></div>}</Async>
      <Card style={{ marginTop: 20 }}><h3>Invoices</h3><Async state={inv}>{(rows) => <DataTable rows={rows} empty="No invoices yet" cols={[{ h: 'No.', cell: (r) => r.number }, { h: 'Booking', cell: (r) => r.reference }, { h: 'Issued', cell: (r) => dt(r.issued_at) }, { h: 'Total', cell: (r) => kes(r.total) }, { h: 'Your earnings', cell: (r) => kes(r.professional_net) }]} />}</Async></Card></>
  );
}
