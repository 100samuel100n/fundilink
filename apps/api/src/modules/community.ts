import { detectLeak, LEAK_WARNING } from '@fundilink/domain';
import { ResolutionService } from './resolution.ts';
import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Injectable, Param, Post, Put, Query } from '@nestjs/common';
import { ConnectedSocket, MessageBody, OnGatewayConnection, SubscribeMessage, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { JwtService } from '@nestjs/jwt';
import type { Server, Socket } from 'socket.io';
import { z } from 'zod';
import { assertCanReview } from '@fundilink/domain';
import { AuthUser, CurrentUser, Db, parse, corsOptions } from '../common/core.ts';
import { BookingService } from './bookings.ts';

/* ===================== Messaging ===================== */
@Injectable()
export class MessagingService {
  constructor(private db: Db, private bookings: BookingService, private resolution: ResolutionService) {}

  /** Conversations exist once a booking/quotation is initiated: no cold-messaging professionals. */
  async forBooking(u: AuthUser, bookingId: string) {
    const b = await this.db.one<any>('SELECT * FROM bookings WHERE id=$1', [bookingId]);
    if (!b || !(await this.bookings.sideOf(b, u.id))) throw new ForbiddenException();
    let conv = await this.db.one<any>('SELECT * FROM conversations WHERE booking_id=$1', [bookingId]);
    if (!conv) {
      conv = await this.db.one<any>(`INSERT INTO conversations (booking_id) VALUES ($1) RETURNING *`, [bookingId]);
      const pro = await this.db.one<any>('SELECT user_id FROM professional_profiles WHERE id=$1', [b.professional_id]);
      for (const uid of [b.customer_id, pro.user_id]) await this.db.query('INSERT INTO conversation_members (conversation_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [conv.id, uid]);
    }
    return conv;
  }

  async assertMember(userId: string, conversationId: string) {
    const m = await this.db.one<any>('SELECT blocked FROM conversation_members WHERE conversation_id=$1 AND user_id=$2', [conversationId, userId]);
    if (!m) throw new ForbiddenException();
  }

  async send(u: AuthUser, conversationId: string, body: string, attachments: { key: string; mime: string; size: number }[] = []) {
    await this.assertMember(u.id, conversationId);
    const blocked = await this.db.one('SELECT 1 FROM conversation_members WHERE conversation_id=$1 AND blocked', [conversationId]);
    if (blocked) throw new ForbiddenException('This conversation is blocked');
    const leak = await this.checkLeak(u, conversationId, body);
    const m = await this.db.one<any>('INSERT INTO messages (conversation_id, sender_id, body, leak_flag) VALUES ($1,$2,$3,$4) RETURNING *', [conversationId, u.id, leak.body, leak.kinds[0] ?? null]);
    if (leak.warnings.length) m.warnings = leak.warnings;
    for (const a of attachments) await this.db.query('INSERT INTO message_attachments (message_id, storage_key, mime, size_bytes) VALUES ($1,$2,$3,$4)', [m.id, a.key, a.mime, a.size]);
    return m;
  }

  /** Hides phone numbers, emails and links while the job is live, explains why, and escalates repeat attempts to move a job off the platform. */
  private async checkLeak(u: AuthUser, conversationId: string, body: string) {
    const on = (await this.db.one<any>(`SELECT value FROM platform_settings WHERE key='chat.leak_detection'`))?.value;
    if (on === false) return { body, kinds: [] as string[], warnings: [] as string[] };
    const conv = await this.db.one<any>(`SELECT b.status, b.professional_id FROM conversations c LEFT JOIN bookings b ON b.id=c.booking_id WHERE c.id=$1`, [conversationId]);
    if (!conv?.status || ['completed', 'settled', 'refunded', 'partially_refunded', 'cancelled', 'declined'].includes(conv.status)) return { body, kinds: [] as string[], warnings: [] as string[] };
    const r = detectLeak(body);
    if (!r.kinds.length) return { body, kinds: [] as string[], warnings: [] as string[] };
    for (const k of r.kinds) await this.db.query(`INSERT INTO contact_leak_events (user_id, conversation_id, kind, action) VALUES ($1,$2,$3,'masked')`, [u.id, conversationId, k]);
    const n = Number((await this.db.one<any>(`SELECT count(*) n FROM contact_leak_events WHERE user_id=$1 AND created_at > now() - interval '30 days'`, [u.id]))!.n);
    const after = Number((await this.db.one<any>(`SELECT value FROM platform_settings WHERE key='chat.leak_block_after'`))?.value ?? 3);
    if (n >= after && n % after === 0) {
      await this.db.query(`INSERT INTO fraud_flags (user_id, booking_id, signal, score) SELECT $1, c.booking_id, 'off_platform_contact', $2 FROM conversations c WHERE c.id=$3`, [u.id, n, conversationId]).catch(() => {});
      const pro = await this.db.one<any>('SELECT id FROM professional_profiles WHERE user_id=$1', [u.id]);
      if (pro) await this.resolution.addIncident({ id: u.id, roles: u.roles, perms: u.perms } as any, pro.id, { kind: 'off_platform', points: 1, note: `Repeated attempts to share contact details or move payment off the platform (${n} in 30 days).` }).catch(() => {});
    }
    const keepText = r.kinds.every((k) => k === 'payment_request');
    return { body: keepText ? body : r.redacted, kinds: r.kinds as string[], warnings: [...new Set(r.kinds.map((k) => LEAK_WARNING[k]))] };
  }

  async history(u: AuthUser, conversationId: string) {
    await this.assertMember(u.id, conversationId);
    return this.db.query('SELECT m.*, (SELECT json_agg(a) FROM message_attachments a WHERE a.message_id=m.id) attachments FROM messages m WHERE conversation_id=$1 ORDER BY created_at LIMIT 500', [conversationId]);
  }
}

@WebSocketGateway({ namespace: '/chat', cors: corsOptions })
export class ChatGateway implements OnGatewayConnection {
  @WebSocketServer() io!: Server;
  constructor(private jwt: JwtService, private s: MessagingService, private db: Db) {}
  async handleConnection(sock: Socket) {
    try { const p = await this.jwt.verifyAsync(String(sock.handshake.auth?.token ?? ''), { secret: process.env.JWT_ACCESS_SECRET }); sock.data.user = { id: p.sub, roles: [], perms: [] }; }
    catch { sock.disconnect(true); }
  }
  @SubscribeMessage('join') async join(@ConnectedSocket() s: Socket, @MessageBody() d: { conversationId: string }) { await this.s.assertMember(s.data.user.id, d.conversationId); await s.join(d.conversationId); return { ok: true }; }
  @SubscribeMessage('message') async message(@ConnectedSocket() s: Socket, @MessageBody() d: { conversationId: string; body: string }) {
    const m = await this.s.send(s.data.user, d.conversationId, String(d.body).slice(0, 4000));
    this.io.to(d.conversationId).emit('message', m);
    return m;
  }
  @SubscribeMessage('typing') typing(@ConnectedSocket() s: Socket, @MessageBody() d: { conversationId: string }) { s.to(d.conversationId).emit('typing', { userId: s.data.user.id }); }
  @SubscribeMessage('read') async read(@ConnectedSocket() s: Socket, @MessageBody() d: { conversationId: string }) {
    await this.db.query('UPDATE conversation_members SET last_read_at=now() WHERE conversation_id=$1 AND user_id=$2', [d.conversationId, s.data.user.id]);
    s.to(d.conversationId).emit('read', { userId: s.data.user.id, at: Date.now() });
  }
}

@Controller('messages')
export class MessagingController {
  constructor(private s: MessagingService, private db: Db) {}
  @Post('booking/:id') open(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.s.forBooking(u, id); }
  @Get('conversation/:id') history(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.s.history(u, id); }
  @Post('conversation/:id') send(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    const i = parse(z.object({ body: z.string().min(1).max(4000), attachments: z.array(z.object({ key: z.string(), mime: z.string(), size: z.number() })).default([]) }), b);
    return this.s.send(u, id, i.body, i.attachments);
  }
  @Post('conversation/:id/block') async block(@CurrentUser() u: AuthUser, @Param('id') id: string) { await this.s.assertMember(u.id, id); await this.db.query('UPDATE conversation_members SET blocked=true WHERE conversation_id=$1 AND user_id=$2', [id, u.id]); return { ok: true }; }
  @Post('report') async report(@CurrentUser() u: AuthUser, @Body() b: unknown) {
    const i = parse(z.object({ targetKind: z.enum(['user', 'professional', 'review', 'booking', 'message']), targetId: z.string().uuid(), reason: z.string().min(3), details: z.string().optional() }), b);
    return this.db.one('INSERT INTO reports (reporter_id, target_kind, target_id, reason, details) VALUES ($1,$2,$3,$4,$5) RETURNING id', [u.id, i.targetKind, i.targetId, i.reason, i.details ?? null]);
  }
}

/* ===================== Reviews ===================== */
@Controller('reviews')
export class ReviewController {
  constructor(private db: Db) {}

  @Post('booking/:id')
  async create(@CurrentUser() u: AuthUser, @Param('id') bookingId: string, @Body() body: unknown) {
    const i = parse(z.object({
      workQuality: z.number().int().min(1).max(5).optional(), professionalism: z.number().int().min(1).max(5).optional(), punctuality: z.number().int().min(1).max(5).optional(),
      valueForMoney: z.number().int().min(1).max(5).optional(), communication: z.number().int().min(1).max(5).optional(), overall: z.number().int().min(1).max(5), body: z.string().max(2000).optional() }), body);
    const b = await this.db.one<any>('SELECT b.*, p.user_id AS pro_user FROM bookings b JOIN professional_profiles p ON p.id=b.professional_id WHERE b.id=$1', [bookingId]);
    if (!b) throw new BadRequestException('Unknown booking');
    const team = (await this.db.query<any>('SELECT user_id FROM business_members WHERE business_id=$1', [b.professional_id])).map((r) => r.user_id);
    const done = (await this.db.query<any>('SELECT booking_id FROM reviews WHERE booking_id=$1', [bookingId])).map((r) => r.booking_id);
    try {
      assertCanReview({ reviewerId: u.id, professionalOwnerIds: [b.pro_user, ...team], bookingCustomerId: b.customer_id, bookingStatus: b.status, alreadyReviewedBookingIds: done, bookingId,
        ratings: { work_quality: i.workQuality, professionalism: i.professionalism, punctuality: i.punctuality, value_for_money: i.valueForMoney, communication: i.communication, overall: i.overall } });
    } catch (e: any) { throw new BadRequestException(e.message); }
    const r = await this.db.one(
      `INSERT INTO reviews (booking_id, customer_id, professional_id, work_quality, professionalism, punctuality, value_for_money, communication, overall, body)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [bookingId, u.id, b.professional_id, i.workQuality ?? null, i.professionalism ?? null, i.punctuality ?? null, i.valueForMoney ?? null, i.communication ?? null, i.overall, i.body ?? null]);
    await this.db.query(`UPDATE professional_profiles SET rating_count = (SELECT count(*) FROM reviews WHERE professional_id=$1 AND status='published' AND counts_in_rating), rating_avg = (SELECT COALESCE(avg(overall),0) FROM reviews WHERE professional_id=$1 AND status='published' AND counts_in_rating) WHERE id=$1`, [b.professional_id]);
    return r;
  }

  /** Professionals may respond publicly; there is deliberately no endpoint for them to delete a review. */
  @Post(':id/respond')
  async respond(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    const text = parse(z.object({ body: z.string().min(2).max(1000) }), body).body;
    const r = await this.db.one<any>('SELECT r.professional_id, p.user_id FROM reviews r JOIN professional_profiles p ON p.id=r.professional_id WHERE r.id=$1', [id]);
    if (!r || r.user_id !== u.id) throw new ForbiddenException();
    await this.db.query('INSERT INTO review_responses (review_id, professional_id, body) VALUES ($1,$2,$3) ON CONFLICT (review_id) DO UPDATE SET body=EXCLUDED.body', [id, r.professional_id, text]);
    return { ok: true };
  }
  @Post(':id/flag') async flag(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() body: unknown) {
    const reason = parse(z.object({ reason: z.string().min(3) }), body).reason;
    await this.db.query(`INSERT INTO reports (reporter_id, target_kind, target_id, reason) VALUES ($1,'review',$2,$3)`, [u.id, id, reason]);
    return { ok: true };
  }
}

/* ===================== Notifications & saved items ===================== */
@Controller()
export class AccountController {
  constructor(private db: Db) {}
  @Get('notifications') list(@CurrentUser() u: AuthUser) { return this.db.query('SELECT * FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100', [u.id]); }
  @Post('notifications/:id/read') async read(@CurrentUser() u: AuthUser, @Param('id') id: string) { await this.db.query('UPDATE notifications SET read_at=now() WHERE id=$1 AND user_id=$2', [id, u.id]); return { ok: true }; }
  @Post('push-token') async token(@CurrentUser() u: AuthUser, @Body() b: unknown) { const i = parse(z.object({ token: z.string(), platform: z.enum(['ios', 'android', 'web']) }), b); await this.db.query('INSERT INTO push_tokens (user_id, token, platform) VALUES ($1,$2,$3) ON CONFLICT (token) DO UPDATE SET user_id=EXCLUDED.user_id', [u.id, i.token, i.platform]); return { ok: true }; }
  @Get('saved/professionals') saved(@CurrentUser() u: AuthUser) { return this.db.query('SELECT p.id, p.slug, p.display_name, p.rating_avg FROM saved_professionals s JOIN professional_profiles p ON p.id=s.professional_id WHERE s.user_id=$1', [u.id]); }
  @Post('saved/professionals/:id') async save(@CurrentUser() u: AuthUser, @Param('id') id: string) { await this.db.query('INSERT INTO saved_professionals (user_id, professional_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [u.id, id]); return { ok: true }; }
  @Get('locations') locations(@CurrentUser() u: AuthUser) { return this.db.query(`SELECT id,label,address,notes,ST_Y(location::geometry) lat, ST_X(location::geometry) lng FROM saved_locations WHERE user_id=$1`, [u.id]); }
  @Post('locations') async addLocation(@CurrentUser() u: AuthUser, @Body() b: unknown) {
    const i = parse(z.object({ label: z.string(), address: z.string(), lat: z.number(), lng: z.number(), notes: z.string().optional() }), b);
    return this.db.one('INSERT INTO saved_locations (user_id,label,address,location,notes) VALUES ($1,$2,$3,ST_SetSRID(ST_MakePoint($5,$4),4326)::geography,$6) RETURNING id', [u.id, i.label, i.address, i.lat, i.lng, i.notes ?? null]);
  }

    @Put('locations/:id') async editLocation(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    const i = parse(z.object({ label: z.string().min(1).optional(), address: z.string().min(3).optional(), lat: z.number().optional(), lng: z.number().optional(), notes: z.string().nullable().optional() }), b);
    const r = await this.db.one('UPDATE saved_locations SET label=COALESCE($3,label), address=COALESCE($4,address), location=CASE WHEN $5::float8 IS NULL OR $6::float8 IS NULL THEN location ELSE ST_SetSRID(ST_MakePoint($6::float8,$5::float8),4326)::geography END, notes=CASE WHEN $7::boolean THEN $8::text ELSE notes END WHERE id=$1 AND user_id=$2 RETURNING id', [id, u.id, i.label ?? null, i.address ?? null, i.lat ?? null, i.lng ?? null, i.notes !== undefined, i.notes ?? null]);
    if (!r) throw new ForbiddenException();
    return { ok: true };
  }
  @Delete('locations/:id') async removeLocation(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    await this.db.query('DELETE FROM saved_locations WHERE id=$1 AND user_id=$2', [id, u.id]);
    return { ok: true };
  }

  /** "Book again" loads the pro's CURRENT services and slots: never silently reuses an old price. */
  @Get('rebook/:bookingId') async rebook(@CurrentUser() u: AuthUser, @Param('bookingId') id: string) {
    const b = await this.db.one<any>('SELECT professional_id, address FROM bookings WHERE id=$1 AND customer_id=$2', [id, u.id]);
    if (!b) throw new ForbiddenException();
    return { professionalId: b.professional_id, address: b.address, services: await this.db.query(`SELECT ps.id, s.name FROM professional_services ps JOIN services s ON s.id=ps.service_id WHERE ps.professional_id=$1 AND ps.enabled`, [b.professional_id]) };
  }
  @Get('property-history') history(@CurrentUser() u: AuthUser, @Query('address') address: string) {
    return this.db.query(`SELECT b.completed_at, COALESCE(ps.title, s.name) service, p.display_name professional FROM bookings b JOIN professional_profiles p ON p.id=b.professional_id
      LEFT JOIN professional_services ps ON ps.id=b.professional_service_id LEFT JOIN services s ON s.id=ps.service_id WHERE b.customer_id=$1 AND b.address=$2 AND b.status IN ('completed','settlement_pending','settled') ORDER BY b.completed_at DESC`, [u.id, address]);
  }
}
