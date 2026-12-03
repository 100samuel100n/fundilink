import { BadRequestException, Body, Controller, Get, Injectable, NotFoundException, Param, Post, Req } from '@nestjs/common';
import { z } from 'zod';
import { LEGAL_DOCS, LEGAL_VERSIONS } from '@fundilink/domain';
import { AuthUser, CurrentUser, Db, Public, parse } from '../common/core.ts';

/** Versioned legal text. Publicly readable (sign-up links to it); acceptance is recorded per user and per version. */
@Injectable()
export class LegalService {
  constructor(private db: Db) {}
  private async current() {
    const rows = await this.db.query<{ key: string; value: unknown }>(`SELECT key, value FROM platform_settings WHERE key IN ('legal.terms_version','legal.privacy_version')`);
    const v = (k: string, d: string) => String(rows.find((r) => r.key === k)?.value ?? d).replace(/"/g, '');
    return { terms: v('legal.terms_version', LEGAL_VERSIONS.terms), privacy: v('legal.privacy_version', LEGAL_VERSIONS.privacy) };
  }
  doc(name: string) { const d = (LEGAL_DOCS as any)[name]; if (!d) throw new NotFoundException(); return d; }
  async status(u: AuthUser) {
    const cur = await this.current();
    const done = await this.db.query<{ doc: string; version: string }>('SELECT doc, version FROM terms_acceptances WHERE user_id=$1', [u.id]);
    const ok = (doc: 'terms' | 'privacy') => done.some((d) => d.doc === doc && d.version === cur[doc]);
    return { current: cur, accepted: { terms: ok('terms'), privacy: ok('privacy') }, needsAcceptance: !(ok('terms') && ok('privacy')) };
  }
  async accept(u: AuthUser, ip?: string) {
    const cur = await this.current();
    for (const doc of ['terms', 'privacy'] as const) await this.db.query('INSERT INTO terms_acceptances (user_id, doc, version, ip) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [u.id, doc, cur[doc], ip ?? null]);
    return this.status(u);
  }
}

@Controller('legal')
export class LegalController {
  constructor(private s: LegalService) {}
  @Public() @Get('doc/:name') doc(@Param('name') name: string) { return this.s.doc(name); }
  @Get('status') status(@CurrentUser() u: AuthUser) { return this.s.status(u); }
  @Post('accept') accept(@CurrentUser() u: AuthUser, @Req() req: any, @Body() b: unknown) { if (!parse(z.object({ accept: z.literal(true) }), b)) throw new BadRequestException(); return this.s.accept(u, req.ip); }
}
