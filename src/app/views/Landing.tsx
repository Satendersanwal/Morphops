/** Landing page with a live mini-morph running the same engine on a different domain. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { createMorphEngine, defaultSignals, type LayoutSpec } from '../../morph-engine/index.ts';
import { supportDomain } from '../../domains/support-desk/config.ts';
import { Icon, type IconName } from '../components/Icon.tsx';
import { capture, play } from '../lib/flip.ts';
import { clsx, pct } from '../lib/format.ts';
import { navigate } from '../lib/router.ts';
import { startDemo } from '../demo/script.ts';

const support = createMorphEngine(supportDomain);
const clock = () => ({ now: Date.now(), tzOffsetMin: 330 });
const PRESETS = [
  'Which tickets are about to breach SLA?',
  'Why are customers unhappy this week?',
  'Back to the team overview',
];

function MiniMorph() {
  const [text, setText] = useState('');
  const [state, setState] = useState(() => ({
    spec: support.compose({ intent: 'home', signals: defaultSignals() }),
    confidence: 1,
    step: 0,
  }));
  const reduced =
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  useLayoutEffect(() => play({ reducedMotion: reduced }), [state.spec.id, state.step]);

  const run = (q: string) => {
    const r = support.resolve(q, { clock: clock(), currentIntent: state.spec.intent });
    const intent = r.needsClarification ? state.spec.intent : r.intent;
    capture();
    setState({
      spec: support.compose({ intent, signals: defaultSignals(), resolution: r }),
      confidence: r.confidence,
      step: 0,
    });
    setText(q);
  };
  const preview = useMemo(
    () => (text.trim().length > 2 ? support.resolve(text, { clock: clock() }) : null),
    [text],
  );

  // Autoplay: until the visitor touches it, the mini-console types a goal and morphs on its
  // own every few seconds (skipped for prefers-reduced-motion).
  const [touched, setTouched] = useState(false);
  const runRef = useRef(run);
  runRef.current = run;
  useEffect(() => {
    if (touched || reduced) return;
    let i = 0;
    let cancelled = false;
    const timers: number[] = [];
    const cycle = () => {
      if (cancelled) return;
      const goal = PRESETS[i % PRESETS.length]!;
      i += 1;
      for (let c = 1; c <= goal.length; c++)
        timers.push(window.setTimeout(() => !cancelled && setText(goal.slice(0, c)), c * 32));
      timers.push(
        window.setTimeout(() => !cancelled && runRef.current(goal), goal.length * 32 + 450),
      );
      timers.push(window.setTimeout(cycle, goal.length * 32 + 3600));
    };
    timers.push(window.setTimeout(cycle, 1200));
    return () => {
      cancelled = true;
      timers.forEach((t) => clearTimeout(t));
    };
  }, [touched, reduced]);
  const spec: LayoutSpec = state.spec;
  const zones = spec.zones;
  const activeZone = spec.navigation.mode === 'stepper' ? spec.zones[state.step]?.id : null;

  return (
    <div className="mini" onPointerDown={() => setTouched(true)} onFocus={() => setTouched(true)}>
      <form
        className="mini__form"
        onSubmit={(e: FormEvent<HTMLFormElement>) => {
          e.preventDefault();
          run(text);
        }}
      >
        <Icon name="sparkle" size={16} />
        <input
          value={text}
          onChange={(e: ChangeEvent<HTMLInputElement>) => setText(e.target.value)}
          placeholder="Type a goal for a support desk…"
          aria-label="Try the morph engine"
        />
        <button type="submit" className="btn btn--sm btn--primary">
          Morph
        </button>
      </form>
      <div className="chips">
        {PRESETS.map((p) => (
          <button key={p} type="button" className="chip" onClick={() => run(p)}>
            {p}
          </button>
        ))}
      </div>
      <p className="mini__readout mono" aria-live="polite">
        {preview && text !== ''
          ? `${supportDomain.intents.find((i) => i.id === preview.intent)?.label} · ${pct(preview.confidence, 0)}`
          : `${spec.intentLabel} · ${pct(state.confidence, 0)}`}{' '}
        → nav: <b>{spec.navigation.mode}</b> · density: <b>{spec.density}</b>
      </p>
      <div className={clsx('mini__screen', `mini--${spec.navigation.mode}`)}>
        {spec.navigation.mode === 'sidebar' && (
          <div className="mini__side" data-morph-id="mini-side">
            {spec.navigation.items.map((i) => (
              <span key={i.id}>{i.label}</span>
            ))}
          </div>
        )}
        {spec.navigation.mode === 'stepper' && (
          <div className="mini__steps" data-morph-id="mini-steps">
            {spec.navigation.items.map((i, n) => (
              <button
                key={i.id}
                type="button"
                className={clsx(n === state.step && 'is-active')}
                onClick={() => {
                  capture();
                  setState({ ...state, step: n });
                }}
              >
                {n + 1}. {i.label}
              </button>
            ))}
          </div>
        )}
        <div className="mini__grid">
          {zones.flatMap((z) =>
            z.components.map((c) => (
              <div
                key={c.widgetId}
                className={clsx(
                  'mini__tile',
                  `v-${c.variant}`,
                  activeZone && activeZone !== z.id && 'is-dim',
                )}
                data-morph-id={`mini-${c.widgetId}`}
                style={{
                  gridColumn: `span ${spec.navigation.mode === 'single-column' ? 12 : c.span}`,
                }}
              >
                <span className="mini__title">
                  {supportDomain.widgets.find((w) => w.id === c.widgetId)?.title}
                </span>
                <span className="mini__bars" aria-hidden="true">
                  <i style={{ width: `${40 + ((c.rank * 17) % 50)}%` }} />
                  <i style={{ width: `${30 + ((c.rank * 29) % 60)}%` }} />
                  {c.variant === 'expanded' && (
                    <i style={{ width: `${50 + ((c.rank * 11) % 40)}%` }} />
                  )}
                </span>
                <span className="mini__score mono">{c.score.toFixed(2)}</span>
              </div>
            )),
          )}
        </div>
      </div>
      <p className="hint">
        This mini-console is a <b>support desk</b>, not payments — the same engine, a different
        config file.
      </p>
    </div>
  );
}

const CAPS: Array<{ icon: IconName; title: string; text: string }> = [
  {
    icon: 'sparkle',
    title: 'Intent detection',
    text: 'Offline TF-IDF resolver with synonyms, entity extraction (banks, methods, times, ₹ amounts) and clarification when unsure. Behaviour and live signals infer intent too.',
  },
  {
    icon: 'layers',
    title: 'Dynamic UI generation',
    text: 'Intent becomes a Zod-validated Layout Spec — zones, order, variants, navigation mode, density, controls. The renderer only draws the spec.',
  },
  {
    icon: 'scale',
    title: 'Component prioritisation',
    text: 'Score = relevance × urgency × learned preference × device fit, shown per panel. Top panels expand, mid ones compact, the rest fold into a tray.',
  },
  {
    icon: 'steps',
    title: 'Task-specific navigation',
    text: 'Sidebar for overview, a stepper for investigations, a keyboard queue for fraud, split panes for reconciliation, a single column for executives.',
  },
  {
    icon: 'bolt',
    title: 'Real-time transformation',
    text: 'A live stream and p-chart monitor raise urgency; a FLIP animator makes panels travel, resize and re-rank instead of popping.',
  },
  {
    icon: 'brain',
    title: 'Feedback & adaptation',
    text: 'Thumbs, pin, hide, promote and drag-to-reorder update a stored preference model that measurably changes future layouts. Timeline with rollback.',
  },
];

// Facts about this codebase (counted from the source, not marketing numbers).
const STATS: Array<[string, string]> = [
  ['5', 'task workspaces'],
  ['27', 'scored widgets'],
  ['6', 'signal types'],
  ['45', 'unit tests'],
  ['0', 'API keys needed'],
  ['100%', 'synthetic data'],
];

const PIPE = [
  'Signals',
  'Intent resolver',
  'Task plan',
  'Prioritizer',
  'Layout spec (Zod)',
  'Renderer',
  'Feedback',
];

export function Landing() {
  useLayoutEffect(() => {
    document.title = 'MorphOps — interfaces that reorganise around intent';
  }, []);
  const go = (p: string) => (e: { preventDefault(): void }) => {
    e.preventDefault();
    navigate(p);
  };
  return (
    <div className="landing">
      <header className="landing__nav">
        <a className="brand" href="/" onClick={go('/')}>
          <span className="brand__mark" aria-hidden="true" />
          <span className="brand__name">MorphOps</span>
        </a>
        <nav aria-label="Main">
          <a href="/console" onClick={go('/console')}>
            Console
          </a>
          <a href="/benchmark" onClick={go('/benchmark')}>
            Benchmark
          </a>
        </nav>
      </header>
      <main>
        <section className="hero">
          <div className="hero__copy">
            <p className="eyebrow mono">SNH’26 · Web Development · SNH-WD-02 “WebMorph”</p>
            <h1>
              Interfaces that <em>reorganise</em> around what you’re trying to do.
            </h1>
            <p
              className="rotator"
              aria-label="For example: chasing a UPI outage, triaging fraud, reconciling settlements, briefing the CEO, working on a phone"
            >
              <span className="rotator__lead">…like</span>
              <span className="rotator__window" aria-hidden="true">
                <span className="rotator__list">
                  <span>chasing a UPI outage</span>
                  <span>triaging fraud, one case at a time</span>
                  <span>reconciling yesterday’s settlements</span>
                  <span>briefing the CEO in four numbers</span>
                  <span>working one-handed on a phone</span>
                  <span>chasing a UPI outage</span>
                </span>
              </span>
            </p>
            <p className="lede">
              MorphOps is a payments operations console that turns a sentence, a live signal or your
              behaviour into a validated layout spec. Information hierarchy, navigation, density and
              controls all change — not just the breakpoints.
            </p>
            <div className="hero__ctas">
              <a className="btn btn--primary btn--lg" href="/console" onClick={go('/console')}>
                Launch console <Icon name="arrowRight" size={18} />
              </a>
              <button type="button" className="btn btn--lg" onClick={startDemo}>
                <Icon name="play" size={16} /> Play 90-second demo
              </button>
            </div>
            <p className="hint">
              No login. Works offline. All data is synthetic and generated in your browser.
            </p>
          </div>
          <div className="hero__demo" aria-label="Interactive mini-morph">
            <MiniMorph />
          </div>
        </section>

        <section className="stats" aria-label="At a glance">
          {STATS.map(([n, label]) => (
            <div key={label} className="stat">
              <span className="stat__n">{n}</span>
              <span className="stat__label">{label}</span>
            </div>
          ))}
        </section>

        <section className="pipeline" aria-labelledby="pipe-h">
          <h2 id="pipe-h">One engine, any dashboard</h2>
          <ol className="pipeline__list">
            {PIPE.map((p, i) => (
              <li key={p}>
                <span className="mono">{String(i + 1).padStart(2, '0')}</span> {p}
              </li>
            ))}
          </ol>
          <p className="muted">
            The engine is framework-agnostic TypeScript. A domain is a config file: intents, widgets
            with metadata, vocabulary and entity dictionaries. Payments is the showcase; the support
            desk above proves the point.
          </p>
        </section>

        <section className="caps" aria-labelledby="caps-h">
          <h2 id="caps-h">All six WD-02 capabilities, visible</h2>
          <div className="caps__grid">
            {CAPS.map((c) => (
              <article key={c.title} className="cap">
                <Icon name={c.icon} size={22} />
                <h3>{c.title}</h3>
                <p>{c.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="cta-band">
          <h2>Measured, not claimed</h2>
          <p>
            The built-in benchmark runs the same task — find the root cause of today’s failure spike
            and record the incident — in a static dashboard and in MorphOps, counting real clicks,
            navigations and time from instrumented interactions. Run it yourself.
          </p>
          <a className="btn btn--primary" href="/benchmark" onClick={go('/benchmark')}>
            Open the benchmark <Icon name="arrowRight" size={16} />
          </a>
        </section>
      </main>
      <footer className="landing__foot muted">
        <p>
          Synthetic, seeded data only. Built for SNH’26 by an individual participant; AI coding
          assistance was used during development and is disclosed in the README.
        </p>
      </footer>
    </div>
  );
}
