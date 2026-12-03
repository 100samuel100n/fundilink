import { PaymentMethodService } from './paymethods.ts';
import { BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, NotFoundException, Param, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import {
  DEFAULT_ENTITLEMENTS, DEFAULT_PLAN_META, FEATURES, FEATURE_BY_KEY, GROUPS, PLAN_CODES, PLAN_RANK, isOn, limitOf, minPlanFor, planRequiredMessage, resolveEntitlements,
  type Entitlements, type PlanCode,
} from '@fundilink/domain';
import { Audit, AuthUser, CurrentUser, Db, Perm, Public, parse } from '../common/core.ts';
import { Payments } from '../providers/providers.ts';
import { Notifier } from './notifier.ts';

export interface PlanView {
  code: PlanCode; name: string; tagline: string; monthly_amount: number; highlight: boolean; trial_days: number; active: boolean; sort_order: number;
  entitlements: Entitlements;
}
export interface Current {
  plan: PlanCode; name: string; status: 'active' | 'cancelled' | 'free'; source: 'paid' | 'trial' | 'admin_grant' | 'free'; periodEnd: string | null;
  cancelAtEnd: boolean; subscriptionId: string | null; entitlements: Entitlements; monthly_amount: number;
}

/**
 * Plans are DATA: prices, copy and every entitlement live in the database and are editable by an admin.
 * `assert()` is the one place server-side limits are enforced, so the mobile app and the website cannot disagree.
 * Principle: plans buy tools and capacity, never ranking or access to jobs. Nothing is deleted when a plan lapses.
 */
@Injectable()
export class PlansService {
  constructor(private db: Db) {}

  async enforced(): Promise<boolean> {
    const r = await this.db.one<{ value: unknown }>(`SELECT value FROM platform_settings WHERE key='plans.enforce'`);
    return r?.value === undefined ? true : r.value !== false && String(r.value) !== 'false';
  }

  async catalog(includeInactive = false): Promise<PlanView[]> {
    const rows = await this.db.query<any>(`SELECT code, name, monthly_amount, features, tagline, highlight, sort_order, active, trial_days FROM subscription_plans ORDER BY sort_order, monthly_amount`);
    const out: PlanView[] = [];
    for (const code of PLAN_CODES) {
      const r = rows.find((x) => x.code === code); const d = DEFAULT_PLAN_META[code];
      const v: PlanView = {
        code, name: r?.name ?? d.name, tagline: r?.tagline ?? d.tagline, monthly_amount: Number(r?.monthly_amount ?? d.monthlyMinor), highlight: r?.highlight ?? !!d.highlight,
        trial_days: r?.trial_days ?? d.trialDays, active: code === 'free' ? true : r?.active ?? true, sort_order: r?.sort_order ?? d.sort, entitlements: resolveEntitlements(code, r?.features),
      };
      if (includeInactive || v.active) out.push(v);
    }
    return out.sort((a, b) => a.sort_order - b.sort_order);
  }

  private async userProIds(userId: string) { return (await this.db.query<{ id: string }>('SELECT id FROM professional_profiles WHERE user_id=$1', [userId])).map((r) => r.id); }

  async current(userId: string): Promise<Current> {
    const plans = await this.catalog(true);
    const sub = await this.db.one<any>(
      `SELECT s.* FROM subscriptions s
        WHERE (s.user_id=$1 OR s.professional_id IN (SELECT id FROM professional_profiles WHERE user_id=$1))
          AND s.status IN ('active','cancelled') AND s.current_period_end > now()
        ORDER BY CASE s.plan::text WHEN 'business_pro' THEN 2 WHEN 'professional_plus' THEN 1 ELSE 0 END DESC, s.current_period_end DESC LIMIT 1`, [userId]);
    const free = plans.find((p) => p.code === 'free')!;
    if (!sub) return { plan: 'free', name: free.name, status: 'free', source: 'free', periodEnd: null, cancelAtEnd: false, subscriptionId: null, entitlements: free.entitlements, monthly_amount: 0 };
    const p = plans.find((x) => x.code === sub.plan) ?? free;
    return { plan: p.code, name: p.name, status: sub.status, source: sub.source, periodEnd: sub.current_period_end, cancelAtEnd: sub.status === 'cancelled', subscriptionId: sub.id, entitlements: p.entitlements, monthly_amount: p.monthly_amount };
  }

  /** Entitlements for the OWNER of an organisation: a business is covered by its owner's plan. */
  async forOrg(orgId: string): Promise<Current> {
    const o = await this.db.one<{ user_id: string }>(`SELECT user_id FROM organization_members WHERE organization_id=$1 AND role='owner' ORDER BY user_id LIMIT 1`, [orgId]);
    return this.current(o?.user_id ?? '00000000-0000-0000-0000-000000000000');
  }
  /** The business a professional's team belongs to is covered by the professional profile owner. */
  async forPro(professionalId: string): Promise<Current> {
    const o = await this.db.one<{ user_id: string }>('SELECT user_id FROM professional_profiles WHERE id=$1', [professionalId]);
    return this.current(o?.user_id ?? '00000000-0000-0000-0000-000000000000');
  }

  /** Throws a structured 403 { code: 'plan_required', feature, minPlan, limit } the apps turn into an upgrade prompt. `count` = how many the person already has. */
  async assertFor(cur: Current, key: string, count?: number) {
    if (!(await this.enforced())) return;
    const def = FEATURE_BY_KEY[key]; if (!def) return;
    const ok = def.kind === 'limit' && count !== undefined ? count < limitOf(cur.entitlements, key) : isOn(cur.entitlements, key);
    if (ok) return;
    const all = Object.fromEntries((await this.catalog()).map((p) => [p.code, p.entitlements])) as Record<PlanCode, Entitlements>;
    const minPlan = minPlanFor(key, { ...DEFAULT_ENTITLEMENTS, ...all });
    const limit = def.kind === 'limit' ? (limitOf(cur.entitlements, key) === Infinity ? null : (limitOf(cur.entitlements, key) as number)) : null;
    throw new ForbiddenException({ statusCode: 403, error: 'Forbidden', code: 'plan_required', feature: key, label: def.label, minPlan, limit, currentPlan: cur.plan, message: planRequiredMessage(def, limit, minPlan) });
  }
  async assert(userId: string, key: string, count?: number) { await this.assertFor(await this.current(userId), key, count); }
}

@Controller()
export class PlansController {
  constructor(private db: Db, private s: PlansService, private pay: Payments, private audit: Audit, private notify: Notifier, private methods: PaymentMethodService) {}

  @Public() @Get('subscription/plans') async plans() {
    return { plans: await this.s.catalog(), features: FEATURES, groups: GROUPS, enforced: await this.s.enforced(), principles: [
      'Plans buy tools and capacity. They never buy ranking, ratings, verification or access to jobs.',
      'Bookings, protected payments, live tracking, chat and payouts are free for everyone, always.',
      'If a plan ends, nothing is deleted. You keep everything you have; only new additions past the free limit pause.',
      'Cancel any time. Your plan stays active until the end of the period you paid for.',
    ] };
  }

  @Get('subscription/mine') async mine(@CurrentUser() u: AuthUser) {
    const cur = await this.s.current(u.id);
    const one = async (q: string) => Number((await this.db.one<any>(q, [u.id]))?.n ?? 0);
    const usage = {
      services_limit: await one(`SELECT count(*) n FROM professional_services ps JOIN professional_profiles p ON p.id=ps.professional_id WHERE p.user_id=$1`),
      portfolio_limit: await one(`SELECT count(*) n FROM professional_portfolio pf JOIN professional_profiles p ON p.id=pf.professional_id WHERE p.user_id=$1`),
      quotes_per_month: await one(`SELECT count(*) n FROM quotations q JOIN professional_profiles p ON p.id=q.professional_id WHERE p.user_id=$1 AND q.submitted_at >= date_trunc('month', now())`),
      equipment_listings: await one(`SELECT count(*) n FROM equipment_listings e JOIN professional_profiles p ON p.id=e.professional_id WHERE p.user_id=$1 AND e.active`),
      team_members: await one(`SELECT count(*) n FROM business_members m JOIN professional_profiles p ON p.id=m.business_id WHERE p.user_id=$1`),
      business_create: await one(`SELECT count(*) n FROM organization_members WHERE user_id=$1 AND role='owner'`),
    };
    const trial = await this.db.one(`SELECT 1 FROM subscriptions WHERE user_id=$1 AND source='trial' LIMIT 1`, [u.id]);
    const pending = await this.db.one<any>(`SELECT pi.id, pi.status, s.plan FROM payment_intents pi JOIN subscriptions s ON s.id=pi.subject_id WHERE pi.user_id=$1 AND pi.purpose='subscription' AND pi.status='pending' ORDER BY pi.created_at DESC LIMIT 1`, [u.id]);
    return { ...cur, usage, trialUsed: !!trial, pendingPayment: pending ? { intentId: pending.id, plan: pending.plan } : null, enforced: await this.s.enforced() };
  }

  /** Start the plan's free trial: once per person, no card, nothing to cancel. */
  @Post('subscription/trial') async trial(@CurrentUser() u: AuthUser, @Body() b: unknown) {
    const i = parse(z.object({ plan: z.enum(['professional_plus', 'business_pro']) }), b);
    const plan = (await this.s.catalog()).find((p) => p.code === i.plan);
    if (!plan || !plan.active || plan.trial_days <= 0) throw new BadRequestException('This plan has no free trial');
    if (await this.db.one(`SELECT 1 FROM subscriptions WHERE user_id=$1 AND source='trial' LIMIT 1`, [u.id])) throw new BadRequestException('You have already used your free trial');
    const cur = await this.s.current(u.id);
    if (PLAN_RANK[cur.plan] >= PLAN_RANK[i.plan] && cur.status !== 'free') throw new BadRequestException('You already have this plan or better');
    const s = await this.db.one(`INSERT INTO subscriptions (user_id, professional_id, plan, status, source, current_period_end, note) VALUES ($1,(SELECT id FROM professional_profiles WHERE user_id=$1 LIMIT 1),$2,'active','trial', now() + ($3 || ' days')::interval, 'Free trial') RETURNING *`, [u.id, i.plan, String(plan.trial_days)]);
    return { ok: true, subscription: s };
  }

  @Post('subscription/subscribe') async subscribe(@CurrentUser() u: AuthUser, @Body() b: unknown) {
    const i = parse(z.object({ plan: z.enum(['professional_plus', 'business_pro']), method: z.enum(['mpesa', 'card', 'bank']), phone: z.string().optional(), idempotencyKey: z.string().min(16) }), b);
    const dup = await this.db.one('SELECT * FROM payment_intents WHERE idempotency_key=$1', [i.idempotencyKey]);
    if (dup) return dup;
    const plan = (await this.s.catalog()).find((p) => p.code === i.plan);
    if (!plan || !plan.active) throw new BadRequestException('That plan is not available right now');
    const pro = await this.db.one<any>('SELECT id FROM professional_profiles WHERE user_id=$1 LIMIT 1', [u.id]);
    return this.db.tx(async (c) => {
      // renewing or resuming the same plan reuses its row, so one plan is one subscription for ever
      let sub = (await c.query(`SELECT * FROM subscriptions WHERE user_id=$1 AND plan=$2 ORDER BY current_period_end DESC LIMIT 1`, [u.id, i.plan])).rows[0];
      if (sub) await c.query(`UPDATE subscriptions SET cancel_requested_at=NULL, professional_id=COALESCE(professional_id,$2) WHERE id=$1`, [sub.id, pro?.id ?? null]);
      else sub = (await c.query(`INSERT INTO subscriptions (user_id, professional_id, plan, status, source, current_period_end) VALUES ($1,$2,$3,'past_due','paid', now()) RETURNING *`, [u.id, pro?.id ?? null, i.plan])).rows[0];
      const pi = (await c.query(`INSERT INTO payment_intents (user_id, idempotency_key, provider, method, amount, status, purpose, subject_id) VALUES ($1,$2,$3,$4,$5,'pending','subscription',$6) RETURNING *`, [u.id, i.idempotencyKey, this.pay.forMethod(i.method).name, i.method, plan.monthly_amount, sub.id])).rows[0];
      await c.query(`INSERT INTO subscription_invoices (subscription_id, amount, period_start, period_end, payment_intent_id) VALUES ($1,$2,now(), now()+interval '1 month',$3)`, [sub.id, plan.monthly_amount, pi.id]);
      await this.methods.assertUsable(i.method, 'collect', Number(plan.monthly_amount));
      const r = await this.pay.forMethod(i.method).charge({ intentId: pi.id, idempotencyKey: i.idempotencyKey, amount: Number(plan.monthly_amount), currency: 'KES', method: i.method, phone: i.phone, reference: `SUB-${sub.id.slice(0, 8)}` });
      await c.query('UPDATE payment_intents SET provider_ref=$2, instructions=$3 WHERE id=$1', [pi.id, r.providerRef, r.instructions ? JSON.stringify(r.instructions) : null]);
      return { ...pi, provider_ref: r.providerRef, instructions: r.instructions ?? null };
    });
  }

  @Post('subscription/cancel') async cancel(@CurrentUser() u: AuthUser) {
    await this.db.query(`UPDATE subscriptions SET status='cancelled', cancel_requested_at=now() WHERE (user_id=$1 OR professional_id IN (SELECT id FROM professional_profiles WHERE user_id=$1)) AND status='active' AND source<>'admin_grant'`, [u.id]);
    return { ok: true, note: 'Your plan stays active until the end of the period you paid for. Nothing is deleted.' };
  }
  @Post('subscription/resume') async resume(@CurrentUser() u: AuthUser) {
    await this.db.query(`UPDATE subscriptions SET status='active', cancel_requested_at=NULL WHERE (user_id=$1 OR professional_id IN (SELECT id FROM professional_profiles WHERE user_id=$1)) AND status='cancelled' AND current_period_end > now()`, [u.id]);
    return { ok: true };
  }

  /* ------------------------------------------------ admin: full control ------------------------------------------------ */
  @Perm('subscriptions.write') @Get('admin/plans') async adminPlans() {
    const subs = await this.db.query(`SELECT s.id, s.plan, s.status, s.source, s.current_period_end, s.note, s.created_at, u.id user_id, u.full_name, u.phone, u.email
      FROM subscriptions s LEFT JOIN users u ON u.id = COALESCE(s.user_id, (SELECT user_id FROM professional_profiles WHERE id=s.professional_id)) ORDER BY s.created_at DESC LIMIT 300`);
    const [mrr] = await this.db.query(`SELECT COALESCE(sum(sp.monthly_amount),0)::bigint mrr, count(*)::int paying FROM subscriptions s JOIN subscription_plans sp ON sp.code=s.plan WHERE s.status IN ('active','cancelled') AND s.source='paid' AND s.current_period_end > now()`);
    return { plans: await this.s.catalog(true), features: FEATURES, groups: GROUPS, enforced: await this.s.enforced(), subscriptions: subs, mrr: mrr.mrr, paying: mrr.paying };
  }

  @Perm('subscriptions.write') @Put('admin/plans/:code') async editPlan(@CurrentUser() u: AuthUser, @Param('code') code: string, @Body() b: unknown) {
    const i = parse(z.object({ code: z.enum(['free', 'professional_plus', 'business_pro']), name: z.string().min(2).max(40).optional(), tagline: z.string().max(120).optional(), monthlyAmount: z.number().int().nonnegative().optional(),
      highlight: z.boolean().optional(), active: z.boolean().optional(), trialDays: z.number().int().min(0).max(60).optional(), features: z.record(z.union([z.boolean(), z.number()])).optional(), reason: z.string().min(5) }), { ...(b as object), code });
    if (i.code === 'free' && (i.monthlyAmount ?? 0) > 0) throw new BadRequestException('The free plan stays free');
    const prev = await this.db.one('SELECT * FROM subscription_plans WHERE code=$1::plan_code', [i.code]);
    if (!prev) throw new NotFoundException();
    const features = i.features ? resolveEntitlements(i.code, { ...(prev.features ?? {}), ...i.features }) : null;
    // store only what differs from defaults would hide changes later; store the full resolved set so what admin sees is what runs
    await this.db.query(`UPDATE subscription_plans SET name=COALESCE($2,name), tagline=COALESCE($3,tagline), monthly_amount=COALESCE($4,monthly_amount), highlight=COALESCE($5,highlight),
        active=CASE WHEN code='free' THEN true ELSE COALESCE($6,active) END, trial_days=COALESCE($7,trial_days), features=COALESCE($8::jsonb, features) WHERE code=$1::plan_code`,
      [i.code, i.name ?? null, i.tagline ?? null, i.monthlyAmount ?? null, i.highlight ?? null, i.active ?? null, i.trialDays ?? null, features ? JSON.stringify(features) : null]);
    await this.audit.log(u, { action: 'plan.change', kind: 'subscription_plan', id: i.code, before: prev, after: i, reason: i.reason });
    return { ok: true };
  }

  @Perm('subscriptions.write') @Put('admin/plans-enforcement') async enforcement(@CurrentUser() u: AuthUser, @Body() b: unknown) {
    const i = parse(z.object({ enforce: z.boolean(), reason: z.string().min(5) }), b);
    await this.db.query(`INSERT INTO platform_settings (key, value) VALUES ('plans.enforce', $1::jsonb) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()`, [JSON.stringify(i.enforce)]);
    await this.audit.log(u, { action: 'plan.enforcement', kind: 'platform_settings', id: 'plans.enforce', after: i, reason: i.reason });
    return { ok: true };
  }

  /** Give (or take away) a plan for a person: comps, support gestures, partners. Looked up by phone or email. */
  @Perm('subscriptions.write') @Post('admin/subscriptions/grant') async grant(@CurrentUser() u: AuthUser, @Body() b: unknown) {
    const i = parse(z.object({ identifier: z.string().min(5), plan: z.enum(['professional_plus', 'business_pro']), days: z.number().int().min(1).max(3650), reason: z.string().min(5) }), b);
    const t = await this.db.one<any>('SELECT id, full_name FROM users WHERE phone=$1 OR lower(email)=lower($1) LIMIT 1', [i.identifier.trim()]);
    if (!t) throw new NotFoundException('No account with that phone or email');
    const s = await this.db.one(`INSERT INTO subscriptions (user_id, professional_id, plan, status, source, granted_by, note, current_period_end) VALUES ($1,(SELECT id FROM professional_profiles WHERE user_id=$1 LIMIT 1),$2,'active','admin_grant',$3,$4, now() + ($5 || ' days')::interval) RETURNING *`,
      [t.id, i.plan, u.id, i.reason, String(i.days)]);
    await this.audit.log(u, { action: 'plan.grant', kind: 'subscription', id: s.id, after: i, reason: i.reason });
    await this.notify.send(t.id, { template: 'plan_granted', title: 'A plan was added to your account', body: `You now have ${DEFAULT_PLAN_META[i.plan].name} for ${i.days} days, with our compliments.`, data: {} }).catch(() => {});
    return { ok: true };
  }
  @Perm('subscriptions.write') @Post('admin/subscriptions/revoke') async revoke(@CurrentUser() u: AuthUser, @Body() b: unknown) {
    const i = parse(z.object({ id: z.string().uuid(), reason: z.string().min(5) }), b);
    const prev = await this.db.one('SELECT * FROM subscriptions WHERE id=$1', [i.id]); if (!prev) throw new NotFoundException();
    await this.db.query(`UPDATE subscriptions SET status='cancelled', current_period_end = LEAST(current_period_end, now()), note=COALESCE(note,'') || ' | ended by admin: ' || $2 WHERE id=$1`, [i.id, i.reason]);
    await this.audit.log(u, { action: 'plan.revoke', kind: 'subscription', id: i.id, before: prev, reason: i.reason });
    return { ok: true };
  }
}
