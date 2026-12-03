/**
 * Off-platform contact detection for in-app chat. The platform is paid for matching and protecting the job, and the customer is
 * protected only while the job stays inside it, so phone numbers, emails, links and "pay me directly" requests are caught.
 * Detection is deliberately conservative: it masks the contact in the stored message, tells the sender why, and counts it; it never
 * silently rewrites ordinary text.
 */
export type LeakKind = 'phone' | 'email' | 'link' | 'payment_request';
export interface LeakResult {
    kinds: LeakKind[];
    redacted: string;
}
export declare function detectLeak(text: string): LeakResult;
export declare const LEAK_WARNING: Record<LeakKind, string>;
