/**
 * Dispute resolution, compensation and reputation rules (pure functions; the API applies the results).
 *
 * The principles, in plain words:
 *  1. The customer is made whole in proportion to what actually went wrong, not automatically in full: the professional usually did
 *     some work. How much is a function of the FAULT LEVEL the reviewer decides (and can override with a written reason).
 *  2. The professional bears their share of the refund, the platform returns its commission on the refunded part, and for serious
 *     faults the platform adds a goodwill credit to the customer which the professional does NOT pay for.
 *  3. Stars stay honest: they are what customers said. A separate quality penalty (decaying incident points) lowers the
 *     professional's RECOMMENDATION score, so ranking reacts to proven problems without silently editing anyone's reviews.
 *  4. Unfounded claims are as real as bad work: a claim that is not upheld excludes that review from the rating, and repeated
 *     unfounded claims put the customer's future claims under extra review.
 */
export type Fault = 'none' | 'minor' | 'moderate' | 'major' | 'fraud' | 'customer';
export const FAULTS: Fault[] = ['none', 'minor', 'moderate', 'major', 'fraud', 'customer'];

export interface FaultRule { refundPct: number; points: number; goodwillPct: number; label: string; explain: string }
export const DEFAULT_FAULT_MATRIX: Record<Fault, FaultRule> = {
  none:     { refundPct: 0,   points: 0,  goodwillPct: 0,  label: 'No fault found',        explain: 'The work matched the booking. No refund; the professional is paid in full.' },
  minor:    { refundPct: 25,  points: 1,  goodwillPct: 0,  label: 'Minor shortfall',        explain: 'Small defect or lateness. A partial refund; the professional keeps the rest.' },
  moderate: { refundPct: 50,  points: 3,  goodwillPct: 5,  label: 'Moderate fault',         explain: 'Work only partly done or clearly below standard. Half refunded, plus a small platform credit.' },
  major:    { refundPct: 100, points: 6,  goodwillPct: 10, label: 'Major fault',            explain: 'Work unusable, unsafe, abandoned or damaging. Full refund plus a platform credit.' },
  fraud:    { refundPct: 100, points: 12, goodwillPct: 10, label: 'Fraud or serious misconduct', explain: 'Deception, theft, harassment or a safety breach. Full refund, platform credit and removal review.' },
  customer: { refundPct: 0,   points: 0,  goodwillPct: 0,  label: 'Claim not upheld',       explain: 'The claim was unfounded or the customer prevented the work. No refund; the professional is paid.' },
};

export interface ResolutionInput {
  /** Total the customer paid in-app for the booking, in cents. */
  paid: number;
  fault: Fault;
  /** Reviewer override of the refund amount (cents). Must come with a written reason at the API layer. */
  refundOverride?: number | null;
  matrix?: Record<Fault, FaultRule>;
  /** Cap on the platform goodwill credit (cents). */
  goodwillCap?: number;
}
export interface ResolutionPlan {
  fault: Fault; label: string; customerRefund: number; professionalKeeps: number; goodwillCredit: number;
  penaltyPoints: number; reviewCounts: boolean; customerStrike: boolean; overridden: boolean;
}
export function planResolution(i: ResolutionInput): ResolutionPlan {
  const rule = (i.matrix ?? DEFAULT_FAULT_MATRIX)[i.fault];
  const base = Math.round((i.paid * rule.refundPct) / 100);
  const overridden = i.refundOverride != null && i.refundOverride !== base;
  const refund = Math.max(0, Math.min(i.paid, i.refundOverride ?? base));
  const goodwill = Math.min(i.goodwillCap ?? 100_000, Math.round((i.paid * rule.goodwillPct) / 100));
  return {
    fault: i.fault, label: rule.label, customerRefund: refund, professionalKeeps: i.paid - refund, goodwillCredit: refund > 0 ? goodwill : 0,
    penaltyPoints: rule.points,
    // an upheld claim stays in the rating; a claim that was NOT upheld is excluded so an unfair review cannot sink a professional
    reviewCounts: i.fault !== 'customer', customerStrike: i.fault === 'customer', overridden,
  };
}

/* ------------------------------ reputation ------------------------------ */
export interface Incident { points: number; at: Date | string; reversed?: boolean }
/** Points count fully for 90 days, half until 180 days, then they stop counting (they stay in the history). */
export function activePenalty(incidents: Incident[], now = new Date()): number {
  let t = 0;
  for (const x of incidents) {
    if (x.reversed) continue;
    const days = (now.getTime() - new Date(x.at).getTime()) / 86_400_000;
    t += x.points * (days <= 90 ? 1 : days <= 180 ? 0.5 : 0);
  }
  return Math.round(t * 100) / 100;
}
export type Standing = 'good' | 'watch' | 'limited' | 'suspended';
/** What the points do: watch = warned, limited = ranked lower and no new instant-book, suspended = off the platform pending review. */
export function standingFor(points: number): Standing { return points >= 10 ? 'suspended' : points >= 6 ? 'limited' : points >= 3 ? 'watch' : 'good'; }
/**
 * The rating used for RECOMMENDATION. Honest stars minus a capped penalty. Professionals with very few reviews are pulled toward
 * a neutral prior so one early incident cannot be hidden, and one early review cannot launch them either.
 */
export function effectiveRating(avg: number, reviewCount: number, penaltyPoints: number): number {
  const prior = 4.0, k = 3;
  const smoothed = reviewCount > 0 ? (avg * reviewCount + prior * k) / (reviewCount + k) : prior;
  const penalty = Math.min(1.5, penaltyPoints * 0.12);
  return Math.max(0, Math.round((smoothed - penalty) * 100) / 100);
}

/* ------------------------------ customer claim risk ------------------------------ */
export type ClaimRisk = 'normal' | 'review' | 'restricted';
/** Repeated unfounded claims. 'review' = a person checks before money moves; 'restricted' = evidence is required up front and goodwill credits stop. */
export function claimRisk(a: { claims180: number; notUpheld180: number }): ClaimRisk {
  if (a.notUpheld180 >= 4 || (a.claims180 >= 5 && a.notUpheld180 / a.claims180 >= 0.6)) return 'restricted';
  if (a.notUpheld180 >= 2 || a.claims180 >= 4) return 'review';
  return 'normal';
}

/* ------------------------------ timing ------------------------------ */
export const DISPUTE_RULES = { professionalResponseHours: 48, staffResolutionDays: 5, appealDays: 7, openWindowDays: 14 } as const;
/** A customer may open a claim until this many days after the job was completed (the money stays held or recoverable until then). */
export const canOpenDispute = (completedAt: Date | null, now = new Date(), days: number = DISPUTE_RULES.openWindowDays) =>
  !completedAt || (now.getTime() - completedAt.getTime()) / 86_400_000 <= days;
