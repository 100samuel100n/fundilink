import { BadRequestException, Controller, Get, Injectable, Logger, Query, Req } from '@nestjs/common';
import { AuthUser, CurrentUser, Db, Public } from '../common/core.ts';

export interface PlaceHit { id: string; title: string; label: string; lat?: number; lng?: number; needsRetrieve?: boolean }

const SESSION_RE = /^[A-Za-z0-9-]{8,64}$/;

/**
 * Address search with SESSION TOKENS.
 *
 * Without tokens every keystroke that reaches the provider is billed as its own request. With a token, all the suggestions fetched while one
 * person types one address count as ONE session, closed by a single "retrieve" when they pick a result. The apps generate a random token when
 * the person starts typing, send it with every keystroke search, send it again with the pick, then throw it away.
 *
 * Switch it with PLACES_SESSION_TOKENS=true|false (env wins) or the platform setting places.session_tokens (Admin > Settings).
 * Turn it off if your Mapbox plan bills per request instead (e.g. you moved to a higher request limit): the API then answers every keystroke
 * with coordinates included (Geocoding API) and the apps simply skip the retrieve step.
 */
@Injectable()
export class PlacesService {
  private log = new Logger('Places');
  private cache = new Map<string, { at: number; v: any }>();
  private hits = new Map<string, number[]>();
  constructor(private db: Db) {}

  async sessionTokens(): Promise<boolean> {
    const env = (process.env.PLACES_SESSION_TOKENS ?? '').trim().toLowerCase();
    if (env) return !['false', '0', 'off', 'no'].includes(env);
    const r = await this.db.one<{ value: unknown }>(`SELECT value FROM platform_settings WHERE key='places.session_tokens'`);
    return r ? r.value === true || r.value === 'true' : true;
  }
  async minChars(): Promise<number> {
    const r = await this.db.one<{ value: unknown }>(`SELECT value FROM platform_settings WHERE key='places.min_chars'`);
    const n = Number(r?.value); return Number.isFinite(n) && n >= 2 ? n : 3;
  }
  async config() { const tokens = await this.sessionTokens(); return { sessionTokens: tokens, minChars: await this.minChars(), debounceMs: tokens ? 250 : 450, provider: process.env.MAPBOX_TOKEN ? 'mapbox' : 'none' }; }

  /** Stops one noisy client from burning the quota: 25 searches per 10 s per user/IP. */
  private throttle(who: string) {
    const now = Date.now(); const arr = (this.hits.get(who) ?? []).filter((t) => now - t < 10_000);
    if (arr.length >= 25) throw new BadRequestException('Searching too fast. Slow down a little.');
    arr.push(now); this.hits.set(who, arr); if (this.hits.size > 5000) this.hits.clear();
  }
  private async fetchJson(url: string, ttlMs = 300_000) {
    const hit = this.cache.get(url);
    if (hit && Date.now() - hit.at < ttlMs) return hit.v;
    const r = await fetch(url);
    if (!r.ok) { this.log.warn(`provider ${r.status}`); throw new BadRequestException('Address search is unavailable right now'); }
    const v: any = await r.json();
    if (this.cache.size > 800) this.cache.clear();
    this.cache.set(url, { at: Date.now(), v });
    return v;
  }
  private token() {
    const t = process.env.MAPBOX_TOKEN;
    if (!t) throw new BadRequestException('Address search is not configured. Set MAPBOX_TOKEN on the API service.');
    return t;
  }
  private near(lat?: string, lng?: string) { return lat && lng && Number.isFinite(+lat) && Number.isFinite(+lng) ? `${+lng},${+lat}` : null; }

  async suggest(who: string, q: string, o: { lat?: string; lng?: string; session?: string }): Promise<PlaceHit[]> {
    const s = q.trim().slice(0, 120);
    if (s.length < Math.min(await this.minChars(), 2)) return [];
    this.throttle(who);
    const token = this.token();
    const prox = this.near(o.lat, o.lng);
    if (o.session && SESSION_RE.test(o.session) && (await this.sessionTokens())) {
      const p = new URLSearchParams({ q: s, access_token: token, session_token: o.session, country: 'ke', language: 'en', limit: '6', types: 'address,poi,neighborhood,locality,place,street' });
      if (prox) p.set('proximity', prox);
      const j = await this.fetchJson(`https://api.mapbox.com/search/searchbox/v1/suggest?${p}`);
      return (j.suggestions ?? []).map((x: any): PlaceHit => ({ id: x.mapbox_id, title: x.name, label: [x.name, x.full_address ?? x.place_formatted].filter(Boolean).join(', ').replace(/^(.+?), \1/, '$1'), needsRetrieve: true }));
    }
    // per-request mode (or an old client without a session): coordinates come back with every result
    const p = new URLSearchParams({ country: 'ke', autocomplete: 'true', limit: '6', language: 'en', types: 'address,poi,neighborhood,locality,place', access_token: token });
    if (prox) p.set('proximity', prox);
    const j = await this.fetchJson(`https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(s)}.json?${p}`);
    return (j.features ?? []).map((f: any): PlaceHit => ({ id: f.id, title: f.text, label: f.place_name, lng: f.center[0], lat: f.center[1] }));
  }

  /** Closes the session: turns the chosen suggestion into coordinates. */
  async retrieve(who: string, id: string, session: string): Promise<PlaceHit> {
    if (!id || id.length > 400) throw new BadRequestException('Unknown place');
    if (!SESSION_RE.test(session ?? '')) throw new BadRequestException('A search session is required');
    this.throttle(who);
    const p = new URLSearchParams({ access_token: this.token(), session_token: session, language: 'en' });
    const j = await this.fetchJson(`https://api.mapbox.com/search/searchbox/v1/retrieve/${encodeURIComponent(id)}?${p}`, 60_000);
    const f = j.features?.[0];
    const c = f?.geometry?.coordinates;
    if (!f || !Array.isArray(c)) throw new BadRequestException('Could not find that place. Try another suggestion.');
    const pr = f.properties ?? {};
    return { id, title: pr.name ?? '', label: [pr.name, pr.full_address ?? pr.place_formatted].filter(Boolean).join(', '), lng: c[0], lat: c[1] };
  }

  async reverse(who: string, lat: string, lng: string): Promise<PlaceHit | null> {
    if (!Number.isFinite(+lat) || !Number.isFinite(+lng)) throw new BadRequestException('lat and lng are required');
    this.throttle(who);
    const p = new URLSearchParams({ limit: '1', language: 'en', types: 'address,poi,neighborhood,locality', access_token: this.token() });
    const j = await this.fetchJson(`https://api.mapbox.com/geocoding/v5/mapbox.places/${+lng},${+lat}.json?${p}`);
    const f = j.features?.[0];
    return f ? { id: f.id, title: f.text, label: f.place_name, lat: +lat, lng: +lng } : null;
  }
}

@Controller()
export class PlacesController {
  constructor(private s: PlacesService) {}
  @Public() @Get('places/config') config() { return this.s.config(); }
  @Get('places/search') search(@CurrentUser() u: AuthUser, @Req() req: any, @Query('q') q = '', @Query('lat') lat?: string, @Query('lng') lng?: string, @Query('session') session?: string) {
    return this.s.suggest(u?.id ?? req.ip, q, { lat, lng, session });
  }
  @Get('places/retrieve') retrieve(@CurrentUser() u: AuthUser, @Req() req: any, @Query('id') id = '', @Query('session') session = '') { return this.s.retrieve(u?.id ?? req.ip, id, session); }
  @Get('places/reverse') reverse(@CurrentUser() u: AuthUser, @Req() req: any, @Query('lat') lat: string, @Query('lng') lng: string) { return this.s.reverse(u?.id ?? req.ip, lat, lng); }
}
