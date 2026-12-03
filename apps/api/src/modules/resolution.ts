import { BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, Logger, NotFoundException, Param, Post, Put, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { activePenalty, canOpenDispute, claimRisk, DEFAULT_FAULT_MATRIX, DISPUTE_RULES, effectiveRating, FAULTS, Fault, planResolution, standingFor } from '@fundilink/domain';
import { Audit, AuthUser, CurrentUser, Db, Perm, parse, postLedger } from '../common/core.ts';
import { BookingService } from './bookings.ts';
import { Notifier } from './notifier.ts';
import { PaymentService } from './payments.ts';

const kes = (c: number) => `KSh ${(c / 100).toLocaleString('en-KE')}`;
const CATEGORIES = ['not_done', 'poor_quality', 'damage', 'no_show', 'overcharge', 'unsafe', 'conduct', 'other'] as const;
const OPENABLE = ['in_progress', 'awaiting_completion', 'completed', 'settlement_pending', 'settled'];
const FAULT = z.enum(FAULTS as [Fault, ...Fault[]]);

/**
 * The resolution centre. One workflow for every "this went wrong":
 *   customer opens a claim -> professional has 48 h to answer/offer a fix -> customer accepts (settled by agreement, no staff time)
 *   or it goes to a reviewer -> reviewer picks a FAULT LEVEL (refund %, penalty points and platform goodwill follow from it, any
 *   override needs a written reason) -> money moves through the ledger -> reputation and the customer's claim history are updated
 *   -> the professional may appeal once, to a different officer.
 */
@Injectable()
export class ResolutionService {
  private log = new Logger('Resolution');
  constructor(private db: Db, private audit: Audit, private notifier: Notifier, private bookings: BookingService, private pay: PaymentService) {
    this.pay.onDisputeRefund = (id) => void this.afterRefund(id).catch((e) => this.log.error(`after refund ${id}: ${e}`));
  }

  private async setting<T>(key: string, d: T): Promise<T> { const r = await this.db.one<any>('SELECT value FROM platform_settings WHERE key=$1', [key]); return r ? (r.value as T) : d; }
  private async event(disputeId: string, actor: { id: string | null; role: string }, kind: string, note?: string, data?: unknown) {
    await this.db.query('INSERT INTO dispute_events (dispute_id, actor_id, actor_role, kind, note, data) VALUES ($1,$2,$3,$4,$5,$6)', [disputeId, actor.id, actor.role, kind, note ?? null, data ? JSON.stringify(data) : null]);
  }
  private roleOf(u: AuthUser, d: any, proUserIds: string[]) { return u.id === d.customer_id ? 'customer' : proUserIds.includes(u.id) ? 'professional' : 'staff'; }

  /* ------------------------------------ opening ------------------------------------ */
  async open(u: AuthUser, i: { bookingId: string; category: typeof CATEGORIES[number]; description: string; desiredOutcome: 'refund' | 'partial_refund' | 'rework' | 'other'; requestedAmount?: number; evidenceKeys: string[] }, ip?: string) {
    const b = await this.db.one<any>('SELECT * FROM bookings WHERE id=$1', [i.bookingId]);
    if (!b || b.customer_id !== u.id) throw new NotFoundException();
    if (!OPENABLE.includes(b.status)) throw new BadRequestException('A problem can be raised once the work has started and until about two weeks after it is finished.');
    if (['completed', 'settlement_pending', 'settled'].includes(b.status) && !canOpenDispute(b.updated_at ? new Date(b.updated_at) : null, new Date(), await this.setting('resolution.open_window_days', DISPUTE_RULES.openWindowDays)))
      throw new BadRequestException('The window to raise a problem on this job has closed. Contact support if it is urgent.');
    if (await this.db.one(`SELECT 1 FROM disputes WHERE booking_id=$1 AND stage NOT IN ('resolved','closed')`, [b.id])) throw new BadRequestException('There is already an open problem on this booking.');

    const stats = await this.db.one<any>(`SELECT count(*)::int claims, count(*) FILTER (WHERE fault='customer')::int not_upheld FROM disputes d JOIN bookings x ON x.id=d.booking_id WHERE x.customer_id=$1 AND d.created_at > now() - interval '180 days'`, [u.id]);
    const risk = claimRisk({ claims180: stats?.claims ?? 0, notUpheld180: stats?.not_upheld ?? 0 });
    if (risk === 'restricted' && i.evidenceKeys.length === 0) throw new BadRequestException('Please add at least one photo or document as evidence so we can review your claim quickly.');

    const paidRow = await this.db.one<any>(`SELECT COALESCE((SELECT SUM(amount) FROM payment_intents WHERE booking_id=$1 AND purpose IN ('booking','addon') AND status='succeeded'),0)::bigint paid,
        COALESCE((SELECT SUM(amount) FROM refunds WHERE booking_id=$1 AND status IN ('requested','approved','processed')),0)::bigint refunded`, [b.id]);
    const paid = Math.max(0, Number(paidRow!.paid) - Number(paidRow!.refunded));
    const fundsState = b.payment_mode !== 'escrow' ? 'direct' : ['settlement_pending', 'settled'].includes(b.status) ? 'paid_out' : 'held';
    const hours = await this.setting<number>('resolution.pro_response_hours', DISPUTE_RULES.professionalResponseHours);
    let id = '';
    await this.db.tx(async (c) => {
      const d = (await c.query(
        `INSERT INTO disputes (booking_id, opened_by, reason, category, description, desired_outcome, requested_amount, paid_amount, funds_state, booking_status_before, stage, response_due_at, resolution_due_at, risk_note)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'awaiting_professional', now() + ($11 || ' hours')::interval, now() + ($12 || ' days')::interval, $13) RETURNING id`,
        [b.id, u.id, i.description.slice(0, 200), i.category, i.description, i.desiredOutcome, i.requestedAmount ?? null, paid, fundsState, b.status, hours, DISPUTE_RULES.staffResolutionDays, risk === 'normal' ? null : `Customer claim risk: ${risk}`])).rows[0];
      id = d.id;
      for (const k of i.evidenceKeys) await c.query('INSERT INTO dispute_evidence (dispute_id, submitted_by, storage_key) VALUES ($1,$2,$3)', [id, u.id, k]);
      // While the claim is open the money is frozen: the booking leaves the auto-confirm and payout paths.
      if (['in_progress', 'awaiting_completion', 'completed'].includes(b.status)) await this.bookings.move(c, b.id, 'disputed', 'customer', u.id, { reason: i.description.slice(0, 200) });
      await this.audit.log(u, { action: 'dispute.open', kind: 'dispute', id, after: { bookingId: b.id, category: i.category, risk }, ip }, c);
    });
    await this.event(id, { id: u.id, role: 'customer' }, 'opened', i.description, { category: i.category, desired: i.desiredOutcome, evidence: i.evidenceKeys.length });
    void this.notifier.send(await this.notifier.proUsers(b.professional_id), { template: 'dispute_opened', title: 'A customer raised a problem', body: `Booking ${b.reference}: please respond within ${hours} hours. You can explain, add photos and offer a fix or partial refund.`, data: { kind: 'dispute', disputeId: id, bookingId: b.id } }).catch(() => {});
    return { id, stage: 'awaiting_professional', respondBy: new Date(Date.now() + hours * 3_600_000).toISOString() };
  }

  /* ------------------------------------ reading ------------------------------------ */
  private async load(u: AuthUser, id: string) {
    const d = await this.db.one<any>(`SELECT d.*, b.reference, b.customer_id, b.professional_id, b.professional_net, b.total booking_total, pp.display_name pro_name, split_part(cu.full_name,' ',1) customer_first
        FROM disputes d JOIN bookings b ON b.id=d.booking_id JOIN professional_profiles pp ON pp.id=b.professional_id JOIN users cu ON cu.id=b.customer_id WHERE d.id=$1`, [id]);
    if (!d) throw new NotFoundException();
    const proUsers = await this.notifier.proUsers(d.professional_id);
    const role = this.roleOf(u, d, proUsers);
    if (role === 'staff' && !u.perms.includes('disputes.resolve') && !u.perms.includes('*') && !u.perms.includes('trust.view')) throw new NotFoundException();
    return { d, role, proUsers };
  }
  async view(u: AuthUser, id: string) {
    const { d, role } = await this.load(u, id);
    const events = await this.db.query<any>(`SELECT e.id, e.actor_role, e.kind, e.note, e.data, e.created_at FROM dispute_events e WHERE e.dispute_id=$1 ORDER BY e.id`, [id]);
    const evidence = await this.db.query<any>(`SELECT id, submitted_by, note, storage_key, created_at, (submitted_by=$2) mine FROM dispute_evidence WHERE dispute_id=$1 ORDER BY created_at`, [id, u.id]);
    const out: any = {
      id: d.id, bookingId: d.booking_id, reference: d.reference, role, stage: d.stage, category: d.category, description: d.description, desiredOutcome: d.desired_outcome, requestedAmount: d.requested_amount,
      paid: Number(d.paid_amount ?? 0), proName: d.pro_name, customerName: d.customer_first, respondBy: d.response_due_at, respondedAt: d.responded_at, proStatement: d.pro_statement, proOffer: d.pro_offer,
      fault: d.fault, customerRefund: d.customer_refund, goodwillCredit: d.goodwill_credit, resolution: d.resolution, resolvedAt: d.resolved_at, appealStatus: d.appeal_status, appealBy: d.resolved_at ? new Date(new Date(d.resolved_at).getTime() + DISPUTE_RULES.appealDays * 86_400_000).toISOString() : null,
      createdAt: d.created_at, events, evidence,
      canRespond: role === 'professional' && ['awaiting_professional', 'negotiating'].includes(d.stage) && !d.responded_at,
      canAnswerOffer: role === 'customer' && d.stage === 'negotiating' && !!d.pro_offer,
      canConfirmRework: role === 'customer' && d.stage === 'rework',
      canAppeal: role === 'professional' && d.stage === 'resolved' && Number(d.penalty_points ?? 0) > 0 && !d.appeal_status && d.resolved_at && Date.now() - new Date(d.resolved_at).getTime() < DISPUTE_RULES.appealDays * 86_400_000,
    };
    if (role === 'staff') {
      out.paidState = d.funds_state; out.riskNote = d.risk_note; out.penaltyPoints = d.penalty_points; out.overrideReason = d.override_reason; out.agreedByBoth = d.agreed_by_both;
      out.plans = await this.plans(d);
      out.customerHistory = await this.db.one<any>(`SELECT count(*)::int claims, count(*) FILTER (WHERE fault='customer')::int not_upheld, count(*) FILTER (WHERE fault IS NOT NULL AND fault NOT IN ('customer','none'))::int upheld FROM disputes x JOIN bookings y ON y.id=x.booking_id WHERE y.customer_id=$1 AND x.id<>$2`, [d.customer_id, d.id]);
      out.professionalStanding = await this.standing(d.professional_id);
    }
    return out;
  }
  private async plans(d: any) {
    const cap = await this.setting<number>('resolution.goodwill_cap_minor', 100000);
    return FAULTS.map((f) => ({ ...planResolution({ paid: Number(d.paid_amount ?? 0), fault: f, goodwillCap: cap }), ...DEFAULT_FAULT_MATRIX[f] }));
  }
  async mine(u: AuthUser) {
    const rows = await this.db.query<any>(`SELECT d.id, d.stage, d.category, d.created_at, d.response_due_at, d.fault, d.customer_refund, b.reference, (b.customer_id=$1) AS as_customer
        FROM disputes d JOIN bookings b ON b.id=d.booking_id WHERE b.customer_id=$1 OR b.professional_id IN (SELECT id FROM professional_profiles WHERE user_id=$1) OR b.professional_id IN (SELECT business_id FROM business_members WHERE user_id=$1)
        ORDER BY d.created_at DESC LIMIT 100`, [u.id]);
    return rows;
  }
  async queue(q: { stage?: string }) {
    return this.db.query<any>(`SELECT d.id, d.stage, d.status, d.category, d.created_at, d.response_due_at, d.resolution_due_at, d.paid_amount, d.funds_state, d.risk_note, d.appeal_status, b.reference, pp.display_name pro_name, split_part(cu.full_name,' ',1) customer_first,
        (d.resolution_due_at < now()) overdue FROM disputes d JOIN bookings b ON b.id=d.booking_id JOIN professional_profiles pp ON pp.id=b.professional_id JOIN users cu ON cu.id=b.customer_id
        WHERE ($1::text IS NULL AND d.stage NOT IN ('resolved','closed') OR d.stage=$1) ORDER BY (d.appeal_status='requested') DESC, d.resolution_due_at LIMIT 300`, [q.stage ?? null]);
  }

  /* ------------------------------------ the two parties ------------------------------------ */
  async respond(u: AuthUser, id: string, i: { statement: string; offer?: { kind: 'refund' | 'rework'; amount?: number; note?: string }; evidenceKeys: string[] }) {
    const { d, role } = await this.load(u, id);
    if (role !== 'professional') throw new ForbiddenException();
    if (!['awaiting_professional', 'negotiating'].includes(d.stage) || d.responded_at) throw new BadRequestException('This problem is no longer waiting for your response.');
    if (i.offer?.kind === 'refund') {
      if (!i.offer.amount || i.offer.amount <= 0 || i.offer.amount > Number(d.paid_amount ?? 0)) throw new BadRequestException('A refund offer must be more than zero and no more than the customer paid.');
    }
    await this.db.tx(async (c) => {
      await c.query(`UPDATE disputes SET responded_at=now(), pro_statement=$2, pro_offer=$3, stage=$4 WHERE id=$1`, [id, i.statement, i.offer ? JSON.stringify(i.offer) : null, i.offer ? 'negotiating' : 'under_review']);
      for (const k of i.evidenceKeys) await c.query('INSERT INTO dispute_evidence (dispute_id, submitted_by, storage_key) VALUES ($1,$2,$3)', [id, u.id, k]);
    });
    await this.event(id, { id: u.id, role: 'professional' }, i.offer ? 'offer' : 'responded', i.statement, i.offer);
    void this.notifier.send(d.customer_id, { template: 'dispute_response', title: i.offer ? 'The professional made you an offer' : 'The professional responded', body: `Booking ${d.reference}: open the problem to read the response${i.offer ? ' and accept or decline the offer' : ''}.`, data: { kind: 'dispute', disputeId: id } }).catch(() => {});
    return this.view(u, id);
  }
  async answerOffer(u: AuthUser, id: string, accept: boolean, note?: string) {
    const { d, role } = await this.load(u, id);
    if (role !== 'customer' || d.stage !== 'negotiating' || !d.pro_offer) throw new BadRequestException('There is no offer to answer.');
    const offer = d.pro_offer as { kind: 'refund' | 'rework'; amount?: number; note?: string };
    if (!accept) {
      await this.db.query(`UPDATE disputes SET stage='under_review' WHERE id=$1`, [id]);
      await this.event(id, { id: u.id, role: 'customer' }, 'offer_declined', note);
      return this.view(u, id);
    }
    await this.event(id, { id: u.id, role: 'customer' }, 'offer_accepted', note);
    if (offer.kind === 'rework') {
      await this.db.query(`UPDATE disputes SET stage='rework', response_due_at = now() + interval '7 days' WHERE id=$1`, [id]);
      void this.notifier.send(await this.notifier.proUsers(d.professional_id), { template: 'dispute_rework', title: 'Rework agreed', body: `Booking ${d.reference}: the customer accepted your offer to fix the work. Complete it within 7 days.`, data: { kind: 'dispute', disputeId: id } }).catch(() => {});
      return this.view(u, id);
    }
    // Agreed refund: settled between the two of them. No fault is recorded (the professional put it right), so no penalty.
    await this.finishResolution(d, { by: null, fault: 'none', refund: Number(offer.amount), goodwill: 0, text: `Agreed between customer and professional: refund of ${kes(Number(offer.amount))}.`, agreed: true });
    return this.view(u, id);
  }
  async confirmRework(u: AuthUser, id: string, fixed: boolean) {
    const { d, role } = await this.load(u, id);
    if (role !== 'customer' || d.stage !== 'rework') throw new BadRequestException();
    if (!fixed) { await this.db.query(`UPDATE disputes SET stage='under_review' WHERE id=$1`, [id]); await this.event(id, { id: u.id, role: 'customer' }, 'rework_rejected'); return this.view(u, id); }
    await this.finishResolution(d, { by: null, fault: 'none', refund: 0, goodwill: 0, text: 'The professional redid the work and the customer confirmed it is fixed.', agreed: true });
    return this.view(u, id);
  }
  async addEvidence(u: AuthUser, id: string, keys: string[], note?: string) {
    const { d, role } = await this.load(u, id);
    if (role === 'staff' || ['resolved', 'closed'].includes(d.stage)) throw new BadRequestException();
    for (const k of keys) await this.db.query('INSERT INTO dispute_evidence (dispute_id, submitted_by, storage_key, note) VALUES ($1,$2,$3,$4)', [id, u.id, k, note ?? null]);
    await this.event(id, { id: u.id, role }, 'evidence', note, { count: keys.length });
    return { ok: true };
  }

  /* ------------------------------------ staff decision ------------------------------------ */
  async resolve(u: AuthUser, id: string, i: { fault: Fault; refundOverride?: number; overrideReason?: string; resolution: string }, ip?: string) {
    const { d, role } = await this.load(u, id);
    if (role !== 'staff' || (!u.perms.includes('disputes.resolve') && !u.perms.includes('*'))) throw new ForbiddenException();
    if (['resolved', 'closed'].includes(d.stage) || d.stage === 'awaiting_refund') throw new BadRequestException('This problem is already decided.');
    const cap = await this.setting<number>('resolution.goodwill_cap_minor', 100000);
    const plan = planResolution({ paid: Number(d.paid_amount ?? 0), fault: i.fault, refundOverride: i.refundOverride ?? null, goodwillCap: cap });
    if (plan.overridden && !(i.overrideReason && i.overrideReason.trim().length >= 10)) throw new BadRequestException('You changed the refund from the standard for this fault level. Write why (at least 10 characters).');
    if (d.funds_state === 'direct' && plan.customerRefund > 0) throw new BadRequestException('This job was paid directly to the professional; there is nothing held to refund. Record the fault and the professional will be asked to refund.');
    await this.audit.log(u, { action: 'dispute.resolve', kind: 'dispute', id, before: { stage: d.stage }, after: { fault: i.fault, refund: plan.customerRefund, goodwill: plan.goodwillCredit, overridden: plan.overridden }, reason: i.resolution, ip });
    await this.finishResolution(d, { by: u, fault: i.fault, refund: plan.customerRefund, goodwill: plan.goodwillCredit, text: i.resolution, override: plan.overridden ? i.overrideReason : undefined, points: plan.penaltyPoints, reviewCounts: plan.reviewCounts });
    return this.view(u, id);
  }

  /** Records the decision, starts the refund, and finishes (booking, penalty, review, goodwill) once the money has moved. */
  private async finishResolution(d: any, x: { by: AuthUser | null; fault: Fault; refund: number; goodwill: number; text: string; override?: string; points?: number; reviewCounts?: boolean; agreed?: boolean }) {
    const points = x.points ?? 0;
    await this.db.query(`UPDATE disputes SET fault=$2, customer_refund=$3, goodwill_credit=$4, penalty_points=$5, override_reason=$6, resolution=$7, agreed_by_both=$8, assigned_to=COALESCE($9, assigned_to),
        stage = $10, status = (CASE WHEN $2 = 'customer' THEN 'resolved_professional' WHEN $3 >= COALESCE(paid_amount,0) AND $3 > 0 THEN 'resolved_customer' WHEN $3 > 0 THEN 'resolved_split' ELSE 'resolved_professional' END)::dispute_status, refund_amount=$3
        WHERE id=$1`, [d.id, x.fault, x.refund, x.goodwill, points, x.override ?? null, x.text, !!x.agreed, x.by?.id ?? null, 'awaiting_refund']);
    await this.event(d.id, x.by ? { id: x.by.id, role: 'staff' } : { id: null, role: 'system' }, 'decided', x.text, { fault: x.fault, refund: x.refund, goodwill: x.goodwill, points });
    if (x.refund > 0) {
      await this.pay.issueDisputeRefund({ disputeId: d.id, bookingId: d.booking_id, amount: x.refund, reason: `Dispute ${d.reference}: ${x.text}`.slice(0, 250), customerId: d.customer_id });
      // instant providers finish inside issueDisputeRefund (hook); slow ones (M-Pesa reversal) finish through the hook later
      await this.afterRefund(d.id);
    } else await this.complete(d.id);
  }
  private async afterRefund(disputeId: string) {
    const st = await this.pay.disputeRefundsPending(disputeId);
    if (st.total > 0 && st.open === 0) await this.complete(disputeId);
  }

  /** Everything that follows once any refund has been paid. Safe to call twice. */
  private async complete(disputeId: string) {
    const d = await this.db.one<any>(`SELECT d.*, b.reference, b.status booking_status, b.customer_id, b.professional_id FROM disputes d JOIN bookings b ON b.id=d.booking_id WHERE d.id=$1`, [disputeId]);
    if (!d || d.stage === 'resolved') return;
    const claimed = await this.db.one(`UPDATE disputes SET stage='resolved', resolved_at=now() WHERE id=$1 AND stage IN ('awaiting_refund','under_review','negotiating','rework','awaiting_professional') RETURNING id`, [disputeId]);
    if (!claimed) return;
    const refund = Number(d.customer_refund ?? 0), paid = Number(d.paid_amount ?? 0);
    // booking: held money -> either all of it went back, or the rest now flows to the professional through the normal settlement
    if (d.booking_status === 'disputed') {
      await this.db.tx((c) => this.bookings.move(c, d.booking_id, refund >= paid && paid > 0 ? 'refunded' : 'completed', 'admin', null, { reason: 'Dispute resolved' })).catch((e) => this.log.warn(`booking after dispute ${disputeId}: ${e.message}`));
    }
    // reputation
    if (Number(d.penalty_points) > 0) {
      await this.db.query(`INSERT INTO professional_incidents (professional_id, dispute_id, booking_id, kind, points, note, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [d.professional_id, d.id, d.booking_id, d.fault === 'fraud' ? 'fraud' : 'dispute_upheld', d.penalty_points, `${DEFAULT_FAULT_MATRIX[d.fault as Fault]?.label ?? d.fault}: ${String(d.resolution ?? '').slice(0, 200)}`, d.assigned_to]);
    }
    if (d.fault === 'customer') {
      await this.db.query(`UPDATE reviews SET counts_in_rating=false, dispute_note='The claim behind this review was reviewed and not upheld.' WHERE booking_id=$1`, [d.booking_id]);
    }
    await this.recomputeRating(d.professional_id);
    await this.recomputeStanding(d.professional_id);
    await this.recomputeClaimRisk(d.customer_id);
    // goodwill credit, funded by the platform (never by the professional)
    let goodwillCode: string | null = null;
    if (Number(d.goodwill_credit) > 0 && (await this.db.one<any>('SELECT claim_risk FROM users WHERE id=$1', [d.customer_id]))?.claim_risk !== 'restricted') goodwillCode = await this.grantGoodwill(d);
    await this.event(d.id, { id: null, role: 'system' }, 'completed', undefined, { goodwillCode });
    const body = (who: 'c' | 'p') => who === 'c'
      ? `Booking ${d.reference}: ${refund > 0 ? `${kes(refund)} is being refunded to you` : 'no refund was due'}${goodwillCode ? `, and we added a ${kes(Number(d.goodwill_credit))} credit (code ${goodwillCode}) for next time` : ''}.`
      : `Booking ${d.reference}: the problem was resolved${refund > 0 ? ` with a ${kes(refund)} refund to the customer` : ' with no refund'}. ${Number(d.penalty_points) > 0 ? 'It counts toward your quality standing. You can appeal within 7 days.' : 'No penalty.'}`;
    void this.notifier.send(d.customer_id, { template: 'dispute_resolved', title: 'Your problem was resolved', body: body('c'), data: { kind: 'dispute', disputeId: d.id } }).catch(() => {});
    void this.notifier.send(await this.notifier.proUsers(d.professional_id), { template: 'dispute_resolved', title: 'A problem was resolved', body: body('p'), data: { kind: 'dispute', disputeId: d.id } }).catch(() => {});
  }

  private async grantGoodwill(d: any) {
    const code = `SORRY-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    await this.db.tx(async (c) => {
      const row = (await c.query(`INSERT INTO promotional_campaigns (code, kind, value, max_redemptions, per_user_limit, ends_at, title, description, audience, min_subtotal, created_by)
        VALUES ($1,'fixed',$2,1,1, now() + interval '90 days', 'Our apology: credit from FundiLink', 'Platform credit after a problem on a booking. Paid by FundiLink.', 'targeted', 0, $3) RETURNING id`, [code, d.goodwill_credit, d.assigned_to ?? d.customer_id])).rows[0];
      await c.query('INSERT INTO promotion_audience (campaign_id, user_id) VALUES ($1,$2)', [row.id, d.customer_id]);
    });
    return code;
  }

  /* ------------------------------------ appeals ------------------------------------ */
  async appeal(u: AuthUser, id: string, reason: string) {
    const { d, role } = await this.load(u, id);
    if (role !== 'professional') throw new ForbiddenException();
    if (d.stage !== 'resolved' || d.appeal_status || !(Number(d.penalty_points) > 0)) throw new BadRequestException('This decision cannot be appealed.');
    if (Date.now() - new Date(d.resolved_at).getTime() > DISPUTE_RULES.appealDays * 86_400_000) throw new BadRequestException('The appeal window has closed.');
    await this.db.query(`UPDATE disputes SET appeal_status='requested', appeal_reason=$2, appeal_at=now(), stage='appealed' WHERE id=$1`, [id, reason]);
    await this.event(id, { id: u.id, role: 'professional' }, 'appeal', reason);
    return this.view(u, id);
  }
  /** A different officer reviews. Overturning removes the penalty and the platform (not the customer) absorbs the difference. */
  async decideAppeal(u: AuthUser, id: string, i: { decision: 'uphold' | 'overturn'; newFault?: Fault; note: string }, ip?: string) {
    const { d } = await this.load(u, id);
    if (d.appeal_status !== 'requested') throw new BadRequestException('There is no appeal waiting.');
    if (d.assigned_to === u.id && !u.perms.includes('*')) throw new ForbiddenException('A different officer must decide an appeal.');
    if (i.decision === 'uphold') {
      await this.db.query(`UPDATE disputes SET appeal_status='upheld', appeal_decided_by=$2, appeal_note=$3, stage='resolved' WHERE id=$1`, [id, u.id, i.note]);
      await this.event(id, { id: u.id, role: 'staff' }, 'appeal_upheld', i.note);
    } else {
      const newFault = i.newFault ?? 'none';
      const oldRefund = Number(d.customer_refund ?? 0);
      const plan = planResolution({ paid: Number(d.paid_amount ?? 0), fault: newFault });
      const newRefund = Math.min(oldRefund, plan.customerRefund);   // the customer is never asked to give money back
      const diff = oldRefund - newRefund;
      let restored = 0;
      await this.db.tx(async (c) => {
        await c.query(`UPDATE professional_incidents SET reversed_at=now(), reversed_reason=$2 WHERE dispute_id=$1 AND reversed_at IS NULL`, [id, `Appeal overturned: ${i.note}`.slice(0, 200)]);
        if (plan.penaltyPoints > 0) await c.query(`INSERT INTO professional_incidents (professional_id, dispute_id, booking_id, kind, points, note, created_by) VALUES ($1,$2,$3,'dispute_upheld',$4,'Reduced on appeal',$5)`, [d.professional_id, id, d.booking_id, plan.penaltyPoints, u.id]);
        if (diff > 0 && oldRefund > 0) {
          const debited = Number((await c.query(`SELECT COALESCE(SUM(e.debit),0)::bigint n FROM ledger_entries e JOIN ledger_transactions t ON t.id=e.transaction_id JOIN refunds r ON ('refund:' || r.id) = t.idempotency_key WHERE r.dispute_id=$1 AND e.account=$2`, [id, `PRO_PAYABLE:${d.professional_id}`])).rows[0].n);
          restored = Math.round((debited * diff) / oldRefund);
          if (restored > 0) await postLedger(c, `appeal:${id}`, 'appeal_restore', d.booking_id, [{ account: 'PLATFORM_ADJUSTMENTS', debit: restored }, { account: `PRO_PAYABLE:${d.professional_id}`, credit: restored }]);
        }
        await c.query(`UPDATE disputes SET appeal_status='overturned', appeal_decided_by=$2, appeal_note=$3, stage='resolved', fault=$4, penalty_points=$5 WHERE id=$1`, [id, u.id, i.note, newFault, plan.penaltyPoints]);
      });
      if (restored > 0) await this.pay.payAdjustment(d.professional_id, restored, `appeal:${id}`, d.booking_id).catch((e) => this.log.error(`appeal payout ${id}: ${e}`));
      await this.event(id, { id: u.id, role: 'staff' }, 'appeal_overturned', i.note, { newFault, restored });
      await this.recomputeStanding(d.professional_id);
      void this.notifier.send(await this.notifier.proUsers(d.professional_id), { template: 'appeal_overturned', title: 'Your appeal succeeded', body: `Booking ${d.reference}: the penalty was ${plan.penaltyPoints > 0 ? 'reduced' : 'removed'}${restored > 0 ? ` and ${kes(restored)} is being paid to you` : ''}.`, data: { kind: 'dispute', disputeId: id } }).catch(() => {});
    }
    await this.audit.log(u, { action: `dispute.appeal.${i.decision}`, kind: 'dispute', id, reason: i.note, ip });
    return this.view(u, id);
  }

  /* ------------------------------------ reputation ------------------------------------ */
  async recomputeRating(proId: string) {
    await this.db.query(`UPDATE professional_profiles SET rating_count=(SELECT count(*) FROM reviews WHERE professional_id=$1 AND status='published' AND counts_in_rating),
        rating_avg=(SELECT COALESCE(avg(overall),0) FROM reviews WHERE professional_id=$1 AND status='published' AND counts_in_rating) WHERE id=$1`, [proId]);
  }
  async recomputeStanding(proId: string) {
    const inc = await this.db.query<any>('SELECT points::float points, created_at "at", (reversed_at IS NOT NULL) reversed FROM professional_incidents WHERE professional_id=$1', [proId]);
    const pts = activePenalty(inc as any);
    const p = await this.db.one<any>('SELECT rating_avg::float avg, rating_count, standing, user_id FROM professional_profiles WHERE id=$1', [proId]);
    if (!p) return;
    const standing = standingFor(pts);
    await this.db.query('UPDATE professional_profiles SET quality_penalty=$2, standing=$3, effective_rating=$4 WHERE id=$1', [proId, pts, standing, effectiveRating(p.avg, p.rating_count, pts)]);
    if (standing !== p.standing) {
      const msg: Record<string, [string, string]> = {
        watch: ['A reminder about service quality', 'A recent problem counts against your quality standing. Two more could reduce how often you are recommended. Open Quality standing to see how to improve it.'],
        limited: ['Your visibility is reduced', 'Because of recent problems you are shown lower in search until your standing recovers. Open Quality standing for how.'],
        suspended: ['Your account is paused for review', 'Several serious problems were recorded. You will not receive new bookings while our team reviews your account. Finish current jobs and contact support.'],
        good: ['Your standing is back to good', 'Thank you for putting things right. You are back to normal visibility.'],
      };
      const m = msg[standing]; if (m) void this.notifier.send(await this.notifier.proUsers(proId), { template: 'standing_changed', title: m[0], body: m[1], data: { kind: 'standing', standing } }).catch(() => {});
      if (standing === 'suspended') await this.db.query(`INSERT INTO fraud_flags (user_id, signal, score) VALUES ($1,'auto_suspend_quality_points',$2)`, [p.user_id, Math.round(pts * 10)]).catch(() => {});
    }
  }
  async recomputeClaimRisk(customerId: string) {
    const s = await this.db.one<any>(`SELECT count(*)::int claims, count(*) FILTER (WHERE d.fault='customer')::int not_upheld FROM disputes d JOIN bookings b ON b.id=d.booking_id WHERE b.customer_id=$1 AND d.created_at > now() - interval '180 days'`, [customerId]);
    await this.db.query('UPDATE users SET claim_risk=$2 WHERE id=$1', [customerId, claimRisk({ claims180: s?.claims ?? 0, notUpheld180: s?.not_upheld ?? 0 })]);
  }
  async standing(proId: string) {
    const p = await this.db.one<any>('SELECT standing, quality_penalty::float penalty, rating_avg::float avg, rating_count, effective_rating::float effective FROM professional_profiles WHERE id=$1', [proId]);
    const incidents = await this.db.query<any>('SELECT id, kind, points::float points, note, created_at, reversed_at, reversed_reason, dispute_id FROM professional_incidents WHERE professional_id=$1 ORDER BY created_at DESC LIMIT 50', [proId]);
    return { ...p, incidents };
  }
  async myStanding(u: AuthUser) {
    const p = await this.db.one<any>('SELECT id FROM professional_profiles WHERE user_id=$1', [u.id]);
    if (!p) throw new ForbiddenException();
    const s = await this.standing(p.id);
    const tips = [
      'Arrive on time and tell the customer early if you will be late.', 'Take before and after photos on every job: they settle most problems in your favour.', 'Quote honestly and request extra work through the app before doing it.',
      'Answer a customer problem within 48 hours and offer a fix: agreed fixes carry no penalty.', 'Keep calls and payments on the platform.',
    ];
    return { ...s, nextStep: s.standing === 'good' ? null : s.standing === 'watch' ? 'One or two more upheld problems would reduce your visibility.' : s.standing === 'limited' ? 'You are ranked lower. Points fade after 90 days and stop counting after 180; clean jobs help your rating recover.' : 'Your account is paused for review.', tips };
  }
  async addIncident(u: AuthUser, proId: string, i: { kind: string; points: number; note: string }, ip?: string) {
    await this.db.query(`INSERT INTO professional_incidents (professional_id, kind, points, note, created_by) VALUES ($1,$2,$3,$4,$5)`, [proId, i.kind, i.points, i.note, u.id]);
    await this.audit.log(u, { action: 'trust.incident.add', kind: 'professional', id: proId, after: i, reason: i.note, ip });
    await this.recomputeStanding(proId);
    return this.standing(proId);
  }
  async reverseIncident(u: AuthUser, incidentId: string, reason: string, ip?: string) {
    const r = await this.db.one<any>(`UPDATE professional_incidents SET reversed_at=now(), reversed_reason=$2 WHERE id=$1 AND reversed_at IS NULL RETURNING professional_id`, [incidentId, reason]);
    if (!r) throw new NotFoundException();
    await this.audit.log(u, { action: 'trust.incident.reverse', kind: 'incident', id: incidentId, reason, ip });
    await this.recomputeStanding(r.professional_id);
    return this.standing(r.professional_id);
  }
  async trustOverview() {
    const pros = await this.db.query<any>(`SELECT id, display_name, standing, quality_penalty::float penalty, rating_avg::float avg, rating_count FROM professional_profiles WHERE standing <> 'good' ORDER BY quality_penalty DESC LIMIT 200`);
    const customers = await this.db.query<any>(`SELECT id, split_part(full_name,' ',1) first_name, claim_risk FROM users WHERE claim_risk <> 'normal' ORDER BY claim_risk DESC LIMIT 200`);
    return { professionals: pros, customers };
  }

  /* ------------------------------------ background ------------------------------------ */
  /** Run every few minutes. A professional who stays silent for 48 h loses the chance to respond first; agreed rework that is not confirmed in time goes to a reviewer. */
  async sweep() {
    await this.db.query(`UPDATE disputes SET stage='under_review' WHERE stage='awaiting_professional' AND response_due_at < now()`);
    await this.db.query(`UPDATE disputes SET stage='under_review' WHERE stage='rework' AND response_due_at < now()`);
    const silent = await this.db.query<any>(`SELECT d.id FROM disputes d WHERE d.stage='under_review' AND d.responded_at IS NULL AND NOT EXISTS (SELECT 1 FROM dispute_events e WHERE e.dispute_id=d.id AND e.kind='pro_silent')`);
    for (const s of silent) await this.event(s.id, { id: null, role: 'system' }, 'pro_silent', 'The professional did not respond within the response window.');
  }
}

const OpenBody = z.object({
  bookingId: z.string().uuid(), category: z.enum(CATEGORIES), description: z.string().min(15).max(2000), desiredOutcome: z.enum(['refund', 'partial_refund', 'rework', 'other']),
  requestedAmount: z.number().int().positive().optional(), evidenceKeys: z.array(z.string().max(300)).max(12).default([]),
});

@Controller()
export class ResolutionController {
  constructor(private s: ResolutionService) {}
  @Post('disputes') open(@CurrentUser() u: AuthUser, @Body() b: unknown, @Req() req: any) { return this.s.open(u, parse(OpenBody, b), req.ip); }
  @Get('disputes') mine(@CurrentUser() u: AuthUser) { return this.s.mine(u); }
  @Get('disputes/:id') view(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.s.view(u, id); }
  @Post('disputes/:id/respond') respond(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    return this.s.respond(u, id, parse(z.object({ statement: z.string().min(10).max(2000), offer: z.object({ kind: z.enum(['refund', 'rework']), amount: z.number().int().positive().optional(), note: z.string().max(500).optional() }).optional(), evidenceKeys: z.array(z.string().max(300)).max(12).default([]) }), b));
  }
  @Post('disputes/:id/offer') offer(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) { const i = parse(z.object({ accept: z.boolean(), note: z.string().max(500).optional() }), b); return this.s.answerOffer(u, id, i.accept, i.note); }
  @Post('disputes/:id/rework') rework(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) { return this.s.confirmRework(u, id, parse(z.object({ fixed: z.boolean() }), b).fixed); }
  @Post('disputes/:id/evidence') evidence(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) { const i = parse(z.object({ keys: z.array(z.string().max(300)).min(1).max(12), note: z.string().max(500).optional() }), b); return this.s.addEvidence(u, id, i.keys, i.note); }
  @Post('disputes/:id/appeal') appeal(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) { return this.s.appeal(u, id, parse(z.object({ reason: z.string().min(20).max(1500) }), b).reason); }
  @Get('professional/standing') standing(@CurrentUser() u: AuthUser) { return this.s.myStanding(u); }

  @Perm('disputes.resolve') @Get('admin/disputes/queue') queue(@Query('stage') stage?: string) { return this.s.queue({ stage }); }
  @Perm('disputes.resolve') @Get('admin/disputes/:id') adminView(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.s.view(u, id); }
  /** Accepts the new fault-based body, and the old {outcome, resolution, refundAmount} body so the existing admin screen keeps working. */
  @Perm('disputes.resolve') @Post('admin/disputes/:id/resolve')
  resolve(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: any, @Req() req: any) {
    if (b && b.outcome && !b.fault) {
      const map: Record<string, Fault> = { resolved_customer: 'major', resolved_professional: 'customer', resolved_split: 'moderate' };
      const old = parse(z.object({ outcome: z.enum(['resolved_customer', 'resolved_professional', 'resolved_split']), resolution: z.string().min(10), refundAmount: z.number().int().nonnegative().default(0) }), b);
      return this.s.resolve(u, id, { fault: map[old.outcome], refundOverride: old.outcome === 'resolved_customer' && !old.refundAmount ? undefined : old.refundAmount, overrideReason: 'Set from the simple resolve screen', resolution: old.resolution }, req.ip);
    }
    return this.s.resolve(u, id, parse(z.object({ fault: FAULT, refundOverride: z.number().int().nonnegative().optional(), overrideReason: z.string().max(500).optional(), resolution: z.string().min(10).max(2000) }), b), req.ip);
  }
  @Perm('disputes.appeal.decide') @Post('admin/disputes/:id/appeal') decide(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown, @Req() req: any) {
    return this.s.decideAppeal(u, id, parse(z.object({ decision: z.enum(['uphold', 'overturn']), newFault: FAULT.optional(), note: z.string().min(10).max(1500) }), b), req.ip);
  }
  @Perm('trust.view') @Get('admin/trust/overview') overview() { return this.s.trustOverview(); }
  @Perm('trust.view') @Get('admin/trust/professionals/:id') pro(@Param('id') id: string) { return this.s.standing(id); }
  @Perm('trust.adjust') @Post('admin/trust/professionals/:id/incidents') add(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown, @Req() req: any) {
    return this.s.addIncident(u, id, parse(z.object({ kind: z.enum(['no_show', 'late_cancel', 'safety', 'off_platform', 'manual']), points: z.number().min(0.5).max(12), note: z.string().min(10).max(500) }), b), req.ip);
  }
  @Perm('trust.adjust') @Post('admin/trust/incidents/:id/reverse') rev(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown, @Req() req: any) { return this.s.reverseIncident(u, id, parse(z.object({ reason: z.string().min(10).max(300) }), b).reason, req.ip); }
}
