/**
 * Inspector drawer — the machinery, made visible:
 *  Why this layout? · Layout Spec (developer) · What MorphOps has learned · Morph timeline
 */
import { paymentsDomain } from '../../domains/payments/config.ts';
import { fmtTime } from '../../data/model.ts';
import { clsx, pct, relTime } from '../lib/format.ts';
import {
  forgetLearned,
  learnedItems,
  resetLearning,
  rollback,
  store,
  useApp,
  type AppState,
} from '../state.ts';
import { Icon } from './Icon.tsx';

const title = (id: string) => paymentsDomain.widgets.find((w) => w.id === id)?.title ?? id;
const TABS: Array<{ id: NonNullable<AppState['inspector']>; label: string }> = [
  { id: 'why', label: 'Why this layout?' },
  { id: 'learned', label: 'Learned' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'spec', label: 'Spec JSON' },
];

function Why() {
  const spec = useApp((s) => s.spec);
  const current = useApp((s) => s.current);
  const e = spec.explain;
  const visible = new Set(spec.zones.flatMap((z) => z.components.map((c) => c.widgetId)));
  const maxScore = Math.max(...e.scores.map((s) => s.total), 0.01);
  return (
    <div className="stack">
      <dl className="facts facts--grid">
        <div>
          <dt>Intent</dt>
          <dd>
            <b>{spec.intentLabel}</b>
            {spec.modifiers.map((m) => (
              <span key={m} className="tag tag--accent">
                + {m}
              </span>
            ))}
          </dd>
        </div>
        <div>
          <dt>Confidence</dt>
          <dd className="mono">
            {pct(e.confidence, 0)} · {e.source}
          </dd>
        </div>
        <div>
          <dt>Navigation</dt>
          <dd className="mono">{spec.navigation.mode}</dd>
        </div>
        <div>
          <dt>Density</dt>
          <dd className="mono">{spec.density}</dd>
        </div>
      </dl>
      {e.query && (
        <p className="quote">
          “{e.query}”
          {e.matchedTerms.length > 0 && (
            <span className="muted">
              {' '}
              → terms: <span className="mono">{e.matchedTerms.join(', ')}</span>
            </span>
          )}
        </p>
      )}
      {current.resolution && current.resolution.alternatives.length > 0 && (
        <p className="muted">
          Runner-up intents:{' '}
          {current.resolution.alternatives
            .filter((a) => a.confidence > 0)
            .map(
              (a) =>
                `${paymentsDomain.intents.find((i) => i.id === a.intent)?.label} (${pct(a.confidence, 0)})`,
            )
            .join(', ') || 'none scored'}
        </p>
      )}
      <h4 className="subhead">Entities</h4>
      {spec.filters.length ? (
        <div className="chips">
          {spec.filters.map((f) => (
            <span key={f.type + f.value} className="chip chip--entity">
              <span className="muted">{f.type}</span> {f.label}
            </span>
          ))}
        </div>
      ) : (
        <p className="muted">None — widgets are unfiltered.</p>
      )}
      <h4 className="subhead">Signals used</h4>
      <table className="table table--dense">
        <tbody>
          {e.signals.map((s) => (
            <tr key={s.name}>
              <th scope="row">{s.name}</th>
              <td>{s.value}</td>
              <td className="muted">{s.effect}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h4 className="subhead">Widget scores = relevance × urgency × preference × device fit</h4>
      <div className="table-wrap">
        <table className="table table--dense scores">
          <thead>
            <tr>
              <th scope="col">Widget</th>
              <th scope="col" className="num">
                Rel
              </th>
              <th scope="col" className="num">
                Urg
              </th>
              <th scope="col" className="num">
                Pref
              </th>
              <th scope="col" className="num">
                Dev
              </th>
              <th scope="col">Score</th>
            </tr>
          </thead>
          <tbody>
            {e.scores.map((s) => (
              <tr
                key={s.widgetId}
                className={clsx(!visible.has(s.widgetId) && 'is-dim')}
                title={s.reasons.join(' · ')}
              >
                <td>
                  {title(s.widgetId)}
                  {!visible.has(s.widgetId) && <span className="muted"> · tray</span>}
                </td>
                <td className="num mono">{s.relevance.toFixed(2)}</td>
                <td className={clsx('num mono', s.urgency > 1 && 'tone-text-bad')}>
                  {s.urgency.toFixed(2)}
                </td>
                <td
                  className={clsx(
                    'num mono',
                    s.preference > 1 ? 'tone-text-ok' : s.preference < 1 ? 'tone-text-warn' : '',
                  )}
                >
                  {s.preference.toFixed(2)}
                </td>
                <td className="num mono">{s.deviceFit.toFixed(2)}</td>
                <td>
                  <span className="scorebar">
                    <span style={{ width: `${(s.total / maxScore) * 100}%` }} />
                  </span>
                  <span className="mono">{s.total.toFixed(2)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Learned() {
  useApp((s) => s.prefs);
  const items = learnedItems();
  return (
    <div className="stack">
      <p className="muted">
        Everything below changes future scoring. It is stored only in this browser.
      </p>
      {items.length === 0 ? (
        <div className="empty-zone">
          <p>Nothing learned yet.</p>
          <p className="muted">
            Pin, hide, promote, drag panels, rate a layout 👍/👎, or pick a clarification chip.
          </p>
        </div>
      ) : (
        <ul className="learned">
          {items.map((it) => (
            <li key={it.key} className={`learned__item kind-${it.kind}`}>
              <span>{it.text}</span>
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                onClick={() => forgetLearned(it.key)}
                aria-label={`Forget: ${it.text}`}
              >
                Forget
              </button>
            </li>
          ))}
        </ul>
      )}
      {items.length > 0 && (
        <button type="button" className="btn btn--danger btn--sm" onClick={resetLearning}>
          Reset all learning
        </button>
      )}
    </div>
  );
}

const TRIGGER: Record<string, string> = {
  start: 'start',
  command: 'command',
  clarification: 'clarified',
  suggestion: 'behaviour',
  incident: 'live incident',
  auto: 'auto-morph',
  feedback: 'feedback',
  device: 'device',
  accessibility: 'accessibility',
  rollback: 'rollback',
  demo: 'demo',
  nav: 'navigation',
};

function Timeline() {
  const timeline = useApp((s) => s.timeline);
  const specId = useApp((s) => s.spec.id);
  if (!timeline.length)
    return (
      <p className="muted">No morphs yet. Try ⌘K → “investigate today’s failed transactions”.</p>
    );
  return (
    <ol className="timeline">
      {timeline.map((t) => (
        <li key={t.n} className={clsx('timeline__item', t.spec.id === specId && 'is-current')}>
          <div className="timeline__meta">
            <span className="mono">#{t.n}</span>
            <span className="tag">{TRIGGER[t.trigger]}</span>
            <span className="mono muted">
              {fmtTime(t.simAt)} sim · {relTime(Date.now() - t.at)}
            </span>
          </div>
          <p>
            <b>{t.label}</b>
            {t.label !== t.spec.title && <span className="muted"> → {t.spec.title}</span>}
          </p>
          {t.query && <p className="muted quote">“{t.query}”</p>}
          <p className="muted mono">
            {t.spec.navigation.mode} · {t.spec.zones.reduce((n, z) => n + z.components.length, 0)}{' '}
            panels · from {t.from}
          </p>
          {t.spec.id !== specId && (
            <button type="button" className="btn btn--sm" onClick={() => rollback(t.n)}>
              <Icon name="history" size={14} /> Restore this layout
            </button>
          )}
        </li>
      ))}
    </ol>
  );
}

function SpecJson() {
  const spec = useApp((s) => s.spec);
  const json = JSON.stringify(
    spec,
    (k, v) => (k === 'scores' ? `[${(v as unknown[]).length} score breakdowns — see “Why”]` : v),
    2,
  );
  return (
    <div className="stack">
      <p className="muted">
        The renderer is driven only by this object. It is validated with Zod (
        <span className="mono">LayoutSpecSchema</span>) before it reaches React.
      </p>
      <button
        type="button"
        className="btn btn--sm btn--ghost"
        onClick={() => void navigator.clipboard?.writeText(JSON.stringify(spec, null, 2))}
      >
        Copy full spec
      </button>
      <pre className="code" tabIndex={0}>
        {json}
      </pre>
    </div>
  );
}

export function Inspector() {
  const tab = useApp((s) => s.inspector);
  if (!tab) return null;
  return (
    <aside className="inspector" aria-label="Inspector">
      <header className="inspector__head">
        <div className="tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={clsx('tab', tab === t.id && 'is-active')}
              onClick={() => store.set({ inspector: t.id })}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="iconbtn"
          aria-label="Close inspector"
          onClick={() => store.set({ inspector: null })}
        >
          <Icon name="close" />
        </button>
      </header>
      <div className="inspector__body" role="tabpanel">
        {tab === 'why' && <Why />}
        {tab === 'learned' && <Learned />}
        {tab === 'timeline' && <Timeline />}
        {tab === 'spec' && <SpecJson />}
      </div>
    </aside>
  );
}
