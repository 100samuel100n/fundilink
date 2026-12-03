'use client';
import React, { useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import { fmtDay, parseRange, ymd } from '@/lib/time';
import { Async, Card, Empty, Skeleton } from './ui';
import { Icon } from './Icon';
import { BookingGrid } from './BookingList';

const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const OFF = ['cancelled', 'declined', 'draft', 'pending_payment', 'awaiting_acceptance', 'refunded'];

/** Month view with a dot per job, blocked days shaded, and the selected day's agenda beneath. */
export function ScheduleCalendar() {
  const jobs = useAsync(() => api.bookings('professional'), [], { cache: 'bookings-professional' });
  const av = useAsync(() => api.availability(), [], { cache: 'availability' });
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [sel, setSel] = useState(() => new Date());
  const counts = useMemo(() => { const m = new Map<string, number>(); for (const b of jobs.data ?? []) { if (OFF.includes(b.status)) continue; const r = parseRange(b.scheduled_during); if (r) m.set(ymd(r.start), (m.get(ymd(r.start)) ?? 0) + 1); } return m; }, [jobs.data]);
  const blocked = (d: Date) => (av.data?.timeOff ?? []).some((t) => { const a = new Date(t.starts_at), z = new Date(t.ends_at); return d >= new Date(a.getFullYear(), a.getMonth(), a.getDate()) && d <= z; });
  const agenda = useMemo(() => (jobs.data ?? []).filter((b) => { const r = parseRange(b.scheduled_during); return r && !OFF.includes(b.status) && ymd(r.start) === ymd(sel); }).sort((a, b) => +parseRange(a.scheduled_during)!.start - +parseRange(b.scheduled_during)!.start), [jobs.data, sel]);
  const lead = month.getDay(); const n = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = [...Array.from({ length: lead }, () => null), ...Array.from({ length: n }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1))];
  const shift = (k: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + k, 1));
  return (
    <Card>
      <div className="row between" style={{ marginBottom: 10 }}>
        <button type="button" className="btn sm ghost icon-btn" onClick={() => shift(-1)} aria-label="Previous month"><span style={{ display: 'inline-flex', transform: 'scaleX(-1)' }}><Icon name="chevronRight" size={18} /></span></button>
        <button type="button" className="btn sm ghost" onClick={() => { const t = new Date(); setMonth(new Date(t.getFullYear(), t.getMonth(), 1)); setSel(t); }} aria-label="Jump to today"><strong>{month.toLocaleDateString('en-KE', { month: 'long', year: 'numeric' })}</strong></button>
        <button type="button" className="btn sm ghost icon-btn" onClick={() => shift(1)} aria-label="Next month"><Icon name="chevronRight" size={18} /></button>
      </div>
      <div className="cal" role="grid" aria-label="Schedule">
        {DOW.map((d, i) => <div key={i} className="dow" role="columnheader">{d}</div>)}
        {cells.map((d, i) => {
          if (!d) return <span key={i} />;
          const k = ymd(d); const c = counts.get(k) ?? 0; const isSel = k === ymd(sel);
          return (
            <button key={i} type="button" className={[isSel ? 'on' : '', k === ymd(new Date()) ? 'today' : '', blocked(d) ? 'off' : ''].join(' ').trim()} onClick={() => setSel(d)} aria-label={`${d.toDateString()}${c ? `, ${c} jobs` : ''}${blocked(d) ? ', time off' : ''}`} aria-pressed={isSel}>
              {d.getDate()}{c ? <span className="dots">{Array.from({ length: Math.min(3, c) }).map((_, j) => <i key={j} />)}</span> : null}
            </button>
          );
        })}
      </div>
      <h3 style={{ marginTop: 20 }}>{fmtDay(sel)}</h3>
      <Async state={jobs} skeleton={<Skeleton h={80} />}>{() => blocked(sel) && !agenda.length ? <p className="muted">You are blocked out on this day.</p> : <BookingGrid list={agenda} base="/professional/bookings" empty={<Empty title="Nothing scheduled" body="Jobs for this day will show here." />} />}</Async>
    </Card>
  );
}
