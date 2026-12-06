/** Overview widgets: KPIs, trends and breakdowns. */
import type { ReactNode } from 'react';
import type { Variant } from '../../morph-engine/index.ts';
import {
  bankHealth,
  computeKpis,
  errorBreakdown,
  failureRateSeries,
  groupBy,
  volumeByHour,
  isLiveScope,
} from '../../data/analytics.ts';
import { bankLabel, merchantLabel, methodLabel, fmtTime } from '../../data/model.ts';
import { BarList, LineChart, Sparkline } from '../charts/Charts.tsx';
import type { DataCtx } from '../lib/derive.ts';
import { delta, inr, num, pct } from '../lib/format.ts';
import { useApp } from '../state.ts';

export interface WidgetProps {
  variant: Variant;
  data: DataCtx;
}

function useKpis(data: DataCtx) {
  return data.derive('kpis', () => computeKpis(data.ds, data.rows, data.now));
}

function Kpi({
  label,
  value,
  sub,
  d,
  spark,
}: {
  label: string;
  value: string;
  sub: string;
  d?: { text: string; dir: string; good?: boolean };
  spark?: ReactNode;
}) {
  return (
    <div className="kpi" aria-label={label}>
      <span className="kpi__value">{value}</span>
      <span className="kpi__sub">
        {d && (
          <b className={`kpi__delta ${d.good === undefined ? '' : d.good ? 'is-good' : 'is-bad'}`}>
            {d.text}
          </b>
        )}{' '}
        {sub}
      </span>
      {spark}
    </div>
  );
}

export function KpiVolume({ data, variant }: WidgetProps) {
  const k = useKpis(data);
  const hours = data.derive('volumeByHour', () => volumeByHour(data.ds, data.rows, data.now));
  const d = delta(k.amount, k.lastWeek.amount);
  return (
    <Kpi
      label="Volume today"
      value={inr(k.amount, true)}
      sub={`${num(k.count)} payments · vs last ${weekday(data.ds.dayStart)}`}
      d={!isLiveScope(data.filter) ? undefined : { ...d, good: d.dir !== 'down' }}
      spark={
        variant !== 'compact' ? (
          <Sparkline values={hours.map((h) => h.today)} label="Hourly volume today" />
        ) : null
      }
    />
  );
}

function weekday(dayStart: number) {
  return new Date(dayStart + 6 * 3600_000).toLocaleDateString('en-IN', {
    weekday: 'short',
    timeZone: 'UTC',
  });
}

export function KpiSuccess({ data }: WidgetProps) {
  const k = useKpis(data);
  const lw = 1 - k.lastWeek.failRate;
  const diff = (k.successRate - lw) * 100;
  return (
    <Kpi
      label="Success rate"
      value={pct(k.successRate, 2)}
      sub={`last week ${pct(lw, 2)}`}
      d={
        !isLiveScope(data.filter)
          ? undefined
          : {
              text: `${diff >= 0 ? '+' : ''}${diff.toFixed(2)} pp`,
              dir: diff >= 0 ? 'up' : 'down',
              good: diff >= -0.3,
            }
      }
    />
  );
}

export function KpiFailed({ data }: WidgetProps) {
  const k = useKpis(data);
  const expected =
    (k.count * data.ds.baseline.segments['*|*']!.failed) / data.ds.baseline.segments['*|*']!.n;
  const d = delta(k.failed, expected);
  return (
    <Kpi
      label="Failed payments"
      value={num(k.failed)}
      sub={`expected ≈ ${num(expected)}`}
      d={{ ...d, good: d.dir !== 'up' }}
    />
  );
}

export function KpiLatency({ data }: WidgetProps) {
  const k = useKpis(data);
  return (
    <Kpi
      label="p95 latency"
      value={`${(k.p95LatencyMs / 1000).toFixed(2)} s`}
      sub="successful authorisations"
    />
  );
}

export function VolumeTrend({ data, variant }: WidgetProps) {
  const hours = data.derive('volumeByHour', () => volumeByHour(data.ds, data.rows, data.now));
  const filtered = !isLiveScope(data.filter);
  return (
    <LineChart
      height={variant === 'compact' ? 150 : 200}
      labels={hours.map((h) => `${String(h.hour).padStart(2, '0')}h`)}
      series={[
        {
          id: 'today',
          label: 'Today',
          values: hours.map((h) => h.today),
          tone: 'accent',
          area: true,
        },
        ...(filtered
          ? []
          : [
              {
                id: 'base',
                label: '7-day avg',
                values: hours.map((h) => h.baseline),
                tone: 'muted' as const,
                dashed: true,
              },
            ]),
      ]}
      summary={`Hourly payment count today${filtered ? ' (filtered)' : ' against the 7-day average'}.`}
    />
  );
}

export function FailureRate({ data, variant }: WidgetProps) {
  const series = data.derive('failureSeries', () =>
    failureRateSeries(data.ds, data.rows, data.now),
  );
  const live = useApp((s) => s.live);
  // 06:00 → now, plus one hour of the threshold ahead (night volumes are too thin to alert on).
  const cur = Math.floor((data.now - data.ds.dayStart) / (15 * 60_000));
  const visible = series.filter((p) => p.bucket >= 24 && p.bucket <= cur + 4);
  const breaches = visible.filter((p) => p.breach);
  const first = breaches[0];
  const last = breaches[breaches.length - 1];
  const hl =
    first && last && variant !== 'compact'
      ? { from: first.bucket, to: last.bucket, label: 'above threshold' }
      : null;
  return (
    <div className="stack">
      {live && !!isLiveScope(data.filter) && (
        <p className={`live-line ${live.breach ? 'is-bad' : ''}`}>
          <span className="dot" /> Now <b className="mono">{pct(live.rate)}</b> · threshold{' '}
          <span className="mono">{pct(live.threshold)}</span>
          {live.breach && live.since ? <> · breaching since {fmtTime(live.since)}</> : null}
        </p>
      )}
      <LineChart
        height={variant === 'expanded' ? 220 : 150}
        labels={visible.map((p) => p.label)}
        yFormat={(v) => `${(v * 100).toFixed(0)}%`}
        highlight={hl}
        series={[
          {
            id: 'rate',
            label: 'Failure rate (30-min rolling)',
            values: visible.map((p) => p.rate),
            tone: 'bad',
          },
          {
            id: 'thr',
            label: 'Alert threshold (p-chart, 3σ)',
            values: visible.map((p) => p.threshold),
            tone: 'muted',
            dashed: true,
          },
        ]}
        summary={`Failure rate today in 15-minute steps. ${breaches.length} intervals exceeded the computed threshold.`}
      />
    </div>
  );
}

export function ErrorCodes({ data, variant }: WidgetProps) {
  const rows = data.derive('errors', () => errorBreakdown(data.rows));
  return (
    <BarList
      label="Failure reasons"
      rows={rows.slice(0, variant === 'compact' ? 4 : 8).map((r) => ({
        key: r.code,
        label: r.label,
        value: r.count,
        display: `${num(r.count)} · ${pct(r.share, 0)}`,
        sub: r.userFault ? 'customer-side' : 'system-side',
        tone: r.userFault ? 'muted' : 'bad',
      }))}
    />
  );
}

export function BankHealth({ data, variant }: WidgetProps) {
  const rows = data.derive('bankHealth', () => bankHealth(data.ds, data.rows));
  return (
    <BarList
      label="Success rate by bank"
      max={1}
      rows={rows.slice(0, variant === 'compact' ? 5 : 10).map((r) => {
        const drop = r.baseline !== undefined ? (r.successRate - r.baseline) * 100 : 0;
        return {
          key: r.key,
          label: r.label,
          value: r.successRate,
          display: pct(r.successRate),
          sub:
            r.baseline !== undefined
              ? `${drop >= 0 ? '+' : ''}${drop.toFixed(1)} pp vs 7-day`
              : undefined,
          tone: drop < -3 ? 'bad' : drop < -1 ? 'warn' : 'ok',
        };
      })}
    />
  );
}

export function MethodMix({ data }: WidgetProps) {
  const rows = data.derive('methods', () => groupBy(data.rows, 'method', methodLabel));
  return (
    <BarList
      label="Payment methods"
      rows={rows.map((r) => ({
        key: r.key,
        label: r.label,
        value: r.share,
        display: pct(r.share, 0),
        sub: `${pct(r.successRate)} success`,
      }))}
    />
  );
}

export function TopMerchants({ data, variant }: WidgetProps) {
  const rows = data.derive('merchants', () => groupBy(data.rows, 'merchant', merchantLabel));
  return (
    <BarList
      label="Top merchants by volume"
      rows={rows.slice(0, variant === 'compact' ? 5 : 8).map((r) => ({
        key: r.key,
        label: r.label,
        value: r.amount,
        display: inr(r.amount, true),
        sub: `${num(r.count)} · ${pct(r.successRate)} ok`,
      }))}
    />
  );
}

export function CitySplit({ data, variant }: WidgetProps) {
  const rows = data.derive('cities', () =>
    groupBy(data.rows, 'city', (c) => c).sort((a, b) => b.count - a.count),
  );
  return (
    <BarList
      label="Payments by city"
      rows={rows.slice(0, variant === 'compact' ? 5 : 8).map((r) => ({
        key: r.key,
        label: r.label,
        value: r.count,
        display: num(r.count),
        tone: 'muted',
      }))}
    />
  );
}

export function LiveFeed({ data }: WidgetProps) {
  const rows = data.ds.today
    .filter((t) => t.ts <= data.now)
    .slice(-9)
    .reverse();
  return (
    <ul className="feed" aria-live="off" aria-label="Latest transactions">
      {rows.map((t) => (
        <li key={t.id} className="feed__row">
          <span
            className={`status-dot ${t.status === 'failed' ? 'is-bad' : 'is-ok'}`}
            aria-label={t.status}
          />
          <span className="mono feed__time">{fmtTime(t.ts)}</span>
          <span className="feed__what">
            {inr(t.amount)} · {methodLabel(t.method)} · {bankLabel(t.bank).replace(' Bank', '')}
          </span>
          <span className="feed__merchant">{merchantLabel(t.merchant)}</span>
        </li>
      ))}
    </ul>
  );
}
