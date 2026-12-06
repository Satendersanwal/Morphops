/** Executive summary: big numbers and a narrative where every figure is computed. */
import {
  computeKpis,
  fraudQueue,
  isLiveScope,
  rootCause,
  windowLabel,
} from '../../data/analytics.ts';
import { reconcile } from '../../data/recon.ts';
import { fmtTime } from '../../data/model.ts';
import type { DataCtx } from '../lib/derive.ts';
import { delta, inr, num, pct } from '../lib/format.ts';
import { useApp } from '../state.ts';
import type { WidgetProps } from './overview.tsx';

function useFacts(data: DataCtx) {
  const kpis = data.derive('kpis', () => computeKpis(data.ds, data.rows, data.now));
  const rc = data.derive('rootCause', () => rootCause(data.ds, data.filter, data.now));
  const fraud = data.derive('fraud', () => fraudQueue(data.ds, data.now));
  const rec = data.derive(`recon-${data.ds.date}`, () =>
    reconcile(data.ds.yesterday, data.ds.date),
  );
  return { kpis, rc, fraud, rec };
}

export function ExecKpis({ data }: WidgetProps) {
  const { kpis, rc, rec } = useFacts(data);
  const incidents = useApp((s) => s.incidents);
  const d = delta(kpis.amount, kpis.lastWeek.amount);
  return (
    <div className="hero-kpis">
      <div className="hero-kpi">
        <span className="kpi__label">Processed today</span>
        <span className="hero-kpi__value">{inr(kpis.amount, true)}</span>
        <span className="kpi__sub">
          <b className={`kpi__delta ${d.dir === 'down' ? 'is-bad' : 'is-good'}`}>{d.text}</b> vs
          same time last week
        </span>
      </div>
      <div className="hero-kpi">
        <span className="kpi__label">Success rate</span>
        <span className="hero-kpi__value">{pct(kpis.successRate)}</span>
        <span className="kpi__sub">{num(kpis.count)} payments</span>
      </div>
      <div className="hero-kpi">
        <span className="kpi__label">Incidents</span>
        <span className="hero-kpi__value">{rc.top ? 1 : 0}</span>
        <span className="kpi__sub">
          {rc.top ? `detected · ${incidents.length} recorded` : 'none detected'}
        </span>
      </div>
      <div className="hero-kpi">
        <span className="kpi__label">Settlement gap</span>
        <span className="hero-kpi__value">{inr(Math.abs(rec.totals.diff), true)}</span>
        <span className="kpi__sub">{rec.mismatches.length} mismatches yesterday</span>
      </div>
    </div>
  );
}

export function ExecNarrative({ data }: WidgetProps) {
  const { kpis, rc, fraud, rec } = useFacts(data);
  const decisions = useApp((s) => s.fraudDecisions);
  const entities = useApp((s) => s.current.entities);
  const incidents = useApp((s) => s.incidents);
  const d = delta(kpis.amount, kpis.lastWeek.amount);
  const decided = fraud.filter((c) => decisions[c.txn.id]).length;
  const worstBatch = rec.batches[0];
  // Fee-rate problems, grouped by batch (computed from the reconciliation notes).
  const feeRows = rec.mismatches.filter(
    (m) => m.kind === 'amount-mismatch' && m.note.startsWith('Fee'),
  );
  const feeBatch = rec.batches.find(
    (b) => feeRows.filter((m) => `${m.bank}|${m.method}` === b.key).length >= 3,
  );
  const feeInBatch = feeBatch
    ? feeRows.filter((m) => `${m.bank}|${m.method}` === feeBatch.key)
    : [];
  const live = isLiveScope(data.filter);
  const period = entities.find((e) => e.type === 'time')?.label ?? 'the selected scope';
  const paragraphs = [
    live
      ? `By ${fmtTime(data.now)} IST we processed ${inr(kpis.amount, true)} across ${num(kpis.count)} payments, ${d.dir === 'down' ? 'down' : 'up'} ${d.text.replace(/[+-]/, '')} on the same time last week. ${pct(kpis.successRate, 2)} of payments succeeded.`
      : `For ${period}${
          entities.some((e) => e.type !== 'time')
            ? ` (${entities
                .filter((e) => e.type !== 'time')
                .map((e) => e.label)
                .join(', ')})`
            : ''
        } we processed ${inr(kpis.amount, true)} across ${num(kpis.count)} payments; ${pct(kpis.successRate, 2)} succeeded.`,
    rc.top
      ? `One incident stood out: ${rc.top.label}, ${windowLabel(rc.window.start, rc.window.end, data.ds.dayStart).replace(/^(\d)/, 'between $1').replace('–', ' and ')}. ${rc.top.failures} of ${rc.top.n} payments in that segment failed (${pct(rc.top.rate)}, against a ${pct(rc.top.baseline, 2)} norm), accounting for ${pct(rc.top.share, 0)} of the excess failures.${incidents.length ? ` It has been recorded as ${incidents[0]!.id}.` : ' It has not been recorded as an incident yet.'}`
      : `No statistically significant incident has been detected ${live ? 'today' : `for ${period}`}.`,
    `${fraud.length} payments crossed the 0.70 fraud-risk threshold; ${decided} ${decided === 1 ? 'has' : 'have'} been reviewed.`,
    worstBatch
      ? `Yesterday's settlement is ${inr(Math.abs(rec.totals.diff))} ${rec.totals.diff < 0 ? 'short' : 'over'} across ${rec.mismatches.length} mismatches; the largest batch gap is ${worstBatch.label} (${inr(worstBatch.diff)}).` +
        (feeBatch
          ? ` ${feeBatch.label} was settled at the wrong fee rate on ${feeInBatch.length} payments (${feeInBatch[0]!.note.toLowerCase()}), costing ${inr(Math.abs(feeInBatch.reduce((x, m) => x + m.diff, 0)))}.`
          : '')
      : '',
  ].filter(Boolean);
  return (
    <div className="narrative">
      {paragraphs.map((p) => (
        <p key={p.slice(0, 40)}>{p}</p>
      ))}
      <p className="hint">
        Every figure above is computed live from the synthetic dataset — no templated numbers.
      </p>
    </div>
  );
}
