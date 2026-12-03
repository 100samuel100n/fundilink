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
export const PLAN_CODES: PlanCode[] = ['free', 'professional_plus', 'business_pro'];
export const PLAN_RANK: Record<PlanCode, number> = { free: 0, professional_plus: 1, business_pro: 2 };
export const UNLIMITED = -1;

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

export const GROUPS: { id: FeatureGroup; title: string; blurb: string }[] = [
  { id: 'core', title: 'Every plan, always', blurb: 'Everything you need to get hired and paid safely.' },
  { id: 'growth', title: 'Grow your work', blurb: 'More room to show and sell your skills.' },
  { id: 'team', title: 'Team & dispatch', blurb: 'Bring other people into your business.' },
  { id: 'business', title: 'Businesses & property managers', blurb: 'Run maintenance for properties and organisations.' },
  { id: 'support', title: 'Support', blurb: 'Help when you need it.' },
];

export const FEATURES: FeatureDef[] = [
  // core: locked on in every plan
  { key: 'core_bookings', label: 'Unlimited bookings', group: 'core', kind: 'flag', locked: true },
  { key: 'core_escrow', label: 'Protected in-app payments (escrow) and M-Pesa payouts', group: 'core', kind: 'flag', locked: true },
  { key: 'core_tracking', label: 'Live tracking, maps and start-PIN check-in', group: 'core', kind: 'flag', locked: true },
  { key: 'core_chat', label: 'Chat, masked calls and reviews', group: 'core', kind: 'flag', locked: true },
  // growth
  { key: 'services_limit', label: 'Services you offer', group: 'growth', kind: 'limit', unit: 'services', hint: 'Each trade or job type you list' },
  { key: 'portfolio_limit', label: 'Portfolio projects', group: 'growth', kind: 'limit', unit: 'projects', hint: 'Before and after galleries on your profile' },
  { key: 'quotes_per_month', label: 'Project quotations per month', group: 'growth', kind: 'limit', unit: 'quotes', hint: 'Itemised quotes with milestones' },
  { key: 'crm_customers', label: 'Customer book', group: 'growth', kind: 'limit', unit: 'customers', hint: 'Past customers you can see and re-book' },
  { key: 'analytics_advanced', label: 'Advanced analytics', group: 'growth', kind: 'flag', hint: 'Response time, cancellations and income insight' },
  { key: 'equipment_listings', label: 'Equipment rental listings', group: 'growth', kind: 'limit', unit: 'listings', hint: 'Earn from tools you already own' },
  // team
  { key: 'team_members', label: 'Team members', group: 'team', kind: 'limit', unit: 'members', hint: 'Admins, operations, support and technicians' },
  { key: 'multi_technician', label: 'Assign jobs to technicians', group: 'team', kind: 'flag', hint: 'Dispatch each booking to one of your people' },
  // business
  { key: 'business_create', label: 'Create a business account', group: 'business', kind: 'limit', unit: 'businesses', hint: 'Organisations that manage properties' },
  { key: 'org_members', label: 'People per business', group: 'business', kind: 'limit', unit: 'people', hint: 'Managers, approvers, requesters, viewers' },
  { key: 'org_properties', label: 'Properties per business', group: 'business', kind: 'limit', unit: 'properties' },
  { key: 'org_spend_controls', label: 'Approvals & spend limits', group: 'business', kind: 'flag', hint: 'Require approval above a limit you set' },
  { key: 'org_statements', label: 'Statements & spend reports', group: 'business', kind: 'flag', hint: 'Monthly statements and property history' },
  // support
  { key: 'priority_support', label: 'Priority support', group: 'support', kind: 'flag', hint: 'Your tickets are answered first' },
];
export const FEATURE_BY_KEY: Record<string, FeatureDef> = Object.fromEntries(FEATURES.map((f) => [f.key, f]));

export type Entitlements = Record<string, boolean | number>;

const CORE = { core_bookings: true, core_escrow: true, core_tracking: true, core_chat: true };

export const DEFAULT_ENTITLEMENTS: Record<PlanCode, Entitlements> = {
  free: {
    ...CORE, services_limit: 5, portfolio_limit: 10, quotes_per_month: 5, crm_customers: 5, analytics_advanced: false, equipment_listings: 0,
    team_members: 0, multi_technician: false,
    business_create: 0, org_members: 0, org_properties: 0, org_spend_controls: false, org_statements: false,
    priority_support: false,
  },
  professional_plus: {
    ...CORE, services_limit: 15, portfolio_limit: 40, quotes_per_month: 30, crm_customers: 200, analytics_advanced: true, equipment_listings: 5,
    team_members: 3, multi_technician: false,
    business_create: 1, org_members: 3, org_properties: 5, org_spend_controls: false, org_statements: true,
    priority_support: false,
  },
  business_pro: {
    ...CORE, services_limit: UNLIMITED, portfolio_limit: UNLIMITED, quotes_per_month: UNLIMITED, crm_customers: UNLIMITED, analytics_advanced: true, equipment_listings: 25,
    team_members: 15, multi_technician: true,
    business_create: 5, org_members: 25, org_properties: UNLIMITED, org_spend_controls: true, org_statements: true,
    priority_support: true,
  },
};

export interface PlanMeta { name: string; tagline: string; monthlyMinor: number; highlight?: boolean; trialDays: number; active: boolean; sort: number }
/** Default prices are in minor units (cents): KSh 999 and KSh 2,499 a month. Admin can change them at any time. */
export const DEFAULT_PLAN_META: Record<PlanCode, PlanMeta> = {
  free: { name: 'Free', tagline: 'Everything to get hired and paid safely', monthlyMinor: 0, trialDays: 0, active: true, sort: 0 },
  professional_plus: { name: 'Professional Plus', tagline: 'For independent fundis who are growing', monthlyMinor: 99_900, highlight: true, trialDays: 7, active: true, sort: 1 },
  business_pro: { name: 'Business Pro', tagline: 'For teams, businesses and property managers', monthlyMinor: 249_900, trialDays: 7, active: true, sort: 2 },
};

/** Merge stored admin overrides over the defaults. Core features can never be switched off. Unknown keys are ignored. */
export function resolveEntitlements(code: PlanCode, stored?: Record<string, unknown> | null): Entitlements {
  const out: Entitlements = { ...DEFAULT_ENTITLEMENTS[code] };
  for (const f of FEATURES) {
    const v = stored?.[f.key];
    if (f.locked) { out[f.key] = true; continue; }
    if (f.kind === 'flag' && typeof v === 'boolean') out[f.key] = v;
    if (f.kind === 'limit' && typeof v === 'number' && Number.isFinite(v) && v >= -1) out[f.key] = Math.floor(v);
  }
  return out;
}

export const isOn = (e: Entitlements, key: string) => { const v = e[key]; return typeof v === 'number' ? v !== 0 : !!v; };
/** `-1` = unlimited. Returns Infinity for unlimited so callers can compare with `<`. */
export const limitOf = (e: Entitlements, key: string) => { const v = e[key]; return typeof v === 'number' ? (v < 0 ? Infinity : v) : v ? Infinity : 0; };
export const withinLimit = (e: Entitlements, key: string, currentCount: number) => currentCount < limitOf(e, key);

/** Cheapest plan that gives the feature (used by the upgrade prompt). */
export function minPlanFor(key: string, all: Record<PlanCode, Entitlements> = DEFAULT_ENTITLEMENTS): PlanCode | null {
  for (const code of PLAN_CODES) if (isOn(all[code], key)) return code;
  return null;
}

/** Human value for a cell of the comparison table. */
export function describeValue(def: FeatureDef, v: boolean | number | undefined): string {
  if (def.kind === 'flag') return v ? 'Included' : 'Not included';
  const n = typeof v === 'number' ? v : 0;
  if (n < 0) return 'Unlimited';
  if (n === 0) return 'Not included';
  return String(n);
}

export interface PlanRequiredPayload { code: 'plan_required'; feature: string; label: string; minPlan: PlanCode | null; limit?: number; message: string }
export function planRequiredMessage(def: FeatureDef | undefined, limit: number | null, minPlan: PlanCode | null): string {
  const label = def?.label ?? 'This feature';
  const plan = minPlan ? DEFAULT_PLAN_META[minPlan].name : 'a paid plan';
  if (def?.kind === 'limit' && limit && limit > 0) return `You have reached your plan limit for ${def.label.toLowerCase()} (${limit}). Upgrade to ${plan} to add more.`;
  return `${label} is part of ${plan}. Upgrade to unlock it.`;
}

/* ---------------- client-side helpers (SDK only) ---------------- */
export interface PlanView {
  code: PlanCode; name: string; tagline: string; monthly_amount: number; highlight: boolean; trial_days: number; active: boolean; sort_order: number; entitlements: Entitlements;
}
export interface PlansCatalog { plans: PlanView[]; features: FeatureDef[]; groups: typeof GROUPS; enforced: boolean; principles: string[] }
export interface MySubscription {
  plan: PlanCode; name: string; status: 'active' | 'cancelled' | 'free'; source: 'paid' | 'trial' | 'admin_grant' | 'free'; periodEnd: string | null; cancelAtEnd: boolean;
  subscriptionId: string | null; entitlements: Entitlements; monthly_amount: number; usage: Record<string, number>; trialUsed: boolean; pendingPayment: { intentId: string; plan: PlanCode } | null; enforced: boolean;
}
/** If an API error is a plan limit, returns what the upgrade prompt needs; otherwise null. */
export function planRequired(e: unknown): PlanRequiredPayload | null {
  const d = (e as { details?: Record<string, unknown>; status?: number } | null)?.details;
  return d && d.code === 'plan_required' ? (d as unknown as PlanRequiredPayload) : null;
}
/** Local check against a loaded subscription (UI only; the server is the authority). */
export const allows = (sub: Pick<MySubscription, 'entitlements' | 'enforced'> | null | undefined, key: string, count?: number) => {
  if (!sub) return true; if (!sub.enforced) return true;
  const def = FEATURE_BY_KEY[key];
  if (def?.kind === 'limit' && count !== undefined) return count < limitOf(sub.entitlements, key);
  return isOn(sub.entitlements, key);
};
