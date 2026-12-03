import { BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, Logger, NotFoundException, Param, Post, Put, Query } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { AuthUser, CurrentUser, Db, Perm, parse } from '../common/core.ts';
import { Ai } from '../providers/providers.ts';
import { Notifier } from './notifier.ts';

type Topic = 'payments' | 'booking' | 'dispute' | 'verification' | 'safety' | 'account' | 'other';
type Urgency = 'low' | 'normal' | 'high' | 'urgent';
interface Action { label: string; action: 'open_booking' | 'open_payments' | 'open_payout' | 'open_referrals' | 'open_promotions' | 'open_settings' | 'call_support' | 'contact_pro'; bookingId?: string }
interface AiTurn { reply: string; topic: Topic; urgency: Urgency; handoff: boolean; actions: Action[] }

const HUMAN_ASK = /\b(human|real person|agent|staff|someone|representative|support team|talk to (a )?(person|someone)|speak to)\b/i;
const URGENT = /(unsafe|assault|harass|threat|injur|gas leak|fire|sparking|police|stolen|scam|fraud|hacked)/i;
const SENSITIVE = /(refund|chargeback|double charged|money (is )?missing|not (been )?paid|dispute|account (locked|suspended|banned)|verification (rejected|failed))/i;

/** What the assistant may say about how FundiLink works. Anything outside this it must not invent: it offers a person instead. */
const KB = `
BOOKING: search -> choose a professional -> describe the job -> pick a time -> see the price -> pay -> professional accepts -> travels (live map) -> start PIN -> work -> customer confirms -> review.
PAYMENT: M-Pesa is the main way to pay; bank transfer (PesaLink) may also be offered. Money is held until the customer confirms the job is done. Some jobs are "pay on site".
PRICES: Customers see the service amount, travel and other costs, any service fee, any promo taken off, and the total. Professionals see what the service earned, other costs, FundiLink's fee and what they receive. A promo never reduces a professional's earnings.
PAYOUTS: Professionals set a payout account (M-Pesa or bank) in Earnings. The first account is active immediately. Changing it needs an SMS code and takes effect after a cool-down (default 24 hours); the old account is used until then and the change can be cancelled.
REFERRALS: Share your link or code. A new person signs up with it (or adds it in their first 14 days). Both get reward points after the referred person's first completed job.
PROMOTIONS: Public promos and personal promos sent to you appear under Promotions and are applied at checkout.
CALLS: You can call the other person in the app only while a job is confirmed or in progress. Numbers stay private.
CANCELLING/REFUNDS: Cancelling before work starts refunds automatically. Refunds after work starts go through support review.
SAFETY: Never encourage DIY on gas, electrical or structural faults; advise switching off at the mains and booking a qualified professional.`;

const firstName = (n?: string | null) => (n ?? '').trim().split(/\s+/)[0] || 'A member';

@Injectable()
export class AssistantService {
  private log = new Logger('Assistant');
  constructor(private db: Db, private ai: Ai, private notifier: Notifier) {}

  private async aiOn() { const r = await this.db.one<any>(`SELECT value FROM platform_settings WHERE key='assistant.ai_enabled'`); return !r || r.value === true || r.value === 'true'; }

  private async context(u: AuthUser, bookingId?: string) {
    const roles = (await this.db.query<{ code: string }>(`SELECT r.code FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=$1`, [u.id])).map((r) => r.code);
    const bookings = await this.db.query<any>(
      `SELECT b.id, b.reference, b.status FROM bookings b WHERE b.customer_id=$1 OR b.professional_id IN (SELECT id FROM professional_profiles WHERE user_id=$1) ORDER BY (b.id=$2::uuid) DESC, b.created_at DESC LIMIT 4`, [u.id, bookingId ?? null]);
    const pending = await this.db.one<any>(`SELECT count(*)::int n FROM payment_intents WHERE user_id=$1 AND status='pending' AND created_at > now() - interval '2 days'`, [u.id]);
    return { roles, bookings, pendingPayments: pending?.n ?? 0 };
  }

  private fallback(text: string, ctx: Awaited<ReturnType<AssistantService['context']>>): AiTurn {
    const t = text.toLowerCase();
    const b = ctx.bookings[0];
    const mk = (reply: string, topic: Topic, actions: Action[] = []): AiTurn => ({ reply, topic, urgency: 'normal', handoff: false, actions });
    if (/payout|withdraw|paid out|receive my money/.test(t)) return mk('Payouts go to the account you set in Earnings. The first account is active at once; a changed account takes over after a short cool-down for your safety, and you can cancel the change. If a payout is late, I can connect you to our team.', 'payments', [{ label: 'Open payout settings', action: 'open_payout' }]);
    if (/refer/.test(t)) return mk('Share your referral link or code from Rewards. New people can also type your code at sign-up. You both earn points after their first completed job.', 'account', [{ label: 'Open referrals', action: 'open_referrals' }]);
    if (/promo|discount|coupon|offer/.test(t)) return mk('Promotions that are open to everyone, and any personal ones sent to you, are listed under Promotions and applied at checkout.', 'payments', [{ label: 'See promotions', action: 'open_promotions' }]);
    if (/pay|mpesa|m-pesa|bank|price|fee|charge/.test(t)) return mk('You can pay with M-Pesa (main option) or bank transfer when available. Your price breakdown shows the service, any travel, any fee, any promo and the total. If something looks wrong, I can connect you to our team.', 'payments', b ? [{ label: `Open booking ${b.reference}`, action: 'open_booking', bookingId: b.id }] : []);
    if (/cancel|reschedul/.test(t)) return mk('You can cancel or reschedule from the booking page. Cancelling before work starts refunds automatically.', 'booking', b ? [{ label: `Open booking ${b.reference}`, action: 'open_booking', bookingId: b.id }] : []);
    if (/call|phone/.test(t)) return mk('You can call from the booking page while a job is confirmed or in progress. Your number stays private.', 'booking', b ? [{ label: 'Open booking', action: 'open_booking', bookingId: b.id }] : []);
    return { reply: 'I can help with bookings, payments, payouts, promotions and referrals. Tell me a bit more, or I can connect you to a person from our team.', topic: 'other', urgency: 'normal', handoff: false, actions: [{ label: 'Talk to a person', action: 'call_support' }] };
  }

  private async think(u: AuthUser, convo: { role: string; body: string }[], ctx: Awaited<ReturnType<AssistantService['context']>>): Promise<AiTurn> {
    const last = convo.filter((m) => m.role === 'user').at(-1)?.body ?? '';
    const asked = HUMAN_ASK.test(last), urgent = URGENT.test(last), sensitive = SENSITIVE.test(last);
    let turn: AiTurn | null = null;
    if (await this.aiOn()) {
      try {
        const out = await this.ai.complete(
          `You are FundiLink's support assistant for a Kenyan marketplace that connects customers with skilled professionals. Be brief, warm and concrete. Use ONLY the knowledge below and the user's data; never invent prices, policies, refunds, timings or account facts. If you cannot resolve it, or it involves money that went missing, a dispute, safety, or an account action, set handoff true so a person takes over.
KNOWLEDGE:${KB}
USER: roles=${ctx.roles.join(',')}; pending payments=${ctx.pendingPayments}; recent bookings=${ctx.bookings.map((b) => `${b.reference}:${b.status}`).join(', ') || 'none'}.
Reply ONLY JSON: {"reply":string,"topic":"payments|booking|dispute|verification|safety|account|other","urgency":"low|normal|high|urgent","handoff":boolean,"actions":[{"label":string,"action":"open_booking|open_payments|open_payout|open_referrals|open_promotions|open_settings|call_support"}]}`,
          convo.slice(-10).map((m) => `${m.role === 'user' ? 'user' : 'assistant'}: ${m.body}`).join('\n'), { json: true, maxTokens: 500 });
        const m = out.match(/\{[\s\S]*\}/);
        const j = m ? JSON.parse(m[0]) : null;
        if (j?.reply) turn = { reply: String(j.reply).slice(0, 1200), topic: (j.topic ?? 'other') as Topic, urgency: (j.urgency ?? 'normal') as Urgency, handoff: !!j.handoff, actions: Array.isArray(j.actions) ? j.actions.slice(0, 3) : [] };
      } catch (e) { this.log.warn(`AI unavailable, using built-in answers: ${(e as Error).message}`); }
    }
    turn ??= this.fallback(last, ctx);
    // Rules that never depend on the model: asking for a person, safety words and money-at-risk words always reach a human.
    if (asked || urgent || sensitive) { turn.handoff = true; if (urgent) turn.urgency = 'urgent'; else if (sensitive && turn.urgency === 'normal') turn.urgency = 'high'; if (turn.topic === 'other' && sensitive) turn.topic = 'payments'; if (urgent) turn.topic = 'safety'; }
    return turn;
  }

  private async addMsg(convId: string, role: 'user' | 'assistant' | 'agent' | 'system', body: string, authorId: string | null = null, meta: object = {}) {
    return (await this.db.one<any>('INSERT INTO assistant_messages (conversation_id, role, author_id, body, meta) VALUES ($1,$2,$3,$4,$5) RETURNING id, role, body, meta, created_at', [convId, role, authorId, body, JSON.stringify(meta)]))!;
  }
  private async owned(u: AuthUser, id: string) {
    const c = await this.db.one<any>('SELECT * FROM assistant_conversations WHERE id=$1 AND user_id=$2', [id, u.id]);
    if (!c) throw new NotFoundException();
    return c;
  }
  private shape(m: any) { return { id: Number(m.id), role: m.role, body: m.body, actions: m.meta?.actions ?? [], at: m.created_at }; }

  async message(u: AuthUser, i: { conversationId?: string; message: string; bookingId?: string }) {
    const conv = i.conversationId ? await this.owned(u, i.conversationId)
      : (await this.db.one<any>(`INSERT INTO assistant_conversations (user_id, booking_id) VALUES ($1,$2) RETURNING *`, [u.id, i.bookingId ?? null]))!;
    if (conv.status === 'closed') throw new BadRequestException('This conversation is closed. Start a new one.');
    const um = await this.addMsg(conv.id, 'user', i.message);
    await this.db.query('UPDATE assistant_conversations SET updated_at=now() WHERE id=$1', [conv.id]);
    const out: any[] = [um];

    if (conv.status === 'human') { if (conv.assigned_agent) void this.notifier.send(conv.assigned_agent, { template: 'assistant_user_message', title: 'New message from a customer', body: i.message.slice(0, 120), data: { kind: 'assistant', conversationId: conv.id }, channels: ['push', 'in_app'] }); return { conversationId: conv.id, status: 'human', messages: out.map((m) => this.shape(m)) }; }
    if (conv.status === 'waiting_human') return { conversationId: conv.id, status: 'waiting_human', messages: out.map((m) => this.shape(m)) };

    const history = await this.db.query<any>('SELECT role, body FROM assistant_messages WHERE conversation_id=$1 ORDER BY id DESC LIMIT 12', [conv.id]);
    const turn = await this.think(u, history.reverse(), await this.context(u, i.bookingId ?? conv.booking_id));
    await this.db.query('UPDATE assistant_conversations SET topic=$2, urgency=$3 WHERE id=$1', [conv.id, turn.topic, turn.urgency]);
    out.push(await this.addMsg(conv.id, 'assistant', turn.reply, null, { actions: turn.actions }));
    let status = 'ai';
    if (turn.handoff) { const h = await this.handoff(conv.id, u, turn.topic, turn.urgency); out.push(...h.messages); status = h.status; }
    return { conversationId: conv.id, status, messages: out.map((m) => this.shape(m)) };
  }

  /** "Talk to a person" button, or an AI/keyword decision. */
  async requestHuman(u: AuthUser, conversationId: string) {
    const c = await this.owned(u, conversationId);
    if (c.status !== 'ai') return { conversationId, status: c.status, messages: [] };
    const h = await this.handoff(c.id, u, (c.topic ?? 'other') as Topic, (c.urgency ?? 'normal') as Urgency);
    return { conversationId, status: h.status, queue: await this.queueInfo(conversationId), messages: h.messages.map((m) => this.shape(m)) };
  }

  private async summarize(convId: string) {
    const msgs = await this.db.query<any>(`SELECT role, body FROM assistant_messages WHERE conversation_id=$1 AND role IN ('user','assistant') ORDER BY id`, [convId]);
    const text = msgs.map((m) => `${m.role}: ${m.body}`).join('\n').slice(-3000);
    try { if (await this.aiOn()) return (await this.ai.complete('Summarise this support chat for the staff member taking over in 2-3 short lines: what the person needs, what was already tried, anything urgent. No greeting.', text, { maxTokens: 160 })).trim(); } catch { /* fall through */ }
    return msgs.filter((m) => m.role === 'user').slice(-3).map((m) => m.body).join(' | ').slice(0, 400);
  }

  /** Finds an available person (online, recent heartbeat, right topic, under their limit; least busy first) or queues with a ticket. */
  async handoff(convId: string, u: AuthUser, topic: Topic, urgency: Urgency) {
    const summary = await this.summarize(convId);
    const candidates = await this.db.query<any>(
      `SELECT sp.user_id, x.full_name, (SELECT count(*) FROM assistant_conversations c WHERE c.assigned_agent=sp.user_id AND c.status='human')::int active, sp.max_active
         FROM staff_presence sp JOIN users x ON x.id=sp.user_id
        WHERE sp.status='online' AND sp.last_seen > now() - interval '3 minutes' AND (cardinality(sp.topics)=0 OR $1 = ANY(sp.topics)) AND sp.user_id <> $2
          AND EXISTS (SELECT 1 FROM user_roles ur JOIN role_permissions rp ON rp.role_id=ur.role_id JOIN permissions p ON p.id=rp.permission_id WHERE ur.user_id=sp.user_id AND p.code='assistant.handle')
        ORDER BY 3 ASC, sp.last_seen DESC`, [topic, u.id]);
    const agent = candidates.find((a) => a.active < a.max_active) ?? null;
    const messages: any[] = [];
    if (agent) {
      await this.db.query(`UPDATE assistant_conversations SET status='human', assigned_agent=$2, summary=$3, handed_off_at=now(), updated_at=now() WHERE id=$1`, [convId, agent.user_id, summary]);
      messages.push(await this.addMsg(convId, 'system', `You are now chatting with ${firstName(agent.full_name)} from FundiLink support.`));
      void this.notifier.send(agent.user_id, { template: 'assistant_handoff', title: urgency === 'urgent' ? 'URGENT: customer needs you' : 'A customer needs you', body: summary.slice(0, 140), data: { kind: 'assistant', conversationId: convId }, channels: ['push', 'in_app'] });
      return { status: 'human' as const, messages };
    }
    // nobody free: open a ticket so it is never lost, keep the chat, and answer when someone comes online
    const t = await this.db.one<any>(`INSERT INTO support_tickets (reference, user_id, booking_id, subject, priority, escalated_from_ai) VALUES ($1,$2,(SELECT booking_id FROM assistant_conversations WHERE id=$3),$4,$5,true) RETURNING id, reference`,
      [`SUP-${randomBytes(3).toString('hex').toUpperCase()}`, u.id, convId, `Assistant hand-off: ${topic}`, urgency]);
    await this.db.query(`INSERT INTO support_messages (ticket_id, author_id, body) VALUES ($1,$2,$3)`, [t.id, u.id, summary || 'Assistant hand-off']);
    await this.db.query(`UPDATE assistant_conversations SET status='waiting_human', ticket_id=$2, summary=$3, handed_off_at=now(), updated_at=now() WHERE id=$1`, [convId, t.id, summary]);
    messages.push(await this.addMsg(convId, 'system', `Our team is busy or offline right now. I have opened ticket ${t.reference} with everything you told me, so you will not need to repeat yourself. We will reply here and send you a notification.`));
    return { status: 'waiting_human' as const, messages };
  }

  /** Where a waiting person is in line, how many agents are online, and a rough wait. Honest when nobody is online. */
  async queueInfo(convId: string) {
    const c = await this.db.one<any>(`SELECT status, urgency, handed_off_at, topic, call_requested_at FROM assistant_conversations WHERE id=$1`, [convId]);
    if (!c || c.status !== 'waiting_human') return null;
    const rank = `CASE urgency WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END`;
    const ahead = Number((await this.db.one<any>(`SELECT count(*) n FROM assistant_conversations x WHERE x.status='waiting_human' AND x.id<>$1 AND ((${rank.replace(/urgency/g, 'x.urgency')}) < (CASE $2 WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END) OR ((${rank.replace(/urgency/g, 'x.urgency')}) = (CASE $2 WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END) AND x.handed_off_at < $3))`, [convId, c.urgency, c.handed_off_at ?? new Date()]))!.n);
    const online = Number((await this.db.one<any>(`SELECT count(*) n FROM staff_presence WHERE status='online' AND last_seen > now() - interval '3 minutes'`))!.n);
    const per = Number((await this.db.one<any>(`SELECT value FROM platform_settings WHERE key='assistant.avg_handle_minutes'`))?.value ?? 6);
    const waitMinutes = online > 0 ? Math.max(1, Math.ceil(((ahead + 1) * per) / online)) : null;
    return { position: ahead + 1, ahead, agentsOnline: online, estimatedWaitMinutes: waitMinutes, callRequested: !!c.call_requested_at,
      message: online === 0 ? 'Nobody from our team is online right now. We have saved your request and will notify you as soon as someone picks it up.' : ahead === 0 ? 'You are next in line.' : `${ahead} ${ahead === 1 ? 'person is' : 'people are'} ahead of you.` };
  }
  /** "Call me instead": records the request, hands the chat to staff if it is still with the AI, and puts it higher in the queue. */
  async requestCall(u: AuthUser, id: string, window?: string) {
    const c = await this.owned(u, id);
    await this.db.query(`UPDATE assistant_conversations SET call_requested_at=now(), call_window=$2, urgency = CASE WHEN urgency IN ('low','normal') THEN 'high' ELSE urgency END WHERE id=$1`, [id, window ?? null]);
    await this.addMsg(id, 'system', 'You asked for a call. An agent will ring you in the app as soon as they pick this up.');
    if (c.status === 'ai') return this.requestHuman(u, id);
    return this.get(u, id);
  }

  async get(u: AuthUser, id: string, after = 0) {
    const c = await this.owned(u, id);
    const msgs = await this.db.query<any>('SELECT id, role, body, meta, created_at FROM assistant_messages WHERE conversation_id=$1 AND id>$2 ORDER BY id LIMIT 100', [id, after]);
    const agent = c.assigned_agent ? await this.db.one<any>('SELECT full_name FROM users WHERE id=$1', [c.assigned_agent]) : null;
    return { conversationId: c.id, status: c.status, agentName: agent ? firstName(agent.full_name) : null, ticketId: c.ticket_id, queue: await this.queueInfo(c.id), messages: msgs.map((m) => this.shape(m)) };
  }
  async list(u: AuthUser) { return (await this.db.query<any>(`SELECT id, status, topic, updated_at, (SELECT body FROM assistant_messages m WHERE m.conversation_id=c.id ORDER BY id DESC LIMIT 1) last FROM assistant_conversations c WHERE user_id=$1 ORDER BY updated_at DESC LIMIT 20`, [u.id])).map((c) => ({ id: c.id, status: c.status, topic: c.topic, updatedAt: c.updated_at, last: c.last })); }
  async rate(u: AuthUser, id: string, rating: number) { await this.owned(u, id); await this.db.query('UPDATE assistant_conversations SET rating=$2 WHERE id=$1', [id, rating]); return { ok: true }; }
  async closeMine(u: AuthUser, id: string) { await this.owned(u, id); await this.db.query(`UPDATE assistant_conversations SET status='closed', closed_at=now() WHERE id=$1`, [id]); return { ok: true }; }

  /* ---------------- staff side ---------------- */
  async setPresence(u: AuthUser, i: { status: 'online' | 'away' | 'offline'; topics?: string[]; maxActive?: number }) {
    await this.db.query(`INSERT INTO staff_presence (user_id, status, topics, max_active, last_seen) VALUES ($1,$2,COALESCE($3,'{}'),COALESCE($4,5),now())
      ON CONFLICT (user_id) DO UPDATE SET status=$2, topics=COALESCE($3, staff_presence.topics), max_active=COALESCE($4, staff_presence.max_active), last_seen=now()`, [u.id, i.status, i.topics ?? null, i.maxActive ?? null]);
    if (i.status === 'online') await this.pullQueue(u);
    return this.queue(u);
  }
  /** An agent coming online (or sending a heartbeat) picks up the oldest waiting chats they are suited for, up to their limit. */
  private async pullQueue(u: AuthUser) {
    const me = await this.db.one<any>('SELECT topics, max_active FROM staff_presence WHERE user_id=$1', [u.id]);
    if (!me) return;
    const active = Number((await this.db.one<any>(`SELECT count(*) n FROM assistant_conversations WHERE assigned_agent=$1 AND status='human'`, [u.id]))!.n);
    const room = Math.max(0, me.max_active - active);
    if (!room) return;
    const picked = await this.db.query<any>(
      `UPDATE assistant_conversations SET status='human', assigned_agent=$1, updated_at=now() WHERE id IN (
         SELECT id FROM assistant_conversations WHERE status='waiting_human' AND user_id<>$1 AND (cardinality($2::text[])=0 OR topic = ANY($2::text[]) OR topic IS NULL)
         ORDER BY CASE urgency WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, handed_off_at LIMIT $3 FOR UPDATE SKIP LOCKED) RETURNING id, user_id`, [u.id, me.topics ?? [], room]);
    const meName = (await this.db.one<any>('SELECT full_name FROM users WHERE id=$1', [u.id]))?.full_name;
    for (const c of picked) {
      await this.addMsg(c.id, 'system', `${firstName(meName)} from FundiLink support has joined.`);
      void this.notifier.send(c.user_id, { template: 'assistant_agent_joined', title: 'A support agent is here', body: `${firstName(meName)} has picked up your chat.`, data: { kind: 'assistant', conversationId: c.id }, channels: ['push', 'in_app'] });
    }
  }
  async queue(u: AuthUser) {
    await this.db.query('UPDATE staff_presence SET last_seen=now() WHERE user_id=$1', [u.id]); // polling doubles as the heartbeat
    const me = await this.db.one<any>('SELECT status, topics, max_active FROM staff_presence WHERE user_id=$1', [u.id]);
    const rows = await this.db.query<any>(
      `SELECT c.id, c.status, c.topic, c.urgency, c.summary, c.handed_off_at, c.updated_at, c.assigned_agent, c.call_requested_at, c.call_window, x.full_name customer, t.reference ticket
         FROM assistant_conversations c JOIN users x ON x.id=c.user_id LEFT JOIN support_tickets t ON t.id=c.ticket_id
        WHERE c.status='waiting_human' OR (c.status='human' AND c.assigned_agent=$1)
        ORDER BY CASE c.urgency WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, c.handed_off_at LIMIT 100`, [u.id]);
    return { presence: me ?? { status: 'offline', topics: [], max_active: 5 }, waiting: rows.filter((r) => r.status === 'waiting_human').map((r) => this.q(r)), mine: rows.filter((r) => r.status === 'human').map((r) => this.q(r)) };
  }
  private q(r: any) { return { callRequested: !!r.call_requested_at, callWindow: r.call_window, id: r.id, customer: firstName(r.customer), topic: r.topic, urgency: r.urgency, summary: r.summary, ticket: r.ticket, since: r.handed_off_at, updatedAt: r.updated_at }; }

  async staffGet(u: AuthUser, id: string, after = 0) {
    const c = await this.db.one<any>('SELECT c.*, x.full_name customer FROM assistant_conversations c JOIN users x ON x.id=c.user_id WHERE c.id=$1', [id]);
    if (!c) throw new NotFoundException();
    const msgs = await this.db.query<any>('SELECT id, role, body, meta, created_at FROM assistant_messages WHERE conversation_id=$1 AND id>$2 ORDER BY id LIMIT 200', [id, after]);
    return { id: c.id, status: c.status, topic: c.topic, urgency: c.urgency, summary: c.summary, customer: firstName(c.customer), bookingId: c.booking_id, mine: c.assigned_agent === u.id, messages: msgs.map((m) => this.shape(m)) };
  }
  async claim(u: AuthUser, id: string) {
    const r = await this.db.one<any>(`UPDATE assistant_conversations SET status='human', assigned_agent=$2, updated_at=now() WHERE id=$1 AND status IN ('waiting_human') RETURNING id, user_id`, [id, u.id]);
    if (!r) throw new BadRequestException('Someone else already picked this up.');
    const nm = (await this.db.one<any>('SELECT full_name FROM users WHERE id=$1', [u.id]))?.full_name;
    await this.addMsg(id, 'system', `${firstName(nm)} from FundiLink support has joined.`);
    void this.notifier.send(r.user_id, { template: 'assistant_agent_joined', title: 'A support agent is here', body: `${firstName(nm)} has picked up your chat.`, data: { kind: 'assistant', conversationId: id }, channels: ['push', 'in_app'] });
    return this.staffGet(u, id);
  }
  async reply(u: AuthUser, id: string, body: string) {
    const c = await this.db.one<any>('SELECT * FROM assistant_conversations WHERE id=$1', [id]);
    if (!c) throw new NotFoundException();
    if (c.assigned_agent !== u.id) throw new ForbiddenException('Claim this conversation first.');
    const m = await this.addMsg(id, 'agent', body, u.id);
    await this.db.query('UPDATE assistant_conversations SET updated_at=now() WHERE id=$1', [id]);
    if (c.ticket_id) await this.db.query('INSERT INTO support_messages (ticket_id, author_id, staff, body) VALUES ($1,$2,true,$3)', [c.ticket_id, u.id, body]);
    void this.notifier.send(c.user_id, { template: 'support_reply', title: 'FundiLink support replied', body: body.slice(0, 120), data: { kind: 'assistant', conversationId: id }, channels: ['push', 'in_app'] });
    return this.shape(m);
  }
  async close(u: AuthUser, id: string) {
    const c = await this.db.one<any>(`UPDATE assistant_conversations SET status='closed', closed_at=now() WHERE id=$1 AND assigned_agent=$2 RETURNING ticket_id, user_id`, [id, u.id]);
    if (!c) throw new ForbiddenException();
    if (c.ticket_id) await this.db.query(`UPDATE support_tickets SET status='resolved', updated_at=now() WHERE id=$1`, [c.ticket_id]);
    await this.addMsg(id, 'system', 'This conversation was closed. You can start a new one any time.');
    return { ok: true };
  }
}

@Controller('assistant')
export class AssistantController {
  constructor(private s: AssistantService) {}
  @Post('message') message(@CurrentUser() u: AuthUser, @Body() b: unknown) { return this.s.message(u, parse(z.object({ conversationId: z.string().uuid().optional(), message: z.string().min(1).max(1500), bookingId: z.string().uuid().optional() }), b)); }
  @Get('conversations') list(@CurrentUser() u: AuthUser) { return this.s.list(u); }
  @Get('conversations/:id') get(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('after') after = '0') { return this.s.get(u, id, Number(after) || 0); }
  @Post('conversations/:id/human') human(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.s.requestHuman(u, id); }
  @Post('conversations/:id/call-request') callRequest(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) { return this.s.requestCall(u, id, parse(z.object({ window: z.string().max(60).optional() }), b ?? {}).window); }
  @Post('conversations/:id/rate') rate(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) { return this.s.rate(u, id, parse(z.object({ rating: z.number().int().min(1).max(5) }), b).rating); }
  @Post('conversations/:id/close') close(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.s.closeMine(u, id); }
}

@Controller('admin/assistant')
export class AssistantStaffController {
  constructor(private s: AssistantService) {}
  @Perm('assistant.handle') @Get('queue') queue(@CurrentUser() u: AuthUser) { return this.s.queue(u); }
  @Perm('assistant.handle') @Put('presence') presence(@CurrentUser() u: AuthUser, @Body() b: unknown) { return this.s.setPresence(u, parse(z.object({ status: z.enum(['online', 'away', 'offline']), topics: z.array(z.string()).max(8).optional(), maxActive: z.number().int().min(1).max(15).optional() }), b)); }
  @Perm('assistant.handle') @Get('conversations/:id') get(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('after') after = '0') { return this.s.staffGet(u, id, Number(after) || 0); }
  @Perm('assistant.handle') @Post('conversations/:id/claim') claim(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.s.claim(u, id); }
  @Perm('assistant.handle') @Post('conversations/:id/reply') reply(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) { return this.s.reply(u, id, parse(z.object({ body: z.string().min(1).max(2000) }), b).body); }
  @Perm('assistant.handle') @Post('conversations/:id/close') close(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.s.close(u, id); }
}
