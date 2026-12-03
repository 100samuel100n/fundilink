import { NextResponse } from 'next/server';

/** Android app links: verifies the app. Set ANDROID_SHA256_FINGERPRINTS (comma-separated; from `eas credentials` or the Play Console app-signing page). */
export const dynamic = 'force-static';
export function GET() {
  const fingerprints = (process.env.ANDROID_SHA256_FINGERPRINTS || '').split(',').map((s) => s.trim()).filter(Boolean);
  return NextResponse.json([{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: process.env.ANDROID_PACKAGE || 'ke.fundilink.app', sha256_cert_fingerprints: fingerprints } }]);
}
