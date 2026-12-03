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
export declare const FAULTS: Fault[];
export interface FaultRule {
    refundPct: number;
    points: number;
    goodwillPct: number;
    label: string;
    explain: string;
}
export declare const DEFAULT_FAULT_MATRIX: Record<Fault, FaultRule>;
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
    fault: Fault;
    label: string;
    customerRefund: number;
    professionalKeeps: number;
    goodwillCredit: number;
    penaltyPoints: number;
    reviewCounts: boolean;
    customerStrike: boolean;
    overridden: boolean;
}
export declare function planResolution(i: ResolutionInput): ResolutionPlan;
export interface Incident {
    points: number;
    at: Date | string;
    reversed?: boolean;
}
/** Points count fully for 90 days, half until 180 days, then they stop counting (they stay in the history). */
export declare function activePenalty(incidents: Incident[], now?: Date): number;
export type Standing = 'good' | 'watch' | 'limited' | 'suspended';
/** What the points do: watch = warned, limited = ranked lower and no new instant-book, suspended = off the platform pending review. */
export declare function standingFor(points: number): Standing;
/**
 * The rating used for RECOMMENDATION. Honest stars minus a capped penalty. Professionals with very few reviews are pulled toward
 * a neutral prior so one early incident cannot be hidden, and one early review cannot launch them either.
 */
export declare function effectiveRating(avg: number, reviewCount: number, penaltyPoints: number): number;
export type ClaimRisk = 'normal' | 'review' | 'restricted';
/** Repeated unfounded claims. 'review' = a person checks before money moves; 'restricted' = evidence is required up front and goodwill credits stop. */
export declare function claimRisk(a: {
    claims180: number;
    notUpheld180: number;
}): ClaimRisk;
export declare const DISPUTE_RULES: {
    readonly professionalResponseHours: 48;
    readonly staffResolutionDays: 5;
    readonly appealDays: 7;
    readonly openWindowDays: 14;
};
/** A customer may open a claim until this many days after the job was completed (the money stays held or recoverable until then). */
export declare const canOpenDispute: (completedAt: Date | null, now?: Date, days?: number) => boolean;
