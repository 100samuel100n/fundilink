import { BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, Logger, Post, Put, Req } from '@nestjs/common';
import { z } from 'zod';
import { maskMsisdn, normalizeMsisdn } from '@fundilink/domain';
import { AuthUser, Audit, CurrentUser, Db, parse } from '../common/core.ts';
import { KE_BANKS, bankByCode } from '../providers/pesalink.ts';
import { AuthService } from './auth.ts';
import { Notifier } from './notifier.ts';
import { PaymentMethodService } from './paymethods.ts';

const tokens = (s: string) => s.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((t) => t.length > 1);
/** Lenient on order, middle names and initials; strict on "this is somebody else's account". */
export function namesMatch(accountName: string, ...known: (string | null | undefined)[]): boolean {
  const a = tokens(accountName);
  if (!a.length) return false;
  return known.filter(Boolean).some((k) => {
    const b = tokens(k as string);
    if (!b.length) return false;
    const common = a.filter((t) => b.includes(t)).length;
    return common >= Math.min(2, a.length, b.length);
  });
}

const maskRef = (kind: string, ref: string) => (kind === 'mobile_money' ? maskMsisdn(ref) : `••••${ref.slice(-4)}`);

/**
 * Payout account lifecycle. Changing where money goes is the classic account-takeover move, so a change is:
 *   OTP-confirmed to the owner's own phone  ->  name-checked  ->  rate-limited  ->  (after the first account) held for a cool-down,
 *   during which the OLD verified account keeps being used and the owner can cancel. Every step is audited and alerted.
 * The first account is active at once, so a new professional is never kept waiting for their first payout.
 */
@Injectable()
export class PayoutAccountService {
  private log = new Logger('PayoutAccount');
  constructor(private db: Db, private audit: Audit, private notifier: Notifier, private auth: AuthService, private methods: PaymentMethodService) {}

  private async setting(key: string, fallback: number) {
    const r = await this.db.one<{ value: unknown }>('SELECT value FROM platform_settings WHERE key=$1', [key]);
    const n = Number(r?.value); return Number.isFinite(n) ? n : fallback;
  }
  private async owner(userId: string) {
    const p = await this.db.one<any>('SELECT id, user_id, display_name, business_name FROM professional_profiles WHERE user_id=$1', [userId]);
    if (!p) throw new ForbiddenException('Only the account owner can manage payout details.');
    return p;
  }
  private async lock(proId: string): Promise<{ reason: string; until?: string } | null> {
    const sending = await this.db.one('SELECT 1 FROM settlements WHERE professional_id=$1 AND status=\'processing\' LIMIT 1', [proId]);
    if (sending) return { reason: 'A payout is being sent right now. You can change your account again in a few minutes.' };
    const max = await this.setting('payout.max_changes_30d', 3);
    const n = Number((await this.db.one<any>(`SELECT count(*) n FROM payout_accounts a WHERE a.professional_id=$1 AND a.changed_at > now() - interval '30 days' AND EXISTS (SELECT 1 FROM payout_accounts o WHERE o.professional_id=a.professional_id AND o.changed_at < a.changed_at)`, [proId]))!.n);
    if (n >= max) {
      const oldest = await this.db.one<any>(`SELECT min(a.changed_at) + interval '30 days' AS until FROM (SELECT changed_at FROM payout_accounts a WHERE professional_id=$1 AND changed_at > now() - interval '30 days' AND EXISTS (SELECT 1 FROM payout_accounts o WHERE o.professional_id=a.professional_id AND o.changed_at < a.changed_at) ORDER BY changed_at DESC LIMIT $2) a`, [proId, max]);
      return { reason: `You have changed your payout account ${n} times in 30 days. For your protection further changes are paused.`, until: oldest?.until ?? undefined };
    }
    return null;
  }

  /** Everything the Settings / Earnings screens need, in one call. */
  async view(u: AuthUser) {
    const p = await this.owner(u.id);
    await this.activateDue();
    const rows = await this.db.query<any>(`SELECT id, kind, provider, bank_code, account_name, masked, status, active, changed_at, effective_at, ended_at, name_verified_at FROM payout_accounts WHERE professional_id=$1 ORDER BY changed_at DESC LIMIT 12`, [p.id]);
    const cur = rows.find((r) => r.active) ?? null;
    const pend = rows.find((r) => r.status === 'pending') ?? null;
    const lock = await this.lock(p.id);
    const waiting = await this.db.one<any>(`SELECT COALESCE(SUM(amount),0)::bigint amount, count(*)::int n FROM settlements WHERE professional_id=$1 AND status IN ('pending','failed')`, [p.id]);
    const payoutMethods = await this.methods.available('payout');
    const cooldown = await this.setting('payout.change_cooldown_hours', 24);
    const shape = (r: any) => r && ({ id: r.id, kind: r.kind, provider: r.provider, bankCode: r.bank_code, accountName: r.account_name, masked: r.masked, since: r.effective_at ?? r.changed_at, verified: !!r.name_verified_at });
    return {
      current: shape(cur),
      pending: pend ? { ...shape(pend), requestedAt: pend.changed_at, effectiveAt: pend.effective_at, hoursLeft: Math.max(0, Math.ceil((new Date(pend.effective_at).getTime() - Date.now()) / 3_600_000)) } : null,
      canChange: !lock && !pend,
      lock: pend ? { reason: 'A change is already waiting to take effect. Cancel it first if you want to enter different details.', until: pend.effective_at } : lock,
      cooldownHours: cooldown, firstAccountInstant: true,
      payoutsWaiting: { amount: Number(waiting!.amount), count: waiting!.n, needsAccount: !cur && waiting!.n > 0 },
      methods: payoutMethods.map((m) => ({ key: m.key, kind: m.kind === 'bank_transfer' ? 'bank' : 'mobile_money', label: m.label })),
      banks: payoutMethods.some((m) => m.key === 'bank') ? KE_BANKS : [],
      accountNameHint: p.display_name,
      history: rows.filter((r) => !r.active && r.status !== 'pending').slice(0, 6).map((r) => ({ id: r.id, provider: r.provider, masked: r.masked, status: r.status, at: r.changed_at, endedAt: r.ended_at })),
    };
  }

  /** Step 1: send the code to the owner's phone (or email). */
  async requestOtp(u: AuthUser) {
    await this.owner(u.id);
    const me = await this.db.one<any>('SELECT phone, email FROM users WHERE id=$1', [u.id]);
    const dest = me?.phone ?? me?.email;
    if (!dest) throw new BadRequestException('Add a phone number or email to your account first.');
    return { ...(await this.auth.requestOtp(dest, 'payout_change')), sentTo: dest.includes('@') ? dest.replace(/^(.).*(@.*)$/, '$1•••$2') : maskMsisdn(dest) };
  }

  /** Step 2: submit the new account with the code. */
  async change(u: AuthUser, i: { kind: 'mobile_money' | 'bank'; accountRef: string; accountName: string; bankCode?: string; otp: string }, ip?: string) {
    const p = await this.owner(u.id);
    await this.activateDue();
    const pendingNow = await this.db.one('SELECT 1 FROM payout_accounts WHERE professional_id=$1 AND status=\'pending\'', [p.id]);
    if (pendingNow) throw new BadRequestException('A change is already waiting to take effect. Cancel it first, or wait for it to finish.');
    const lock = await this.lock(p.id);
    if (lock) throw new BadRequestException(lock.reason);

    // ---- validate before spending the one-time code ----
    let ref: string, stored: string, provider: string, bankCode: string | null = null;
    const method = i.kind === 'bank' ? 'bank' : 'mpesa';
    await this.methods.assertUsable(method, 'payout');
    if (i.kind === 'mobile_money') {
      const m = normalizeMsisdn(i.accountRef);
      if (!m) throw new BadRequestException('Enter a valid M-Pesa number, e.g. 0712 345 678.');
      ref = m; stored = m; provider = 'M-Pesa';
    } else {
      const bank = bankByCode(i.bankCode);
      const digits = i.accountRef.replace(/[\s-]/g, '');
      if (!bank) throw new BadRequestException('Choose your bank from the list.');
      if (!/^\d{6,20}$/.test(digits)) throw new BadRequestException('A bank account number has 6 to 20 digits.');
      ref = digits; bankCode = bank.code; stored = `${bank.code}:${digits}`; provider = bank.name;
    }
    const me = await this.db.one<any>('SELECT full_name, phone, email FROM users WHERE id=$1', [u.id]);
    if (!namesMatch(i.accountName, me?.full_name, p.display_name, p.business_name))
      throw new BadRequestException(`The account name must match the name on your FundiLink profile (${me?.full_name ?? p.display_name}). If the account is in a business name, add it to your profile first.`);
    const cur = await this.db.one<any>(`SELECT convert_from(account_ref_encrypted,'UTF8') ref FROM payout_accounts WHERE professional_id=$1 AND active`, [p.id]);
    if (cur && cur.ref === stored) throw new BadRequestException('That is already your payout account. Nothing to change.');

    const dest = me?.phone ?? me?.email;
    await this.auth.verifyOtp(dest, 'payout_change', i.otp);

    const cooldown = await this.setting('payout.change_cooldown_hours', 24);
    const immediate = !cur; // the first account never waits
    const masked = maskRef(i.kind, ref);
    const row = await this.db.tx(async (c) => {
      const r = (await c.query(
        `INSERT INTO payout_accounts (professional_id, kind, provider, bank_code, account_ref_encrypted, account_name, masked, active, status, effective_at, name_verified_at, requested_ip, otp_verified_at)
         VALUES ($1,$2,$3,$4,convert_to($5,'UTF8'),$6,$7,$8,$9, CASE WHEN $8 THEN now() ELSE now() + ($10 || ' hours')::interval END, now(), $11, now()) RETURNING *`,
        [p.id, i.kind, provider, bankCode, stored, i.accountName.trim(), masked, immediate, immediate ? 'active' : 'pending', String(cooldown), ip ?? null])).rows[0];
      if (immediate) await this.repointSettlements(c, p.id, r.id);
      await this.audit.log(u, { action: immediate ? 'payout_account.set' : 'payout_account.change_requested', kind: 'professional', id: p.id, before: cur ? { masked: '(hidden)' } : null, after: { provider, masked, accountName: i.accountName.trim(), effectiveAt: r.effective_at }, ip }, c);
      return r;
    });
    await this.notifyOwner(u.id, immediate
      ? ['Payout account saved', `Your payouts will go to ${provider} ${masked}. If this was not you, contact support immediately.`]
      : ['Payout account change requested', `New account ${provider} ${masked} takes over in ${cooldown} hours. Until then payouts go to your current account. Not you? Cancel it in the app now.`]);
    return { ok: true, immediate, effectiveAt: row.effective_at, view: await this.view(u) };
  }

  async cancelPending(u: AuthUser, ip?: string) {
    const p = await this.owner(u.id);
    const r = await this.db.one<any>(`UPDATE payout_accounts SET status='cancelled', ended_at=now(), ended_reason='cancelled by owner' WHERE professional_id=$1 AND status='pending' RETURNING id, masked, provider`, [p.id]);
    if (!r) throw new BadRequestException('There is no pending change to cancel.');
    await this.audit.log(u, { action: 'payout_account.change_cancelled', kind: 'professional', id: p.id, after: { masked: r.masked }, ip });
    await this.notifyOwner(u.id, ['Payout change cancelled', 'Your payout account was not changed.']);
    return this.view(u);
  }

  /** Pending changes whose cool-down is over take over now. Safe to call from anywhere, any number of times. */
  async activateDue() {
    const due = await this.db.query<any>(`SELECT id, professional_id FROM payout_accounts WHERE status='pending' AND effective_at <= now() LIMIT 50`);
    for (const d of due) {
      const done = await this.db.tx(async (c) => {
        const n = (await c.query(`SELECT * FROM payout_accounts WHERE id=$1 AND status='pending' FOR UPDATE`, [d.id])).rows[0];
        if (!n) return null;
        await c.query(`UPDATE payout_accounts SET active=false, status='superseded', ended_at=now(), ended_reason='replaced' WHERE professional_id=$1 AND active`, [d.professional_id]);
        await c.query(`UPDATE payout_accounts SET active=true, status='active' WHERE id=$1`, [d.id]);
        await this.repointSettlements(c, d.professional_id, d.id);
        await this.audit.log(null, { action: 'payout_account.change_activated', kind: 'professional', id: d.professional_id, after: { masked: n.masked, provider: n.provider } }, c);
        return n;
      }).catch((e) => { this.log.warn(`activate ${d.id}: ${e}`); return null; });
      if (done) {
        const owner = await this.db.one<any>('SELECT user_id FROM professional_profiles WHERE id=$1', [d.professional_id]);
        if (owner) await this.notifyOwner(owner.user_id, ['Payout account updated', `Payouts now go to ${done.provider} ${done.masked}.`]);
      }
    }
    return due.length;
  }

  /** Payouts that were waiting (no account yet, or the old one) go to the account that is now live. Ones already being sent are left alone. */
  private async repointSettlements(c: any, proId: string, accountId: string) {
    await c.query(`UPDATE settlements SET payout_account_id=$2 WHERE professional_id=$1 AND status IN ('pending','failed')`, [proId, accountId]);
  }

  private async notifyOwner(userId: string, [title, body]: [string, string]) {
    await this.db.query(`INSERT INTO notifications (user_id, template, title, body, channels) VALUES ($1,'payout_changed',$2,$3,'{in_app,sms,email}')`, [userId, title, body]).catch((e) => this.log.warn(`notify: ${e}`));
  }
}

@Controller('professional')
export class PayoutAccountController {
  constructor(private s: PayoutAccountService) {}
  @Get('payout-account') get(@CurrentUser() u: AuthUser) { return this.s.view(u); }
  @Post('payout-account/otp') otp(@CurrentUser() u: AuthUser) { return this.s.requestOtp(u); }
  @Put('payout-account') change(@CurrentUser() u: AuthUser, @Body() b: unknown, @Req() req: any) {
    return this.s.change(u, parse(z.object({ kind: z.enum(['mobile_money', 'bank']), accountRef: z.string().min(6).max(30), accountName: z.string().min(2).max(80), bankCode: z.string().max(4).optional(), otp: z.string().length(6) }), b), req.ip);
  }
  @Post('payout-account/cancel') cancel(@CurrentUser() u: AuthUser, @Req() req: any) { return this.s.cancelPending(u, req.ip); }
}
