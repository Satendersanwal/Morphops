/**
 * Synthetic payments data model. ALL DATA IN MORPHOPS IS SYNTHETIC — generated from a seeded
 * PRNG so every run on the same date produces the same numbers.
 */
import { BANKS, CITIES, MERCHANTS, METHODS } from '../domains/payments/config.ts';

export type BankCode = (typeof BANKS)[number]['value'];
export type MethodCode = (typeof METHODS)[number]['value'];
export type MerchantId = (typeof MERCHANTS)[number]['value'];
export type City = (typeof CITIES)[number];
export type Status = 'success' | 'failed';

export interface Txn {
  id: string;
  ts: number;
  amount: number;
  method: MethodCode;
  bank: BankCode;
  merchant: MerchantId;
  city: City;
  status: Status;
  errorCode: string | null;
  latencyMs: number;
  customerId: string;
  deviceId: string;
  newDevice: boolean;
}

export const TZ_OFFSET_MIN = 330; // IST
export const MINUTE = 60_000;
export const DAY = 86_400_000;
export const HISTORY_DAYS = 30;
export const BUCKET_MIN = 15;
export const BUCKETS_PER_DAY = (24 * 60) / BUCKET_MIN;

export const ERROR_CODES: Record<
  string,
  { label: string; methods: MethodCode[]; userFault: boolean }
> = {
  TIMEOUT_REMITTER_BANK: {
    label: 'Remitter bank timeout',
    methods: ['UPI', 'NETBANKING'],
    userFault: false,
  },
  INSUFFICIENT_FUNDS: {
    label: 'Insufficient funds',
    methods: ['UPI', 'CARD', 'NETBANKING', 'WALLET'],
    userFault: true,
  },
  INVALID_PIN: { label: 'Incorrect UPI PIN', methods: ['UPI'], userFault: true },
  LIMIT_EXCEEDED: {
    label: 'Daily limit exceeded',
    methods: ['UPI', 'CARD', 'WALLET'],
    userFault: true,
  },
  AUTH_3DS_FAILED: {
    label: '3-D Secure authentication failed',
    methods: ['CARD'],
    userFault: false,
  },
  ISSUER_DECLINED: { label: 'Issuer declined', methods: ['CARD'], userFault: false },
  NB_SESSION_EXPIRED: {
    label: 'Netbanking session expired',
    methods: ['NETBANKING'],
    userFault: true,
  },
  RISK_DECLINED: {
    label: 'Declined by risk rules',
    methods: ['UPI', 'CARD', 'NETBANKING', 'WALLET'],
    userFault: false,
  },
  NETWORK_ERROR: {
    label: 'Network error',
    methods: ['UPI', 'CARD', 'NETBANKING', 'WALLET'],
    userFault: false,
  },
};

/** Contracted merchant discount rate by method (synthetic). UPI P2M is zero-MDR in India. */
export const MDR: Record<MethodCode, number> = {
  UPI: 0,
  CARD: 0.018,
  NETBANKING: 0.012,
  WALLET: 0.015,
};

export const bankLabel = (code: string) => BANKS.find((b) => b.value === code)?.label ?? code;
export const methodLabel = (code: string) => METHODS.find((m) => m.value === code)?.label ?? code;
export const merchantLabel = (id: string) => MERCHANTS.find((m) => m.value === id)?.label ?? id;
export const errorLabel = (code: string | null) =>
  code ? (ERROR_CODES[code]?.label ?? code) : '—';

/** IST minute of day for an epoch timestamp. */
export function minuteOfDay(ts: number): number {
  return Math.floor(((((ts + TZ_OFFSET_MIN * MINUTE) % DAY) + DAY) % DAY) / MINUTE);
}

export function istDayStart(ts: number): number {
  const offset = TZ_OFFSET_MIN * MINUTE;
  return Math.floor((ts + offset) / DAY) * DAY - offset;
}

export function istDateString(ts: number): string {
  return new Date(ts + TZ_OFFSET_MIN * MINUTE).toISOString().slice(0, 10);
}

export function fmtTime(ts: number): string {
  const m = minuteOfDay(ts);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
