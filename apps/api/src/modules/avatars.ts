import { BadRequestException, Body, Controller, Delete, Get, Injectable, NotFoundException, Param, Post, Put } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { Storage } from '../providers/providers.ts';
import { Audit, AuthUser, CurrentUser, Db, Perm, parse } from '../common/core.ts';

/**
 * Profile photos for every kind of user. The photo is stored as a storage key on the user; the API signs a short-lived display URL
 * wherever a photo is shown. A Google profile picture is used until the person uploads their own.
 */
@Injectable()
export class AvatarService {
  constructor(private db: Db, private storage: Storage, private audit: Audit) {}
  private sign(key: string | null | undefined, fallback?: string | null) { return key ? this.storage.downloadUrl(key, 3600).catch(() => fallback ?? null) : Promise.resolve(fallback ?? null); }
  /** userId -> display URL (or null). One query, one signature per person. */
  async map(userIds: (string | null | undefined)[]): Promise<Map<string, string | null>> {
    const ids = [...new Set(userIds.filter(Boolean) as string[])];
    const out = new Map<string, string | null>();
    if (!ids.length) return out;
    const rows = await this.db.query<any>('SELECT id, avatar_key, avatar_url FROM users WHERE id = ANY($1::uuid[])', [ids]);
    await Promise.all(rows.map(async (r) => out.set(r.id, await this.sign(r.avatar_key, r.avatar_url))));
    return out;
  }
  async one(userId: string) { return (await this.map([userId])).get(userId) ?? null; }

  async uploadUrl(u: AuthUser, contentType: string) {
    const key = `avatar/${u.id}/${randomUUID()}`;
    return { key, uploadUrl: await this.storage.uploadUrl(key, contentType) };
  }
  async set(u: AuthUser, key: string) {
    if (!key.startsWith(`avatar/${u.id}/`)) throw new BadRequestException('That photo does not belong to your account.');
    await this.db.query('UPDATE users SET avatar_key=$2 WHERE id=$1', [u.id, key]);
    return { photoUrl: await this.one(u.id) };
  }
  async remove(userId: string) { await this.db.query('UPDATE users SET avatar_key=NULL, avatar_url=NULL WHERE id=$1', [userId]); return { photoUrl: null }; }
  async me(u: AuthUser) {
    const r = await this.db.one<any>('SELECT id, full_name, email, phone, avatar_key IS NOT NULL has_photo FROM users WHERE id=$1', [u.id]);
    return { id: r.id, fullName: r.full_name, email: r.email, roles: u.roles, hasUploadedPhoto: r.has_photo, photoUrl: await this.one(u.id) };
  }
}

@Controller('account')
export class AvatarController {
  constructor(private s: AvatarService, private audit: Audit) {}
  @Get('me') me(@CurrentUser() u: AuthUser) { return this.s.me(u); }
  @Post('avatar/upload-url') up(@CurrentUser() u: AuthUser, @Body() b: unknown) { return this.s.uploadUrl(u, parse(z.object({ contentType: z.string().regex(/^image\/(jpeg|png|webp|heic)$/) }), b).contentType); }
  @Put('avatar') set(@CurrentUser() u: AuthUser, @Body() b: unknown) { return this.s.set(u, parse(z.object({ key: z.string().max(200) }), b).key); }
  @Delete('avatar') del(@CurrentUser() u: AuthUser) { return this.s.remove(u.id); }
  /** Moderation: remove an inappropriate photo. */
  @Perm('trust.adjust') @Delete('avatar/admin/:userId') async adminDel(@CurrentUser() u: AuthUser, @Param('userId') id: string) {
    await this.audit.log(u, { action: 'avatar.remove', kind: 'user', id });
    return this.s.remove(id);
  }
}
