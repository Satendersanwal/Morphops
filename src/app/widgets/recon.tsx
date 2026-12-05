/** Settlement reconciliation widgets: summary, mismatches (bulk actions), expected vs settled panes. */
import { useMemo, useState } from 'react';
import type { ChangeEvent } from 'react';
import {
  reconcile,
  type Mismatch,
  type MismatchKind,
  type Reconciliation,
} from '../../data/recon.ts';
import { bankLabel, methodLabel } from '../../data/model.ts';
import type { DataCtx } from '../lib/derive.ts';
import { clsx, downloadCsv, inr, num, pct } from '../lib/format.ts';
import { store, toast, useApp } from '../state.ts';
import type { WidgetProps } from './overview.tsx';

export function useRecon(data: DataCtx): Reconciliation {
  // Yesterday's settlement doesn't change with the live clock: key by date only.
  return data.derive(`recon-${data.ds.date}`, () => reconcile(data.ds.yesterday, data.ds.date));
}

const KIND: Record<MismatchKind, string> = {
  'missing-in-bank': 'Missing credit',
  'amount-mismatch': 'Amount differs',
  duplicate: 'Duplicate credit',
  'unexpected-credit': 'Unknown credit',
};

function inScope(m: Mismatch, data: DataCtx) {
  return (
    (!data.filter.bank || data.filter.bank.includes(m.bank)) &&
    (!data.filter.method || data.filter.method.includes(m.method))
  );
}

export function ReconSummary({ data, variant }: WidgetProps) {
  const rec = useRecon(data);
  const status = useApp((s) => s.reconStatus);
  const open = rec.mismatches.filter((m) => !status[m.id]);
  const byKind = Object.entries(KIND).map(([k, label]) => ({
    k,
    label,
    n: rec.mismatches.filter((m) => m.kind === k).length,
  }));
  return (
    <div className="stack">
      <div className="kpi-row">
        <div className="kpi">
          <span className="kpi__label">Expected (net)</span>
          <span className="kpi__value">{inr(rec.totals.expected, true)}</span>
        </div>
        <div className="kpi">
          <span className="kpi__label">Settled</span>
          <span className="kpi__value">{inr(rec.totals.settled, true)}</span>
        </div>
        <div className="kpi">
          <span className="kpi__label">Gap</span>
          <span className={clsx('kpi__value', rec.totals.diff < 0 && 'tone-text-bad')}>
            {inr(rec.totals.diff)}
          </span>
        </div>
        {variant !== 'compact' && (
          <div className="kpi">
            <span className="kpi__label">Auto-matched</span>
            <span className="kpi__value">{pct(rec.totals.matched / rec.totals.lines)}</span>
          </div>
        )}
      </div>
      <p className="muted">
        {rec.date === data.ds.date ? 'Today' : 'Settlement for'}{' '}
        {new Date(data.ds.dayStart - 86_400_000 + 6 * 3600_000).toDateString().slice(4)} ·{' '}
        {num(open.length)} open of {num(rec.mismatches.length)} mismatches ·{' '}
        {byKind.map((b) => `${b.n} ${b.label.toLowerCase()}`).join(' · ')}
      </p>
    </div>
  );
}

export function ReconMismatches({ data, variant }: WidgetProps) {
  const rec = useRecon(data);
  const status = useApp((s) => s.reconStatus);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [kind, setKind] = useState<MismatchKind | 'all'>('all');
  const rows = useMemo(
    () => rec.mismatches.filter((m) => inScope(m, data) && (kind === 'all' || m.kind === kind)),
    [rec, data, kind],
  );
  const visible = rows.slice(0, variant === 'compact' ? 8 : 60);
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };
  const apply = (st: 'resolved' | 'disputed') => {
    const next = { ...store.get().reconStatus };
    for (const id of selected) next[id] = st;
    store.set({ reconStatus: next });
    toast(
      `${selected.size} mismatches ${st === 'resolved' ? 'marked resolved' : 'raised as disputes with the banks'}.`,
    );
    setSelected(new Set());
  };
  const allSelected = visible.length > 0 && visible.every((m) => selected.has(m.id));
  return (
    <div className="stack">
      <div className="toolbar">
        <label className="select">
          <span className="sr-only">Mismatch type</span>
          <select
            value={kind}
            onChange={(e: ChangeEvent<HTMLSelectElement>) =>
              setKind(e.target.value as MismatchKind | 'all')
            }
          >
            <option value="all">
              All types ({rec.mismatches.filter((m) => inScope(m, data)).length})
            </option>
            {Object.entries(KIND).map(([k, label]) => (
              <option key={k} value={k}>
                {label} ({rec.mismatches.filter((m) => m.kind === k && inScope(m, data)).length})
              </option>
            ))}
          </select>
        </label>
        <span className="toolbar__spacer" />
        <span className="muted">{selected.size} selected</span>
        <button
          type="button"
          className="btn btn--sm"
          disabled={!selected.size}
          onClick={() => apply('disputed')}
        >
          Raise dispute
        </button>
        <button
          type="button"
          className="btn btn--sm btn--primary"
          disabled={!selected.size}
          onClick={() => apply('resolved')}
        >
          Mark resolved
        </button>
        <button
          type="button"
          className="btn btn--sm btn--ghost"
          onClick={() =>
            downloadCsv(
              'settlement-mismatches.csv',
              rows.map((m) => ({
                type: m.kind,
                txn: m.txnId,
                bank: m.bank,
                method: m.method,
                expected: m.expected,
                settled: m.settled,
                diff: m.diff,
                note: m.note,
                status: status[m.id] ?? 'open',
              })),
            )
          }
        >
          Export
        </button>
      </div>
      <div className="table-wrap">
        <table className="table table--dense">
          <thead>
            <tr>
              <th scope="col">
                <input
                  type="checkbox"
                  aria-label="Select all visible"
                  checked={allSelected}
                  onChange={() =>
                    setSelected(allSelected ? new Set() : new Set(visible.map((m) => m.id)))
                  }
                />
              </th>
              <th scope="col">Type</th>
              <th scope="col">Batch</th>
              <th scope="col" className="hide-sm">
                Payment
              </th>
              <th scope="col" className="num">
                Expected
              </th>
              <th scope="col" className="num">
                Settled
              </th>
              <th scope="col" className="num">
                Diff
              </th>
              <th scope="col" className="hide-sm">
                Note
              </th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((m) => (
              <tr key={m.id} className={clsx(selected.has(m.id) && 'is-selected')}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Select ${m.txnId ?? m.id}`}
                    checked={selected.has(m.id)}
                    onChange={() => toggle(m.id)}
                  />
                </td>
                <td>
                  <span
                    className={`tag ${m.kind === 'amount-mismatch' ? 'tag--warn' : 'tag--bad'}`}
                  >
                    {KIND[m.kind]}
                  </span>
                </td>
                <td className="ellipsis">
                  {bankLabel(m.bank).replace(' Bank', '')} · {methodLabel(m.method)}
                </td>
                <td className="mono hide-sm ellipsis">{m.txnId ?? '—'}</td>
                <td className="num mono">{inr(m.expected)}</td>
                <td className="num mono">{inr(m.settled)}</td>
                <td className={clsx('num mono', m.diff < 0 ? 'tone-text-bad' : 'tone-text-warn')}>
                  {m.diff.toFixed(2)}
                </td>
                <td className="hide-sm ellipsis">{m.note}</td>
                <td>
                  {status[m.id] ? (
                    <span className={`tag ${status[m.id] === 'resolved' ? 'tag--ok' : ''}`}>
                      {status[m.id]}
                    </span>
                  ) : (
                    <span className="muted">open</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > visible.length && (
        <p className="hint">
          Showing {visible.length} of {rows.length}, worst first. Export includes all.
        </p>
      )}
    </div>
  );
}

function BatchTable({ data, side }: { data: DataCtx; side: 'expected' | 'settled' }) {
  const rec = useRecon(data);
  const rows = rec.batches.filter(
    (b) =>
      (!data.filter.bank || data.filter.bank.includes(b.bank)) &&
      (!data.filter.method || data.filter.method.includes(b.method)),
  );
  return (
    <div className="table-wrap">
      <table className="table table--dense">
        <thead>
          <tr>
            <th scope="col">Batch</th>
            <th scope="col" className="num">
              Lines
            </th>
            <th scope="col" className="num">
              {side === 'expected' ? 'Expected net' : 'Settled net'}
            </th>
            <th scope="col" className="num">
              {side === 'expected' ? 'Mismatches' : 'Diff'}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((b) => (
            <tr key={b.key} className={clsx(Math.abs(b.diff) > 50 && 'is-hot')}>
              <td className="ellipsis">{b.label}</td>
              <td className="num mono">
                {num(side === 'expected' ? b.expectedCount : b.settledCount)}
              </td>
              <td className="num mono">
                {inr(side === 'expected' ? b.expectedNet : b.settledNet)}
              </td>
              <td
                className={clsx('num mono', side === 'settled' && b.diff < -1 && 'tone-text-bad')}
              >
                {side === 'expected' ? b.mismatches : b.diff.toFixed(2)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ReconExpected({ data }: WidgetProps) {
  return <BatchTable data={data} side="expected" />;
}

export function ReconSettled({ data }: WidgetProps) {
  return <BatchTable data={data} side="settled" />;
}
