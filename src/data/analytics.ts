/**
 * Analytics — every number on screen is computed here from the transactions.
 * Pure functions; the app memoises them by (dataset version, filters).
 */
import type { Entity } from '../morph-engine/index.ts';
import { EVENT_LOG, type OpsEvent } from './events.ts';
import type { Dataset } from './generate.ts';
import {
  BUCKET_MIN,
  BUCKETS_PER_DAY,
  DAY,
  ERROR_CODES,
  MINUTE,
  bankLabel,
  errorLabel,
  fmtTime,
  merchantLabel,
  methodLabel,
  minuteOfDay,
  type Txn,
} from './model.ts';

// ---------------------------------------------------------------------------------------------
// Filters (entities → predicate)
// ---------------------------------------------------------------------------------------------

export interface Filter {
  range?: { start: number; end: number };
  bank?: string[];
  method?: string[];
  merchant?: string[];
  city?: string[];
  amount?: { op: 'gt' | 'lt' | 'between'; value: number; value2?: number | undefined };
}

export function filterFromEntities(entities: Entity[]): Filter {
  const f: Filter = {};
  for (const e of entities) {
    if (e.type === 'time' && e.range) f.range = e.range;
    else if (e.type === 'amount' && e.num) f.amount = e.num;
    else if (
      e.type === 'bank' ||
      e.type === 'method' ||
      e.type === 'merchant' ||
      e.type === 'city'
    ) {
      (f[e.type] ??= []).push(e.value);
    }
  }
  return f;
}

export function filterKey(f: Filter): string {
  return JSON.stringify([
    f.range?.start,
    f.range?.end,
    f.bank,
    f.method,
    f.merchant,
    f.city,
    f.amount,
  ]);
}

export function matches(t: Txn, f: Filter, ignore: Array<keyof Filter> = []): boolean {
  if (f.range && !ignore.includes('range') && (t.ts < f.range.start || t.ts >= f.range.end))
    return false;
  if (f.bank && !ignore.includes('bank') && !f.bank.includes(t.bank)) return false;
  if (f.method && !ignore.includes('method') && !f.method.includes(t.method)) return false;
  if (f.merchant && !ignore.includes('merchant') && !f.merchant.includes(t.merchant)) return false;
  if (f.city && !ignore.includes('city') && !f.city.includes(t.city)) return false;
  if (f.amount && !ignore.includes('amount')) {
    const a = f.amount;
    if (a.op === 'gt' && !(t.amount > a.value)) return false;
    if (a.op === 'lt' && !(t.amount < a.value)) return false;
    if (a.op === 'between' && !(t.amount >= a.value && t.amount <= (a.value2 ?? Infinity)))
      return false;
  }
  return true;
}

/** Rows in scope: today by default; yesterday too if the time filter reaches back. */
export function scope(
  ds: Dataset,
  f: Filter,
  now: number,
  ignore: Array<keyof Filter> = [],
): Txn[] {
  const range = f.range && !ignore.includes('range') ? f.range : { start: ds.dayStart, end: now };
  const src = range.start < ds.dayStart ? [...ds.yesterday, ...ds.today] : ds.today;
  return src.filter((t) => t.ts < now && matches(t, { ...f, range }, ignore));
}

export const hasFilters = (f: Filter) =>
  Boolean(f.bank || f.method || f.merchant || f.city || f.amount);
/** Week-over-week and live comparisons only make sense for the unfiltered "today so far". */
export const isLiveScope = (f: Filter) => !hasFilters(f) && !f.range;

// ---------------------------------------------------------------------------------------------
// KPIs
// ---------------------------------------------------------------------------------------------

export interface Kpis {
  count: number;
  amount: number;
  failed: number;
  successRate: number;
  p95LatencyMs: number;
  lastWeek: { count: number; amount: number; failRate: number };
}

function percentile(values: number[], p: number): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]!;
}

export function computeKpis(ds: Dataset, txns: Txn[], now: number): Kpis {
  const failed = txns.filter((t) => t.status === 'failed').length;
  const amount = txns.reduce((s, t) => (t.status === 'success' ? s + t.amount : s), 0);
  const upto = Math.floor(minuteOfDay(now) / BUCKET_MIN);
  const lw = ds.days[7];
  let lwN = 0;
  let lwA = 0;
  let lwF = 0;
  if (lw)
    for (let b = 0; b < upto; b++) {
      lwN += lw.n[b]!;
      lwA += lw.amount[b]!;
      lwF += lw.failed[b]!;
    }
  return {
    count: txns.length,
    amount,
    failed,
    successRate: txns.length ? 1 - failed / txns.length : 1,
    p95LatencyMs: percentile(
      txns.filter((t) => t.status === 'success').map((t) => t.latencyMs),
      95,
    ),
    lastWeek: {
      count: lwN,
      amount: lwA * (1 - (lwN ? lwF / lwN : 0)),
      failRate: lwN ? lwF / lwN : 0,
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Time series
// ---------------------------------------------------------------------------------------------

export interface HourPoint {
  hour: number;
  today: number | null;
  baseline: number;
}

export function volumeByHour(ds: Dataset, txns: Txn[], now: number): HourPoint[] {
  const cur = Math.floor(minuteOfDay(now) / 60);
  const counts = new Array<number>(24).fill(0);
  for (const t of txns) if (t.ts >= ds.dayStart) counts[Math.floor(minuteOfDay(t.ts) / 60)]! += 1;
  const perHour = BUCKETS_PER_DAY / 24;
  return counts.map((c, h) => {
    let base = 0;
    for (let d = 1; d <= 7; d++)
      for (let b = h * perHour; b < (h + 1) * perHour; b++) base += ds.days[d]?.n[b] ?? 0;
    return { hour: h, today: h <= cur ? c : null, baseline: Math.round(base / 7) };
  });
}

export interface RatePoint {
  bucket: number;
  label: string;
  rate: number | null;
  n: number;
  threshold: number;
  mean: number;
  breach: boolean;
}

const WINDOW_BUCKETS = 2; // rolling 30-minute window, sampled every 15 minutes

/**
 * Rolling 30-min failure rate for today, with a statistical-process-control (p-chart) alert
 * threshold: p̄ (same time of day, trailing 7 days) + 3·√(p̄(1−p̄)/n).
 */
export function failureRateSeries(ds: Dataset, txns: Txn[], now: number): RatePoint[] {
  const n = new Array<number>(BUCKETS_PER_DAY).fill(0);
  const f = new Array<number>(BUCKETS_PER_DAY).fill(0);
  for (const t of txns) {
    if (t.ts < ds.dayStart) continue;
    const b = Math.floor(minuteOfDay(t.ts) / BUCKET_MIN);
    n[b]! += 1;
    if (t.status === 'failed') f[b]! += 1;
  }
  const curBucket = Math.floor(minuteOfDay(now) / BUCKET_MIN);
  const out: RatePoint[] = [];
  for (let b = 0; b < BUCKETS_PER_DAY; b++) {
    let wn = 0;
    let wf = 0;
    for (let k = Math.max(0, b - WINDOW_BUCKETS + 1); k <= b; k++) {
      wn += n[k]!;
      wf += f[k]!;
    }
    // p-chart control limit: pooled 7-day failure rate for this time of day, plus 3 standard
    // errors for the current window's sample size. Adapts to volume (quiet nights don't alarm).
    let hn = 0;
    let hf = 0;
    for (let d = 1; d <= 7; d++) {
      const day = ds.days[d];
      if (!day) continue;
      for (let k = Math.max(0, b - WINDOW_BUCKETS + 1); k <= b; k++) {
        hn += day.n[k]!;
        hf += day.failed[k]!;
      }
    }
    const mean = hn >= 20 ? hf / hn : 0.03;
    const threshold = Math.min(0.95, mean + 3 * Math.sqrt((mean * (1 - mean)) / Math.max(wn, 20)));
    const rate = b <= curBucket && wn >= 20 ? wf / wn : null;
    const min = b * BUCKET_MIN;
    out.push({
      bucket: b,
      label: `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`,
      rate,
      n: wn,
      threshold,
      mean,
      breach: rate !== null && rate > threshold,
    });
  }
  return out;
}

export interface LiveStatus {
  rate: number;
  threshold: number;
  mean: number;
  n: number;
  breach: boolean;
  level: number;
  since: number | null;
}

/** Platform-wide live monitor at `now` (unfiltered). Drives the incident banner & urgency. */
export function liveStatus(ds: Dataset, now: number): LiveStatus {
  const series = failureRateSeries(
    ds,
    ds.today.filter((t) => t.ts < now),
    now,
  );
  const cur = Math.floor(minuteOfDay(now) / BUCKET_MIN);
  const p = series[cur]!;
  const rate = p.rate ?? 0;
  let since: number | null = null;
  for (let b = cur; b >= 0 && series[b]!.breach; b--) since = ds.dayStart + b * BUCKET_MIN * MINUTE;
  const level = p.breach
    ? Math.min(1, 0.6 + (rate - p.threshold) / p.threshold)
    : rate > p.mean + (p.threshold - p.mean) / 2
      ? 0.3
      : 0;
  return { rate, threshold: p.threshold, mean: p.mean, n: p.n, breach: p.breach, level, since };
}

// ---------------------------------------------------------------------------------------------
// Root cause
// ---------------------------------------------------------------------------------------------

export type Dim = 'bank' | 'method' | 'errorCode' | 'merchant' | 'city';

export interface Segment {
  dims: Partial<Record<Dim, string>>;
  label: string;
  n: number;
  failures: number;
  rate: number;
  baseline: number;
  expected: number;
  excess: number;
  lift: number;
  z: number;
  share: number;
}

export interface RootCauseResult {
  window: { start: number; end: number; detected: boolean };
  total: { n: number; failures: number; rate: number; baseline: number; excess: number };
  top: Segment | null;
  ranking: Segment[];
  narrative: string;
  failedIds: string[];
  /** Other anomalous windows today (not analysed here). */
  otherWindows: Array<{ start: number; end: number }>;
}

const COMBOS: Dim[][] = [
  ['bank'],
  ['method'],
  ['errorCode'],
  ['merchant'],
  ['city'],
  ['bank', 'method'],
  ['bank', 'errorCode'],
  ['method', 'errorCode'],
  ['bank', 'method', 'errorCode'],
];

function segLabel(dims: Partial<Record<Dim, string>>): string {
  return [
    dims.bank ? bankLabel(dims.bank) : null,
    dims.method ? methodLabel(dims.method) : null,
    dims.errorCode ? errorLabel(dims.errorCode) : null,
    dims.merchant ? merchantLabel(dims.merchant) : null,
    dims.city ?? null,
  ]
    .filter(Boolean)
    .join(' × ');
}

/**
 * Find the time window to analyse: contiguous runs of threshold breaches. An ongoing run (one
 * that reaches "now") wins — that is the incident on screen; otherwise the run with most excess.
 */
export function detectWindows(
  series: RatePoint[],
  dayStart: number,
  now: number,
): Array<{ start: number; end: number; excess: number; ongoing: boolean }> {
  const cur = Math.floor(minuteOfDay(now) / BUCKET_MIN);
  const runs: Array<{ s: number; e: number; excess: number }> = [];
  let s = -1;
  let excess = 0;
  const flush = (e: number) => {
    if (s >= 0) runs.push({ s, e, excess });
    s = -1;
    excess = 0;
  };
  for (const p of series) {
    if (p.breach && p.rate !== null) {
      if (s < 0) s = p.bucket;
      excess += (p.rate - p.mean) * p.n;
    } else flush(p.bucket);
  }
  flush(series.length);
  // A breach at bucket b reflects the 30-min window ending there → start one bucket earlier.
  return runs.map((r) => ({
    start: dayStart + Math.max(0, r.s - (WINDOW_BUCKETS - 1)) * BUCKET_MIN * MINUTE,
    end: Math.min(now, dayStart + r.e * BUCKET_MIN * MINUTE),
    excess: r.excess,
    // "Ongoing" = still breaching or breached within the last hour (the rolling rate can dip
    // below the limit for a moment while an incident is still live).
    ongoing: r.e >= cur - 3,
  }));
}

export function detectWindow(
  series: RatePoint[],
  dayStart: number,
  now: number,
): { start: number; end: number; detected: boolean } {
  const runs = detectWindows(series, dayStart, now);
  const best = runs.find((r) => r.ongoing) ?? [...runs].sort((a, b) => b.excess - a.excess)[0];
  return best
    ? { start: best.start, end: best.end, detected: true }
    : { start: dayStart, end: now, detected: false };
}

function baselineRate(
  ds: Dataset,
  dims: Partial<Record<Dim, string>>,
  fallback: number,
  contrast: { n: number; f: number },
): number {
  // Prefer the trailing-7-day baseline for the same bank × method (× error code); for other
  // dimensions, contrast against the same segment outside the window today.
  if (!dims.merchant && !dims.city && (dims.bank || dims.method)) {
    const seg = ds.baseline.segments[`${dims.bank ?? '*'}|${dims.method ?? '*'}`];
    if (seg && seg.n >= 30) {
      if (dims.errorCode) return Math.max(0.0005, (seg.byCode[dims.errorCode] ?? 0) / seg.n);
      return Math.max(0.001, seg.failed / seg.n);
    }
  }
  if (dims.errorCode && !dims.bank && !dims.method && !dims.merchant && !dims.city) {
    const all = ds.baseline.segments['*|*'];
    if (all) return Math.max(0.0005, (all.byCode[dims.errorCode] ?? 0) / all.n);
  }
  if (contrast.n >= 30) return Math.max(0.001, contrast.f / contrast.n);
  return fallback;
}

/** "14:00–15:45", or "yesterday" / "the selected period" for ranges that span days. */
export function windowLabel(start: number, end: number, dayStart: number): string {
  if (end - start >= 20 * 3600_000)
    return start < dayStart && end <= dayStart + 60_000 ? 'yesterday' : 'the selected period';
  return `${fmtTime(start)}–${fmtTime(end)}`;
}

export function rootCause(ds: Dataset, f: Filter, now: number): RootCauseResult {
  const series = failureRateSeries(ds, scope(ds, f, now, ['range']), now);
  const window = f.range ? { ...f.range, detected: false } : detectWindow(series, ds.dayStart, now);
  const otherWindows = f.range
    ? []
    : detectWindows(series, ds.dayStart, now)
        .filter((w) => w.start !== window.start)
        .map(({ start, end }) => ({ start, end }));
  const inWin = scope(ds, { ...f, range: window }, now);
  const outWin = scope(ds, f, now, ['range']).filter(
    (t) => t.ts < window.start || t.ts >= window.end,
  );
  const all = ds.baseline.segments['*|*'];
  const globalBase = all ? all.failed / all.n : 0.03;
  const failures = inWin.filter((t) => t.status === 'failed');
  const totalExcess = Math.max(0, failures.length - inWin.length * globalBase);

  const segments: Segment[] = [];
  for (const combo of COMBOS) {
    const groups = new Map<string, { dims: Partial<Record<Dim, string>>; n: number; f: number }>();
    for (const t of inWin) {
      if (combo.includes('errorCode') && t.status !== 'failed') continue;
      const dims: Partial<Record<Dim, string>> = {};
      for (const d of combo) dims[d] = String(t[d]);
      const key = JSON.stringify(dims);
      const g = groups.get(key) ?? { dims, n: 0, f: 0 };
      g.f += t.status === 'failed' ? 1 : 0;
      groups.set(key, g);
    }
    // For error-code segments the denominator is all txns of the parent (bank/method) segment.
    for (const g of groups.values()) {
      const parent = inWin.filter(
        (t) =>
          (!g.dims.bank || t.bank === g.dims.bank) &&
          (!g.dims.method || t.method === g.dims.method) &&
          (!g.dims.merchant || t.merchant === g.dims.merchant) &&
          (!g.dims.city || t.city === g.dims.city),
      );
      g.n = parent.length;
      if (!combo.includes('errorCode')) g.f = parent.filter((t) => t.status === 'failed').length;
      if (g.n < 5 || g.f < 3) continue;
      const contrastRows = outWin.filter(
        (t) =>
          (!g.dims.bank || t.bank === g.dims.bank) &&
          (!g.dims.method || t.method === g.dims.method) &&
          (!g.dims.merchant || t.merchant === g.dims.merchant) &&
          (!g.dims.city || t.city === g.dims.city),
      );
      const contrast = {
        n: contrastRows.length,
        f: contrastRows.filter(
          (t) => t.status === 'failed' && (!g.dims.errorCode || t.errorCode === g.dims.errorCode),
        ).length,
      };
      const p = baselineRate(ds, g.dims, globalBase, contrast);
      const expected = g.n * p;
      const excess = g.f - expected;
      const z = (g.f - expected) / Math.sqrt(Math.max(1e-9, g.n * p * (1 - p)));
      segments.push({
        dims: g.dims,
        label: segLabel(g.dims),
        n: g.n,
        failures: g.f,
        rate: g.f / g.n,
        baseline: p,
        expected,
        excess,
        lift: g.f / g.n / p,
        z,
        share: totalExcess > 0 ? Math.min(1, Math.max(0, excess) / totalExcess) : 0,
      });
    }
  }
  // z ≥ 4 and ≥ 4 excess failures (and ≥ 20% of the window's excess): dozens of segments are
  // tested, so a stricter bar than 3σ keeps one-off blips from being reported as a root cause.
  const significant = segments
    .filter((s) => s.z >= 4 && s.excess >= 4 && (totalExcess <= 0 || s.share >= 0.2))
    .sort((a, b) => b.excess - a.excess || b.z - a.z);

  // Drill down: start from the segment explaining most excess; accept a more specific child
  // while it still explains ≥ 60% of its parent's excess and is at least as significant (z).
  let top: Segment | null = significant[0] ?? null;
  for (let changed = true; top && changed; ) {
    changed = false;
    const parent: Segment = top;
    const keys = Object.keys(parent.dims) as Dim[];
    const child = significant
      .filter(
        (s) =>
          Object.keys(s.dims).length === keys.length + 1 &&
          keys.every((k) => s.dims[k] === parent.dims[k]),
      )
      .sort((a, b) => b.excess - a.excess || b.z - a.z)[0];
    if (child && child.excess >= 0.6 * parent.excess && child.z >= parent.z) {
      top = child;
      changed = true;
    }
  }

  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  const win = windowLabel(window.start, window.end, ds.dayStart);
  const narrative = top
    ? `${top.label} explains ${Math.round(top.share * 100)}% of excess failures ${window.detected ? 'in the anomalous window' : 'in scope'} (${win}): ` +
      `${top.failures} of ${top.n} failed (${pct(top.rate)}) vs a ${pct(top.baseline)} baseline — ${top.lift.toFixed(1)}× lift, z = ${top.z.toFixed(1)}.`
    : `No statistically significant failure segment ${/^\d/.test(win) ? 'in' : 'for'} ${win}. Failure rate ${pct(inWin.length ? failures.length / inWin.length : 0)} is within normal range.`;

  return {
    window,
    total: {
      n: inWin.length,
      failures: failures.length,
      rate: inWin.length ? failures.length / inWin.length : 0,
      baseline: globalBase,
      excess: totalExcess,
    },
    top,
    ranking: significant.slice(0, 8),
    narrative,
    failedIds: failures.map((t) => t.id),
    otherWindows,
  };
}

// ---------------------------------------------------------------------------------------------
// Breakdowns
// ---------------------------------------------------------------------------------------------

export interface HeatCell {
  bank: string;
  hour: number;
  n: number;
  rate: number;
  baseline: number;
  anomalous: boolean;
}

export function failureHeatmap(ds: Dataset, txns: Txn[], now: number, banks: string[]): HeatCell[] {
  const cur = Math.floor(minuteOfDay(now) / 60);
  const grid = new Map<string, { n: number; f: number }>();
  for (const t of txns) {
    if (t.ts < ds.dayStart) continue;
    const k = `${t.bank}|${Math.floor(minuteOfDay(t.ts) / 60)}`;
    const g = grid.get(k) ?? { n: 0, f: 0 };
    g.n += 1;
    if (t.status === 'failed') g.f += 1;
    grid.set(k, g);
  }
  const cells: HeatCell[] = [];
  for (const bank of banks)
    for (let h = 0; h <= cur; h++) {
      const g = grid.get(`${bank}|${h}`) ?? { n: 0, f: 0 };
      const b = ds.baseline.bankHour[`${bank}|${h}`];
      const baseline = b && b.n ? b.failed / b.n : 0.03;
      const rate = g.n ? g.f / g.n : 0;
      const sd = Math.sqrt((baseline * (1 - baseline)) / Math.max(1, g.n));
      cells.push({
        bank,
        hour: h,
        n: g.n,
        rate,
        baseline,
        anomalous: g.n >= 8 && rate > baseline + 3 * sd && g.f - g.n * baseline >= 3,
      });
    }
  return cells;
}

export function errorBreakdown(
  txns: Txn[],
): Array<{ code: string; label: string; count: number; share: number; userFault: boolean }> {
  const failed = txns.filter((t) => t.status === 'failed');
  const counts = new Map<string, number>();
  for (const t of failed) counts.set(t.errorCode ?? '?', (counts.get(t.errorCode ?? '?') ?? 0) + 1);
  return [...counts.entries()]
    .map(([code, count]) => ({
      code,
      label: errorLabel(code),
      count,
      share: failed.length ? count / failed.length : 0,
      userFault: ERROR_CODES[code]?.userFault ?? false,
    }))
    .sort((a, b) => b.count - a.count);
}

export interface GroupRow {
  key: string;
  label: string;
  count: number;
  amount: number;
  successRate: number;
  baseline?: number;
  share: number;
}

export function groupBy(
  txns: Txn[],
  key: 'bank' | 'method' | 'merchant' | 'city',
  label: (k: string) => string,
): GroupRow[] {
  const g = new Map<string, { c: number; a: number; f: number }>();
  for (const t of txns) {
    const k = String(t[key]);
    const r = g.get(k) ?? { c: 0, a: 0, f: 0 };
    r.c += 1;
    if (t.status === 'success') r.a += t.amount;
    else r.f += 1;
    g.set(k, r);
  }
  const total = txns.length || 1;
  return [...g.entries()]
    .map(([k, r]) => ({
      key: k,
      label: label(k),
      count: r.c,
      amount: r.a,
      successRate: r.c ? 1 - r.f / r.c : 1,
      share: r.c / total,
    }))
    .sort((a, b) => b.amount - a.amount);
}

export function bankHealth(ds: Dataset, txns: Txn[]): GroupRow[] {
  return groupBy(txns, 'bank', bankLabel)
    .map((r) => {
      const seg = ds.baseline.segments[`${r.key}|*`];
      return { ...r, baseline: seg ? 1 - seg.failed / seg.n : undefined };
    })
    .sort((a, b) => a.successRate - (a.baseline ?? 1) - (b.successRate - (b.baseline ?? 1)));
}

// ---------------------------------------------------------------------------------------------
// Related events
// ---------------------------------------------------------------------------------------------

export interface RankedEvent extends OpsEvent {
  ts: number;
  score: number;
  why: string[];
}

export function relatedEvents(
  ds: Dataset,
  now: number,
  window: { start: number; end: number },
  top: Segment | null,
  extra: RankedEvent[] = [],
): RankedEvent[] {
  const visible: RankedEvent[] = [
    ...EVENT_LOG.map((e) => ({
      ...e,
      ts: ds.dayStart + e.minute * MINUTE,
      score: 0,
      why: [] as string[],
    })),
    ...extra,
  ].filter((e) => e.ts <= now);
  for (const e of visible) {
    const why: string[] = [];
    let score = 0;
    const before = window.start - e.ts;
    const after = e.ts - window.end;
    if (e.ts >= window.start && e.ts <= window.end) {
      score += 0.5;
      why.push('inside the failure window');
    } else if (before > 0 && before <= 30 * MINUTE) {
      score += 0.35;
      why.push(`${Math.round(before / MINUTE)} min before the window`);
    } else if (after > 0 && after <= 20 * MINUTE) {
      score += 0.2;
      why.push(`${Math.round(after / MINUTE)} min after the window`);
    }
    if (top?.dims.bank && e.bank === top.dims.bank) {
      score += 0.35;
      why.push(`same bank (${bankLabel(e.bank)})`);
    } else if (e.bank && top?.dims.bank) score -= 0.1;
    if (top?.dims.method && e.method === top.dims.method) {
      score += 0.15;
      why.push(`same method (${methodLabel(e.method)})`);
    }
    if (e.kind === 'alert') score += 0.1;
    e.score = Math.max(0, Math.round(score * 100) / 100);
    e.why = why;
  }
  return visible.sort((a, b) => b.score - a.score || b.ts - a.ts);
}

// ---------------------------------------------------------------------------------------------
// Fraud scoring
// ---------------------------------------------------------------------------------------------

export interface RiskSignal {
  id: string;
  label: string;
  value: string;
  weight: number;
  contribution: number;
}

export interface FraudCase {
  txn: Txn;
  risk: number;
  signals: RiskSignal[];
  history: Txn[];
}

const MCC_RISK: Record<string, number> = {
  paisaplay: 1,
  bharatbazaar: 0.7,
  skyhop: 0.6,
  urbanthreads: 0.5,
  cloudstay: 0.4,
};

/** Logistic risk score from explainable signals; queue = today's payments with risk ≥ 0.7. */
export function fraudQueue(ds: Dataset, now: number): FraudCase[] {
  const rows = ds.today.filter((t) => t.ts < now);
  const byCustomer = new Map<string, Txn[]>();
  for (const t of [...ds.yesterday, ...rows]) {
    const list = byCustomer.get(t.customerId) ?? [];
    list.push(t);
    byCustomer.set(t.customerId, list);
  }
  const cases: FraudCase[] = [];
  for (const t of rows) {
    if (t.status !== 'success' || t.amount < 2000) continue;
    const hist = byCustomer.get(t.customerId) ?? [];
    const lastHour = hist.filter((h) => h.ts <= t.ts && t.ts - h.ts <= 60 * MINUTE);
    const priorFails = lastHour.filter((h) => h.status === 'failed' && h.ts < t.ts).length;
    const prior = hist.filter((h) => h.ts < t.ts - 60 * MINUTE && h.status === 'success');
    const typical = prior.length ? prior.reduce((s, h) => s + h.amount, 0) / prior.length : 1500;
    const ratio = t.amount / Math.max(200, typical);
    const hour = Math.floor(minuteOfDay(t.ts) / 60);
    const cities = new Set(lastHour.map((h) => h.city)).size;
    const sig: Array<[string, string, string, number, number]> = [
      [
        'velocity',
        'Velocity',
        `${lastHour.length} payments in 60 min`,
        0.55,
        Math.min(1, (lastHour.length - 1) / 4),
      ],
      [
        'amount',
        'Amount vs usual',
        `${ratio.toFixed(1)}× typical`,
        0.6,
        Math.min(1, Math.max(0, Math.log2(ratio) / 4)),
      ],
      [
        'device',
        'New device',
        t.newDevice ? 'first seen today' : 'known device',
        0.7,
        t.newDevice ? 1 : 0,
      ],
      [
        'probes',
        'Failed probes',
        `${priorFails} failed attempts before`,
        0.5,
        Math.min(1, priorFails / 2),
      ],
      ['geo', 'Location spread', `${cities} cities in 60 min`, 0.45, Math.min(1, (cities - 1) / 2)],
      ['night', 'Night-time', `${String(hour).padStart(2, '0')}:00 IST`, 0.25, hour < 5 ? 1 : 0],
      ['mcc', 'Merchant risk', merchantLabel(t.merchant), 0.35, MCC_RISK[t.merchant] ?? 0],
    ];
    const signals = sig.map(([id, label, value, weight, x]) => ({
      id,
      label,
      value,
      weight,
      contribution: Math.round(weight * x * 100) / 100,
    }));
    const zsum = signals.reduce((s, x) => s + x.contribution, 0);
    const risk = 1 / (1 + Math.exp(-(zsum * 2.2 - 3.4)));
    if (risk >= 0.7)
      cases.push({
        txn: t,
        risk: Math.round(risk * 100) / 100,
        signals: signals.sort((a, b) => b.contribution - a.contribution),
        history: hist.filter((h) => h.ts <= t.ts).slice(-8),
      });
  }
  return cases.sort((a, b) => b.risk - a.risk || b.txn.ts - a.txn.ts).slice(0, 40);
}

// ---------------------------------------------------------------------------------------------
// Narrative (executive summary) — every sentence is built from computed values.
// ---------------------------------------------------------------------------------------------

export function inr(n: number, compact = false): string {
  const sign = n < 0 ? '−' : '';
  const a = Math.abs(n);
  if (compact) {
    if (a >= 1e7) return `${sign}₹${(a / 1e7).toFixed(2)} Cr`;
    if (a >= 1e5) return `${sign}₹${(a / 1e5).toFixed(2)} L`;
  }
  return `${sign}₹${Math.round(a).toLocaleString('en-IN')}`;
}

export function pctChange(a: number, b: number): string {
  if (!b) return 'n/a';
  const d = ((a - b) / b) * 100;
  return `${d >= 0 ? '+' : ''}${d.toFixed(1)}%`;
}

export const DAY_MS = DAY;
