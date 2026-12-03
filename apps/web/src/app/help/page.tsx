import { Page } from '@/components/Page';
import { HelpCenter } from '@/components/HelpCenter';
export const metadata = { title: 'Help centre' };
export default function P() {
  return <Page title="Help centre" lead="Quick answers. Sensitive cases go to a person."><HelpCenter /></Page>;
}
