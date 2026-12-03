import { TERMS } from '@fundilink/domain';
import { LegalView } from '@/components/LegalView';
export const metadata = { title: 'Terms of service' };
export default function P() { return <LegalView doc={TERMS} other={{ href: '/privacy', label: 'Privacy Policy' }} />; }
