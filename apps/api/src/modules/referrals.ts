import { BadRequestException, Body, Controller, Get, Injectable, Post, Query } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { AuthUser, CurrentUser, Db, Public, parse } from '../common/core.ts';
import { Notifier } from './notifier.ts';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I: codes get read out over the phone
const newCode = () => Array.from({ length: 7 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
const clean = (c: string) => c.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
const firstName = (n?: string | null) => (n ?? 'A friend').trim().split(/\s+/)[0];
const initials = (n?: string | null) => { const p = (n ?? 'Friend').trim().split(/\s+/); return `${p[0]}${p[1] ? ` ${p[1][0]}.` : ''}`; };
const CLAIM_WINDOW_DAYS = 14;

/**
 * Referrals work two ways, and both end in the same row:
 *   1. LINK: the sender shares  https://<site>/r/<CODE>  (or the app deep link). Opening it remembers the code and pre-fills sign-up.
 *   2. CODE: the new user types the code at sign-up, or within 14 days afterwards from Rewards, while they have no booking yet.
 * Rewards are paid only when the referred person completes their first real job (customers: books and completes one; professionals: complete one).
 * Self-referral and double-claiming are impossible (referred_id is UNIQUE and a user's own code is refused).
 */
@Injectable()
export class ReferralService {
  constructor(private db: Db, private notifier: Notifier) {}

  private base() { return (process.env.PUBLIC_WEB_URL ?? 'https://fundilink.app').split(',')[0].trim().replace(/\/$/, ''); }
  linkFor(code: string) { return `${this.base()}/r/${code}`; }

  /** Every user (customer or professional) gets a code the first time it is needed. Reuses the legacy customer code if there is one. */
  async codeFor(userId: string): Promise<string> {
    const have = await this.db.one<{ code: string }>('SELECT code FROM referral_codes WHERE user_id=$1', [userId]);
    if (have) return have.code;
    const legacy = await this.db.one<{ referral_code: string | null }>('SELECT referral_code FROM customer_profiles WHERE user_id=$1', [userId]);
    for (let n = 0; n < 8; n++) {
      const code = n === 0 && legacy?.referral_code ? clean(legacy.referral_code) : newCode();
      const r = await this.db.one<{ code: string }>('INSERT INTO referral_codes (code, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING code', [code, userId]);
      if (r) return r.code;
      const mine = await this.db.one<{ code: string }>('SELECT code FROM referral_codes WHERE user_id=$1', [userId]); // lost a race with ourselves
      if (mine) return mine.code;
    }
    throw new Error('Could not allocate a referral code');
  }

  async lookup(raw: string): Promise<{ userId: string; code: string; firstName: string } | null> {
    const code = clean(raw ?? '');
    if (code.length < 4) return null;
    const r = await this.db.one<any>(
      `SELECT u.id, u.full_name, $1::text code FROM referral_codes rc JOIN users u ON u.id=rc.user_id WHERE rc.code=$1 AND u.status='active'
       UNION ALL SELECT u.id, u.full_name, $1::text FROM customer_profiles cp JOIN users u ON u.id=cp.user_id WHERE upper(cp.referral_code)=$1 AND u.status='active' LIMIT 1`, [code]);
    return r ? { userId: r.id, code, firstName: firstName(r.full_name) } : null;
  }

  async attach(referredId: string, ref: { userId: string; code: string }, source: 'link' | 'code', role: string) {
    if (ref.userId === referredId) throw new BadRequestException('You cannot use your own referral code.');
    const r = await this.db.one('INSERT INTO referrals (referrer_id, referred_id, code, source, referred_role) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (referred_id) DO NOTHING RETURNING id', [ref.userId, referredId, ref.code, source, role]);
    if (r) {
      await this.db.query('UPDATE customer_profiles SET referred_by=$2 WHERE user_id=$1 AND referred_by IS NULL', [referredId, ref.userId]).catch(() => {});
      const who = await this.db.one<any>('SELECT full_name FROM users WHERE id=$1', [referredId]);
      void this.notifier.send(ref.userId, { template: 'referral_joined', title: 'Your referral joined', body: `${firstName(who?.full_name)} signed up with your code. You both get rewarded after their first completed job.`, data: { kind: 'referral' } });
    }
    return !!r;
  }

  /** "I have a code" after sign-up. */
  async claim(u: AuthUser, rawCode: string) {
    const ref = await this.lookup(rawCode);
    if (!ref) throw new BadRequestException('That referral code is not valid.');
    if (ref.userId === u.id) throw new BadRequestException('You cannot use your own referral code.');
    const me = await this.db.one<any>('SELECT created_at FROM users WHERE id=$1', [u.id]);
    if (await this.db.one('SELECT 1 FROM referrals WHERE referred_id=$1', [u.id])) throw new BadRequestException('You already used a referral code.');
    if (Date.now() - new Date(me.created_at).getTime() > CLAIM_WINDOW_DAYS * 86_400_000) throw new BadRequestException(`Referral codes can only be added in your first ${CLAIM_WINDOW_DAYS} days.`);
    const done = await this.db.one(`SELECT 1 FROM bookings WHERE customer_id=$1 AND status IN ('completed','settlement_pending','settled') LIMIT 1`, [u.id]);
    if (done) throw new BadRequestException('Referral codes can only be added before your first completed job.');
    const role = (await this.db.one<any>(`SELECT r.code FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=$1 AND r.code IN ('customer','professional') LIMIT 1`, [u.id]))?.code ?? 'customer';
    await this.attach(u.id, ref, 'code', role);
    return { ok: true, referrerFirstName: ref.firstName };
  }

  async me(u: AuthUser) {
    const code = await this.codeFor(u.id);
    const settings = async (k: string, d: number) => Number((await this.db.one<any>('SELECT value FROM platform_settings WHERE key=$1', [k]))?.value ?? d);
    const [reward, welcome] = await Promise.all([settings('referral.reward_points', 200), settings('referral.welcome_points', 200)]);
    const list = await this.db.query<any>(`SELECT r.referred_role, r.source, r.created_at, r.qualified_at, u.full_name FROM referrals r JOIN users u ON u.id=r.referred_id WHERE r.referrer_id=$1 ORDER BY r.created_at DESC LIMIT 50`, [u.id]);
    const by = await this.db.one<any>(`SELECT u.full_name, r.qualified_at FROM referrals r JOIN users x ON x.id=r.referrer_id JOIN users u ON u.id=r.referrer_id WHERE r.referred_id=$1`, [u.id]);
    const created = (await this.db.one<any>('SELECT created_at FROM users WHERE id=$1', [u.id]))!.created_at;
    const qualified = list.filter((r) => r.qualified_at).length;
    const link = this.linkFor(code);
    return {
      code, link, appLink: `fundilink://auth?ref=${code}`,
      shareMessage: `I use FundiLink to book trusted professionals in Kenya. Join with my link ${link} (or use code ${code}) and we both get ${welcome} reward points after your first completed job.`,
      rewardPoints: reward, welcomePoints: welcome,
      stats: { invited: list.length, qualified, pointsEarned: qualified * reward },
      referrals: list.map((r) => ({ name: initials(r.full_name), role: r.referred_role, via: r.source, joinedAt: r.created_at, status: r.qualified_at ? 'rewarded' : 'joined' })),
      referredBy: by ? { firstName: firstName(by.full_name), rewarded: !!by.qualified_at } : null,
      canClaim: !by && Date.now() - new Date(created).getTime() <= CLAIM_WINDOW_DAYS * 86_400_000,
      claimWindowDays: CLAIM_WINDOW_DAYS,
    };
  }
}

@Controller('referrals')
export class ReferralController {
  constructor(private s: ReferralService) {}
  /** Used by the sign-up form (as the code is typed) and by the /r/<code> link page. Reveals only a first name. */
  @Public() @Get('validate') async validate(@Query('code') code = '') { const r = await this.s.lookup(code); return r ? { valid: true, code: r.code, referrerFirstName: r.firstName } : { valid: false }; }
  @Get('me') me(@CurrentUser() u: AuthUser) { return this.s.me(u); }
  @Post('claim') claim(@CurrentUser() u: AuthUser, @Body() b: unknown) { return this.s.claim(u, parse(z.object({ code: z.string().min(4).max(20) }), b).code); }
}
