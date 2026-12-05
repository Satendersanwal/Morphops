/**
 * Synthetic operational event log for "today" (bank notices, deploys, config changes).
 * Events only become visible once the simulated clock passes their time. Their relevance to
 * an investigation is computed (time overlap × entity match), never hard-coded.
 */
import type { BankCode, MethodCode } from './model.ts';

export type EventKind = 'bank-notice' | 'deploy' | 'config' | 'network' | 'ops' | 'alert';

export interface OpsEvent {
  id: string;
  minute: number;
  kind: EventKind;
  title: string;
  detail: string;
  bank?: BankCode;
  method?: MethodCode;
  source: string;
}

export const EVENT_LOG: OpsEvent[] = [
  {
    id: 'ev-0900',
    minute: 9 * 60,
    kind: 'ops',
    title: 'Settlement files received from 10 banks',
    detail: 'T+1 files for yesterday ingested; reconciliation queued.',
    source: 'settlement-ingest',
  },
  {
    id: 'ev-1008',
    minute: 10 * 60 + 8,
    kind: 'bank-notice',
    title: 'SBI: planned UPI switch maintenance',
    detail: 'Rolling maintenance on the UPI switch; some requests may fail with network errors.',
    bank: 'SBI',
    method: 'UPI',
    source: 'bank status page',
  },
  {
    id: 'ev-1055',
    minute: 10 * 60 + 55,
    kind: 'bank-notice',
    title: 'SBI: UPI switch maintenance complete',
    detail: 'All nodes back in rotation.',
    bank: 'SBI',
    method: 'UPI',
    source: 'bank status page',
  },
  {
    id: 'ev-1130',
    minute: 11 * 60 + 30,
    kind: 'config',
    title: 'Risk rules v212 published',
    detail: 'Velocity rule for gaming merchants tightened from 8 to 6 txns/hour.',
    source: 'risk-engine',
  },
  {
    id: 'ev-1240',
    minute: 12 * 60 + 40,
    kind: 'deploy',
    title: 'checkout-web 2.31.0 deployed',
    detail: 'UI copy changes on payment page. No backend changes.',
    source: 'ci/cd',
  },
  {
    id: 'ev-1352',
    minute: 13 * 60 + 52,
    kind: 'deploy',
    title: 'payment-router 4.18.2 deployed (canary 20%)',
    detail: 'Connection-pool tuning for UPI PSP links.',
    method: 'UPI',
    source: 'ci/cd',
  },
  {
    id: 'ev-1411',
    minute: 14 * 60 + 11,
    kind: 'bank-notice',
    title: 'HDFC Bank: UPI remitter switch degraded',
    detail: 'Elevated response times on the remitter switch; requests may time out.',
    bank: 'HDFC',
    method: 'UPI',
    source: 'bank status page',
  },
  {
    id: 'ev-1424',
    minute: 14 * 60 + 24,
    kind: 'network',
    title: 'NPCI advisory: intermittent latency for some remitter banks',
    detail: 'Members advised to monitor timeout rates and avoid aggressive retries.',
    method: 'UPI',
    source: 'NPCI circular',
  },
  {
    id: 'ev-1450',
    minute: 14 * 60 + 50,
    kind: 'ops',
    title: 'Weekly payout batch started',
    detail: 'Merchant payouts for the week are being processed.',
    source: 'payouts',
  },
  {
    id: 'ev-1552',
    minute: 15 * 60 + 52,
    kind: 'bank-notice',
    title: 'HDFC Bank: UPI services restored',
    detail: 'Remitter switch back to normal response times.',
    bank: 'HDFC',
    method: 'UPI',
    source: 'bank status page',
  },
  {
    id: 'ev-1715',
    minute: 17 * 60 + 15,
    kind: 'deploy',
    title: 'payment-router 4.18.2 rolled to 100%',
    detail: 'Canary healthy.',
    method: 'UPI',
    source: 'ci/cd',
  },
];
