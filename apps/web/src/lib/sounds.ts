/**
 * FundiLink's soft sound set for the website (same sounds as the app). Quiet by design, one meaning each, never repeating until dismissed.
 * Browsers only allow audio after the person has interacted with the page, so a blocked sound is silently skipped.
 */
export type SoundName = 'journey_start' | 'eta_soon' | 'nearby' | 'arrived' | 'off_route' | 'message' | 'notification' | 'success' | 'request' | 'tap';
const KEY = 'fl.sounds'; const VOL = 'fl.sounds.vol';
export const soundsEnabled = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export const setSoundsEnabled = (on: boolean) => { try { on ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, 'off'); window.dispatchEvent(new Event('fl:livedot')); } catch { /* storage blocked */ } };
export const soundVolume = () => { try { const v = Number(localStorage.getItem(VOL)); return v > 0 && v <= 1 ? v : 0.7; } catch { return 0.7; } };
export const setSoundVolume = (v: number) => { try { localStorage.setItem(VOL, String(v)); } catch { /* ignore */ } };

const cache = new Map<SoundName, HTMLAudioElement>(); const last = new Map<SoundName, number>();
export function playSound(name: SoundName, opts: { force?: boolean } = {}) {
  if (typeof window === 'undefined' || (!opts.force && !soundsEnabled())) return;
  const now = Date.now(); if (!opts.force && now - (last.get(name) ?? 0) < 1200) return; last.set(name, now);
  try {
    let a = cache.get(name); if (!a) { a = new Audio(`/sounds/${name}.wav`); a.preload = 'auto'; cache.set(name, a); }
    a.volume = soundVolume(); a.currentTime = 0; a.play().catch(() => { /* autoplay blocked until the first click */ });
  } catch { /* sound is a nicety, never an error */ }
}
export function soundForTemplate(t?: string | null): SoundName {
  const x = t ?? '';
  if (/message|chat/.test(x)) return 'message';
  if (/request|new_booking|quote_request|job_assigned/.test(x)) return 'request';
  if (/payment|paid|payout|settled|confirmed|accepted|wallet|plan_granted/.test(x)) return 'success';
  if (/arrival_pin|arrived/.test(x)) return 'arrived';
  if (/en_route|on_the_way/.test(x)) return 'journey_start';
  return 'notification';
}
