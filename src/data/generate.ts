/**
 * Deterministic synthetic data generator.
 *
 * Every simulated minute is generated from its own seed (date + minute), so history and the
 * live stream share one code path and any minute can be regenerated identically.
 * Today and yesterday are kept as row-level transactions; the 28 days before are rolled up
 * into 15-minute aggregates (like a warehouse would), which keeps memory small while giving
 * honest baselines for thresholds and root-cause comparisons.
 *
 * Injected scenarios (the analytics never read this config — they must discover them):
 *  - 10:15–10:50  SBI UPI: PSP network errors during switch maintenance (moderate)
 *  - 14:05–15:45  HDFC Bank UPI: remitter-bank timeouts (severe) ← the demo incident
 *  - fraud rings: bursts of high-value payments from new devices
 *  - settlement: a fee mis-application, missing credits and duplicates in bank files
 */
import { BANKS, CITIES, MERCHANTS } from '../domains/payments/config.ts';
import { hashSeed, mulberry32, pickWeighted, poisson, type Rng } from './prng.ts';
import {
  BUCKET_MIN,
  BUCKETS_PER_DAY,
  DAY,
  HISTORY_DAYS,
  MINUTE,
  istDateString,
  type BankCode,
  type City,
  type MerchantId,
  type MethodCode,
  type Txn,
} from './model.ts';

export const SCENARIO = {
  incidents: [
    {
      bank: 'HDFC',
      method: 'UPI',
      code: 'TIMEOUT_REMITTER_BANK',
      from: 14 * 60 + 5,
      to: 15 * 60 + 45,
      failProb: 0.95,
      todayOnly: true,
    },
    {
      bank: 'SBI',
      method: 'UPI',
      code: 'NETWORK_ERROR',
      from: 10 * 60 + 15,
      to: 10 * 60 + 50,
      failProb: 0.4,
      todayOnly: true,
    },
  ],
  fraudRingsPerDay: 9,
  avgPerMinute: 3,
} as const;

// Hour-of-day traffic profile (sums to ~24 → average multiplier 1).
const HOURLY = [
  0.25, 0.16, 0.12, 0.1, 0.12, 0.2, 0.42, 0.72, 1.02, 1.28, 1.45, 1.52, 1.55, 1.5, 1.42, 1.36, 1.32,
  1.38, 1.56, 1.72, 1.66, 1.4, 0.92, 0.5,
];
const METHOD_W: Array<[MethodCode, number]> = [
  ['UPI', 0.68],
  ['CARD', 0.17],
  ['NETBANKING', 0.07],
  ['WALLET', 0.08],
];
const BANK_W: Array<[BankCode, number]> = [
  ['SBI', 0.18],
  ['HDFC', 0.19],
  ['ICICI', 0.14],
  ['AXIS', 0.1],
  ['KOTAK', 0.08],
  ['PNB', 0.07],
  ['BOB', 0.07],
  ['CANARA', 0.07],
  ['IDFC', 0.06],
  ['YES', 0.04],
];
const MERCHANT_W: Array<[MerchantId, number]> = [
  ['kiranakart', 0.16],
  ['dosa-republic', 0.13],
  ['metroride', 0.12],
  ['bharatbazaar', 0.11],
  ['chaicraft', 0.1],
  ['paisaplay', 0.08],
  ['quickmeds', 0.07],
  ['urbanthreads', 0.06],
  ['voltbill', 0.06],
  ['eduspark', 0.04],
  ['cloudstay', 0.035],
  ['skyhop', 0.035],
];
const CITY_W: Array<[City, number]> = [
  ['Mumbai', 0.17],
  ['Delhi', 0.16],
  ['Bengaluru', 0.15],
  ['Hyderabad', 0.09],
  ['Chennai', 0.08],
  ['Pune', 0.07],
  ['Kolkata', 0.07],
  ['Ahmedabad', 0.06],
  ['Jaipur', 0.05],
  ['Lucknow', 0.04],
  ['Kochi', 0.03],
  ['Ranchi', 0.03],
];
// Median ticket size (₹) per merchant category.
const TICKET: Record<string, number> = {
  grocery: 450,
  food: 320,
  transport: 110,
  gaming: 260,
  fashion: 1800,
  travel: 6500,
  marketplace: 1200,
  pharmacy: 620,
  education: 3400,
  utilities: 1400,
};
const BASE_FAIL: Record<MethodCode, number> = {
  UPI: 0.024,
  CARD: 0.036,
  NETBANKING: 0.048,
  WALLET: 0.018,
};
const BANK_FAIL: Partial<Record<BankCode, number>> = {
  PNB: 1.35,
  CANARA: 1.25,
  YES: 1.3,
  BOB: 1.15,
  KOTAK: 0.85,
  HDFC: 0.9,
};
const CODES_BY_METHOD: Record<MethodCode, Array<[string, number]>> = {
  UPI: [
    ['INSUFFICIENT_FUNDS', 0.34],
    ['INVALID_PIN', 0.26],
    ['TIMEOUT_REMITTER_BANK', 0.14],
    ['LIMIT_EXCEEDED', 0.12],
    ['NETWORK_ERROR', 0.08],
    ['RISK_DECLINED', 0.06],
  ],
  CARD: [
    ['ISSUER_DECLINED', 0.32],
    ['AUTH_3DS_FAILED', 0.26],
    ['INSUFFICIENT_FUNDS', 0.22],
    ['LIMIT_EXCEEDED', 0.08],
    ['RISK_DECLINED', 0.07],
    ['NETWORK_ERROR', 0.05],
  ],
  NETBANKING: [
    ['NB_SESSION_EXPIRED', 0.42],
    ['TIMEOUT_REMITTER_BANK', 0.22],
    ['INSUFFICIENT_FUNDS', 0.2],
    ['NETWORK_ERROR', 0.1],
    ['RISK_DECLINED', 0.06],
  ],
  WALLET: [
    ['INSUFFICIENT_FUNDS', 0.55],
    ['LIMIT_EXCEEDED', 0.25],
    ['NETWORK_ERROR', 0.12],
    ['RISK_DECLINED', 0.08],
  ],
};
const CUSTOMERS = 9000;

interface FraudRing {
  minute: number;
  customer: number;
  count: number;
  merchant: MerchantId;
  method: MethodCode;
}

function fraudRings(date: string): FraudRing[] {
  const rng = mulberry32(hashSeed(date, 'fraud'));
  const rings: FraudRing[] = [];
  for (let i = 0; i < SCENARIO.fraudRingsPerDay; i++) {
    // Rings cluster at night and lunch — when reviews are thin.
    const minute = rng() < 0.45 ? Math.floor(rng() * 300) + 30 : Math.floor(rng() * 840) + 480;
    rings.push({
      minute,
      customer: Math.floor(rng() * CUSTOMERS),
      count: 4 + Math.floor(rng() * 4),
      merchant: (['paisaplay', 'bharatbazaar', 'skyhop', 'urbanthreads'] as const)[
        Math.floor(rng() * 4)
      ]!,
      method: rng() < 0.6 ? 'CARD' : 'UPI',
    });
  }
  return rings;
}

function customerProfile(c: number): { bank: BankCode; city: City } {
  const rng = mulberry32(hashSeed('customer', c));
  return { bank: pickWeighted(rng, BANK_W), city: pickWeighted(rng, CITY_W) };
}

function lognormal(rng: Rng, median: number, sigma: number): number {
  const u = Math.max(1e-9, rng());
  const v = rng();
  const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  return median * Math.exp(sigma * z);
}

const mcc = (m: MerchantId) => MERCHANTS.find((x) => x.value === m)!.mcc;

/**
 * Generate every transaction of one minute. `daysAgo` lets scenarios target "today" only.
 */
export function generateMinute(
  date: string,
  dayStart: number,
  minute: number,
  daysAgo: number,
): Txn[] {
  const rng = mulberry32(hashSeed(date, minute));
  const weekday = new Date(dayStart + 6 * 3600_000).getUTCDay();
  const weekend = weekday === 0 || weekday === 6 ? 0.88 : 1;
  const growth = 1 - daysAgo * 0.004; // gentle month-on-month growth
  const lambda = SCENARIO.avgPerMinute * HOURLY[Math.floor(minute / 60)]! * weekend * growth;
  const n = poisson(rng, lambda);
  const out: Txn[] = [];
  const mm = date.slice(5).replace('-', '');
  const hhmm = `${String(Math.floor(minute / 60)).padStart(2, '0')}${String(minute % 60).padStart(2, '0')}`;

  const make = (i: number, o: Partial<Txn> & { customer: number }): Txn => {
    const profile = customerProfile(o.customer);
    const method = o.method ?? pickWeighted(rng, METHOD_W);
    const bank = o.bank ?? (rng() < 0.9 ? profile.bank : pickWeighted(rng, BANK_W));
    const merchant = o.merchant ?? pickWeighted(rng, MERCHANT_W);
    const amount =
      o.amount ?? Math.max(10, Math.round(lognormal(rng, TICKET[mcc(merchant)] ?? 500, 0.75)));
    const failP = BASE_FAIL[method] * (BANK_FAIL[bank] ?? 1);
    let forcedCode: string | null = null;
    for (const inc of SCENARIO.incidents) {
      if (inc.todayOnly && daysAgo !== 0) continue;
      if (bank === inc.bank && method === inc.method && minute >= inc.from && minute < inc.to) {
        // Ramp up over the first few minutes so the spike looks like a real degradation.
        const ramp = Math.min(1, (minute - inc.from + 1) / 4);
        if (rng() < inc.failProb * ramp) forcedCode = inc.code;
      }
    }
    const failed = forcedCode !== null || rng() < failP;
    const errorCode = failed ? (forcedCode ?? pickWeighted(rng, CODES_BY_METHOD[method])) : null;
    const timeout = errorCode === 'TIMEOUT_REMITTER_BANK';
    const latencyMs = Math.round(
      timeout ? 28_000 + rng() * 4_000 : lognormal(rng, method === 'CARD' ? 1400 : 850, 0.45),
    );
    const newDevice = o.newDevice ?? rng() < 0.03;
    return {
      id: `pay_${mm}${hhmm}${String(i).padStart(2, '0')}`,
      ts: dayStart + minute * MINUTE + Math.floor(rng() * 59_000),
      amount,
      method,
      bank,
      merchant,
      city: o.city ?? (rng() < 0.85 ? profile.city : pickWeighted(rng, CITY_W)),
      status: failed ? 'failed' : 'success',
      errorCode,
      latencyMs,
      customerId: `C${String(o.customer).padStart(5, '0')}`,
      deviceId: newDevice
        ? `D${o.customer}-${Math.floor(rng() * 1e6).toString(36)}`
        : `D${o.customer}-0`,
      newDevice,
    };
  };

  for (let i = 0; i < n; i++) out.push(make(i, { customer: Math.floor(rng() * CUSTOMERS) }));

  for (const ring of fraudRings(date)) {
    if (minute < ring.minute || minute >= ring.minute + ring.count) continue;
    const step = minute - ring.minute;
    // Card-testing pattern: small failed probes first, then large successful payments.
    const probe = step === 0;
    const t = make(out.length + 50, {
      customer: ring.customer,
      merchant: ring.merchant,
      method: ring.method,
      newDevice: true,
      city: CITIES[(ring.customer + step * 5) % CITIES.length],
      amount: probe ? 1 + Math.floor(rng() * 9) : Math.round(9_000 + rng() * 52_000),
    });
    if (probe) {
      t.status = 'failed';
      t.errorCode = ring.method === 'CARD' ? 'ISSUER_DECLINED' : 'INVALID_PIN';
    }
    t.deviceId = `D${ring.customer}-ring`;
    out.push(t);
  }
  return out.sort((a, b) => a.ts - b.ts);
}

// ---------------------------------------------------------------------------------------------
// Dataset assembly
// ---------------------------------------------------------------------------------------------

export interface DayAgg {
  date: string;
  n: Uint32Array;
  failed: Uint32Array;
  amount: Float64Array;
}

export interface SegmentAgg {
  n: number;
  failed: number;
  byCode: Record<string, number>;
}

export interface Dataset {
  date: string;
  dayStart: number;
  /** Minute of day (exclusive) up to which "today" has been generated. */
  generatedUntil: number;
  today: Txn[];
  yesterday: Txn[];
  /** index = days ago (0 = today). 15-minute buckets. */
  days: DayAgg[];
  /** Trailing 7-day (days 1..7) aggregates by "bank|method", "bank" and "bank|hour". */
  baseline: {
    segments: Record<string, SegmentAgg>;
    bankHour: Record<string, { n: number; failed: number }>;
    days: number;
  };
  version: number;
}

function emptyDay(date: string): DayAgg {
  return {
    date,
    n: new Uint32Array(BUCKETS_PER_DAY),
    failed: new Uint32Array(BUCKETS_PER_DAY),
    amount: new Float64Array(BUCKETS_PER_DAY),
  };
}

function addToDay(day: DayAgg, minute: number, txns: Txn[]) {
  const b = Math.floor(minute / BUCKET_MIN);
  for (const t of txns) {
    day.n[b]! += 1;
    if (t.status === 'failed') day.failed[b]! += 1;
    day.amount[b]! += t.amount;
  }
}

function addSegment(map: Record<string, SegmentAgg>, key: string, t: Txn) {
  const s = (map[key] ??= { n: 0, failed: 0, byCode: {} });
  s.n += 1;
  if (t.status === 'failed') {
    s.failed += 1;
    s.byCode[t.errorCode ?? '?'] = (s.byCode[t.errorCode ?? '?'] ?? 0) + 1;
  }
}

/** Build 30 days of data up to `untilMinute` of today (IST). ~110k transactions are simulated. */
export function buildDataset(todayStart: number, untilMinute: number): Dataset {
  const date = istDateString(todayStart);
  const ds: Dataset = {
    date,
    dayStart: todayStart,
    generatedUntil: 0,
    today: [],
    yesterday: [],
    days: [],
    baseline: { segments: {}, bankHour: {}, days: 7 },
    version: 0,
  };
  for (let daysAgo = HISTORY_DAYS - 1; daysAgo >= 1; daysAgo--) {
    const start = todayStart - daysAgo * DAY;
    const d = istDateString(start);
    const agg = emptyDay(d);
    for (let m = 0; m < 1440; m++) {
      const txns = generateMinute(d, start, m, daysAgo);
      addToDay(agg, m, txns);
      if (daysAgo <= 7) {
        for (const t of txns) {
          addSegment(ds.baseline.segments, `${t.bank}|${t.method}`, t);
          addSegment(ds.baseline.segments, `${t.bank}|*`, t);
          addSegment(ds.baseline.segments, `*|${t.method}`, t);
          addSegment(ds.baseline.segments, `*|*`, t);
          const bh = (ds.baseline.bankHour[`${t.bank}|${Math.floor(m / 60)}`] ??= {
            n: 0,
            failed: 0,
          });
          bh.n += 1;
          if (t.status === 'failed') bh.failed += 1;
        }
      }
      if (daysAgo === 1) ds.yesterday.push(...txns);
    }
    ds.days[daysAgo] = agg;
  }
  ds.days[0] = emptyDay(date);
  extendToday(ds, untilMinute);
  return ds;
}

/** Append live minutes to today (the simulated stream). Returns the new transactions. */
export function extendToday(ds: Dataset, untilMinute: number): Txn[] {
  const added: Txn[] = [];
  const until = Math.min(1440, untilMinute);
  for (let m = ds.generatedUntil; m < until; m++) {
    const txns = generateMinute(ds.date, ds.dayStart, m, 0);
    addToDay(ds.days[0]!, m, txns);
    added.push(...txns);
  }
  if (added.length || until !== ds.generatedUntil) {
    ds.today.push(...added);
    ds.generatedUntil = until;
    ds.version += 1;
  }
  return added;
}

export const ALL_BANKS = BANKS.map((b) => b.value) as BankCode[];
