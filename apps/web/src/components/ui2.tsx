'use client';
import React, { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { Icon, type IconName } from './Icon';
import { Button, cx } from './ui';
import { useTheme, type ThemePref } from '@/lib/theme';
import type { Insight } from '@/lib/insights';

/* ------------------------------------------------------------------ Segmented control */
export function Segmented<V extends string>({ value, options, onChange, label }: { value: V; options: { value: V; label: string; count?: number }[]; onChange: (v: V) => void; label: string }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={cx('seg-i', value === o.value && 'on')} onClick={() => onChange(o.value)}>
          {o.label}{o.count ? <span className="seg-n">{o.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ Banner / Stat / Progress */
export function Banner({ tone = 'info', title, children, action, icon }: { tone?: 'info' | 'warn' | 'bad' | 'good' | 'brand'; title?: string; children?: React.ReactNode; action?: React.ReactNode; icon?: IconName }) {
  const ico: IconName = icon ?? (tone === 'warn' ? 'alert' : tone === 'bad' ? 'alertCircle' : tone === 'good' ? 'check' : tone === 'brand' ? 'sparkles' : 'shield');
  return (
    <div className={cx('banner', tone)} role={tone === 'bad' ? 'alert' : 'status'}>
      <span className="banner-ico" aria-hidden><Icon name={ico} size={20} /></span>
      <div className="banner-body">{title ? <strong>{title}</strong> : null}{children ? <div className="small">{children}</div> : null}</div>
      {action ? <div className="banner-act">{action}</div> : null}
    </div>
  );
}

export function StatTile({ label, value, hint, icon, tone, href, trend }: { label: string; value: React.ReactNode; hint?: string; icon?: IconName; tone?: 'warn' | 'bad' | 'good'; href?: string; trend?: number | null }) {
  const body = (
    <>
      <div className="row between"><span className="lbl2">{label}</span>{icon ? <span className={cx('tile-ico', tone)}><Icon name={icon} size={18} /></span> : null}</div>
      <div className="n">{value}</div>
      <div className="l">{hint}{trend != null ? <span className={cx('trend', trend >= 0 ? 'up' : 'down')}>{trend >= 0 ? '▲' : '▼'} {Math.abs(trend)}%</span> : null}</div>
    </>
  );
  return href ? <Link href={href} className="stat tile link">{body}</Link> : <div className="stat tile">{body}</div>;
}

export function ProgressBar({ value, tone = 'good' }: { value: number; tone?: 'good' | 'warn' | 'bad' }) {
  const pct = Math.max(0, Math.min(1, value));
  return <div className="pbar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct * 100)}><i className={tone} style={{ width: `${pct * 100}%` }} /></div>;
}

/* ------------------------------------------------------------------ charts (plain DOM: themeable, responsive, no dependency) */
export interface Datum { label: string; value: number }
export function BarChart({ data, height = 160, format = (n: number) => String(n), color }: { data: Datum[]; height?: number; format?: (n: number) => string; color?: string }) {
  const [sel, setSel] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const idx = sel ?? data.length - 1;
  return (
    <figure className="chart" aria-label={`Bar chart: ${data.map((d) => `${d.label} ${format(d.value)}`).join(', ')}`}>
      <figcaption className="row between"><span className="muted small">{data[idx]?.label}</span><strong className="money">{data[idx] ? format(data[idx].value) : ''}</strong></figcaption>
      <div className="bars" style={{ height }}>
        {data.map((d, i) => (
          <button key={`${d.label}${i}`} type="button" className={cx('bar', i === idx && 'on')} onClick={() => setSel(i)} onMouseEnter={() => setSel(i)} onFocus={() => setSel(i)} onMouseLeave={() => setSel(null)} aria-label={`${d.label}: ${format(d.value)}`}>
            <i style={{ height: `${Math.max(3, (d.value / max) * 100)}%`, background: color }} />
          </button>
        ))}
      </div>
      <div className="bars-x">{data.map((d, i) => <span key={`${d.label}${i}`}>{d.label}</span>)}</div>
    </figure>
  );
}
export function HBars({ rows, format = (n: number) => String(n), color }: { rows: Datum[]; format?: (n: number) => string; color?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return <div className="hbars">{rows.map((r, i) => <div key={`${r.label}${i}`}><div className="row between"><span className="small">{r.label}</span><strong className="small money">{format(r.value)}</strong></div><div className="pbar"><i style={{ width: `${(r.value / max) * 100}%`, background: color }} /></div></div>)}</div>;
}

/* ------------------------------------------------------------------ Dialog (modal, focus-trapped, Esc to close) */
export function Dialog({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children?: React.ReactNode; footer?: React.ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const tid = useId();
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
    const focusables = () => Array.from(box.current?.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])') ?? []);
    (box.current?.querySelector<HTMLElement>('[data-autofocus]') ?? focusables()[1] ?? focusables()[0])?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
      if (e.key === 'Tab') { const f = focusables(); if (!f.length) return; const first = f[0], last = f[f.length - 1]; if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } }
    };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = prevOverflow; prev?.focus?.(); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="dlg-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={cx('dlg', wide && 'wide')} role="dialog" aria-modal="true" aria-labelledby={tid} ref={box}>
        <div className="row between dlg-h"><h3 id={tid} style={{ margin: 0 }}>{title}</h3><button type="button" className="btn sm ghost" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button></div>
        <div className="dlg-b">{children}</div>
        {footer ? <div className="dlg-f">{footer}</div> : null}
      </div>
    </div>
  );
}

/**
 * Sensitive actions need a written reason (it goes to the audit log). `ask()` resolves with the reason, or null if dismissed.
 * Same rule as the mobile staff console: nothing sensitive changes without a recorded justification.
 */
export function useReason() {
  const [st, setSt] = useState<{ title: string; confirm: string; danger: boolean; min: number; label: string; resolve: (v: string | null) => void } | null>(null);
  const [text, setText] = useState('');
  const ask = (o: { title: string; confirm?: string; danger?: boolean; min?: number; label?: string }) => new Promise<string | null>((resolve) => { setText(''); setSt({ title: o.title, confirm: o.confirm ?? 'Confirm', danger: !!o.danger, min: o.min ?? 5, label: o.label ?? 'Reason (written to the audit log)', resolve }); });
  const done = (v: string | null) => { st?.resolve(v); setSt(null); };
  const node = (
    <Dialog open={!!st} onClose={() => done(null)} title={st?.title ?? ''} footer={<><Button tone="ghost" onClick={() => done(null)}>Cancel</Button><Button tone={st?.danger ? 'danger' : undefined} disabled={text.trim().length < (st?.min ?? 5)} onClick={() => done(text.trim())}>{st?.confirm}</Button></>}>
      <div className="field"><label htmlFor="reason-box">{st?.label}</label><textarea id="reason-box" data-autofocus value={text} onChange={(e) => setText(e.target.value)} /><span className="hint">At least {st?.min ?? 5} characters.</span></div>
    </Dialog>
  );
  return { node, ask };
}

/* ------------------------------------------------------------------ Insight ("For you") card */
export function InsightCard({ i }: { i: Insight }) {
  return (
    <div className={cx('insight', i.tone)}>
      <span className="insight-ico" aria-hidden><Icon name={i.icon} size={20} /></span>
      <div className="insight-b"><strong>{i.title}</strong><div className="small muted">{i.body}</div></div>
      <Link className="btn sm" href={i.route}>{i.cta}</Link>
    </div>
  );
}

/* ------------------------------------------------------------------ Theme toggle (system / light / dark) */
const THEMES: { v: ThemePref; icon: IconName; label: string }[] = [{ v: 'system', icon: 'monitor', label: 'Match device' }, { v: 'light', icon: 'sun', label: 'Light' }, { v: 'dark', icon: 'moon', label: 'Dark' }];
export function ThemeToggle({ compact }: { compact?: boolean }) {
  const { pref, setPref, cycle } = useTheme();
  if (compact) { const cur = THEMES.find((t) => t.v === pref)!; return <button type="button" className="btn sm ghost icon-btn" onClick={cycle} aria-label={`Theme: ${cur.label}. Click to change`} title={`Theme: ${cur.label}`}><Icon name={cur.icon} size={18} /></button>; }
  return <div className="seg" role="radiogroup" aria-label="Theme">{THEMES.map((t) => <button key={t.v} type="button" role="radio" aria-checked={pref === t.v} className={cx('seg-i', pref === t.v && 'on')} onClick={() => setPref(t.v)}><Icon name={t.icon} size={16} /> {t.label}</button>)}</div>;
}

/* ------------------------------------------------------------------ SearchInput */
export function SearchInput({ value, onChange, placeholder, onSubmit }: { value: string; onChange: (v: string) => void; placeholder: string; onSubmit?: () => void }) {
  return (
    <div className="search-in"><Icon name="search" size={18} />
      <input type="search" value={value} placeholder={placeholder} aria-label={placeholder} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') onSubmit?.(); }} />
    </div>
  );
}
