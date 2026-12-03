/**
 * PesaLink (Kenya's instant bank-to-bank rail, run by IPSL) adapter.
 *
 *   money in  : "pay by bank transfer". The customer is shown OUR collection account and a unique reference, sends the money from
 *               their banking app, and we confirm when the bank's credit notification (IPN) arrives, or when finance matches the
 *               deposit by hand in Admin > Payments. Nothing is credited on a customer's say-so.
 *   money out : bank payouts to a professional's account through your bank's PesaLink "send money" API.
 *
 * PesaLink itself is not called directly by merchants; a participating bank / aggregator exposes it. This client is written against the
 * Equity "Jenga" style API (OAuth merchant token + RSA-SHA256 signed transfer requests), which is the most common route. Every URL, path
 * and field that differs between banks is an environment variable, so switching bank is configuration, not code. Before go-live, check the
 * request fields and the signature string below against YOUR bank's current API document. Test with PESALINK_ENV=sandbox first.
 *
 * Plain class (no Nest decorators) so it can be exercised against a fake server.
 */
import { createSign, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

export class PesaLinkError extends Error {
  constructor(message: string, public status = 0, public code?: string, public body?: unknown) { super(message); this.name = 'PesaLinkError'; }
}

export interface PesaLinkConfig {
  env: 'sandbox' | 'production';
  baseUrl: string;
  apiKey: string;                // Api-Key header on the token call
  merchantCode: string;
  consumerSecret: string;
  authPath: string;
  sendPath: string;              // PesaLink to a bank account
  sourceAccount: string;         // the account that funds payouts
  sourceName: string;
  privateKeyPem: string;         // signs transfer requests; the matching public key is uploaded to the bank portal
  collect: { bankName: string; accountNumber: string; accountName: string; branch?: string; paybill?: string };
  callbackSecret: string;        // part of the IPN URL; how incoming credit notifications are authenticated
  callbackIps: string;
  countryCode: string;
}

export function pesalinkConfigFromEnv(e: NodeJS.ProcessEnv = process.env): PesaLinkConfig {
  const env = (e.PESALINK_ENV ?? 'sandbox') === 'production' ? 'production' : 'sandbox';
  let pem = (e.PESALINK_PRIVATE_KEY_PEM ?? '').replace(/\\n/g, '\n');
  if (!pem && e.PESALINK_PRIVATE_KEY_PATH) { try { pem = readFileSync(e.PESALINK_PRIVATE_KEY_PATH, 'utf8'); } catch { /* reported by problems() */ } }
  return {
    env,
    baseUrl: (e.PESALINK_BASE_URL || (env === 'production' ? 'https://api.finserve.africa' : 'https://uat.finserve.africa')).replace(/\/$/, ''),
    apiKey: e.PESALINK_API_KEY ?? '',
    merchantCode: e.PESALINK_MERCHANT_CODE ?? '',
    consumerSecret: e.PESALINK_CONSUMER_SECRET ?? '',
    authPath: e.PESALINK_AUTH_PATH || '/authentication/api/v3/authenticate/merchant',
    sendPath: e.PESALINK_SEND_PATH || '/v3-apis/transaction-api/v3.0/remittance/pesalinkacc',
    sourceAccount: e.PESALINK_SOURCE_ACCOUNT ?? '',
    sourceName: e.PESALINK_SOURCE_NAME ?? 'FundiLink',
    privateKeyPem: pem,
    collect: { bankName: e.PESALINK_COLLECT_BANK ?? '', accountNumber: e.PESALINK_COLLECT_ACCOUNT ?? '', accountName: e.PESALINK_COLLECT_ACCOUNT_NAME ?? '', branch: e.PESALINK_COLLECT_BRANCH, paybill: e.PESALINK_COLLECT_PAYBILL },
    callbackSecret: e.PESALINK_CALLBACK_SECRET ?? '',
    callbackIps: e.PESALINK_CALLBACK_IPS ?? '',
    countryCode: e.PESALINK_COUNTRY_CODE ?? 'KE',
  };
}

/** What is still missing. `collect` = taking payments, `payouts` = paying professionals. */
export function pesalinkConfigProblems(c: PesaLinkConfig, opts: { collect: boolean; payouts: boolean } = { collect: true, payouts: true }): string[] {
  const p: string[] = [];
  if (opts.collect) {
    if (!c.collect.accountNumber) p.push('PESALINK_COLLECT_ACCOUNT (the account customers transfer to) is empty');
    if (!c.collect.accountName) p.push('PESALINK_COLLECT_ACCOUNT_NAME is empty');
    if (!c.collect.bankName) p.push('PESALINK_COLLECT_BANK is empty');
    if (!c.callbackSecret || c.callbackSecret.length < 24) p.push('PESALINK_CALLBACK_SECRET must be 24+ random characters (openssl rand -hex 24)');
  }
  if (opts.payouts) {
    if (!c.apiKey) p.push('PESALINK_API_KEY is empty');
    if (!c.merchantCode) p.push('PESALINK_MERCHANT_CODE is empty');
    if (!c.consumerSecret) p.push('PESALINK_CONSUMER_SECRET is empty');
    if (!c.sourceAccount) p.push('PESALINK_SOURCE_ACCOUNT (the account that funds payouts) is empty');
    if (!/BEGIN (RSA )?PRIVATE KEY/.test(c.privateKeyPem)) p.push('PESALINK_PRIVATE_KEY_PEM / PESALINK_PRIVATE_KEY_PATH does not hold a private key');
  }
  return p;
}

/** Kenyan banks reachable over PesaLink. Codes are the CBK bank codes; confirm against the PesaLink participant list your bank gives you. */
export const KE_BANKS: { code: string; name: string }[] = [
  { code: '01', name: 'KCB Bank' }, { code: '02', name: 'Standard Chartered' }, { code: '03', name: 'ABSA Bank Kenya' }, { code: '05', name: 'Bank of India' },
  { code: '06', name: 'Bank of Baroda' }, { code: '07', name: 'NCBA Bank' }, { code: '10', name: 'Prime Bank' }, { code: '11', name: 'Co-operative Bank' },
  { code: '12', name: 'National Bank of Kenya' }, { code: '14', name: 'M-Oriental Bank' }, { code: '16', name: 'Citibank' }, { code: '17', name: 'Habib Bank AG Zurich' },
  { code: '18', name: 'Middle East Bank' }, { code: '19', name: 'Bank of Africa' }, { code: '23', name: 'Consolidated Bank' }, { code: '25', name: 'Credit Bank' },
  { code: '26', name: 'Access Bank (Transnational)' }, { code: '31', name: 'Stanbic Bank' }, { code: '35', name: 'ABC Bank' }, { code: '43', name: 'Ecobank' },
  { code: '49', name: 'Spire Bank' }, { code: '50', name: 'Paramount Bank' }, { code: '51', name: 'Kingdom Bank' }, { code: '54', name: 'Victoria Commercial Bank' },
  { code: '55', name: 'Guaranty Trust Bank (GTBank)' }, { code: '57', name: 'I&M Bank' }, { code: '61', name: 'HF Group' }, { code: '63', name: 'Diamond Trust Bank' },
  { code: '66', name: 'Sidian Bank' }, { code: '68', name: 'Equity Bank' }, { code: '70', name: 'Family Bank' }, { code: '72', name: 'Gulf African Bank' },
  { code: '74', name: 'First Community Bank' }, { code: '75', name: 'DIB Bank Kenya' }, { code: '76', name: 'United Bank for Africa (UBA)' },
];
export const bankByCode = (code?: string | null) => KE_BANKS.find((b) => b.code === code) ?? null;

export const pesalinkReference = (intentId: string) => `FL${intentId.replace(/-/g, '').slice(0, 8).toUpperCase()}`;

export class PesaLinkClient {
  private tok?: { v: string; exp: number };
  constructor(readonly cfg: PesaLinkConfig = pesalinkConfigFromEnv(), private http: typeof fetch = fetch) {}

  private async token(): Promise<string> {
    if (this.tok && this.tok.exp > Date.now() + 60_000) return this.tok.v;
    const r = await this.http(`${this.cfg.baseUrl}${this.cfg.authPath}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Api-Key': this.cfg.apiKey },
      body: JSON.stringify({ merchantCode: this.cfg.merchantCode, consumerSecret: this.cfg.consumerSecret }),
    });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok || !(j.accessToken ?? j.access_token)) throw new PesaLinkError('The bank could not sign us in. Check the PesaLink credentials.', r.status, undefined, j);
    this.tok = { v: j.accessToken ?? j.access_token, exp: Date.now() + Number(j.expiresIn ?? j.expires_in ?? 3000) * 1000 };
    return this.tok.v;
  }

  /** RSA-SHA256 over the concatenated fields, base64. For PesaLink-to-account the string is: source account + amount + currency + reference. */
  sign(parts: (string | number)[]): string {
    return createSign('RSA-SHA256').update(parts.join('')).sign(this.cfg.privateKeyPem).toString('base64');
  }

  /** Send money to a bank account. `amountMinor` is cents; banks take major units with two decimals. */
  async send(a: { reference: string; amountMinor: number; bankCode: string; accountNumber: string; accountName: string; phone?: string; description?: string }) {
    const amount = (a.amountMinor / 100).toFixed(2);
    const date = new Date().toISOString().slice(0, 10);
    const body = {
      source: { countryCode: this.cfg.countryCode, name: this.cfg.sourceName, accountNumber: this.cfg.sourceAccount },
      destination: { type: 'bank', countryCode: this.cfg.countryCode, name: a.accountName, bankCode: a.bankCode, accountNumber: a.accountNumber, ...(a.phone ? { mobileNumber: a.phone } : {}) },
      transfer: { type: 'PesaLink', amount, currencyCode: 'KES', reference: a.reference, date, description: (a.description ?? 'FundiLink payout').slice(0, 60) },
    };
    const signature = this.sign([this.cfg.sourceAccount, amount, 'KES', a.reference]);
    let r: Response;
    try {
      r = await this.http(`${this.cfg.baseUrl}${this.cfg.sendPath}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await this.token()}`, Signature: signature }, body: JSON.stringify(body),
      });
    } catch (e) { throw new PesaLinkError(`Could not reach the bank: ${(e as Error).message}`); }
    const j: any = await r.json().catch(() => ({}));
    // Banks answer with a status block. Anything that is not an explicit success is NOT treated as paid.
    const ok = r.ok && (j.status === true || /success|accepted|queued|pending|processing/i.test(String(j.status ?? j.message ?? '')) || j.data?.transactionId);
    if (!ok) throw new PesaLinkError(String(j.message ?? j.errors?.[0]?.message ?? `The bank rejected the transfer (${r.status})`).slice(0, 200), r.status, String(j.code ?? ''), j);
    const txn = String(j.data?.transactionId ?? j.transactionId ?? j.data?.reference ?? a.reference);
    const settled = /success|completed|paid/i.test(String(j.data?.status ?? j.status ?? ''));
    return { transactionId: txn, settled };
  }
}

/** IPN bodies differ between banks, so read the reference and amount from every field name seen in practice. */
export function parseBankCredit(body: any): { reference: string | null; amountKes: number | null; bankRef: string | null; payerName: string | null; success: boolean } {
  const pick = (...v: any[]) => v.find((x) => x !== undefined && x !== null && String(x).trim() !== '');
  const reference = pick(body?.transaction?.billNumber, body?.transaction?.reference, body?.customer?.reference, body?.bank?.reference, body?.accountReference, body?.reference, body?.billRefNumber);
  const amount = Number(pick(body?.transaction?.orderAmount, body?.transaction?.amount, body?.amount, body?.transAmount));
  const status = String(pick(body?.transaction?.status, body?.status, 'success'));
  return {
    reference: reference ? String(reference).trim().toUpperCase() : null,
    amountKes: Number.isFinite(amount) ? amount : null,
    bankRef: (pick(body?.bank?.reference, body?.transaction?.reference, body?.transactionId, body?.transId) as string | undefined) ?? null,
    payerName: (pick(body?.customer?.name, body?.payerName, body?.bank?.name) as string | undefined) ?? null,
    success: /success|completed|paid|ok/i.test(status),
  };
}

export const newCallbackSecret = () => randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '').slice(0, 16);
