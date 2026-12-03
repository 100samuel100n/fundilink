/**
 * Price breakdowns, one per side of a booking. Customers and professionals see DIFFERENT things on purpose:
 *
 *   Customer:     what they pay for the service, travel and other costs, any FundiLink fee, tax, any promo taken off, and the total they pay.
 *   Professional: what the service earned, travel and other costs, FundiLink's service fee, and the total they RECEIVE.
 *                 If the customer used a promo, the professional is told, because the customer's payment is then lower than the job total.
 *                 Promos are funded from FundiLink's margin, never from the professional's pay ("fair-pay guarantee"), and the breakdown says so.
 *
 * Pure functions over integer minor units (cents). Each breakdown's `lines` add up to its `total` (lines with counted:false are explanatory only).
 */
export type LineKind = 'service' | 'materials' | 'travel' | 'other' | 'extra' | 'fee' | 'tax' | 'discount' | 'commission' | 'info';
export interface BreakdownLine {
    key: string;
    label: string;
    amount: number;
    kind: LineKind;
    counted: boolean;
    note?: string;
}
export interface BreakdownInput {
    currency?: string;
    paymentMode: 'escrow' | 'direct';
    items: {
        label: string;
        kind: 'labour' | 'materials' | 'transport' | 'other';
        quantity: number;
        unitAmount: number;
    }[];
    subtotal: number;
    customerFee: number;
    tax: number;
    discount: number;
    couponCode?: string | null;
    total: number;
    commission: number;
    commissionBps: number;
    professionalNet: number;
    /** approved extra work (add-ons), each already split with the commission rate frozen on the booking */
    addons?: {
        title: string;
        gross: number;
        net: number;
        commission: number;
        paid: boolean;
    }[];
    paid: boolean;
}
export interface Breakdown {
    side: 'customer' | 'professional';
    currency: string;
    lines: BreakdownLine[];
    /** customer: what they pay / paid. professional: what they receive. */
    total: number;
    totalLabel: string;
    status: 'to_pay' | 'paid' | 'collect_on_site';
    headline: string;
    promo: null | {
        code: string | null;
        amount: number;
        coveredByPlatform: boolean;
        message: string;
    };
    notes: string[];
}
export declare function customerBreakdown(b: BreakdownInput): Breakdown;
export declare function professionalBreakdown(b: BreakdownInput): Breakdown;
/** Self-check used by tests and by the API in development: counted lines must add up to the total. */
export declare function breakdownAddsUp(x: Breakdown): boolean;
