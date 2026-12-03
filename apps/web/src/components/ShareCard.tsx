'use client';
import React, { useState } from 'react';
import { Button } from './ui';
import { Icon, type IconName } from './Icon';
import { useToast } from '@/lib/toast';

/** Anything a person can send to someone else (a profile link, a referral code) is a premium card: the thing itself set large, with Copy, WhatsApp and Share one click away. */
export function ShareCard({ eyebrow, title, value, kind = 'link', caption, message, icon = 'star' }: { eyebrow: string; title: string; value: string; kind?: 'link' | 'code'; caption?: string; message: string; icon?: IconName }) {
  const t = useToast(); const [copied, setCopied] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1800); t.ok('Copied'); } catch { t.err('Copy failed. Select the text and copy it.'); } };
  const share = async () => { try { if (navigator.share) await navigator.share({ text: message }); else await copy(); } catch { /* dismissed */ } };
  return (
    <div className="sharecard">
      <div className="sc-head"><span className="sc-ic"><Icon name={icon} size={20} /></span><div><div className="sc-eyebrow">{eyebrow}</div><h3>{title}</h3></div></div>
      <div className={`sc-value${kind === 'code' ? ' code' : ''}`}>{kind === 'link' ? value.replace(/^https?:\/\//, '') : value}</div>
      <div className="sc-actions">
        <Button tone="secondary" small onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>
        <a className="btn small" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
        <Button tone="secondary" small onClick={share}>Share</Button>
      </div>
      {caption ? <p className="sc-cap">{caption}</p> : null}
    </div>
  );
}
