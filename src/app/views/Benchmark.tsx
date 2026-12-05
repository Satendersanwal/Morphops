/**
 * Benchmark: the same task in a conventional static dashboard vs. MorphOps.
 * Task: find the root cause of today's failure spike and record it as an incident.
 *
 * Every metric is measured from instrumented interactions inside the arena (capture-phase
 * listeners for clicks, selects and keystrokes; store subscriptions for navigations).
 * The robot drives the real DOM; a judge can run either mode by hand and get their own numbers.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { rootCause } from '../../data/analytics.ts';
import { ALL_BANKS } from '../../data/generate.ts';
import {
  ERROR_CODES,
  MINUTE,
  bankLabel,
  errorLabel,
  merchantLabel,
  methodLabel,
  type Txn,
} from '../../data/model.ts';
import { METHODS } from '../../domains/payments/config.ts';
import { Icon } from '../components/Icon.tsx';
import { createStore, useStore } from '../lib/store.ts';
import { clsx, num, pct } from '../lib/format.ts';
import { navigate } from '../lib/router.ts';
import {
  FailureRate,
  KpiFailed,
  KpiSuccess,
  KpiVolume,
  VolumeTrend,
} from '../widgets/overview.tsx';
import { useData, type DataCtx } from '../lib/derive.ts';
import { initData, morph, setSim, store, useApp, type Incident } from '../state.ts';
import { Console } from './Console.tsx';

type Mode = 'static' | 'morph';
interface Run {
  id: number;
  mode: Mode;
  by: 'robot' | 'you';
  actions: number;
  keystrokes: number;
  navigations: number;
  ms: number;
  correct: boolean;
}

interface BenchState {
  active: { mode: Mode; by: 'robot' | 'you'; started: number } | null;
  counts: { actions: number; keystrokes: number; navigations: number };
  runs: Run[];
  arena: Mode | null;
}

const bench = createStore<BenchState>({
  active: null,
  counts: { actions: 0, keystrokes: 0, navigations: 0 },
  runs: [],
  arena: null,
});
const useBench = <S,>(sel: (s: BenchState) => S) => useStore(bench, sel);

const BENCH_MINUTE = 15 * 60 + 10; // the spike is underway at 15:10 IST
let runSeq = 0;
let robotToken = 0;

function bump(k: keyof BenchState['counts']) {
  const s = bench.get();
  if (!s.active) return;
  bench.set({ counts: { ...s.counts, [k]: s.counts[k] + 1 } });
}

/** A recorded incident is correct if it names the computed root-cause bank and method. */
function isCorrect(inc: Incident): boolean {
  const s = store.get();
  if (!s.ds) return false;
  const rc = rootCause(s.ds, {}, s.simNow);
  const d = rc.top?.dims;
  if (!d) return false;
  return (
    (!d.bank || inc.segment.includes(bankLabel(d.bank))) &&
    (!d.method || inc.segment.includes(methodLabel(d.method)))
  );
}

function prepare(mode: Mode) {
  initData();
  const s = store.get();
  const dayStart = s.ds?.dayStart ?? 0;
  setSim({ jumpTo: dayStart + BENCH_MINUTE * MINUTE, paused: true });
  store.set({
    incidents: [],
    notified: [],
    retried: {},
    bannerDismissedAt: null,
    inspector: null,
    paletteOpen: false,
    devicePreview: 'auto',
  });
  morph({
    intent: 'overview',
    modifiers: [],
    entities: [],
    trigger: 'nav',
    label: 'Benchmark reset',
    silent: true,
  });
  bench.set({ arena: mode, active: null, counts: { actions: 0, keystrokes: 0, navigations: 0 } });
}

function start(mode: Mode, by: 'robot' | 'you') {
  prepare(mode);
  bench.set({ active: { mode, by, started: performance.now() } });
}

function finish(correct: boolean) {
  const s = bench.get();
  if (!s.active) return;
  const run: Run = {
    id: ++runSeq,
    mode: s.active.mode,
    by: s.active.by,
    ...s.counts,
    ms: performance.now() - s.active.started,
    correct,
  };
  bench.set({ active: null, runs: [run, ...s.runs].slice(0, 12) });
}

// ---------------------------------------------------------------------------------------------
// Robot
// ---------------------------------------------------------------------------------------------

const PACE = 600;
const wait = (ms: number, t: number) =>
  new Promise<void>((res, rej) =>
    setTimeout(() => (t === robotToken ? res() : rej(new Error('stopped'))), ms),
  );

async function el<T extends HTMLElement>(sel: string, t: number): Promise<T> {
  for (let i = 0; i < 40; i++) {
    const e = document.querySelector<T>(`.arena ${sel}`);
    if (e) return e;
    await wait(100, t);
  }
  throw new Error(`Robot could not find ${sel}`);
}

async function click(sel: string, t: number) {
  (await el<HTMLElement>(sel, t)).click();
  await wait(PACE, t);
}

async function choose(sel: string, value: string, t: number) {
  const s = await el<HTMLSelectElement>(sel, t);
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(s, value);
  s.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(PACE, t);
}

const SCRIPTS: Record<Mode, string[]> = {
  static: [
    'Analytics tab',
    'Group by bank',
    'Then by method',
    'Then by error code',
    'Incidents tab',
    'Pick bank',
    'Pick method',
    'Pick error code',
    'Create',
  ],
  morph: [
    'Accept the incident banner',
    'Step 2: Root cause',
    'Step 4: Resolution',
    'Mark incident',
  ],
};

async function robot(mode: Mode) {
  const t = ++robotToken;
  start(mode, 'robot');
  await wait(900, t);
  const s = store.get();
  const rc = s.ds ? rootCause(s.ds, {}, s.simNow) : null;
  const d = rc?.top?.dims ?? {};
  try {
    if (mode === 'static') {
      // The minimal path a person needs to *see* the evidence the incident form asks for
      // (bank, method, error code). The robot knows the answer; a human would also have to read
      // and compare the tables, so this is a lower bound for the static dashboard.
      await click('[data-bench="tab-analytics"]', t);
      await choose('[data-bench="group1"]', 'bank', t);
      await choose('[data-bench="group2"]', 'method', t);
      await choose('[data-bench="group2"]', 'errorCode', t);
      await click('[data-bench="tab-incidents"]', t);
      await choose('[data-bench="inc-bank"]', d.bank ?? 'HDFC', t);
      await choose('[data-bench="inc-method"]', d.method ?? 'UPI', t);
      await choose('[data-bench="inc-error"]', d.errorCode ?? 'TIMEOUT_REMITTER_BANK', t);
      await click('[data-bench="inc-create"]', t);
    } else if (mode === 'morph') {
      // Accept the live-incident suggestion, read the computed root cause, act.
      await click('[data-bench="banner-morph"]', t);
      await click('.stepper__step:nth-child(2) button', t);
      await click('.stepper__step:nth-child(4) button', t);
      await click('[data-bench="mark-incident"]', t);
    }
  } catch {
    if (bench.get().active) finish(false);
  }
}

// ---------------------------------------------------------------------------------------------
// Static (conventional) dashboard — fixed tabs, no adaptation.
// ---------------------------------------------------------------------------------------------

type Tab = 'overview' | 'transactions' | 'analytics' | 'incidents';
const DIM_LABEL: Record<string, (k: string) => string> = {
  bank: bankLabel,
  method: methodLabel,
  merchant: merchantLabel,
  errorCode: errorLabel,
};

function StaticDashboard({ data }: { data: DataCtx }) {
  const [tab, setTab] = useState<Tab>('overview');
  const [status, setStatus] = useState<'all' | 'failed'>('all');
  const [g1, setG1] = useState('merchant');
  const [g2, setG2] = useState('none');
  const [form, setForm] = useState({ bank: '', method: '', error: '' });
  const go = (t: Tab) => {
    setTab(t);
    bump('navigations');
  };
  const failed = data.rows.filter((r) => r.status === 'failed');
  const groups = useMemo(() => {
    const key = (t: Txn, d: string) =>
      d === 'errorCode' ? (t.errorCode ?? '?') : String(t[d as 'bank']);
    const m = new Map<string, { label: string; n: number; f: number }>();
    for (const t of data.rows) {
      const k1 = key(t, g1);
      const k = g2 === 'none' ? k1 : `${k1}|${key(t, g2)}`;
      const label =
        g2 === 'none'
          ? DIM_LABEL[g1]!(k1)
          : `${DIM_LABEL[g1]!(k1)} × ${DIM_LABEL[g2]!(key(t, g2))}`;
      const r = m.get(k) ?? { label, n: 0, f: 0 };
      r.n += 1;
      if (t.status === 'failed') r.f += 1;
      m.set(k, r);
    }
    return [...m.values()].sort((a, b) => b.f - a.f).slice(0, 12);
  }, [data.rows, g1, g2]);
  const create = () => {
    if (!form.bank || !form.method) return;
    const s = store.get();
    const inc: Incident = {
      id: `INC-${String(s.incidents.length + 1).padStart(3, '0')}`,
      createdAt: s.simNow,
      title: 'Manual incident',
      segment: `${bankLabel(form.bank)} × ${methodLabel(form.method)}${form.error ? ` × ${errorLabel(form.error)}` : ''}`,
      window: { start: s.simNow - 60 * MINUTE, end: s.simNow },
      failures: 0,
      excess: 0,
      status: 'open',
      actions: [],
      source: 'static',
    };
    store.set({ incidents: [inc, ...s.incidents] });
  };
  const TABS: Tab[] = ['overview', 'transactions', 'analytics', 'incidents'];
  return (
    <div className="static">
      <div className="static__tabs" role="tablist" aria-label="Static dashboard">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            className={clsx('tab', tab === t && 'is-active')}
            onClick={() => go(t)}
            data-bench={`tab-${t}`}
          >
            {t[0]!.toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>
      {tab === 'overview' && (
        <div className="grid12">
          {[KpiVolume, KpiSuccess, KpiFailed].map((C, i) => (
            <section key={i} className="card" style={{ gridColumn: 'span 4' }}>
              <div className="card__body">
                <C data={data} variant="regular" />
              </div>
            </section>
          ))}
          <section className="card" style={{ gridColumn: 'span 6' }}>
            <h3 className="card__title static__title">Volume by hour</h3>
            <div className="card__body">
              <VolumeTrend data={data} variant="regular" />
            </div>
          </section>
          <section className="card" style={{ gridColumn: 'span 6' }}>
            <h3 className="card__title static__title">Failure rate</h3>
            <div className="card__body">
              <FailureRate data={data} variant="regular" />
            </div>
          </section>
        </div>
      )}
      {tab === 'transactions' && (
        <section className="card">
          <div className="toolbar">
            <label className="select">
              Status{' '}
              <select
                value={status}
                onChange={(e: ChangeEvent<HTMLSelectElement>) =>
                  setStatus(e.target.value as 'all' | 'failed')
                }
                data-bench="status"
              >
                <option value="all">All</option>
                <option value="failed">Failed</option>
              </select>
            </label>
            <span className="muted">
              {num(status === 'failed' ? failed.length : data.rows.length)} rows · showing 40
            </span>
          </div>
          <table className="table table--dense">
            <thead>
              <tr>
                <th>ID</th>
                <th>Bank</th>
                <th>Method</th>
                <th>Status</th>
                <th>Error</th>
              </tr>
            </thead>
            <tbody>
              {(status === 'failed' ? failed : data.rows)
                .slice(-40)
                .reverse()
                .map((t) => (
                  <tr key={t.id}>
                    <td className="mono">{t.id}</td>
                    <td>{bankLabel(t.bank)}</td>
                    <td>{methodLabel(t.method)}</td>
                    <td>{t.status}</td>
                    <td>{errorLabel(t.errorCode)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </section>
      )}
      {tab === 'analytics' && (
        <section className="card">
          <div className="toolbar">
            <label className="select">
              Group failures by{' '}
              <select
                value={g1}
                onChange={(e: ChangeEvent<HTMLSelectElement>) => setG1(e.target.value)}
                data-bench="group1"
              >
                {Object.keys(DIM_LABEL).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
            <label className="select">
              then by{' '}
              <select
                value={g2}
                onChange={(e: ChangeEvent<HTMLSelectElement>) => setG2(e.target.value)}
                data-bench="group2"
              >
                <option value="none">none</option>
                {Object.keys(DIM_LABEL).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <table className="table table--dense">
            <thead>
              <tr>
                <th>Segment</th>
                <th className="num">Failed</th>
                <th className="num">Payments</th>
                <th className="num">Rate</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g.label}>
                  <td>{g.label}</td>
                  <td className="num mono">{g.f}</td>
                  <td className="num mono">{g.n}</td>
                  <td className="num mono">{pct(g.n ? g.f / g.n : 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="hint">
            A typical dashboard: you pick dimensions and compare numbers yourself; there is no
            baseline or significance test.
          </p>
        </section>
      )}
      {tab === 'incidents' && (
        <section className="card static__form">
          <h3 className="card__title static__title">Create incident</h3>
          <label className="select">
            Bank
            <select
              value={form.bank}
              onChange={(e: ChangeEvent<HTMLSelectElement>) =>
                setForm({ ...form, bank: e.target.value })
              }
              data-bench="inc-bank"
            >
              <option value="">Choose…</option>
              {ALL_BANKS.map((b) => (
                <option key={b} value={b}>
                  {bankLabel(b)}
                </option>
              ))}
            </select>
          </label>
          <label className="select">
            Method
            <select
              value={form.method}
              onChange={(e: ChangeEvent<HTMLSelectElement>) =>
                setForm({ ...form, method: e.target.value })
              }
              data-bench="inc-method"
            >
              <option value="">Choose…</option>
              {METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          <label className="select">
            Error
            <select
              value={form.error}
              onChange={(e: ChangeEvent<HTMLSelectElement>) =>
                setForm({ ...form, error: e.target.value })
              }
              data-bench="inc-error"
            >
              <option value="">Any</option>
              {Object.keys(ERROR_CODES).map((c) => (
                <option key={c} value={c}>
                  {errorLabel(c)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn btn--primary"
            onClick={create}
            disabled={!form.bank || !form.method}
            data-bench="inc-create"
          >
            Create incident
          </button>
        </section>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------------------------

function useInstrumentation(arena: HTMLElement | null) {
  useEffect(() => {
    if (!arena) return;
    const onClick = (e: Event) => {
      const t = e.target as HTMLElement;
      if (t.closest('button, a, [role="tab"], input[type="checkbox"]')) bump('actions');
    };
    const onChange = (e: Event) => {
      if ((e.target as HTMLElement).tagName === 'SELECT') bump('actions');
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter') bump('actions');
      else if (e.key.length === 1) bump('keystrokes');
    };
    arena.addEventListener('click', onClick, true);
    arena.addEventListener('change', onChange, true);
    arena.addEventListener('keydown', onKey, true);
    // Morph-mode navigations: every layout or step change.
    let last = `${store.get().spec.id}|${store.get().activeStep}`;
    let lastIncidents = store.get().incidents.length;
    const unsub = store.subscribe(() => {
      const s = store.get();
      const key = `${s.spec.id}|${s.activeStep}`;
      if (key !== last && bench.get().active?.mode === 'morph') bump('navigations');
      last = key;
      if (s.incidents.length > lastIncidents && bench.get().active)
        finish(isCorrect(s.incidents[0]!));
      lastIncidents = s.incidents.length;
    });
    return () => {
      arena.removeEventListener('click', onClick, true);
      arena.removeEventListener('change', onChange, true);
      arena.removeEventListener('keydown', onKey, true);
      unsub();
    };
  }, [arena]);
}

function median(xs: number[]) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
}

function Results() {
  const runs = useBench((s) => s.runs);
  const ok = runs.filter((r) => r.correct);
  const by = (m: Mode, k: keyof Pick<Run, 'actions' | 'navigations' | 'keystrokes' | 'ms'>) =>
    median(ok.filter((r) => r.mode === m).map((r) => r[k]));
  const has = (m: Mode) => ok.some((r) => r.mode === m);
  const rows: Array<
    [
      string,
      keyof Pick<Run, 'actions' | 'navigations' | 'keystrokes' | 'ms'>,
      (v: number) => string,
    ]
  > = [
    ['Actions (clicks, selects, submits)', 'actions', (v) => String(v)],
    ['Navigations (tabs, morphs, steps)', 'navigations', (v) => String(v)],
    ['Keystrokes', 'keystrokes', (v) => String(v)],
    ['Time to complete', 'ms', (v) => `${(v / 1000).toFixed(1)} s`],
  ];
  return (
    <section className="card bench-results" aria-labelledby="res-h">
      <h2 id="res-h" className="card__title static__title">
        Results <span className="muted">(median of correct runs this session)</span>
      </h2>
      {!has('static') || !has('morph') ? (
        <p className="muted">
          Run both modes (robot or by hand) to see the comparison. Each number is counted by
          listeners on the arena — not estimated.
        </p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Metric</th>
              <th className="num">Static dashboard</th>
              <th className="num">MorphOps</th>
              <th className="num">Change</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, k, f]) => {
              const a = by('static', k);
              const b = by('morph', k);
              return (
                <tr key={k}>
                  <td>{label}</td>
                  <td className="num mono">{f(a)}</td>
                  <td className="num mono">{f(b)}</td>
                  <td
                    className={clsx(
                      'num mono',
                      b < a ? 'tone-text-ok' : b > a ? 'tone-text-bad' : '',
                    )}
                  >
                    {a ? `${b <= a ? '−' : '+'}${Math.abs(Math.round(((b - a) / a) * 100))}%` : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {runs.length > 0 && (
        <>
          <h3 className="subhead">All runs</h3>
          <table className="table table--dense">
            <thead>
              <tr>
                <th>#</th>
                <th>Mode</th>
                <th>By</th>
                <th className="num">Actions</th>
                <th className="num">Navs</th>
                <th className="num">Keys</th>
                <th className="num">Time</th>
                <th>Correct?</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.id}>
                  <td className="mono">{r.id}</td>
                  <td>{r.mode === 'static' ? 'Static' : 'MorphOps'}</td>
                  <td>{r.by}</td>
                  <td className="num mono">{r.actions}</td>
                  <td className="num mono">{r.navigations}</td>
                  <td className="num mono">{r.keystrokes}</td>
                  <td className="num mono">{(r.ms / 1000).toFixed(1)} s</td>
                  <td>
                    {r.correct ? (
                      <span className="tag tag--ok">yes</span>
                    ) : (
                      <span className="tag tag--bad">no</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="hint">
            Robot runs use a fixed pace of one action per {PACE} ms, so their times mostly reflect
            action count. Time your own runs for a human measure.
          </p>
        </>
      )}
    </section>
  );
}

export function Benchmark() {
  const arenaMode = useBench((s) => s.arena);
  const active = useBench((s) => s.active);
  const counts = useBench((s) => s.counts);
  const [arena, setArena] = useState<HTMLElement | null>(null);
  const ref = useRef<HTMLDivElement | null>(null);
  const data = useData();
  const ds = useApp((s) => s.ds);
  const version = useApp((s) => s.dataVersion);
  const simNow = useApp((s) => s.simNow);
  useInstrumentation(arena);
  useEffect(() => {
    document.title = 'Benchmark · MorphOps';
    initData();
    const day = store.get().ds?.dayStart;
    if (day) setSim({ jumpTo: day + BENCH_MINUTE * MINUTE, paused: true });
    setArena(ref.current);
    return () => {
      robotToken += 1;
      bench.set({ active: null, arena: null });
      setSim({ paused: false });
    };
  }, []);
  // Computed from the same data the runs use (clock frozen at 15:10).
  const rc = useMemo(
    () => (ds && simNow >= ds.dayStart + BENCH_MINUTE * MINUTE ? rootCause(ds, {}, simNow) : null),
    [ds, version, simNow],
  );
  const expected = rc?.top ? `${rc.top.label}` : 'computing…';
  return (
    <div className="bench">
      <header className="landing__nav">
        <a
          className="brand"
          href="/"
          onClick={(e: { preventDefault(): void }) => (e.preventDefault(), navigate('/'))}
        >
          <span className="brand__mark" aria-hidden="true" />
          <span className="brand__name">MorphOps</span>
        </a>
        <nav aria-label="Main">
          <a
            href="/console"
            onClick={(e: { preventDefault(): void }) => (e.preventDefault(), navigate('/console'))}
          >
            Console
          </a>
        </nav>
      </header>
      <section className="bench__intro">
        <p className="eyebrow mono">Measured live in your browser</p>
        <h1>Same task. Two interfaces.</h1>
        <p className="lede">
          <b>Task:</b> find the root cause of today’s failure spike and record it as an incident.
          The clock is frozen at 15:10 IST so both modes see identical data. The computed answer is{' '}
          <b>{expected}</b>.
        </p>
        <div className="bench__lanes">
          {(['static', 'morph'] as Mode[]).map((m) => (
            <div key={m} className={clsx('lane', arenaMode === m && 'is-active')}>
              <h2>{m === 'static' ? 'Static dashboard' : 'MorphOps'}</h2>
              <p className="muted">
                {m === 'static'
                  ? 'Fixed tabs: Overview · Transactions · Analytics · Incidents.'
                  : 'The adaptive console. Morph from the live banner or with a sentence (⌘K).'}
              </p>
              <p className="hint">Robot path: {SCRIPTS[m].join(' → ')}</p>
              <div className="lane__actions">
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() => void robot(m)}
                  disabled={Boolean(active)}
                >
                  <Icon name="play" size={14} /> Run robot
                </button>
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => start(m, 'you')}
                  disabled={Boolean(active)}
                >
                  Try it yourself
                </button>
              </div>
            </div>
          ))}
        </div>
        {active && (
          <p className="bench__live mono" role="status">
            ● Recording {active.mode === 'static' ? 'static' : 'MorphOps'} run by {active.by} —
            actions {counts.actions} · navigations {counts.navigations} · keystrokes{' '}
            {counts.keystrokes}
            <button
              type="button"
              className="btn btn--sm btn--ghost"
              onClick={() => (robotToken++, finish(false))}
            >
              Stop
            </button>
          </p>
        )}
      </section>
      <Results />
      <div
        className={clsx('arena', !arenaMode && 'is-empty')}
        ref={ref}
        aria-label="Benchmark arena"
      >
        {!arenaMode && <p className="muted">Start a run to load an interface here.</p>}
        {arenaMode === 'static' && data && <StaticDashboard data={data} />}
        {arenaMode === 'morph' && <Console />}
      </div>
    </div>
  );
}
