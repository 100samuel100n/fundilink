"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.withinLimit = exports.limitOf = exports.isOn = exports.DEFAULT_PLAN_META = exports.DEFAULT_ENTITLEMENTS = exports.FEATURE_BY_KEY = exports.FEATURES = exports.GROUPS = exports.UNLIMITED = exports.PLAN_RANK = exports.PLAN_CODES = void 0;
exports.resolveEntitlements = resolveEntitlements;
exports.minPlanFor = minPlanFor;
exports.describeValue = describeValue;
exports.planRequiredMessage = planRequiredMessage;
exports.PLAN_CODES = ['free', 'professional_plus', 'business_pro'];
exports.PLAN_RANK = { free: 0, professional_plus: 1, business_pro: 2 };
exports.UNLIMITED = -1;
exports.GROUPS = [
    { id: 'core', title: 'Every plan, always', blurb: 'Everything you need to get hired and paid safely.' },
    { id: 'growth', title: 'Grow your work', blurb: 'More room to show and sell your skills.' },
    { id: 'team', title: 'Team & dispatch', blurb: 'Bring other people into your business.' },
    { id: 'business', title: 'Businesses & property managers', blurb: 'Run maintenance for properties and organisations.' },
    { id: 'support', title: 'Support', blurb: 'Help when you need it.' },
];
exports.FEATURES = [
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
exports.FEATURE_BY_KEY = Object.fromEntries(exports.FEATURES.map((f) => [f.key, f]));
const CORE = { core_bookings: true, core_escrow: true, core_tracking: true, core_chat: true };
exports.DEFAULT_ENTITLEMENTS = {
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
        ...CORE, services_limit: exports.UNLIMITED, portfolio_limit: exports.UNLIMITED, quotes_per_month: exports.UNLIMITED, crm_customers: exports.UNLIMITED, analytics_advanced: true, equipment_listings: 25,
        team_members: 15, multi_technician: true,
        business_create: 5, org_members: 25, org_properties: exports.UNLIMITED, org_spend_controls: true, org_statements: true,
        priority_support: true,
    },
};
/** Default prices are in minor units (cents): KSh 999 and KSh 2,499 a month. Admin can change them at any time. */
exports.DEFAULT_PLAN_META = {
    free: { name: 'Free', tagline: 'Everything to get hired and paid safely', monthlyMinor: 0, trialDays: 0, active: true, sort: 0 },
    professional_plus: { name: 'Professional Plus', tagline: 'For independent fundis who are growing', monthlyMinor: 99_900, highlight: true, trialDays: 7, active: true, sort: 1 },
    business_pro: { name: 'Business Pro', tagline: 'For teams, businesses and property managers', monthlyMinor: 249_900, trialDays: 7, active: true, sort: 2 },
};
/** Merge stored admin overrides over the defaults. Core features can never be switched off. Unknown keys are ignored. */
function resolveEntitlements(code, stored) {
    const out = { ...exports.DEFAULT_ENTITLEMENTS[code] };
    for (const f of exports.FEATURES) {
        const v = stored?.[f.key];
        if (f.locked) {
            out[f.key] = true;
            continue;
        }
        if (f.kind === 'flag' && typeof v === 'boolean')
            out[f.key] = v;
        if (f.kind === 'limit' && typeof v === 'number' && Number.isFinite(v) && v >= -1)
            out[f.key] = Math.floor(v);
    }
    return out;
}
const isOn = (e, key) => { const v = e[key]; return typeof v === 'number' ? v !== 0 : !!v; };
exports.isOn = isOn;
/** `-1` = unlimited. Returns Infinity for unlimited so callers can compare with `<`. */
const limitOf = (e, key) => { const v = e[key]; return typeof v === 'number' ? (v < 0 ? Infinity : v) : v ? Infinity : 0; };
exports.limitOf = limitOf;
const withinLimit = (e, key, currentCount) => currentCount < (0, exports.limitOf)(e, key);
exports.withinLimit = withinLimit;
/** Cheapest plan that gives the feature (used by the upgrade prompt). */
function minPlanFor(key, all = exports.DEFAULT_ENTITLEMENTS) {
    for (const code of exports.PLAN_CODES)
        if ((0, exports.isOn)(all[code], key))
            return code;
    return null;
}
/** Human value for a cell of the comparison table. */
function describeValue(def, v) {
    if (def.kind === 'flag')
        return v ? 'Included' : 'Not included';
    const n = typeof v === 'number' ? v : 0;
    if (n < 0)
        return 'Unlimited';
    if (n === 0)
        return 'Not included';
    return String(n);
}
function planRequiredMessage(def, limit, minPlan) {
    const label = def?.label ?? 'This feature';
    const plan = minPlan ? exports.DEFAULT_PLAN_META[minPlan].name : 'a paid plan';
    if (def?.kind === 'limit' && limit && limit > 0)
        return `You have reached your plan limit for ${def.label.toLowerCase()} (${limit}). Upgrade to ${plan} to add more.`;
    return `${label} is part of ${plan}. Upgrade to unlock it.`;
}
