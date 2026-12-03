'use client';
import { AssistantChat } from '@/components/AssistantChat';
import { PageTitle } from '@/components/ui';

export default function Help() {
  return <><PageTitle title="Help assistant" sub="Questions about jobs, payouts or your account? Ask here, or ask for a person." /><AssistantChat side="professional" /></>;
}
