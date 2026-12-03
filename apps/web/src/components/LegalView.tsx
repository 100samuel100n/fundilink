import React from 'react';
import type { LegalDoc } from '@fundilink/domain';
import { LEGAL_ENTITY } from '@fundilink/domain';

/** Renders a versioned legal document (Terms or Privacy Policy) with a table of contents. Server-renderable and print-friendly. */
export function LegalView({ doc, other }: { doc: LegalDoc; other: { href: string; label: string } }) {
  return (
    <main id="main" className="wrap narrow section prose legal">
      <style>{`@media print { .hdr, .footer, .legal-toc, .legal-actions, .bottomnav { display: none !important; } .legal { max-width: none; padding: 0; } .legal h2 { break-after: avoid; } a { color: inherit; text-decoration: none; } }
.legal-toc ol { columns: 2; column-gap: 24px; padding-left: 18px; } @media (max-width: 640px) { .legal-toc ol { columns: 1; } } .legal section { scroll-margin-top: 80px; }`}</style>
      <h1 style={{ fontSize: '2.2rem' }}>{doc.title}</h1>
      <p className="muted small">Version {doc.version} · Effective {doc.effective} · {LEGAL_ENTITY.company}</p>
      <p className="legal-actions small">Print this page (Ctrl+P) to save a copy · <a href={other.href}>{other.label}</a></p>
      <p>{doc.intro}</p>
      <nav className="legal-toc card flat" aria-label="Contents" style={{ margin: '16px 0 24px' }}>
        <strong>Contents</strong>
        <ol>{doc.sections.map((s) => <li key={s.id}><a href={`#${s.id}`}>{s.title.replace(/^\d+\.\s*/, '')}</a></li>)}</ol>
      </nav>
      {doc.sections.map((s) => (
        <section key={s.id} id={s.id}>
          <h2>{s.title}</h2>
          {s.body.map((p, i) => <p key={i}>{p}</p>)}
        </section>
      ))}
      <p className="small muted" style={{ marginTop: 32 }}>Questions? <a href={`mailto:${doc.doc === 'privacy' ? LEGAL_ENTITY.privacyEmail : LEGAL_ENTITY.email}`}>{doc.doc === 'privacy' ? LEGAL_ENTITY.privacyEmail : LEGAL_ENTITY.email}</a></p>
    </main>
  );
}
