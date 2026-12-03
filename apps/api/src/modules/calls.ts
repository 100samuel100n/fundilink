import { BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, Logger, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { z } from 'zod';
import { AuthUser, CurrentUser, Db, Perm, parse } from '../common/core.ts';
import { MaskedCalls } from '../providers/extras.ts';
import { Notifier } from './notifier.ts';

/** A call is possible only while there is live work between the two people. */
export const CALLABLE = ['confirmed', 'scheduled', 'en_route', 'arrived', 'in_progress', 'awaiting_completion'] as const;

/**
 * LiveKit access token (a signed JWT). Built by hand so no SDK is needed on the server.
 * The identity is an opaque id, never a phone number; the display name is a first name only.
 */
export function livekitToken(o: { apiKey: string; apiSecret: string; room: string; identity: string; name: string; ttlSeconds?: number; admin?: boolean }): string {
  const b64 = (x: unknown) => Buffer.from(JSON.stringify(x)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const header = b64({ alg: 'HS256', typ: 'JWT' });
  const grants = o.admin ? { roomAdmin: true, roomCreate: true, room: o.room } : { roomJoin: true, room: o.room, canPublish: true, canSubscribe: true, canPublishData: false };
  const payload = b64({ iss: o.apiKey, sub: o.identity, name: o.name, nbf: now - 5, exp: now + (o.ttlSeconds ?? 600), jti: o.identity, video: grants });
  return `${header}.${payload}.${createHmac('sha256', o.apiSecret).update(`${header}.${payload}`).digest('base64url')}`;
}

/**
 * In-app calling. Order of preference:
 *   1. VoIP over LiveKit (WebRTC): free of phone charges, no numbers involved at all.
 *   2. Phone bridge (Telnyx): the platform rings both people and joins them; each only ever sees the platform number.
 *   3. In-app chat (always available): the client falls back to it when neither transport can start.
 * Real numbers are read server-side only for the bridge and are never returned by any endpoint.
 */
@Injectable()
export class CallService {
  private log = new Logger('Calls');
  constructor(private db: Db, private bridge: MaskedCalls, private notifier: Notifier) {}

  private async flag(key: string, d = true) { const r = await this.db.one<any>('SELECT value FROM platform_settings WHERE key=$1', [key]); return r ? r.value === true || r.value === 'true' : d; }
  private lk() {
    const url = process.env.LIVEKIT_URL, apiKey = process.env.LIVEKIT_API_KEY, apiSecret = process.env.LIVEKIT_API_SECRET;
    return url && apiKey && apiSecret ? { url, apiKey, apiSecret } : null;
  }
  private bridgeReady() { return !!(process.env.TELNYX_API_KEY && process.env.TELNYX_VOICE_CONNECTION_ID && process.env.TELNYX_FROM) || (process.env.PAYMENT_PROVIDER ?? 'mock') === 'mock'; }

  /** Who is on the other end of this booking, or why a call is not allowed. */
  private async peer(u: AuthUser, bookingId: string) {
    const b = await this.db.one<any>(
      `SELECT b.id, b.reference, b.status, b.customer_id, p.user_id pro_user, b.assigned_user_id tech, b.organization_id FROM bookings b JOIN professional_profiles p ON p.id=b.professional_id WHERE b.id=$1`, [bookingId]);
    if (!b) throw new NotFoundException();
    const proSide = [b.pro_user, b.tech].filter(Boolean);
    const isCustomer = u.id === b.customer_id || (!!b.organization_id && !!(await this.db.one('SELECT 1 FROM organization_members WHERE organization_id=$1 AND user_id=$2', [b.organization_id, u.id]))); const isPro = proSide.includes(u.id);
    if (!isCustomer && !isPro) throw new ForbiddenException();
    if (!(CALLABLE as readonly string[]).includes(b.status)) return { b, allowed: false as const, reason: 'Calls are available while a job is confirmed and in progress.' };
    const otherId = isCustomer ? (b.tech ?? b.pro_user) : b.customer_id;
    const other = await this.db.one<any>('SELECT id, full_name FROM users WHERE id=$1', [otherId]);
    return { b, allowed: true as const, other, role: isCustomer ? ('customer' as const) : ('professional' as const) };
  }
  private first(n?: string) { return (n ?? 'Your contact').trim().split(/\s+/)[0]; }

  async eligibility(u: AuthUser, bookingId: string) {
    const enabled = await this.flag('calls.enabled');
    const p = await this.peer(u, bookingId);
    if (!enabled) return { allowed: false, reason: 'Calls are switched off right now. Use chat.', transports: [] as string[] };
    if (!p.allowed) return { allowed: false, reason: p.reason, transports: [] as string[] };
    const transports = [(this.lk() && (await this.flag('calls.livekit_enabled'))) ? 'livekit' : null, (this.bridgeReady() && (await this.flag('calls.bridge_enabled'))) ? 'phone_bridge' : null].filter(Boolean) as string[];
    return { allowed: transports.length > 0, reason: transports.length ? null : 'Calling is not available right now. Use chat.', peerName: this.first(p.other?.full_name), transports };
  }

  /** Start a call. `prefer` lets the app ask for the phone bridge directly (for example when the device has no VoIP support). */
  async start(u: AuthUser, i: { bookingId: string; prefer?: 'livekit' | 'phone_bridge' }) {
    const el = await this.eligibility(u, i.bookingId);
    if (!el.allowed) throw new BadRequestException(el.reason ?? 'Calls are not available');
    const p = (await this.peer(u, i.bookingId)) as Extract<Awaited<ReturnType<CallService['peer']>>, { allowed: true }>;
    // one live call per booking at a time; stale ringing sessions are closed first
    await this.expire();
    const live = await this.db.one('SELECT 1 FROM call_sessions WHERE booking_id=$1 AND status IN (\'ringing\',\'active\') AND created_at > now() - interval \'3 hours\'', [i.bookingId]);
    if (live) throw new BadRequestException('There is already a call in progress for this job.');
    const order = (i.prefer && el.transports.includes(i.prefer) ? [i.prefer, ...el.transports.filter((t) => t !== i.prefer)] : el.transports) as ('livekit' | 'phone_bridge')[];
    let fallbackFrom: string | null = null; let lastErr = '';
    for (const t of order) {
      try {
        const out = t === 'livekit' ? await this.startLiveKit(u, p, i.bookingId, fallbackFrom) : await this.startBridge(u, p, i.bookingId, fallbackFrom);
        return out;
      } catch (e) { lastErr = (e as Error).message; this.log.warn(`${t} failed: ${lastErr}`); fallbackFrom = t; }
    }
    throw new BadRequestException('We could not connect the call. Please use chat instead.');
  }

  private async startLiveKit(u: AuthUser, p: any, bookingId: string, fallbackFrom: string | null) {
    const cfg = this.lk()!;
    const room = `fl-${bookingId.slice(0, 8)}-${Date.now().toString(36)}`;
    const s = await this.db.one<any>(`INSERT INTO call_sessions (booking_id, caller_id, callee_id, transport, room, status, fallback_from) VALUES ($1,$2,$3,'livekit',$4,'ringing',$5) RETURNING id`, [bookingId, u.id, p.other.id, room, fallbackFrom]);
    const me = await this.db.one<any>('SELECT full_name FROM users WHERE id=$1', [u.id]);
    // the callee gets a push; the screen shows the caller's FIRST NAME and the job reference only
    void this.notifier.send(p.other.id, { template: 'incoming_call', title: `${this.first(me?.full_name)} is calling`, body: `About job ${p.b.reference}. Open FundiLink to answer.`, data: { kind: 'incoming_call', callId: s.id, bookingId }, channels: ['push', 'in_app'] });
    return { callId: s.id, transport: 'livekit' as const, url: cfg.url, room, token: livekitToken({ ...cfg, room, identity: `u-${u.id.slice(0, 8)}-${s.id.slice(0, 4)}`, name: this.first(me?.full_name) }), peerName: this.first(p.other.full_name), ringSeconds: await this.ringSeconds(), fallbackFrom };
  }

  private async startBridge(u: AuthUser, p: any, bookingId: string, fallbackFrom: string | null) {
    const [me, them] = await Promise.all([this.db.one<any>('SELECT phone FROM users WHERE id=$1', [u.id]), this.db.one<any>('SELECT phone FROM users WHERE id=$1', [p.other.id])]);
    if (!me?.phone || !them?.phone) throw new Error('A phone number is missing on one account');
    const s = await this.db.one<any>(`INSERT INTO call_sessions (booking_id, caller_id, callee_id, transport, status, fallback_from) VALUES ($1,$2,$3,'phone_bridge','ringing',$4) RETURNING id`, [bookingId, u.id, p.other.id, fallbackFrom]);
    try {
      const r = await this.bridge.bridge({ callerPhone: me.phone, calleePhone: them.phone, sessionId: s.id });
      await this.db.query('UPDATE call_sessions SET provider_ref=$2 WHERE id=$1', [s.id, r.providerRef]);
    } catch (e) { await this.db.query(`UPDATE call_sessions SET status='failed', fail_reason=$2, ended_at=now() WHERE id=$1`, [s.id, (e as Error).message.slice(0, 200)]); throw e; }
    return { callId: s.id, transport: 'phone_bridge' as const, peerName: this.first(p.other.full_name), message: 'We are calling your phone now and will connect you. Your number stays private.', fallbackFrom };
  }

  private async ringSeconds() { return Number((await this.db.one<any>(`SELECT value FROM platform_settings WHERE key='calls.ring_seconds'`))?.value ?? 45); }

  /** Calls nobody answered in time become "missed". */
  async expire() {
    const ring = await this.ringSeconds();
    await this.db.query(`UPDATE call_sessions SET status='missed', ended_at=now() WHERE status='ringing' AND created_at < now() - ($1 || ' seconds')::interval`, [String(ring)]);
  }

  private async mine(u: AuthUser, id: string) {
    const s = await this.db.one<any>('SELECT * FROM call_sessions WHERE id=$1', [id]);
    if (!s || (s.caller_id !== u.id && s.callee_id !== u.id)) throw new NotFoundException();
    return s;
  }

  /** The person being called picks up: returns their own LiveKit token for the same room. */
  async answer(u: AuthUser, id: string) {
    await this.expire();
    const s = await this.mine(u, id);
    if (s.callee_id !== u.id) throw new ForbiddenException();
    if (s.status !== 'ringing') throw new BadRequestException(s.status === 'missed' ? 'That call was not answered in time.' : 'That call is no longer ringing.');
    const cfg = this.lk();
    if (s.transport !== 'livekit' || !cfg) throw new BadRequestException('This call is not an in-app call.');
    const me = await this.db.one<any>('SELECT full_name FROM users WHERE id=$1', [u.id]);
    const caller = await this.db.one<any>('SELECT full_name FROM users WHERE id=$1', [s.caller_id]);
    await this.db.query(`UPDATE call_sessions SET status='active', answered_at=now() WHERE id=$1`, [id]);
    return { callId: id, transport: 'livekit' as const, url: cfg.url, room: s.room, token: livekitToken({ ...cfg, room: s.room, identity: `u-${u.id.slice(0, 8)}-${id.slice(0, 4)}`, name: this.first(me?.full_name) }), peerName: this.first(caller?.full_name) };
  }

  async decline(u: AuthUser, id: string) {
    const s = await this.mine(u, id);
    await this.db.query(`UPDATE call_sessions SET status='declined', ended_at=now() WHERE id=$1 AND status='ringing' AND callee_id=$2`, [id, u.id]);
    void s; return { ok: true };
  }

  async end(u: AuthUser, id: string, failed?: string) {
    const s = await this.mine(u, id);
    const r = await this.db.one<any>(
      `UPDATE call_sessions SET status=CASE WHEN $2::text IS NOT NULL THEN 'failed' WHEN status='ringing' THEN 'missed' ELSE 'ended' END, fail_reason=$2, ended_at=now(),
         duration_seconds=CASE WHEN answered_at IS NOT NULL THEN EXTRACT(EPOCH FROM now()-answered_at)::int END WHERE id=$1 AND status IN ('ringing','active') RETURNING room, transport`, [id, failed ?? null]);
    if (r?.transport === 'livekit' && r.room) void this.closeRoom(r.room); // kicks anyone still connected
    void s; return { ok: true };
  }

  private async closeRoom(room: string) {
    const cfg = this.lk(); if (!cfg) return;
    try {
      const http = cfg.url.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:');
      await fetch(`${http}/twirp/livekit.RoomService/DeleteRoom`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${livekitToken({ ...cfg, room, identity: 'server', name: 'server', admin: true, ttlSeconds: 60 })}` }, body: JSON.stringify({ room }) });
    } catch (e) { this.log.warn(`close room: ${(e as Error).message}`); }
  }

  /** Polled by the app (and triggered by push) to show the incoming-call screen. */
  async incoming(u: AuthUser) {
    await this.expire();
    const rows = await this.db.query<any>(`SELECT s.id, s.booking_id, s.kind, s.conversation_id, s.created_at, b.reference, c.full_name caller FROM call_sessions s LEFT JOIN bookings b ON b.id=s.booking_id JOIN users c ON c.id=s.caller_id WHERE s.callee_id=$1 AND s.status='ringing' AND s.transport='livekit' ORDER BY s.created_at DESC LIMIT 1`, [u.id]);
    return rows.map((r) => ({ callId: r.id, kind: r.kind, bookingId: r.booking_id, conversationId: r.conversation_id, reference: r.reference, callerName: r.kind === 'support' ? 'FundiLink Support' : this.first(r.caller), startedAt: r.created_at }));
  }

  /**
   * A support agent who has picked up an assistant chat rings the person from inside that chat. No booking is needed, but only the agent
   * who owns the conversation can call, only that conversation's user is rung, and neither side ever sees the other's number.
   */
  async startSupport(staff: AuthUser, conversationId: string) {
    const c = await this.db.one<any>('SELECT id, user_id, assigned_agent, status FROM assistant_conversations WHERE id=$1', [conversationId]);
    if (!c) throw new NotFoundException();
    if (c.assigned_agent !== staff.id || c.status !== 'human') throw new ForbiddenException('Pick up the chat first, then call.');
    await this.expire();
    if (await this.db.one(`SELECT 1 FROM call_sessions WHERE conversation_id=$1 AND status IN ('ringing','active') AND created_at > now() - interval '3 hours'`, [conversationId])) throw new BadRequestException('A call is already in progress for this chat.');
    const [agent, user] = await Promise.all([this.db.one<any>('SELECT full_name, phone FROM users WHERE id=$1', [staff.id]), this.db.one<any>('SELECT full_name, phone FROM users WHERE id=$1', [c.user_id])]);
    const cfg = this.lk(); const useLk = !!cfg && (await this.flag('calls.livekit_enabled'));
    const note = (text: string) => this.db.query(`INSERT INTO assistant_messages (conversation_id, role, body) VALUES ($1,'system',$2)`, [conversationId, text]).catch(() => {});
    if (useLk) {
      const room = `fl-support-${conversationId.slice(0, 8)}-${Date.now().toString(36)}`;
      const s = await this.db.one<any>(`INSERT INTO call_sessions (booking_id, kind, conversation_id, staff_id, caller_id, callee_id, transport, room, status) VALUES (NULL,'support',$1,$2,$2,$3,'livekit',$4,'ringing') RETURNING id`, [conversationId, staff.id, c.user_id, room]);
      void this.notifier.send(c.user_id, { template: 'incoming_call', title: 'FundiLink Support is calling', body: 'Open FundiLink to answer.', data: { kind: 'incoming_call', callId: s.id, conversationId }, channels: ['push'] }).catch(() => {});
      await note('Support is calling you in the app. Open the call screen to answer.');
      return { callId: s.id, transport: 'livekit' as const, url: cfg!.url, room, token: livekitToken({ ...cfg!, room, identity: `s-${staff.id.slice(0, 8)}-${s.id.slice(0, 4)}`, name: this.first(agent?.full_name) }), peerName: this.first(user?.full_name) };
    }
    if (!(await this.flag('calls.bridge_enabled')) || !this.bridgeReady() || !agent?.phone || !user?.phone) throw new BadRequestException('Calling is not available right now. Keep helping in chat.');
    const s = await this.db.one<any>(`INSERT INTO call_sessions (booking_id, kind, conversation_id, staff_id, caller_id, callee_id, transport, status) VALUES (NULL,'support',$1,$2,$2,$3,'phone_bridge','ringing') RETURNING id`, [conversationId, staff.id, c.user_id]);
    try { const r = await this.bridge.bridge({ callerPhone: agent.phone, calleePhone: user.phone, sessionId: s.id }); await this.db.query('UPDATE call_sessions SET provider_ref=$2 WHERE id=$1', [s.id, r.providerRef]); }
    catch (e) { await this.db.query(`UPDATE call_sessions SET status='failed', fail_reason=$2, ended_at=now() WHERE id=$1`, [s.id, (e as Error).message.slice(0, 200)]); throw new BadRequestException('We could not connect the call. Keep helping in chat.'); }
    await note('Support is calling your phone now. Your number stays private.');
    return { callId: s.id, transport: 'phone_bridge' as const, peerName: this.first(user?.full_name), message: 'Calling the customer now. Their number stays private.' };
  }

  async status(u: AuthUser, id: string) { await this.expire(); const s = await this.mine(u, id); return { callId: s.id, status: s.status, transport: s.transport }; }
}

@Controller('calls')
export class CallController {
  constructor(private s: CallService) {}
  @Get('eligibility') eligibility(@CurrentUser() u: AuthUser, @Query('bookingId') bookingId: string) { return this.s.eligibility(u, parse(z.string().uuid(), bookingId)); }
  @Post() start(@CurrentUser() u: AuthUser, @Body() b: unknown) { return this.s.start(u, parse(z.object({ bookingId: z.string().uuid(), prefer: z.enum(['livekit', 'phone_bridge']).optional() }), b)); }
  @Perm('assistant.handle') @Post('support/:conversationId') support(@CurrentUser() u: AuthUser, @Param('conversationId') id: string) { return this.s.startSupport(u, id); }
  @Get('incoming') incoming(@CurrentUser() u: AuthUser) { return this.s.incoming(u); }
  @Get(':id') status(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.s.status(u, id); }
  @Post(':id/answer') answer(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.s.answer(u, id); }
  @Post(':id/decline') decline(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.s.decline(u, id); }
  @Post(':id/end') end(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) { return this.s.end(u, id, parse(z.object({ failed: z.string().max(120).optional() }), b ?? {}).failed); }
}
