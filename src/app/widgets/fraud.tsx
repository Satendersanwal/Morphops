/** Fraud triage: queue, current case, risk signals. Decisions are keyboard-first (A/R/E/J/K). */
import { fraudQueue, type FraudCase } from '../../data/analytics.ts';
import { bankLabel, fmtTime, merchantLabel, methodLabel } from '../../data/model.ts';
import { Meter } from '../charts/Charts.tsx';
import type { DataCtx } from '../lib/derive.ts';
import { clsx, inr, pct } from '../lib/format.ts';
import { store, toast, useApp } from '../state.ts';
import type { WidgetProps } from './overview.tsx';

export function useFraud(data: DataCtx): FraudCase[] {
  // The queue is platform-wide (not filtered by entities) — fraud review owns its own scope.
  return data.derive('fraud', () => fraudQueue(data.ds, data.now));
}

export type Decision = 'approved' | 'rejected' | 'escalated';

/** Ordered queue: undecided first (by risk), decided at the end. */
export function orderedCases(cases: FraudCase[], decisions: Record<string, Decision>): FraudCase[] {
  return [
    ...cases.filter((c) => !decisions[c.txn.id]),
    ...cases.filter((c) => decisions[c.txn.id]),
  ];
}

export function decide(cases: FraudCase[], decision: Decision) {
  const s = store.get();
  const ordered = orderedCases(cases, s.fraudDecisions);
  const current = ordered[Math.min(s.fraudCursor, ordered.length - 1)];
  if (!current) return;
  store.set({
    fraudDecisions: { ...s.fraudDecisions, [current.txn.id]: decision },
    fraudCursor: 0,
  });
  toast(`${current.txn.id} ${decision}.`);
}

export function moveCursor(cases: FraudCase[], by: number) {
  const s = store.get();
  const len = cases.length;
  if (!len) return;
  store.set({ fraudCursor: (s.fraudCursor + by + len) % len });
}

const riskTone = (r: number) => (r >= 0.9 ? 'bad' : r >= 0.8 ? 'warn' : 'accent');

export function FraudQueue({ data, variant }: WidgetProps) {
  const cases = useFraud(data);
  const decisions = useApp((s) => s.fraudDecisions);
  const cursor = useApp((s) => s.fraudCursor);
  const ordered = orderedCases(cases, decisions);
  const pending = ordered.filter((c) => !decisions[c.txn.id]).length;
  if (!cases.length)
    return <p className="empty">No payments above the 0.70 risk threshold yet today.</p>;
  return (
    <div className="stack">
      <p className="muted">
        <b className="mono">{pending}</b> pending · {cases.length - pending} decided
      </p>
      <ol className="queue" aria-label="Fraud queue">
        {ordered.slice(0, variant === 'compact' ? 5 : 14).map((c, i) => (
          <li key={c.txn.id}>
            <button
              type="button"
              className={clsx(
                'queue__item',
                i === cursor && 'is-current',
                decisions[c.txn.id] && 'is-decided',
              )}
              onClick={() => store.set({ fraudCursor: i })}
              aria-current={i === cursor ? 'true' : undefined}
            >
              <span className="mono queue__risk">{c.risk.toFixed(2)}</span>
              <span className="queue__what">
                {inr(c.txn.amount)} · {merchantLabel(c.txn.merchant)}
              </span>
              <span className="queue__meta mono">{decisions[c.txn.id] ?? fmtTime(c.txn.ts)}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function FraudCaseView({ data }: WidgetProps) {
  const cases = useFraud(data);
  const decisions = useApp((s) => s.fraudDecisions);
  const cursor = useApp((s) => s.fraudCursor);
  const ordered = orderedCases(cases, decisions);
  const c = ordered[Math.min(cursor, ordered.length - 1)];
  if (!c) return <p className="empty">The queue is empty — nothing needs a decision right now.</p>;
  const decided = decisions[c.txn.id];
  return (
    <div className="case">
      <div className="case__head">
        <div>
          <p className="case__amount">{inr(c.txn.amount)}</p>
          <p className="muted">
            {merchantLabel(c.txn.merchant)} · {methodLabel(c.txn.method)} · {bankLabel(c.txn.bank)}{' '}
            · {fmtTime(c.txn.ts)} IST
          </p>
        </div>
        <div className="case__risk">
          <span className="kpi__label">Risk</span>
          <span className={`case__score tone-text-${riskTone(c.risk)}`}>{c.risk.toFixed(2)}</span>
        </div>
      </div>
      <dl className="facts facts--grid">
        <div>
          <dt>Payment</dt>
          <dd className="mono">{c.txn.id}</dd>
        </div>
        <div>
          <dt>Customer</dt>
          <dd className="mono">{c.txn.customerId}</dd>
        </div>
        <div>
          <dt>Device</dt>
          <dd className="mono">{c.txn.deviceId}</dd>
        </div>
        <div>
          <dt>City</dt>
          <dd>{c.txn.city}</dd>
        </div>
      </dl>
      <h4 className="subhead">Recent activity from this customer</h4>
      <ul className="mini-history">
        {c.history.map((h) => (
          <li key={h.id} className={clsx(h.id === c.txn.id && 'is-current')}>
            <span className="mono">{fmtTime(h.ts)}</span>
            <span>{inr(h.amount)}</span>
            <span className="ellipsis">{merchantLabel(h.merchant)}</span>
            <span className={`tag ${h.status === 'failed' ? 'tag--bad' : 'tag--ok'}`}>
              {h.status}
            </span>
          </li>
        ))}
      </ul>
      <div className="decision-bar" role="group" aria-label="Decision">
        <button type="button" className="btn btn--ok" onClick={() => decide(cases, 'approved')}>
          Approve <kbd>A</kbd>
        </button>
        <button type="button" className="btn btn--danger" onClick={() => decide(cases, 'rejected')}>
          Reject <kbd>R</kbd>
        </button>
        <button type="button" className="btn" onClick={() => decide(cases, 'escalated')}>
          Escalate <kbd>E</kbd>
        </button>
        <span className="muted decision-bar__nav">
          <kbd>J</kbd>/<kbd>K</kbd> next/prev
        </span>
      </div>
      {decided && <p className="muted">Already {decided}. Deciding again overrides it.</p>}
    </div>
  );
}

export function RiskSignals({ data, variant }: WidgetProps) {
  const cases = useFraud(data);
  const decisions = useApp((s) => s.fraudDecisions);
  const cursor = useApp((s) => s.fraudCursor);
  const ordered = orderedCases(cases, decisions);
  const c = ordered[Math.min(cursor, ordered.length - 1)];
  if (!c) {
    const total = cases.length;
    return (
      <p className="empty">{total ? 'Select a case to see its signals.' : 'No flagged cases.'}</p>
    );
  }
  const sum = c.signals.reduce((s, x) => s + x.contribution, 0);
  return (
    <ul className="signals">
      {c.signals.slice(0, variant === 'compact' ? 4 : 7).map((s) => (
        <li key={s.id} className={clsx('signal', s.contribution > 0 && 'is-active')}>
          <span className="signal__label">{s.label}</span>
          <span className="signal__value">{s.value}</span>
          <Meter
            value={s.contribution / Math.max(0.0001, s.weight)}
            label={`${s.label} contributes ${s.contribution}`}
            tone={s.contribution >= 0.4 ? 'bad' : 'accent'}
          />
          <span className="mono signal__contrib">+{s.contribution.toFixed(2)}</span>
        </li>
      ))}
      <li className="signal signal--total">
        <span className="signal__label">Logistic score</span>
        <span className="signal__value mono">
          σ(2.2 × {sum.toFixed(2)} − 3.4) = {pct(c.risk, 0)}
        </span>
      </li>
    </ul>
  );
}
