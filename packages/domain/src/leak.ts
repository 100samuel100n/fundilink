/**
 * Off-platform contact detection for in-app chat. The platform is paid for matching and protecting the job, and the customer is
 * protected only while the job stays inside it, so phone numbers, emails, links and "pay me directly" requests are caught.
 * Detection is deliberately conservative: it masks the contact in the stored message, tells the sender why, and counts it; it never
 * silently rewrites ordinary text.
 */
export type LeakKind = 'phone' | 'email' | 'link' | 'payment_request';
export interface LeakResult { kinds: LeakKind[]; redacted: string }

const PHONE = /(?:\+?254|0)[\s.-]?(?:7|1)(?:[\s.-]?\d){8}\b|\b\d{3}[\s.-]?\d{3}[\s.-]?\d{3,4}\b/g;   // Kenyan mobile formats, and spaced digit runs
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const LINK = /\b(?:https?:\/\/|www\.|wa\.me\/|t\.me\/|bit\.ly\/)\S+/gi;
const PAYMENT = /\b(pay (me|us) (directly|outside|cash|on mpesa|via mpesa)|outside (the )?(app|platform)|off (the )?(app|platform)|send (me )?(the )?(money|cash|payment) (to|on) (my|this)|my (mpesa|m-pesa|till|paybill|account) (number|is|no)|without (the )?(app|platform|fees?)|whats?app me|call me on|text me on)\b/i;

export function detectLeak(text: string): LeakResult {
  const kinds: LeakKind[] = [];
  let out = text;
  if (EMAIL.test(out)) { kinds.push('email'); out = out.replace(EMAIL, '[email hidden]'); }
  EMAIL.lastIndex = 0;
  if (LINK.test(out)) { kinds.push('link'); out = out.replace(LINK, '[link hidden]'); }
  LINK.lastIndex = 0;
  const digitsOnly = (s: string) => s.replace(/\D/g, '');
  const masked = out.replace(PHONE, (m) => (digitsOnly(m).length >= 9 ? (kinds.includes('phone') || kinds.push('phone'), '[number hidden]') : m));
  out = masked;
  if (PAYMENT.test(text)) kinds.push('payment_request');
  return { kinds, redacted: out };
}
export const LEAK_WARNING: Record<LeakKind, string> = {
  phone: 'Phone numbers are hidden. Use the Call button: it connects you without sharing numbers, and keeps you protected.',
  email: 'Email addresses are hidden. Keep the conversation here so you stay protected.',
  link: 'Links are hidden in chat for your safety.',
  payment_request: 'Paying or being paid outside FundiLink removes your protection (refunds, dispute help and warranty). Please keep payment in the app.',
};
