'use client';
import React, { use } from 'react';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import { Async, Skeleton } from '@/components/ui';
import { Page } from '@/components/Page';

/** A published CMS page (guide or policy). The body is plain text with blank-line paragraphs. */
export default function HelpPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const q = useAsync(() => api.contentPage(slug), [slug], { cache: 'content-page' });
  return (
    <Async state={q} skeleton={<Page title="Help"><Skeleton h={30} n={4} /></Page>}>{(p) => (
      <Page title={p.title}>{String(p.body ?? '').split(/\n{2,}/).map((para: string, i: number) => <p key={i}>{para.replace(/[#*_`>]/g, '').trim()}</p>)}</Page>
    )}</Async>
  );
}
