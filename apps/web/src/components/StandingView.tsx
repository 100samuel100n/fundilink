'use client';
import React from 'react';
import { timeAgo, type ProStanding } from '@fundilink/sdk';
import { Badge, Stat } from './ui';

export const STANDING_LABEL: Record<string, string> = { good: 'Good standing', watch: 'On watch', limited: 'Limited visibility', suspended: 'Suspended' };
export const STANDING_TONE: Record<string, 'success' | 'warning' | 'danger'> = { good: 'success', watch: 'warning', limited: 'warning', suspended: 'danger' };
export const STANDING_MEANING: Record<string, string> = {
  good: 'You are shown normally to customers. Keep doing what you are doing.',
  watch: 'A recent problem counts against you. Nothing has changed in how you are shown, but more upheld problems would reduce your visibility.',
  limited: 'You are shown lower in search results until your points fade. You can still receive and complete bookings.',
  suspended: 'You are not receiving new bookings while our team reviews your account. Finish current jobs and contact support.',
};
export const INCIDENT_LABEL: Record<string, string> = {
  dispute_upheld: 'Problem upheld', fraud: 'Fraud or serious misconduct', no_show: 'No-show', late_cancel: 'Late cancellation', safety: 'Safety concern', off_platform: 'Moved a job off the platform', manual: 'Added by FundiLink team',
};

export function StandingBadge({ standing }: { standing: string }) { return <Badge tone={STANDING_TONE[standing] ?? 'neutral'}>{STANDING_LABEL[standing] ?? standing}</Badge>; }

export function IncidentList({ s, action }: { s: ProStanding; action?: (i: ProStanding['incidents'][number]) => React.ReactNode }) {
  if (!s.incidents.length) return <p className="small muted">No incidents recorded.</p>;
  return (
    <ul style={{ listStyle: 'none', padding: 0, margin: 0 }} className="stack">
      {s.incidents.map((i) => {
        const rev = !!i.reversed_at;
        return (
          <li key={i.id} className="card flat" style={{ padding: 12 }}>
            <div className="row between wrap-r">
              <span style={rev ? { textDecoration: 'line-through', opacity: 0.65 } : undefined}><b>{INCIDENT_LABEL[i.kind] ?? i.kind.replace(/_/g, ' ')}</b> · {i.points} point{i.points === 1 ? '' : 's'}</span>
              <span className="row" style={{ gap: 8 }}>{rev ? <Badge>Reversed</Badge> : null}<span className="small muted">{timeAgo(i.created_at)}</span>{action ? action(i) : null}</span>
            </div>
            {i.note ? <div className="small" style={rev ? { textDecoration: 'line-through', opacity: 0.65 } : undefined}>{i.note}</div> : null}
            {rev && i.reversed_reason ? <div className="small muted">Reversed: {i.reversed_reason}</div> : null}
          </li>
        );
      })}
    </ul>
  );
}

/** Rating the public sees is honest; the "recommendation" rating is what ranking uses after penalty points. */
export function StandingSummary({ s }: { s: ProStanding }) {
  return (
    <div className="grid g3">
      <Stat n={s.penalty.toFixed(1)} l="Active penalty points" />
      <Stat n={s.rating_count ? s.avg.toFixed(2) : '–'} l={`Honest rating (${s.rating_count} review${s.rating_count === 1 ? '' : 's'})`} />
      <Stat n={s.effective != null ? s.effective.toFixed(2) : '–'} l="Recommendation rating" />
    </div>
  );
}
