'use client';
import React from 'react';
import { AuthProvider } from '@/lib/auth';
import { ToastProvider } from '@/lib/toast';
import { CompareProvider } from './Compare';
import { ThemeProvider } from '@/lib/theme';
import { BadgeProvider } from '@/lib/badges';
import { CommandProvider } from './CommandPalette';
import { LivePill } from './LivePill';
import { PlanPrompt } from './PlanPrompt';

export function Providers({ children }: { children: React.ReactNode }) {
  return <ThemeProvider><AuthProvider><BadgeProvider><ToastProvider><CompareProvider><CommandProvider>{children}<LivePill /><PlanPrompt /></CommandProvider></CompareProvider></ToastProvider></BadgeProvider></AuthProvider></ThemeProvider>;
}
