/**
 * Plans & entitlements: the single source of truth for what each plan includes.
 *
 * Principles (shown to users on the comparison screen):
 *  - Subscriptions buy BUSINESS TOOLS and CAPACITY. They never buy ranking, rating, verification or access to jobs.
 *  - Everything needed to receive and complete a booking (escrow, chat, live tracking, payouts, reviews) is free for ever.
 *  - Nothing is deleted when a plan lapses: existing data stays visible and editable, only NEW additions beyond the free limit are blocked.
 *
 * Entitlement values: `true`/`false` for flags, a number for limits. `-1` means unlimited, `0` means not available.
 * The values below are DEFAULTS. Admin edits are stored in `subscription_plans.features` and override them key by key.
 */
export type PlanCode = 'free' | 'professional_plus' | 'business_pro';
export declare const PLAN_CODES: PlanCode[];
export declare const PLAN_RANK: Record<PlanCode, number>;
export declare const UNLIMITED = -1;
export type FeatureGroup = 'core' | 'growth' | 'team' | 'business' | 'support';
export interface FeatureDef {
    key: string;
    label: string;
    group: FeatureGroup;
    kind: 'flag' | 'limit';
    /** One line shown under the label in the comparison table. */
    hint?: string;
    /** For limits: the unit ("services", "members" ...). */
    unit?: string;
    /** Core features are included in every plan and cannot be switched off by an admin. */
    locked?: boolean;
}
export declare const GROUPS: {
    id: FeatureGroup;
    title: string;
    blurb: string;
}[];
export declare const FEATURES: FeatureDef[];
export declare const FEATURE_BY_KEY: Record<string, FeatureDef>;
export type Entitlements = Record<string, boolean | number>;
export declare const DEFAULT_ENTITLEMENTS: Record<PlanCode, Entitlements>;
export interface PlanMeta {
    name: string;
    tagline: string;
    monthlyMinor: number;
    highlight?: boolean;
    trialDays: number;
    active: boolean;
    sort: number;
}
/** Default prices are in minor units (cents): KSh 999 and KSh 2,499 a month. Admin can change them at any time. */
export declare const DEFAULT_PLAN_META: Record<PlanCode, PlanMeta>;
/** Merge stored admin overrides over the defaults. Core features can never be switched off. Unknown keys are ignored. */
export declare function resolveEntitlements(code: PlanCode, stored?: Record<string, unknown> | null): Entitlements;
export declare const isOn: (e: Entitlements, key: string) => boolean;
/** `-1` = unlimited. Returns Infinity for unlimited so callers can compare with `<`. */
export declare const limitOf: (e: Entitlements, key: string) => number;
export declare const withinLimit: (e: Entitlements, key: string, currentCount: number) => boolean;
/** Cheapest plan that gives the feature (used by the upgrade prompt). */
export declare function minPlanFor(key: string, all?: Record<PlanCode, Entitlements>): PlanCode | null;
/** Human value for a cell of the comparison table. */
export declare function describeValue(def: FeatureDef, v: boolean | number | undefined): string;
export interface PlanRequiredPayload {
    code: 'plan_required';
    feature: string;
    label: string;
    minPlan: PlanCode | null;
    limit?: number;
    message: string;
}
export declare function planRequiredMessage(def: FeatureDef | undefined, limit: number | null, minPlan: PlanCode | null): string;
