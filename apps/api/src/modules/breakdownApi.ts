import { Controller, ForbiddenException, Get, Injectable, NotFoundException, Param } from '@nestjs/common';
import { customerBreakdown, professionalBreakdown, type BreakdownInput } from '@fundilink/domain';
import { AuthUser, CurrentUser, Db } from '../common/core.ts';
import { BookingService } from './bookings.ts';

/** One booking, two honest price views. The server decides which one you get from who you are on the booking. */
@Injectable()
export class BreakdownService {
  constructor(private db: Db, private bookings: BookingService) {}

  async forBooking(u: AuthUser, id: string) {
    const b = await this.db.one<any>('SELECT * FROM bookings WHERE id=$1', [id]);
    if (!b) throw new NotFoundException();
    const side = await this.bookings.sideOf(b, u.id);
    const staff = !side && (u.perms.includes('bookings.read') || u.perms.includes('*'));
    if (!side && !staff) throw new ForbiddenException();
    const [items, addons, paid] = await Promise.all([
      this.db.query<any>('SELECT label, kind, quantity, unit_amount FROM booking_items WHERE booking_id=$1 AND revision_id IS NULL ORDER BY id', [id]),
      this.db.query<any>(`SELECT r.reason title, r.extra_total gross, r.extra_net net, r.extra_commission commission, (r.payment_status='paid') paid FROM quotation_revisions r WHERE r.booking_id=$1 AND r.status='approved' AND r.extra_total IS NOT NULL`, [id]).catch(() => [] as any[]),
      this.db.one<any>(`SELECT 1 FROM payment_intents WHERE booking_id=$1 AND purpose='booking' AND status='succeeded' LIMIT 1`, [id]),
    ]);
    const input: BreakdownInput = {
      currency: b.currency, paymentMode: b.payment_mode,
      items: items.map((i) => ({ label: i.label, kind: i.kind, quantity: Number(i.quantity), unitAmount: Number(i.unit_amount) })),
      subtotal: Number(b.subtotal), customerFee: Number(b.customer_fee), tax: Number(b.tax), discount: Number(b.discount ?? 0), couponCode: b.coupon_code,
      total: Number(b.total), commission: Number(b.commission), commissionBps: Number(b.commission_bps), professionalNet: Number(b.professional_net),
      addons: addons.map((a) => ({ title: a.title, gross: Number(a.gross), net: Number(a.net), commission: Number(a.commission ?? 0), paid: !!a.paid })),
      paid: !!paid || ['completed', 'settlement_pending', 'settled'].includes(b.status),
    };
    // Staff (support, finance) see both so they can explain a price to either party.
    return { reference: b.reference, status: b.status, customer: side !== 'professional' ? customerBreakdown(input) : undefined, professional: side !== 'customer' ? professionalBreakdown(input) : undefined, side: side ?? 'staff' };
  }
}

@Controller('bookings')
export class BreakdownController {
  constructor(private s: BreakdownService) {}
  @Get(':id/breakdown') one(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.s.forBooking(u, id); }
}
