'use client';
import { use, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { cleanRef, storeRef } from '@/lib/referral';

/** Referral link landing: remember the code, then send the person to sign up with it pre-filled. */
export default function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const router = useRouter();
  useEffect(() => {
    const c = cleanRef(decodeURIComponent(code));
    if (c) storeRef(c, 'link');
    router.replace(`/register${c ? `?ref=${encodeURIComponent(c)}` : ''}`);
  }, [code, router]);
  return <main id="main" className="wrap section center"><p>Taking you to sign up…</p></main>;
}
