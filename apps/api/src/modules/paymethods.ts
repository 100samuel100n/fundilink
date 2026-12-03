import { BadRequestException, Body, Controller, Get, Injectable, NotFoundException, Param, Put, Req } from '@nestjs/common';
import { z } from 'zod';
import { AuthUser, Audit, CurrentUser, Db, Perm, parse } from '../common/core.ts';
import { Payments, PesaLinkProvider } from '../providers/providers.ts';
import { mpesaConfigFromEnv, mpesaConfigProblems } from '../providers/mpesa.ts';
import { pesalinkConfigFromEnv, pesalinkConfigProblems } from '../providers/pesalink.ts';

export type MethodKey = 'mpesa' | 'bank' | 'card';
export interface MethodRow { key: MethodKey; label: string; description: string | null; kind: string; provider_key: string; collect: boolean; payout: boolean; enabled: boolean; is_primary: boolean; sort: number; min_minor: string | number; max_minor: string | number; disabled_reason: string | null; updated_at: string }

/**
 * The payment-method registry. A method is OFFERED only when all three are true:
 *   1. an admin has it switched on (payment_methods.enabled),
 *   2. its provider is configured (real credentials, or mock mode), and
 *   3. the amount is inside the method's limits.
 * M-Pesa is the primary method; others are alternatives shown after it.
 */
@Injectable()
export class PaymentMethodService {
  constructor(private db: Db, private pay: Payments, private audit: Audit) {}

  private rows() { return this.db.query<MethodRow>('SELECT * FROM payment_methods ORDER BY sort, key'); }

  /** Config problems per method, for the admin screen (names of missing env vars, never their values). */
  problems(key: MethodKey): string[] {
    const p = this.pay.forMethod(key);
    if (!p.methods.includes(key)) return key === 'card' ? ['Card payments are not built in yet'] : ['No provider is configured for this method'];
    if (p.name === 'mock') return [];
    if (key === 'mpesa') return mpesaConfigProblems(mpesaConfigFromEnv());
    if (key === 'bank' && p instanceof PesaLinkProvider) return pesalinkConfigProblems(pesalinkConfigFromEnv(), { collect: true, payouts: false });
    return [];
  }

  /** Methods the apps may offer right now. */
  async available(dir: 'collect' | 'payout') {
    const rows = await this.rows();
    return rows
      .filter((m) => m.enabled && m[dir] && this.pay.ready(m.key, dir))
      .map((m) => ({ key: m.key, label: m.label, description: m.description, kind: m.kind, isPrimary: m.is_primary, minMinor: Number(m.min_minor), maxMinor: Number(m.max_minor) }));
  }

  async assertUsable(method: MethodKey, dir: 'collect' | 'payout', amountMinor?: number) {
    const m = (await this.rows()).find((x) => x.key === method);
    if (!m || !m.enabled || !m[dir]) throw new BadRequestException(m?.disabled_reason ? `${m.label} is unavailable: ${m.disabled_reason}` : `${m?.label ?? 'That payment method'} is not available right now. Please choose another way to pay.`);
    if (!this.pay.ready(method, dir)) throw new BadRequestException(`${m.label} is not available right now. Please choose another way to pay.`);
    if (amountMinor != null && (amountMinor < Number(m.min_minor) || amountMinor > Number(m.max_minor)))
      throw new BadRequestException(`${m.label} accepts KSh ${(Number(m.min_minor) / 100).toLocaleString('en-KE')} to KSh ${(Number(m.max_minor) / 100).toLocaleString('en-KE')} per payment.`);
  }

  /** Used by settlement: if a payout rail is off, the payout simply waits (it is never lost). */
  async canPayout(method: MethodKey) {
    const m = (await this.rows()).find((x) => x.key === method);
    return !!m && m.enabled && m.payout && this.pay.ready(method, 'payout');
  }

  async adminList() {
    return (await this.rows()).map((m) => ({ ...m, min_minor: Number(m.min_minor), max_minor: Number(m.max_minor), ready: this.pay.ready(m.key, 'collect'), readyForPayout: this.pay.ready(m.key, 'payout'), problems: this.problems(m.key), provider: this.pay.forMethod(m.key).name }));
  }

  async update(u: AuthUser, key: MethodKey, i: { enabled?: boolean; isPrimary?: boolean; label?: string; description?: string | null; minMinor?: number; maxMinor?: number; payout?: boolean; reason?: string }, ip?: string) {
    const rows = await this.rows();
    const cur = rows.find((r) => r.key === key);
    if (!cur) throw new NotFoundException();
    const willBeEnabled = i.enabled ?? cur.enabled;
    if (i.enabled === false) {
      const others = rows.filter((r) => r.key !== key && r.enabled && r.collect && this.pay.ready(r.key, 'collect'));
      if (!others.length) throw new BadRequestException('At least one payment method must stay on, otherwise nobody can pay.');
      if (!i.reason?.trim()) throw new BadRequestException('Say why you are switching it off (customers may see this).');
    }
    if (i.isPrimary && !willBeEnabled) throw new BadRequestException('Switch the method on before making it primary.');
    if (i.minMinor != null && i.maxMinor != null && i.minMinor >= i.maxMinor) throw new BadRequestException('Minimum must be below maximum.');
    await this.db.tx(async (c) => {
      if (i.isPrimary) await c.query('UPDATE payment_methods SET is_primary=false WHERE is_primary AND key<>$1', [key]);
      await c.query(
        `UPDATE payment_methods SET enabled=$2, is_primary=COALESCE($3,is_primary), label=COALESCE($4,label), description=CASE WHEN $5::boolean THEN $6 ELSE description END,
           min_minor=COALESCE($7,min_minor), max_minor=COALESCE($8,max_minor), payout=COALESCE($9,payout), disabled_reason=CASE WHEN $2 THEN NULL ELSE $10 END, updated_by=$11, updated_at=now() WHERE key=$1`,
        [key, willBeEnabled, i.isPrimary ?? null, i.label ?? null, i.description !== undefined, i.description ?? null, i.minMinor ?? null, i.maxMinor ?? null, i.payout ?? null, i.reason ?? null, u.id]);
      // switching the primary off hands the crown to the next method that works
      if (i.enabled === false && cur.is_primary) await c.query(`UPDATE payment_methods SET is_primary=true WHERE key=(SELECT key FROM payment_methods WHERE enabled AND collect AND key<>$1 ORDER BY sort LIMIT 1)`, [key]);
      await this.audit.log(u, { action: 'payment_method.update', kind: 'payment_method', id: key, before: { enabled: cur.enabled, primary: cur.is_primary }, after: i, reason: i.reason, ip }, c);
    });
    return this.adminList();
  }
}

@Controller()
export class PaymentMethodController {
  constructor(private s: PaymentMethodService) {}
  @Perm('payments.methods.write') @Get('admin/payment-methods') list() { return this.s.adminList(); }
  @Perm('payments.methods.write') @Put('admin/payment-methods/:key')
  update(@CurrentUser() u: AuthUser, @Param('key') key: string, @Body() b: unknown, @Req() req: any) {
    if (!['mpesa', 'bank', 'card'].includes(key)) throw new NotFoundException();
    const i = parse(z.object({
      enabled: z.boolean().optional(), isPrimary: z.boolean().optional(), label: z.string().min(2).max(60).optional(), description: z.string().max(200).nullable().optional(),
      minMinor: z.number().int().positive().optional(), maxMinor: z.number().int().positive().optional(), payout: z.boolean().optional(), reason: z.string().max(200).optional(),
    }), b);
    return this.s.update(u, key as MethodKey, i, req.ip);
  }
}
