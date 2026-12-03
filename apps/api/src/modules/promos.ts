import { BadRequestException, Body, Controller, Get, Injectable, NotFoundException, Param, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { AuthUser, Audit, CurrentUser, Db, Perm, parse } from '../common/core.ts';
import { Notifier } from './notifier.ts';

const Segment = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('people'), userIds: z.array(z.string().uuid()).min(1).max(5000) }),
  z.object({ kind: z.literal('all_customers') }),
  z.object({ kind: z.literal('new_customers') }),                                     // signed up, no completed job yet
  z.object({ kind: z.literal('dormant'), days: z.number().int().min(7).max(365).default(30) }),   // last completed job older than N days
  z.object({ kind: z.literal('county'), county: z.string().min(2) }),
  z.object({ kind: z.literal('professionals_new') }),                                 // professionals with no completed job yet
]);
type SegmentT = z.infer<typeof Segment>;

const Create = z.object({
  code: z.string().min(3).max(24).regex(/^[A-Za-z0-9-]+$/), title: z.string().min(3).max(80), description: z.string().max(240).optional(),
  kind: z.enum(['percent', 'fixed']), value: z.number().int().positive(),                 // percent = basis points (max 50%), fixed = cents
  audience: z.enum(['code', 'public', 'targeted']), segment: Segment.optional(),
  maxRedemptions: z.number().int().positive().optional(), perUserLimit: z.number().int().positive().default(1),
  minSubtotal: z.number().int().min(0).default(0), startsAt: z.string().datetime().optional(), endsAt: z.string().datetime().optional(), notify: z.boolean().default(true),
});

/**
 * Promotions are funded from the platform's margin only (see BookingService.coupon): a promo can never reduce what a professional earns.
 * Audiences: "code" = hidden, anyone with the code; "public" = shown to every customer; "targeted" = shown, and valid, only for the people the admin chose.
 */
@Injectable()
export class PromoService {
  constructor(private db: Db, private audit: Audit, private notifier: Notifier) {}

  async resolveSegment(s: SegmentT): Promise<string[]> {
    const ids = async (sql: string, p: any[] = []) => (await this.db.query<{ id: string }>(sql, p)).map((r) => r.id);
    switch (s.kind) {
      case 'people': return ids(`SELECT id FROM users WHERE id = ANY($1::uuid[]) AND status='active'`, [s.userIds]);
      case 'all_customers': return ids(`SELECT u.id FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id WHERE r.code='customer' AND u.status='active'`);
      case 'new_customers': return ids(`SELECT u.id FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id WHERE r.code='customer' AND u.status='active' AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.customer_id=u.id AND b.status IN ('completed','settlement_pending','settled'))`);
      case 'dormant': return ids(`SELECT u.id FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id WHERE r.code='customer' AND u.status='active' AND EXISTS (SELECT 1 FROM bookings b WHERE b.customer_id=u.id AND b.status IN ('completed','settlement_pending','settled')) AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.customer_id=u.id AND b.created_at > now() - ($1 || ' days')::interval)`, [String(s.days)]);
      case 'county': return ids(`SELECT DISTINCT b.customer_id id FROM bookings b JOIN professional_profiles p ON p.id=b.professional_id WHERE lower(p.county)=lower($1)`, [s.county]);
      case 'professionals_new': return ids(`SELECT p.user_id id FROM professional_profiles p WHERE p.status='active' AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.professional_id=p.id AND b.status IN ('completed','settlement_pending','settled'))`);
    }
  }

  async preview(s: SegmentT) {
    const ids = await this.resolveSegment(s);
    const sample = ids.length ? await this.db.query<any>(`SELECT id, full_name FROM users WHERE id = ANY($1::uuid[]) ORDER BY full_name LIMIT 8`, [ids.slice(0, 200)]) : [];
    return { count: ids.length, sample: sample.map((x) => ({ id: x.id, name: x.full_name })) };
  }

  async people(q: string) {
    const s = q.trim();
    if (s.length < 2) return [];
    const rows = await this.db.query<any>(`SELECT u.id, u.full_name, u.phone, u.email FROM users u WHERE u.status='active' AND (u.full_name ILIKE $1 OR u.phone ILIKE $1 OR u.email ILIKE $1) ORDER BY u.full_name LIMIT 15`, [`%${s}%`]);
    return rows.map((r) => ({ id: r.id, name: r.full_name, hint: r.phone ? `${r.phone.slice(0, 4)}•••${r.phone.slice(-3)}` : r.email ? r.email.replace(/^(.).*(@.*)$/, '$1•••$2') : '' }));
  }

  async create(u: AuthUser, i: z.infer<typeof Create>, ip?: string) {
    if (i.kind === 'percent' && i.value > 5000) throw new BadRequestException('Percent promos are in basis points (5000 = 50% at most).');
    if (i.audience === 'targeted') {
      if (!u.perms.includes('*') && !u.perms.includes('promotions.target')) throw new BadRequestException('You are not allowed to target promotions at chosen people.');
      if (!i.segment) throw new BadRequestException('Choose who this promotion is for.');
    }
    const ids = i.audience === 'targeted' ? await this.resolveSegment(i.segment!) : [];
    if (i.audience === 'targeted' && !ids.length) throw new BadRequestException('That audience has nobody in it right now.');
    const camp = await this.db.tx(async (c) => {
      const row = (await c.query(
        `INSERT INTO promotional_campaigns (code, kind, value, max_redemptions, per_user_limit, starts_at, ends_at, title, description, audience, min_subtotal, created_by)
         VALUES (upper($1),$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
        [i.code, i.kind, i.value, i.maxRedemptions ?? null, i.perUserLimit, i.startsAt ?? null, i.endsAt ?? null, i.title, i.description ?? null, i.audience, i.minSubtotal, u.id])).rows[0];
      if (ids.length) await c.query(`INSERT INTO promotion_audience (campaign_id, user_id) SELECT $1, x FROM unnest($2::uuid[]) x ON CONFLICT DO NOTHING`, [row.id, ids]);
      await this.audit.log(u, { action: 'promotion.create', kind: 'promotion', id: row.code, after: { ...i, audienceSize: ids.length }, ip }, c);
      return row;
    }).catch((e) => { if (e?.code === '23505') throw new BadRequestException('That promo code already exists. Pick another.'); throw e; });
    const notified = i.notify && i.audience !== 'code' ? await this.notify(camp.id) : 0;
    return { ...camp, audienceSize: ids.length, notified };
  }

  /** Tells the audience (the chosen people, or every customer for a public promo) that a promotion is waiting. Once per person. */
  async notify(campaignId: string) {
    const c = await this.db.one<any>('SELECT * FROM promotional_campaigns WHERE id=$1 AND active', [campaignId]);
    if (!c) throw new NotFoundException();
    let userIds: string[];
    if (c.audience === 'targeted') userIds = (await this.db.query<{ user_id: string }>('SELECT user_id FROM promotion_audience WHERE campaign_id=$1 AND notified_at IS NULL', [c.id])).map((r) => r.user_id);
    else if (c.audience === 'public') {
      userIds = await this.resolveSegment({ kind: 'all_customers' });
      await this.db.query(`INSERT INTO promotion_audience (campaign_id, user_id) SELECT $1, x FROM unnest($2::uuid[]) x ON CONFLICT DO NOTHING`, [c.id, userIds]);
      userIds = (await this.db.query<{ user_id: string }>('SELECT user_id FROM promotion_audience WHERE campaign_id=$1 AND notified_at IS NULL', [c.id])).map((r) => r.user_id);
    } else return 0;
    const off = c.kind === 'percent' ? `${Number(c.value) / 100}% off` : `KSh ${(Number(c.value) / 100).toLocaleString('en-KE')} off`;
    const body = `${c.title ?? 'A promotion for you'}: ${off}${c.ends_at ? ` until ${new Date(c.ends_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })}` : ''}. Applied automatically at checkout, or use code ${c.code}.`;
    for (let i = 0; i < userIds.length; i += 200) {
      const chunk = userIds.slice(i, i + 200);
      await this.notifier.send(chunk, { template: 'promotion', title: c.title ?? 'A promotion for you', body, data: { kind: 'promotion', campaignId: c.id, code: c.code } });
      await this.db.query('UPDATE promotion_audience SET notified_at=now() WHERE campaign_id=$1 AND user_id = ANY($2::uuid[])', [c.id, chunk]);
    }
    return userIds.length;
  }

  /** What THIS customer may see and use right now. */
  async mine(u: AuthUser) {
    const rows = await this.db.query<any>(
      `SELECT c.id, c.code, c.title, c.description, c.kind, c.value, c.ends_at, c.min_subtotal, c.audience, c.per_user_limit, c.max_redemptions,
              (SELECT count(*) FROM coupon_redemptions r WHERE r.campaign_id=c.id AND r.user_id=$1)::int used_by_me,
              (SELECT count(*) FROM coupon_redemptions r WHERE r.campaign_id=c.id)::int used_total,
              pa.seen_at
         FROM promotional_campaigns c LEFT JOIN promotion_audience pa ON pa.campaign_id=c.id AND pa.user_id=$1
        WHERE c.active AND (c.starts_at IS NULL OR c.starts_at <= now()) AND (c.ends_at IS NULL OR c.ends_at >= now())
          AND (c.audience='public' OR c.code LIKE 'PUB-%' OR (c.audience='targeted' AND pa.user_id IS NOT NULL))
        ORDER BY (c.audience='targeted') DESC, c.created_at DESC LIMIT 30`, [u.id]);
    return rows
      .filter((r) => r.used_by_me < r.per_user_limit && (r.max_redemptions == null || r.used_total < r.max_redemptions))
      .map((r) => ({ id: r.id, code: r.code, title: r.title ?? (r.kind === 'percent' ? `${Number(r.value) / 100}% off` : `KSh ${Number(r.value) / 100} off`), description: r.description, kind: r.kind, value: Number(r.value), endsAt: r.ends_at, minSubtotal: Number(r.min_subtotal), personal: r.audience === 'targeted', isNew: !r.seen_at }));
  }

  async markSeen(u: AuthUser, id: string) { await this.db.query('UPDATE promotion_audience SET seen_at=COALESCE(seen_at, now()) WHERE campaign_id=$1 AND user_id=$2', [id, u.id]); return { ok: true }; }

  async audience(id: string) {
    return this.db.query<any>(`SELECT u.id, u.full_name name, pa.notified_at, pa.seen_at, EXISTS (SELECT 1 FROM coupon_redemptions r WHERE r.campaign_id=pa.campaign_id AND r.user_id=pa.user_id) redeemed
      FROM promotion_audience pa JOIN users u ON u.id=pa.user_id WHERE pa.campaign_id=$1 ORDER BY u.full_name LIMIT 500`, [id]);
  }
}

@Controller()
export class PromoController {
  constructor(private s: PromoService) {}
  @Get('promotions/mine') mine(@CurrentUser() u: AuthUser) { return this.s.mine(u); }
  @Post('promotions/:id/seen') seen(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.s.markSeen(u, id); }

  @Perm('promotions.write') @Post('admin/promotions/v2') create(@CurrentUser() u: AuthUser, @Body() b: unknown, @Req() req: any) { return this.s.create(u, parse(Create, b), req.ip); }
  @Perm('promotions.write') @Post('admin/promotions/audience-preview') preview(@Body() b: unknown) { return this.s.preview(parse(Segment, b)); }
  @Perm('promotions.write') @Get('admin/promotions/people') people(@Query('q') q = '') { return this.s.people(q); }
  @Perm('promotions.write') @Get('admin/promotions/:id/audience') audience(@Param('id') id: string) { return this.s.audience(id); }
  @Perm('promotions.write') @Post('admin/promotions/:id/notify') notify(@Param('id') id: string) { return this.s.notify(id).then((n) => ({ notified: n })); }
}
