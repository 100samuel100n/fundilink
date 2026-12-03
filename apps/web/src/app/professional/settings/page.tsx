'use client';
import React from 'react';
import { useAuth } from '@/lib/auth';
import { LocationCard } from '@/components/LocationCard';
import { PayoutAccountCard } from '@/components/PayoutAccountCard';
import { PhotoUploader } from '@/components/PhotoUploader';
import { Card, PageTitle } from '@/components/ui';

export default function Settings() {
  const { roles } = useAuth();
  const memberOnly = roles.includes('business_member') && !roles.includes('professional');
  return (
    <><PageTitle title="Settings" />
      <Card style={{ marginBottom: 16 }}><h3>Profile photo</h3><p className="muted small">Customers see this on your profile and on their booking.</p><PhotoUploader /></Card>
      {memberOnly ? null : <><LocationCard /><PayoutAccountCard /></>}</>
  );
}
