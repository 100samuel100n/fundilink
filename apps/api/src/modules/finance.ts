import { BadRequestException, Controller, Get, Injectable, Param, Query } from '@nestjs/common';
import { AuthUser, Audit, CurrentUser, Db, Perm } from '../common/core.ts';

const day = (s: string | undefined, fallback: Date) => { const d = s ? new Date(s) : fallback; if (Number.isNaN(+d)) throw new BadRequestException('Invalid date'); return d; };

export type Category = 'commission' | 'customer_fees' | 'promo_cost' | 'addon_commission' | 'direct_commission' | 'subscriptions' | 'activation_fees' | 'other_fees' | 'refunds' | 'psp_fees';
const LABEL: Record<Category, { label: string; note: string; type: 'income' | 'cost' }> = {
  commission: { label: 'Service commission', note: 'Taken from professionals on completed jobs', type: 'income' },
  customer_fees: { label: 'Customer service fees', note: 'Fee added to the customer on jobs that carry one', type: 'income' },
  addon_commission: { label: 'Commission on extra work', note: 'Approved add-ons and revisions', type: 'income' },
  direct_commission: { label: 'Commission on pay-on-site jobs', note: 'Charged to the professional wallet', type: 'income' },
  subscriptions: { label: 'Subscriptions', note: 'Professional plans', type: 'income' },
  activation_fees: { label: 'Activation fees', note: 'One-off professional activation', type: 'income' },
  other_fees: { label: 'Other fees', note: 'Equipment rental fees and similar', type: 'income' },
  promo_cost: { label: 'Promotions funded by FundiLink', note: 'Discounts customers received; never taken from professionals', type: 'cost' },
  refunds: { label: 'Refunds', note: 'Revenue given back', type: 'cost' },
  psp_fees: { label: 'Payment-partner fees', note: 'M-Pesa / bank charges', type: 'cost' },
};

/**
 * The platform's own money, explained.
 *   Cash at the payment partner  =  money we owe others  +  money that is ours.
 * "Owed to others" is professional earnings not yet paid out, professional wallets, equipment deposits, unmatched receipts and tax.
 * "Ours" is revenue minus payment-partner fees. Revenue is broken down by where it came from, and each category can be opened to see who paid.
 * Everything is derived from the double-entry ledger, so it can never disagree with the books.
 */
@Injectable()
export class FinanceService {
  constructor(private db: Db, private audit: Audit) {}

  async overview(u: AuthUser, q: { from?: string; to?: string }, ip?: string) {
    const to = day(q.to, new Date(Date.now() + 86_400_000)), from = day(q.from, new Date(Date.now() - 30 * 86_400_000));
    const acc = await this.db.query<any>(`SELECT split_part(account, ':', 1) a, SUM(debit)::bigint d, SUM(credit)::bigint c FROM ledger_entries GROUP BY 1`);
    const bal = (name: string, side: 'debit' | 'credit') => { const r = acc.find((x) => x.a === name); return r ? (side === 'debit' ? Number(r.d) - Number(r.c) : Number(r.c) - Number(r.d)) : 0; };
    const cash = bal('PSP_HOLDING', 'debit');
    const owed = { professionalEarnings: bal('PRO_PAYABLE', 'credit'), professionalWallets: bal('PRO_WALLET', 'credit'), equipmentDeposits: bal('DEPOSITS_HELD', 'credit'), unmatchedReceipts: bal('UNALLOCATED', 'credit'), tax: bal('TAX_PAYABLE', 'credit') };
    const owedTotal = Object.values(owed).reduce((s, v) => s + v, 0);
    const ours = bal('PLATFORM_REVENUE', 'credit') - bal('PSP_FEES_EXPENSE', 'debit');

    const rev = await this.db.query<any>(
      `SELECT t.kind, SUM(e.credit - e.debit)::bigint amount, count(*)::int n FROM ledger_entries e JOIN ledger_transactions t ON t.id=e.transaction_id
        WHERE e.account='PLATFORM_REVENUE' AND t.created_at >= $1 AND t.created_at < $2 GROUP BY t.kind`, [from, to]);
    const split = await this.db.one<any>(
      `SELECT COALESCE(SUM(b.commission),0)::bigint commission, COALESCE(SUM(b.customer_fee),0)::bigint fee, COALESCE(SUM(b.discount),0)::bigint discount, count(*)::int n
         FROM ledger_transactions t JOIN bookings b ON b.id=t.booking_id WHERE t.kind='payment_received' AND t.created_at >= $1 AND t.created_at < $2`, [from, to]);
    const psp = await this.db.one<any>(`SELECT COALESCE(SUM(e.debit),0)::bigint v, count(DISTINCT t.id)::int n FROM ledger_entries e JOIN ledger_transactions t ON t.id=e.transaction_id WHERE e.account='PSP_FEES_EXPENSE' AND t.created_at >= $1 AND t.created_at < $2`, [from, to]);
    const kindAmt = (k: string) => Number(rev.find((r) => r.kind === k)?.amount ?? 0);
    const kindN = (k: string) => Number(rev.find((r) => r.kind === k)?.n ?? 0);
    const known = new Set(['payment_received', 'addon_payment', 'direct_commission', 'subscription', 'activation', 'refund', 'psp_fee']);
    const other = rev.filter((r) => !known.has(r.kind));
    const rows: { category: Category; amount: number; count: number }[] = [
      { category: 'commission', amount: Number(split!.commission), count: split!.n },
      { category: 'customer_fees', amount: Number(split!.fee), count: split!.n },
      { category: 'addon_commission', amount: kindAmt('addon_payment'), count: kindN('addon_payment') },
      { category: 'direct_commission', amount: kindAmt('direct_commission'), count: kindN('direct_commission') },
      { category: 'subscriptions', amount: kindAmt('subscription'), count: kindN('subscription') },
      { category: 'activation_fees', amount: kindAmt('activation'), count: kindN('activation') },
      { category: 'other_fees', amount: other.reduce((s, r) => s + Number(r.amount), 0), count: other.reduce((s, r) => s + r.n, 0) },
      { category: 'promo_cost', amount: -Number(split!.discount), count: split!.n },
      { category: 'refunds', amount: kindAmt('refund'), count: kindN('refund') },
      { category: 'psp_fees', amount: -Number(psp!.v), count: psp!.n },
    ];
    const categories = rows.filter((r) => r.amount !== 0 || r.count > 0).map((r) => ({ ...r, ...LABEL[r.category] }));
    const gross = categories.filter((c) => c.type === 'income').reduce((s, c) => s + c.amount, 0);
    const costs = categories.filter((c) => c.type === 'cost').reduce((s, c) => s + c.amount, 0);
    await this.audit.log(u, { action: 'finance.platform_balance.view', kind: 'finance', id: 'platform_balance', ip });
    return {
      asOf: new Date().toISOString(), range: { from, to },
      balance: { cashAtPaymentPartner: cash, owedToOthers: owedTotal, owed, ownedByPlatform: ours, difference: cash - owedTotal - ours },
      period: { income: gross, costs, net: gross + costs, categories },
      canSeeDetail: u.perms.includes('*') || u.perms.includes('finance.platform_balance.detail'),
    };
  }

  /** Who a category's money came from. `group=payer` totals per payer; otherwise one row per transaction. */
  async detail(u: AuthUser, category: Category, q: { from?: string; to?: string; group?: string; cursor?: string }, ip?: string) {
    if (!LABEL[category]) throw new BadRequestException('Unknown category');
    const to = day(q.to, new Date(Date.now() + 86_400_000)), from = day(q.from, new Date(Date.now() - 30 * 86_400_000));
    const cursor = q.cursor ? Number(q.cursor) : 9e15;
    // Each category resolves to rows of: transaction id, time, booking ref, amount, payer (user), professional.
    const bookingBased = (col: string, sign: 1 | -1) => `
      SELECT t.id, t.created_at, b.reference, ${sign < 0 ? '-' : ''}b.${col}::bigint amount, 'customer' payer_role, cu.full_name payer, pu.full_name professional
        FROM ledger_transactions t JOIN bookings b ON b.id=t.booking_id JOIN users cu ON cu.id=b.customer_id JOIN professional_profiles p ON p.id=b.professional_id JOIN users pu ON pu.id=p.user_id
       WHERE t.kind='payment_received' AND b.${col} <> 0`;
    const kindBased = (kinds: string[], payerFrom: 'booking_customer' | 'intent' | 'pro_wallet', sign = 1) => {
      const k = kinds.map((x) => `'${x}'`).join(',');
      if (payerFrom === 'booking_customer') return `SELECT t.id, t.created_at, b.reference, SUM(e.credit - e.debit)::bigint amount, 'customer' payer_role, cu.full_name payer, pu.full_name professional FROM ledger_transactions t JOIN ledger_entries e ON e.transaction_id=t.id AND e.account='PLATFORM_REVENUE' LEFT JOIN bookings b ON b.id=t.booking_id LEFT JOIN users cu ON cu.id=b.customer_id LEFT JOIN professional_profiles p ON p.id=b.professional_id LEFT JOIN users pu ON pu.id=p.user_id WHERE t.kind IN (${k}) GROUP BY t.id, b.reference, cu.full_name, pu.full_name`;
      if (payerFrom === 'pro_wallet') return `SELECT t.id, t.created_at, b.reference, SUM(e.credit - e.debit)::bigint amount, 'professional' payer_role, pu.full_name payer, pu.full_name professional FROM ledger_transactions t JOIN ledger_entries e ON e.transaction_id=t.id AND e.account='PLATFORM_REVENUE' JOIN bookings b ON b.id=t.booking_id JOIN professional_profiles p ON p.id=b.professional_id JOIN users pu ON pu.id=p.user_id WHERE t.kind IN (${k}) GROUP BY t.id, b.reference, pu.full_name`;
      return `SELECT t.id, t.created_at, t.kind reference, SUM(e.credit - e.debit)::bigint amount, 'user' payer_role, u.full_name payer, NULL professional FROM ledger_transactions t JOIN ledger_entries e ON e.transaction_id=t.id AND e.account='PLATFORM_REVENUE' LEFT JOIN payment_intents pi ON t.idempotency_key = t.kind || ':' || pi.id::text LEFT JOIN users u ON u.id=pi.user_id WHERE t.kind IN (${k}) GROUP BY t.id, u.full_name`.replace('SUM(e.credit - e.debit)', sign < 0 ? '-SUM(e.debit - e.credit)' : 'SUM(e.credit - e.debit)');
    };
    const sql: Record<Category, string> = {
      commission: bookingBased('commission', 1), customer_fees: bookingBased('customer_fee', 1), promo_cost: bookingBased('discount', -1),
      addon_commission: kindBased(['addon_payment'], 'booking_customer'), direct_commission: kindBased(['direct_commission'], 'pro_wallet'),
      subscriptions: kindBased(['subscription'], 'intent'), activation_fees: kindBased(['activation'], 'intent'),
      other_fees: `SELECT * FROM (${kindBased(['equipment_rental', 'equipment_fee', 'boost', 'featured', 'sponsored'], 'intent')}) z`,
      refunds: kindBased(['refund'], 'booking_customer'),
      psp_fees: `SELECT t.id, t.created_at, b.reference, -SUM(e.debit)::bigint amount, 'payment partner' payer_role, 'Payment partner' payer, NULL professional FROM ledger_transactions t JOIN ledger_entries e ON e.transaction_id=t.id AND e.account='PSP_FEES_EXPENSE' LEFT JOIN bookings b ON b.id=t.booking_id WHERE t.kind='psp_fee' GROUP BY t.id, b.reference`,
    };
    const base = sql[category];
    await this.audit.log(u, { action: 'finance.platform_balance.detail', kind: 'finance', id: category, after: { from, to, group: q.group }, ip });
    if (q.group === 'payer') {
      const rows = await this.db.query<any>(`SELECT payer, payer_role, SUM(amount)::bigint amount, count(*)::int n FROM (${base}) x WHERE created_at >= $1 AND created_at < $2 GROUP BY payer, payer_role ORDER BY 3 DESC LIMIT 100`, [from, to]);
      return { category, ...LABEL[category], group: 'payer', rows: rows.map((r) => ({ payer: r.payer ?? 'Unknown', role: r.payer_role, amount: Number(r.amount), count: r.n })) };
    }
    const rows = await this.db.query<any>(`SELECT * FROM (${base}) x WHERE created_at >= $1 AND created_at < $2 AND id < $3 ORDER BY id DESC LIMIT 100`, [from, to, cursor]);
    return { category, ...LABEL[category], group: 'transaction', rows: rows.map((r) => ({ id: Number(r.id), at: r.created_at, reference: r.reference, amount: Number(r.amount), payer: r.payer ?? 'Unknown', role: r.payer_role, professional: r.professional })), nextCursor: rows.length === 100 ? Number(rows[99].id) : null };
  }
}

@Controller('admin/finance')
export class FinanceController {
  constructor(private s: FinanceService) {}
  @Perm('finance.platform_balance') @Get('platform-balance') overview(@CurrentUser() u: AuthUser, @Query() q: any) { return this.s.overview(u, q); }
  @Perm('finance.platform_balance.detail') @Get('platform-balance/:category') detail(@CurrentUser() u: AuthUser, @Param('category') c: string, @Query() q: any) { return this.s.detail(u, c as Category, q); }
}
