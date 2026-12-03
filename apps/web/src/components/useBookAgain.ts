'use client';
import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { errMsg } from '@/lib/hooks';
import { useToast } from '@/lib/toast';

/** One-click "Book again": resolve the professional from the old booking (compare() maps id to slug), then open the booking flow with the address prefilled. */
export function useBookAgain() {
  const router = useRouter(); const t = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const bookAgain = useCallback(async (bookingId: string) => {
    setBusy(bookingId);
    try {
      const rb = await api.rebook(bookingId);
      const [row] = await api.compare([rb.professionalId]);
      if (!row) throw new Error('This professional is no longer available to book.');
      router.push(`/app/book/${row.slug}?rebook=${bookingId}`);
    } catch (e) { t.err(errMsg(e)); } finally { setBusy(null); }
  }, [router, t]);
  return { bookAgain, busy };
}
