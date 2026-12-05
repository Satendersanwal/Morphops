/** Investigation workflow widgets: failed table, root cause, heatmap, events, resolution, incidents. */
import { useMemo, useRef, useState } from 'react';
import type { UIEvent } from 'react';
import {
  failureHeatmap,
  relatedEvents,
  rootCause,
  type RankedEvent,
  type RootCauseResult,
} from '../../data/analytics.ts';
import { hashSeed } from '../../data/prng.ts';
import { ALL_BANKS } from '../../data/generate.ts';
import {
  MINUTE,
  bankLabel,
  errorLabel,
  fmtTime,
  merchantLabel,
  methodLabel,
  type Txn,
} from '../../data/model.ts';
import { Heatmap, Meter } from '../charts/Charts.tsx';
import { Icon } from '../components/Icon.tsx';
import type { DataCtx } from '../lib/derive.ts';
import { clsx, downloadCsv, inr, num, pct } from '../lib/format.ts';
import { morph, setStep, store, toast, useApp, type Incident } from '../state.ts';
import type { WidgetProps } from './overview.tsx';

export function useRootCause(data: DataCtx): RootCauseResult {
  return data.derive('rootCause', () => rootCause(data.ds, data.filter, data.now));
}

function inSegment(t: Txn, rc: RootCauseResult): boolean {
  const d = rc.top?.dims;
  if (!d) return false;
  return (
    (!d.bank || t.bank === d.bank) &&
    (!d.method || t.method === d.method) &&
    (!d.errorCode || t.errorCode === d.errorCode) &&
    (!d.merchant || t.merchant === d.merchant) &&
    (!d.city || t.city === d.city)
  );
}

const ROW_H = 34;

export function FailedTxns({ data, variant }: WidgetProps) {
  const rc = useRootCause(data);
  const retried = useApp((s) => s.retried);
  const failed = useMemo(
    () => data.rows.filter((t) => t.status === 'failed').sort((a, b) => b.ts - a.ts),
    [data.rows],
  );
  const [scrollTop, setScrollTop] = useState(0);
  const height = variant === 'expanded' ? 360 : 240;
  const start = Math.max(0, Math.floor(scrollTop / ROW_H) - 4);
  const end = Math.min(failed.length, start + Math.ceil(height / ROW_H) + 8);
  const ref = useRef<HTMLDivElement | null>(null);
  if (!failed.length)
    return <p className="empty">No failed payments in scope. Try widening the time range.</p>;
  return (
    <div className="stack">
      <div className="toolbar">
        <span className="muted">
          <b className="mono">{num(failed.length)}</b> failed ·{' '}
          {num(failed.filter((t) => inSegment(t, rc)).length)} in the anomalous segment
        </span>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={() =>
            downloadCsv(
              'failed-transactions.csv',
              failed.map((t) => ({
                id: t.id,
                time: fmtTime(t.ts),
                bank: t.bank,
                method: t.method,
                merchant: t.merchant,
                amount: t.amount,
                error: t.errorCode,
                latency_ms: t.latencyMs,
              })),
            )
          }
        >
          <Icon name="download" size={15} /> CSV
        </button>
      </div>
      <div
        className="vt"
        role="table"
        aria-label="Failed transactions"
        aria-rowcount={failed.length}
      >
        <div className="vt__head" role="row">
          <span role="columnheader">Time</span>
          <span role="columnheader">Payment</span>
          <span role="columnheader">Bank · method</span>
          <span role="columnheader" className="hide-sm">
            Merchant
          </span>
          <span role="columnheader" className="num">
            Amount
          </span>
          <span role="columnheader">Reason</span>
        </div>
        <div
          className="vt__body"
          ref={ref}
          style={{ height }}
          onScroll={(e: UIEvent<HTMLDivElement>) => setScrollTop(e.currentTarget.scrollTop)}
          tabIndex={0}
        >
          <div style={{ height: failed.length * ROW_H, position: 'relative' }}>
            {failed.slice(start, end).map((t, i) => (
              <div
                key={t.id}
                role="row"
                className={clsx('vt__row', inSegment(t, rc) && 'is-hot')}
                style={{ transform: `translateY(${(start + i) * ROW_H}px)` }}
              >
                <span className="mono">{fmtTime(t.ts)}</span>
                <span className="mono ellipsis">{t.id}</span>
                <span className="ellipsis">
                  {bankLabel(t.bank).replace(' Bank', '')} · {methodLabel(t.method)}
                </span>
                <span className="ellipsis hide-sm">{merchantLabel(t.merchant)}</span>
                <span className="mono num">{inr(t.amount)}</span>
                <span className="ellipsis">
                  {retried[t.id] ? (
                    <span
                      className={`tag ${retried[t.id] === 'recovered' ? 'tag--ok' : 'tag--warn'}`}
                    >
                      {retried[t.id]}
                    </span>
                  ) : (
                    errorLabel(t.errorCode)
                  )}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function RootCause({ data, variant }: WidgetProps) {
  const rc = useRootCause(data);
  const top = rc.top;
  const rows = rc.ranking.slice(0, variant === 'compact' ? 3 : 6);
  return (
    <div className="stack">
      <p className={clsx('rc-headline', top && 'is-found')}>{rc.narrative}</p>
      <dl className="facts">
        <div>
          <dt>Window</dt>
          <dd className="mono">
            {fmtTime(rc.window.start)}–{fmtTime(rc.window.end)}{' '}
            {rc.window.detected ? (
              <span className="tag tag--bad">auto-detected</span>
            ) : (
              <span className="tag">from filters</span>
            )}
          </dd>
        </div>
        <div>
          <dt>Failures in window</dt>
          <dd className="mono">
            {num(rc.total.failures)} / {num(rc.total.n)} ({pct(rc.total.rate)})
          </dd>
        </div>
        <div>
          <dt>Excess over baseline</dt>
          <dd className="mono">{num(rc.total.excess)}</dd>
        </div>
      </dl>
      {rc.otherWindows.length > 0 && (
        <p className="hint">
          Also anomalous today:{' '}
          {rc.otherWindows.map((w) => `${fmtTime(w.start)}–${fmtTime(w.end)}`).join(', ')} — ask
          e.g. “investigate failures between {fmtTime(rc.otherWindows[0]!.start)} and{' '}
          {fmtTime(rc.otherWindows[0]!.end)}”.
        </p>
      )}
      {rows.length > 0 && (
        <table className="table">
          <caption className="sr-only">Segments ranked by excess failures</caption>
          <thead>
            <tr>
              <th scope="col">Segment</th>
              <th scope="col" className="num">
                Failed
              </th>
              <th scope="col" className="num">
                Rate
              </th>
              <th scope="col" className="num hide-sm">
                Baseline
              </th>
              <th scope="col" className="num">
                Lift
              </th>
              <th scope="col" className="num hide-sm">
                z
              </th>
              <th scope="col">Explains</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.label} className={clsx(s === top && 'is-top')}>
                <td>{s.label}</td>
                <td className="num mono">
                  {s.failures}/{s.n}
                </td>
                <td className="num mono">{pct(s.rate)}</td>
                <td className="num mono hide-sm">{pct(s.baseline, 2)}</td>
                <td className="num mono">{s.lift.toFixed(1)}×</td>
                <td className="num mono hide-sm">{s.z.toFixed(1)}</td>
                <td>
                  <Meter
                    value={s.share}
                    label={`explains ${pct(s.share, 0)}`}
                    tone={s === top ? 'bad' : 'accent'}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {top && variant !== 'compact' && (
        <div className="row-actions">
          {(top.dims.bank || top.dims.method) && (
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => {
                const entities = [
                  ...(top.dims.bank
                    ? [
                        {
                          type: 'bank',
                          value: top.dims.bank,
                          label: bankLabel(top.dims.bank),
                          raw: top.dims.bank,
                        },
                      ]
                    : []),
                  ...(top.dims.method
                    ? [
                        {
                          type: 'method',
                          value: top.dims.method,
                          label: methodLabel(top.dims.method),
                          raw: top.dims.method,
                        },
                      ]
                    : []),
                ];
                morph({
                  entities,
                  trigger: 'nav',
                  label: `Focused on ${top.label}`,
                  keepStep: true,
                });
              }}
            >
              Focus workspace on this segment
            </button>
          )}
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => setStep(store.get().spec.zones.findIndex((z) => z.id === 'resolution'))}
          >
            Go to resolution <Icon name="arrowRight" size={15} />
          </button>
        </div>
      )}
    </div>
  );
}

export function FailureHeatmap({ data, variant }: WidgetProps) {
  const banks = data.filter.bank ?? ALL_BANKS;
  const rows = data.derive('heat', () => failureHeatmap(data.ds, data.rows, data.now, banks));
  const curHour = Math.floor((data.now - data.ds.dayStart) / 3600_000);
  const from = variant === 'compact' ? Math.max(0, curHour - 7) : Math.max(0, curHour - 15);
  const cols = Array.from({ length: curHour - from + 1 }, (_, i) => from + i);
  return (
    <div className="stack">
      <Heatmap
        label="Failure rate by bank and hour"
        rows={banks.map((b) => ({
          key: b,
          label: bankLabel(b)
            .replace(' Bank', '')
            .replace('State Bank of India', 'SBI')
            .replace('Punjab National', 'PNB')
            .replace('Kotak Mahindra', 'Kotak'),
        }))}
        cols={cols}
        max={0.4}
        cells={rows
          .filter((c) => c.hour >= from)
          .map((c) => ({
            row: c.bank,
            col: c.hour,
            value: c.rate,
            n: c.n,
            flagged: c.anomalous,
            title: `${bankLabel(c.bank)} ${String(c.hour).padStart(2, '0')}:00 — ${pct(c.rate)} of ${c.n} failed (baseline ${pct(c.baseline)})${c.anomalous ? ' — anomalous' : ''}`,
          }))}
      />
      <p className="hint">
        Outlined cells exceed their bank-hour baseline by more than 3 standard errors.
      </p>
    </div>
  );
}

function alertEvents(data: DataCtx): RankedEvent[] {
  const live = store.get().live;
  const out: RankedEvent[] = [];
  if (live?.breach && live.since) {
    out.push({
      id: 'alert-live',
      minute: 0,
      ts: live.since,
      kind: 'alert',
      title: `Failure-rate alert: ${pct(live.rate)} > ${pct(live.threshold)} threshold`,
      detail:
        'Raised by the MorphOps live monitor (p-chart on the 30-minute rolling failure rate).',
      source: 'MorphOps monitor',
      score: 0,
      why: [],
    });
  }
  for (const n of store.get().notified) {
    if (n.at <= data.now)
      out.push({
        id: `notify-${n.at}`,
        minute: 0,
        ts: n.at,
        kind: 'ops',
        title: `Bank notified: ${bankLabel(n.bank)}`,
        detail: `Escalation sent for ${n.segment}.`,
        bank: n.bank as Txn['bank'],
        source: 'MorphOps',
        score: 0,
        why: [],
      });
  }
  return out;
}

const KIND_LABEL: Record<string, string> = {
  'bank-notice': 'Bank notice',
  deploy: 'Deploy',
  config: 'Config',
  network: 'Network',
  ops: 'Ops',
  alert: 'Alert',
};

export function RelatedEvents({ data, variant }: WidgetProps) {
  const rc = useRootCause(data);
  const notified = useApp((s) => s.notified);
  const events = useMemo(
    () => relatedEvents(data.ds, data.now, rc.window, rc.top, alertEvents(data)),
    [data, rc, notified],
  );
  const list = events.slice(0, variant === 'compact' ? 3 : 7);
  if (!list.length) return <p className="empty">No events yet today.</p>;
  return (
    <ol className="events">
      {list.map((e) => (
        <li key={e.id} className={clsx('event', e.score >= 0.6 && 'is-related')}>
          <span className="event__time mono">{fmtTime(e.ts)}</span>
          <div className="event__body">
            <p className="event__title">
              <span className={`tag tag--kind-${e.kind}`}>{KIND_LABEL[e.kind]}</span> {e.title}
            </p>
            {variant !== 'compact' && <p className="event__detail">{e.detail}</p>}
            {e.why.length > 0 && <p className="event__why">Related: {e.why.join(' · ')}</p>}
          </div>
          <span className="event__score mono" title="Relevance score (time overlap × entity match)">
            {e.score.toFixed(2)}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function Resolution({ data }: WidgetProps) {
  const rc = useRootCause(data);
  const retried = useApp((s) => s.retried);
  const incidents = useApp((s) => s.incidents);
  const notified = useApp((s) => s.notified);
  const top = rc.top;
  if (!top)
    return (
      <p className="empty">
        No anomalous segment to act on. The workspace will update if one appears.
      </p>
    );
  const segFailed = data.rows.filter(
    (t) =>
      t.status === 'failed' && inSegment(t, rc) && t.ts >= rc.window.start && t.ts < rc.window.end,
  );
  const retryable = segFailed.filter((t) => !retried[t.id]);
  const done = segFailed.filter((t) => retried[t.id]);
  const recovered = done.filter((t) => retried[t.id] === 'recovered').length;
  const marked = incidents.some((i) => i.segment === top.label && i.status === 'open');
  const bankNotified = top.dims.bank ? notified.some((n) => n.bank === top.dims.bank) : true;

  const retry = () => {
    // Simulated retry: outcome is drawn deterministically per payment. Timeouts recover more
    // often once the incident window has passed (the bank came back).
    const next = { ...store.get().retried };
    const recoveredNow = data.now > rc.window.end;
    for (const t of retryable) {
      const r = (hashSeed(t.id, 'retry') % 1000) / 1000;
      next[t.id] = r < (recoveredNow ? 0.82 : 0.35) ? 'recovered' : 'failed';
    }
    store.set({ retried: next });
    toast(`Retried ${retryable.length} payments (simulated).`);
  };
  const notify = () => {
    if (!top.dims.bank) return;
    store.set({
      notified: [
        ...store.get().notified,
        { bank: top.dims.bank, at: data.now, segment: top.label },
      ],
    });
    toast(`${bankLabel(top.dims.bank)} notified with the computed evidence.`);
  };
  const mark = () => markIncident(rc, 'morph');

  return (
    <div className="stack">
      <p className="muted">
        Acting on <b>{top.label}</b> · {fmtTime(rc.window.start)}–{fmtTime(rc.window.end)}
      </p>
      <ol className="checklist">
        <li className={clsx(done.length > 0 && 'is-done')}>
          <div>
            <b>Retry failed payments in the segment</b>
            <p className="muted">
              {done.length
                ? `${done.length} retried · ${recovered} recovered (simulated)`
                : `${retryable.length} payments are retryable.`}
            </p>
          </div>
          <button
            type="button"
            className="btn btn--sm"
            onClick={retry}
            disabled={!retryable.length}
            data-bench="retry"
          >
            <Icon name="refresh" size={15} /> Retry {retryable.length || ''}
          </button>
        </li>
        <li className={clsx(bankNotified && top.dims.bank && 'is-done')}>
          <div>
            <b>Notify {top.dims.bank ? bankLabel(top.dims.bank) : 'the bank'}</b>
            <p className="muted">Sends the segment, window, lift and sample payment IDs.</p>
          </div>
          <button
            type="button"
            className="btn btn--sm"
            onClick={notify}
            disabled={!top.dims.bank || bankNotified}
          >
            <Icon name="bell" size={15} /> {bankNotified && top.dims.bank ? 'Notified' : 'Notify'}
          </button>
        </li>
        <li className={clsx(marked && 'is-done')}>
          <div>
            <b>Mark incident</b>
            <p className="muted">
              Records impact: {top.failures} failures, {num(top.excess)} above baseline.
            </p>
          </div>
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={mark}
            disabled={marked}
            data-bench="mark-incident"
          >
            <Icon name="flag" size={15} /> {marked ? 'Marked' : 'Mark incident'}
          </button>
        </li>
        <li>
          <div>
            <b>Export evidence</b>
            <p className="muted">CSV of every failed payment in the segment.</p>
          </div>
          <button
            type="button"
            className="btn btn--sm"
            onClick={() =>
              downloadCsv(
                'incident-evidence.csv',
                segFailed.map((t) => ({
                  id: t.id,
                  time: fmtTime(t.ts),
                  bank: t.bank,
                  method: t.method,
                  error: t.errorCode,
                  amount: t.amount,
                  retry: retried[t.id] ?? '',
                })),
              )
            }
          >
            <Icon name="download" size={15} /> CSV
          </button>
        </li>
      </ol>
    </div>
  );
}

export function markIncident(rc: RootCauseResult, source: Incident['source']) {
  const top = rc.top;
  if (!top) return;
  const s = store.get();
  if (s.incidents.some((i) => i.segment === top.label && i.status === 'open')) return;
  const inc: Incident = {
    id: `INC-${String(s.incidents.length + 1).padStart(3, '0')}`,
    createdAt: s.simNow,
    title: `${top.label} failures`,
    segment: top.label,
    window: rc.window,
    failures: top.failures,
    excess: Math.round(top.excess),
    status: 'open',
    actions: [],
    source,
  };
  store.set({ incidents: [inc, ...s.incidents] });
  toast(`${inc.id} recorded: ${inc.title}.`);
}

export function IncidentLog({ data }: WidgetProps) {
  const incidents = useApp((s) => s.incidents);
  if (!incidents.length) return <p className="empty">No incidents recorded in this session.</p>;
  return (
    <ul className="incidents">
      {incidents.map((i) => (
        <li key={i.id} className="incident">
          <div>
            <p>
              <b className="mono">{i.id}</b> {i.title}
            </p>
            <p className="muted mono">
              {fmtTime(i.window.start)}–{fmtTime(i.window.end)} · {i.failures} failed · +{i.excess}{' '}
              vs baseline · {Math.round((data.now - i.createdAt) / MINUTE)} min ago
            </p>
          </div>
          <button
            type="button"
            className={clsx('tag', i.status === 'open' ? 'tag--bad' : 'tag--ok')}
            onClick={() =>
              store.set({
                incidents: store
                  .get()
                  .incidents.map((x) =>
                    x.id === i.id ? { ...x, status: x.status === 'open' ? 'resolved' : 'open' } : x,
                  ),
              })
            }
            aria-label={`${i.id} is ${i.status}. Toggle status.`}
          >
            {i.status}
          </button>
        </li>
      ))}
    </ul>
  );
}
