import { NextResponse } from 'next/server';

/** iOS universal links: tells iPhones that https://<site>/r/* and /professionals/* should open the FundiLink app. Set APPLE_TEAM_ID. */
export const dynamic = 'force-static';
export function GET() {
  const team = process.env.APPLE_TEAM_ID || 'TEAMID';
  const bundle = process.env.IOS_BUNDLE_ID || 'ke.fundilink.app';
  return NextResponse.json(
    { applinks: { apps: [], details: [{ appIDs: [`${team}.${bundle}`], components: [{ '/': '/r/*' }, { '/': '/professionals/*' }] }] } },
    { headers: { 'content-type': 'application/json' } },
  );
}
