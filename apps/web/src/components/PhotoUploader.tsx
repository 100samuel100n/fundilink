'use client';
import React, { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { errMsg } from '@/lib/hooks';
import { useToast } from '@/lib/toast';
import { Avatar, Button } from './ui';

export const AVATAR_EVENT = 'fl:avatar';
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic'];
const MAX_BYTES = 8 * 1024 * 1024;

/** Reads the signed-in person's own photo once (and again whenever they change it). */
export function useMyPhoto(enabled = true) {
  const [photo, setPhoto] = useState<{ name: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const load = () => api.accountMe().then((m) => { if (live) setPhoto({ name: m.fullName, url: m.photoUrl }); }).catch(() => {});
    load();
    window.addEventListener(AVATAR_EVENT, load);
    return () => { live = false; window.removeEventListener(AVATAR_EVENT, load); };
  }, [enabled]);
  return photo;
}

/** Profile photo for any kind of account: pick, upload straight to storage, then save it on the account. */
export function PhotoUploader({ onChange }: { onChange?: (url: string | null) => void }) {
  const t = useToast();
  const me = useMyPhoto();
  const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState<string | null | undefined>(undefined);
  const input = useRef<HTMLInputElement>(null);
  const url = local !== undefined ? local : me?.url ?? null;
  const name = me?.name ?? 'Me';

  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!TYPES.includes(f.type)) return t.err('Please choose a JPG, PNG, WebP or HEIC photo.');
    if (f.size > MAX_BYTES) return t.err('That photo is too large. Please choose one under 8 MB.');
    setBusy(true);
    try {
      const slot = await api.avatarUploadUrl(f.type);
      const r = await fetch(slot.uploadUrl, { method: 'PUT', headers: { 'content-type': f.type }, body: f });
      if (!r.ok) throw new Error('The upload did not go through. Please try again.');
      const saved = await api.setAvatar(slot.key);
      setLocal(saved.photoUrl); onChange?.(saved.photoUrl);
      window.dispatchEvent(new Event(AVATAR_EVENT));
      t.ok('Photo saved');
    } catch (x) { t.err(errMsg(x)); }
    setBusy(false);
  };
  const remove = async () => {
    setBusy(true);
    try { await api.removeAvatar(); setLocal(null); onChange?.(null); window.dispatchEvent(new Event(AVATAR_EVENT)); t.ok('Photo removed'); } catch (x) { t.err(errMsg(x)); }
    setBusy(false);
  };

  return (
    <div className="row wrap-r" style={{ gap: 16, alignItems: 'center' }}>
      <Avatar name={name} src={url} size={84} />
      <div className="stack" style={{ gap: 8 }}>
        <div className="row wrap-r">
          <Button small loading={busy} onClick={() => input.current?.click()}>{url ? 'Change photo' : 'Add a photo'}</Button>
          {url ? <Button small tone="ghost" disabled={busy} onClick={remove}>Remove</Button> : null}
        </div>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/heic" onChange={pick} aria-label="Choose a profile photo" style={{ display: 'none' }} />
        <span className="small muted">A clear face photo helps people trust who is coming to their door. JPG, PNG, WebP or HEIC, up to 8 MB.</span>
      </div>
    </div>
  );
}
