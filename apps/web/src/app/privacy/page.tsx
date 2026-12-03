import { PRIVACY } from '@fundilink/domain';
import { LegalView } from '@/components/LegalView';
export const metadata = { title: 'Privacy policy' };
export default function P() { return <LegalView doc={PRIVACY} other={{ href: '/terms', label: 'Terms of Service' }} />; }
