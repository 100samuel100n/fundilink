"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.canOpenDispute = exports.DISPUTE_RULES = exports.DEFAULT_FAULT_MATRIX = exports.FAULTS = void 0;
exports.planResolution = planResolution;
exports.activePenalty = activePenalty;
exports.standingFor = standingFor;
exports.effectiveRating = effectiveRating;
exports.claimRisk = claimRisk;
exports.FAULTS = ['none', 'minor', 'moderate', 'major', 'fraud', 'customer'];
exports.DEFAULT_FAULT_MATRIX = {
    none: { refundPct: 0, points: 0, goodwillPct: 0, label: 'No fault found', explain: 'The work matched the booking. No refund; the professional is paid in full.' },
    minor: { refundPct: 25, points: 1, goodwillPct: 0, label: 'Minor shortfall', explain: 'Small defect or lateness. A partial refund; the professional keeps the rest.' },
    moderate: { refundPct: 50, points: 3, goodwillPct: 5, label: 'Moderate fault', explain: 'Work only partly done or clearly below standard. Half refunded, plus a small platform credit.' },
    major: { refundPct: 100, points: 6, goodwillPct: 10, label: 'Major fault', explain: 'Work unusable, unsafe, abandoned or damaging. Full refund plus a platform credit.' },
    fraud: { refundPct: 100, points: 12, goodwillPct: 10, label: 'Fraud or serious misconduct', explain: 'Deception, theft, harassment or a safety breach. Full refund, platform credit and removal review.' },
    customer: { refundPct: 0, points: 0, goodwillPct: 0, label: 'Claim not upheld', explain: 'The claim was unfounded or the customer prevented the work. No refund; the professional is paid.' },
};
function planResolution(i) {
    const rule = (i.matrix ?? exports.DEFAULT_FAULT_MATRIX)[i.fault];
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
/** Points count fully for 90 days, half until 180 days, then they stop counting (they stay in the history). */
function activePenalty(incidents, now = new Date()) {
    let t = 0;
    for (const x of incidents) {
        if (x.reversed)
            continue;
        const days = (now.getTime() - new Date(x.at).getTime()) / 86_400_000;
        t += x.points * (days <= 90 ? 1 : days <= 180 ? 0.5 : 0);
    }
    return Math.round(t * 100) / 100;
}
/** What the points do: watch = warned, limited = ranked lower and no new instant-book, suspended = off the platform pending review. */
function standingFor(points) { return points >= 10 ? 'suspended' : points >= 6 ? 'limited' : points >= 3 ? 'watch' : 'good'; }
/**
 * The rating used for RECOMMENDATION. Honest stars minus a capped penalty. Professionals with very few reviews are pulled toward
 * a neutral prior so one early incident cannot be hidden, and one early review cannot launch them either.
 */
function effectiveRating(avg, reviewCount, penaltyPoints) {
    const prior = 4.0, k = 3;
    const smoothed = reviewCount > 0 ? (avg * reviewCount + prior * k) / (reviewCount + k) : prior;
    const penalty = Math.min(1.5, penaltyPoints * 0.12);
    return Math.max(0, Math.round((smoothed - penalty) * 100) / 100);
}
/** Repeated unfounded claims. 'review' = a person checks before money moves; 'restricted' = evidence is required up front and goodwill credits stop. */
function claimRisk(a) {
    if (a.notUpheld180 >= 4 || (a.claims180 >= 5 && a.notUpheld180 / a.claims180 >= 0.6))
        return 'restricted';
    if (a.notUpheld180 >= 2 || a.claims180 >= 4)
        return 'review';
    return 'normal';
}
/* ------------------------------ timing ------------------------------ */
exports.DISPUTE_RULES = { professionalResponseHours: 48, staffResolutionDays: 5, appealDays: 7, openWindowDays: 14 };
/** A customer may open a claim until this many days after the job was completed (the money stays held or recoverable until then). */
const canOpenDispute = (completedAt, now = new Date(), days = exports.DISPUTE_RULES.openWindowDays) => !completedAt || (now.getTime() - completedAt.getTime()) / 86_400_000 <= days;
exports.canOpenDispute = canOpenDispute;
