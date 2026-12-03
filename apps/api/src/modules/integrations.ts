import { Controller, Get } from '@nestjs/common';
import { Perm } from '../common/core.ts';
import { Payments } from '../providers/providers.ts';
import { pesalinkConfigFromEnv, pesalinkConfigProblems } from '../providers/pesalink.ts';

const has = (...k: string[]) => k.every((x) => !!process.env[x]);

/** Admin "what is configured" panel. Booleans and names of missing variables only; never values. */
@Controller('admin/integrations')
export class IntegrationsController {
  constructor(private pay: Payments) {}
  @Get() @Perm('payments.methods.write')
  status() {
    const row = (id: string, label: string, ok: boolean, missing: string[], note?: string) => ({ id, label, configured: ok, missing, note });
    const need = (...k: string[]) => k.filter((x) => !process.env[x]);
    const pl = pesalinkConfigProblems(pesalinkConfigFromEnv());
    return {
      items: [
        row('mpesa', 'M-Pesa (Daraja)', has('MPESA_CONSUMER_KEY', 'MPESA_CONSUMER_SECRET'), need('MPESA_CONSUMER_KEY', 'MPESA_CONSUMER_SECRET'), `PAYMENT_PROVIDER=${process.env.PAYMENT_PROVIDER ?? 'mock'}`),
        row('pesalink', 'Bank transfer (PesaLink)', pl.length === 0, pl, `BANK_PROVIDER=${process.env.BANK_PROVIDER ?? 'mock'}`),
        row('livekit', 'Internet calling (LiveKit)', has('LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET'), need('LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET')),
        row('telnyx', 'Phone-bridge fallback (Telnyx)', has('TELNYX_API_KEY', 'TELNYX_VOICE_CONNECTION_ID', 'TELNYX_FROM'), need('TELNYX_API_KEY', 'TELNYX_VOICE_CONNECTION_ID', 'TELNYX_FROM')),
        row('mapbox', 'Place search (Mapbox)', has('MAPBOX_TOKEN'), need('MAPBOX_TOKEN'), 'Session tokens: PLACES_SESSION_TOKENS or the places.session_tokens setting'),
        row('ai', 'AI assistant', has('ANTHROPIC_API_KEY'), need('ANTHROPIC_API_KEY'), 'Without it the assistant uses built-in rules and still hands off to staff'),
      ],
    };
  }
}
