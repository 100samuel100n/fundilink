"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LEAK_WARNING = void 0;
exports.detectLeak = detectLeak;
const PHONE = /(?:\+?254|0)[\s.-]?(?:7|1)(?:[\s.-]?\d){8}\b|\b\d{3}[\s.-]?\d{3}[\s.-]?\d{3,4}\b/g; // Kenyan mobile formats, and spaced digit runs
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const LINK = /\b(?:https?:\/\/|www\.|wa\.me\/|t\.me\/|bit\.ly\/)\S+/gi;
const PAYMENT = /\b(pay (me|us) (directly|outside|cash|on mpesa|via mpesa)|outside (the )?(app|platform)|off (the )?(app|platform)|send (me )?(the )?(money|cash|payment) (to|on) (my|this)|my (mpesa|m-pesa|till|paybill|account) (number|is|no)|without (the )?(app|platform|fees?)|whats?app me|call me on|text me on)\b/i;
function detectLeak(text) {
    const kinds = [];
    let out = text;
    if (EMAIL.test(out)) {
        kinds.push('email');
        out = out.replace(EMAIL, '[email hidden]');
    }
    EMAIL.lastIndex = 0;
    if (LINK.test(out)) {
        kinds.push('link');
        out = out.replace(LINK, '[link hidden]');
    }
    LINK.lastIndex = 0;
    const digitsOnly = (s) => s.replace(/\D/g, '');
    const masked = out.replace(PHONE, (m) => (digitsOnly(m).length >= 9 ? (kinds.includes('phone') || kinds.push('phone'), '[number hidden]') : m));
    out = masked;
    if (PAYMENT.test(text))
        kinds.push('payment_request');
    return { kinds, redacted: out };
}
exports.LEAK_WARNING = {
    phone: 'Phone numbers are hidden. Use the Call button: it connects you without sharing numbers, and keeps you protected.',
    email: 'Email addresses are hidden. Keep the conversation here so you stay protected.',
    link: 'Links are hidden in chat for your safety.',
    payment_request: 'Paying or being paid outside FundiLink removes your protection (refunds, dispute help and warranty). Please keep payment in the app.',
};
