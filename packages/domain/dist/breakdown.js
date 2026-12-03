"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.customerBreakdown = customerBreakdown;
exports.professionalBreakdown = professionalBreakdown;
exports.breakdownAddsUp = breakdownAddsUp;
const sumBy = (xs, f) => xs.reduce((s, x) => s + f(x), 0);
const itemTotal = (i) => Math.round(i.quantity * i.unitAmount);
function groups(items) {
    const t = (k) => items.filter((i) => i.kind === k);
    return {
        labour: t('labour'), materials: t('materials'), transport: t('transport'), other: t('other'),
    };
}
function serviceLines(items) {
    const g = groups(items);
    const out = [];
    const add = (key, label, kind, xs) => { if (xs.length)
        out.push({ key, label, amount: sumBy(xs, itemTotal), kind, counted: true, note: xs.length > 1 || xs[0].quantity !== 1 ? xs.map((x) => `${x.label}${x.quantity !== 1 ? ` × ${x.quantity}` : ''}`).join(', ') : xs[0].label }); };
    add('service', 'Service', 'service', g.labour);
    add('materials', 'Materials', 'materials', g.materials);
    add('travel', 'Travel & call-out', 'travel', g.transport);
    add('other', 'Other costs', 'other', g.other);
    return out;
}
function customerBreakdown(b) {
    const lines = serviceLines(b.items);
    if (b.customerFee > 0)
        lines.push({ key: 'fee', label: 'FundiLink service fee', amount: b.customerFee, kind: 'fee', counted: true });
    if (b.tax > 0)
        lines.push({ key: 'tax', label: 'Tax', amount: b.tax, kind: 'tax', counted: true });
    if (b.discount > 0)
        lines.push({ key: 'promo', label: b.couponCode ? `Promo ${b.couponCode}` : 'Promo discount', amount: -b.discount, kind: 'discount', counted: true });
    for (const a of b.addons ?? [])
        lines.push({ key: 'addon', label: `Extra work: ${a.title}`, amount: a.gross, kind: 'extra', counted: true, note: a.paid ? 'Paid' : 'Awaiting your payment' });
    const total = b.total + sumBy(b.addons ?? [], (a) => a.gross);
    const direct = b.paymentMode === 'direct';
    const notes = [];
    if (direct)
        notes.push('You pay the professional directly on site. FundiLink adds no fee to you.');
    else if (b.discount > 0)
        notes.push('Your promo was taken off at checkout.');
    return {
        side: 'customer', currency: b.currency ?? 'KES', lines, total,
        totalLabel: direct ? 'You pay on site' : b.paid ? 'You paid' : 'You pay',
        status: direct ? 'collect_on_site' : b.paid ? 'paid' : 'to_pay',
        headline: direct ? 'Pay the professional directly' : b.paid ? 'Payment received' : 'Amount to pay',
        promo: b.discount > 0 ? { code: b.couponCode ?? null, amount: b.discount, coveredByPlatform: true, message: 'Promo applied at checkout' } : null,
        notes,
    };
}
function professionalBreakdown(b) {
    const lines = serviceLines(b.items);
    const jobTotal = sumBy(lines, (l) => l.amount);
    const pct = (b.commissionBps / 100).toFixed(b.commissionBps % 100 ? 1 : 0);
    lines.push({ key: 'commission', label: `FundiLink service fee (${pct}%)`, amount: -b.commission, kind: 'commission', counted: true });
    for (const a of b.addons ?? []) {
        lines.push({ key: 'addon', label: `Extra work: ${a.title}`, amount: a.gross, kind: 'extra', counted: true, note: a.paid ? 'Paid' : 'Awaiting customer payment' });
        lines.push({ key: 'addon_fee', label: `Service fee on extra work`, amount: -a.commission, kind: 'commission', counted: true });
    }
    const total = b.professionalNet + sumBy(b.addons ?? [], (a) => a.net);
    const notes = [];
    let promo = null;
    const direct = b.paymentMode === 'direct';
    if (b.discount > 0 && !direct) {
        const message = `The customer used a promo${b.couponCode ? ` (${b.couponCode})` : ''}, so their payment is lower than the job total. FundiLink covers that discount from its own margin, so your earnings are unchanged.`;
        promo = { code: b.couponCode ?? null, amount: b.discount, coveredByPlatform: true, message };
        // explanatory row: shown, but it does not change the sum
        lines.push({ key: 'promo_info', label: b.couponCode ? `Customer promo ${b.couponCode}` : 'Customer promo', amount: -b.discount, kind: 'info', counted: false, note: 'Paid by FundiLink, not by you' });
        notes.push('Fair-pay guarantee: promos never reduce what you earn.');
    }
    if (direct)
        notes.push('The customer pays you directly on site. The service fee is taken from your FundiLink wallet when the job completes.');
    void jobTotal;
    return {
        side: 'professional', currency: b.currency ?? 'KES', lines, total, totalLabel: direct ? 'You keep after the fee' : 'You receive',
        status: direct ? 'collect_on_site' : b.paid ? 'paid' : 'to_pay',
        headline: direct ? 'Collect on site' : b.paid ? 'Held for you' : 'Awaiting the customer’s payment', promo, notes,
    };
}
/** Self-check used by tests and by the API in development: counted lines must add up to the total. */
function breakdownAddsUp(x) { return sumBy(x.lines.filter((l) => l.counted), (l) => l.amount) === x.total; }
