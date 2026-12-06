/** The adaptive console: shell, live monitor, banners, keyboard, and the spec-driven workspace. */
import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { fmtTime } from '../../data/model.ts';
import { paymentsDomain } from '../../domains/payments/config.ts';
import { CommandPalette } from '../components/CommandPalette.tsx';
import { Icon } from '../components/Icon.tsx';
import { Inspector } from '../components/Inspector.tsx';
import { Workspace } from '../components/Workspace.tsx';
import { DemoOverlay } from '../demo/Demo.tsx';
import { useData } from '../lib/derive.ts';
import { clsx, pct } from '../lib/format.ts';
import { navigate } from '../lib/router.ts';
import { decide, moveCursor } from '../widgets/fraud.tsx';
import { fraudQueue, type FraudCase } from '../../data/analytics.ts';
import {
  acceptSuggestion,
  dismissSuggestion,
  initData,
  morph,
  setAutoMorph,
  setSim,
  setStep,
  setTheme,
  store,
  tick,
  useApp,
  voteMorph,
  type DevicePreview,
} from '../state.ts';
import { startDemo } from '../demo/script.ts';

function useConsoleEffects() {
  useEffect(() => {
    const t = setTimeout(initData, 30);
    const iv = setInterval(tick, 1000);
    return () => {
      clearTimeout(t);
      clearInterval(iv);
    };
  }, []);

  // Device + accessibility media signals.
  useEffect(() => {
    const coarse = window.matchMedia('(pointer: coarse)');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const contrast = window.matchMedia('(prefers-contrast: more)');
    let timer = 0;
    const update = (reason: 'device' | 'accessibility' | null) => {
      const before = store.get();
      const cls = (w: number) => (w < 640 ? 'phone' : w < 1024 ? 'tablet' : 'desktop');
      const prevClass = cls(before.viewport.width);
      store.set({
        viewport: { width: window.innerWidth, height: window.innerHeight, coarse: coarse.matches },
        media: { reducedMotion: reduced.matches, highContrast: contrast.matches },
      });
      const changedClass = prevClass !== cls(window.innerWidth) && before.devicePreview === 'auto';
      if (reason === 'accessibility' || changedClass)
        morph({
          trigger: reason ?? 'device',
          keepStep: true,
          label:
            reason === 'accessibility'
              ? 'System accessibility preference changed'
              : `Viewport is now ${cls(window.innerWidth)}`,
        });
    };
    // Initial read: compose for the real device without adding a timeline entry.
    store.set({
      viewport: { width: window.innerWidth, height: window.innerHeight, coarse: coarse.matches },
      media: { reducedMotion: reduced.matches, highContrast: contrast.matches },
    });
    morph({ trigger: 'start', label: 'Console opened', silent: false });
    const onResize = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => update(null), 180);
    };
    const onMedia = () => update('accessibility');
    window.addEventListener('resize', onResize);
    reduced.addEventListener('change', onMedia);
    contrast.addEventListener('change', onMedia);
    return () => {
      window.removeEventListener('resize', onResize);
      reduced.removeEventListener('change', onMedia);
      contrast.removeEventListener('change', onMedia);
    };
  }, []);
}

function useKeyboard(fraudCases: FraudCase[] | null) {
  const cases = useRef(fraudCases);
  cases.current = fraudCases;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = store.get();
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        // Always opens (Esc closes): a second press while typing must never close it.
        if (!s.paletteOpen) store.set({ paletteOpen: true, clarification: null, paletteSeed: '' });
        return;
      }
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (typing || s.paletteOpen || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '/') {
        e.preventDefault();
        store.set({ paletteOpen: true, paletteSeed: '' });
      } else if (e.key === 'Escape') store.set({ inspector: null });
      else if (s.spec.navigation.mode === 'stepper' && (e.key === ']' || e.key === '['))
        setStep(s.activeStep + (e.key === ']' ? 1 : -1));
      else if (s.spec.intent === 'fraud' && cases.current) {
        const k = e.key.toLowerCase();
        if (k === 'a') decide(cases.current, 'approved');
        else if (k === 'r') decide(cases.current, 'rejected');
        else if (k === 'e') decide(cases.current, 'escalated');
        else if (k === 'j') moveCursor(cases.current, 1);
        else if (k === 'k') moveCursor(cases.current, -1);
      } else if (s.spec.intent === 'executive' && e.key.toLowerCase() === 'p') window.print();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

const DEVICES: Array<{
  id: DevicePreview;
  label: string;
  icon: 'monitor' | 'tablet' | 'phone' | 'layers';
}> = [
  { id: 'auto', label: 'Auto (this device)', icon: 'layers' },
  { id: 'desktop', label: 'Desktop', icon: 'monitor' },
  { id: 'tablet', label: 'Tablet', icon: 'tablet' },
  { id: 'phone', label: 'Phone', icon: 'phone' },
];

function SimClock() {
  const now = useApp((s) => s.simNow);
  const sim = useApp((s) => s.sim);
  return (
    <div className="simclock" role="group" aria-label="Simulated clock">
      <span
        className="simclock__time mono"
        title="Simulated IST clock driving the synthetic live stream"
      >
        <span className={clsx('dot', !sim.paused && 'is-live')} /> {fmtTime(now)}{' '}
        <span className="muted hide-sm">IST · sim</span>
      </span>
      <button
        type="button"
        className="iconbtn"
        onClick={() => setSim({ paused: !sim.paused })}
        aria-label={sim.paused ? 'Resume stream' : 'Pause stream'}
      >
        <Icon name={sim.paused ? 'play' : 'pause'} size={15} />
      </button>
      <label className="select select--bare hide-sm">
        <span className="sr-only">Stream speed</span>
        <select
          value={sim.speed}
          onChange={(e: ChangeEvent<HTMLSelectElement>) =>
            setSim({ speed: Number(e.target.value) })
          }
        >
          {[1, 20, 60, 120].map((s) => (
            <option key={s} value={s}>
              {s}×
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

function TopBar() {
  const theme = useApp((s) => s.theme);
  const preview = useApp((s) => s.devicePreview);
  const auto = useApp((s) => s.autoMorph);
  const inspector = useApp((s) => s.inspector);
  return (
    <header className="topbar">
      <a
        className="brand"
        href="/"
        onClick={(e: { preventDefault(): void }) => (e.preventDefault(), navigate('/'))}
        aria-label="MorphOps home"
      >
        <span className="brand__mark" aria-hidden="true" />
        <span className="brand__name">MorphOps</span>
      </a>
      <button
        type="button"
        className="cmd-trigger"
        onClick={() => store.set({ paletteOpen: true, paletteSeed: '', clarification: null })}
        data-bench="cmd"
      >
        <Icon name="sparkle" size={16} />
        <span className="cmd-trigger__text">Tell MorphOps what you’re doing…</span>
        <kbd className="hide-sm">⌘K</kbd>
      </button>
      <SimClock />
      <div className="topbar__tools">
        <label
          className="select hide-sm"
          title="Device signal: preview how the engine morphs for other devices"
        >
          <span className="sr-only">Device preview</span>
          <select
            value={preview}
            onChange={(e: ChangeEvent<HTMLSelectElement>) => {
              store.set({ devicePreview: e.target.value as DevicePreview });
              morph({
                trigger: 'device',
                keepStep: true,
                label: `Device preview: ${e.target.value}`,
              });
            }}
          >
            {DEVICES.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
        <label
          className="switch hide-sm"
          title="Morph automatically when a live incident is detected"
        >
          <input
            type="checkbox"
            checked={auto}
            onChange={(e: ChangeEvent<HTMLInputElement>) => setAutoMorph(e.target.checked)}
          />
          <span>Auto-morph</span>
        </label>
        <button
          type="button"
          className={clsx('iconbtn', inspector && 'is-on')}
          onClick={() => store.set({ inspector: inspector ? null : 'why' })}
          aria-label="Toggle inspector"
          title="Why this layout? · Learned · Timeline · Spec"
        >
          <Icon name="info" />
        </button>
        <button
          type="button"
          className="iconbtn"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
        >
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
        </button>
        <button type="button" className="btn btn--sm btn--primary hide-sm" onClick={startDemo}>
          <Icon name="play" size={14} /> 90-s demo
        </button>
      </div>
    </header>
  );
}

function IncidentBanner() {
  const live = useApp((s) => s.live);
  const intent = useApp((s) => s.current.intent);
  const dismissed = useApp((s) => s.bannerDismissedAt);
  const auto = useApp((s) => s.autoMorph);
  if (
    !live?.breach ||
    intent === 'investigate' ||
    (dismissed !== null && live.since !== null && dismissed >= live.since)
  )
    return null;
  return (
    <div className="banner banner--bad" role="alert">
      <Icon name="alert" />
      <p>
        <b>Live failure spike.</b> Failure rate <span className="mono">{pct(live.rate)}</span> is
        above its computed threshold <span className="mono">{pct(live.threshold)}</span>
        {live.since ? ` since ${fmtTime(live.since)}` : ''}. Reorganise the console for
        investigation?
      </p>
      <div className="banner__actions">
        <button
          type="button"
          className="btn btn--sm btn--danger"
          data-bench="banner-morph"
          onClick={() =>
            morph({
              intent: 'investigate',
              entities: [],
              trigger: 'incident',
              label: 'Incident mode (from live spike)',
            })
          }
        >
          Morph to incident mode
        </button>
        <button
          type="button"
          className="btn btn--sm btn--ghost"
          onClick={() => store.set({ bannerDismissedAt: store.get().simNow })}
        >
          Not now
        </button>
        <label className="switch">
          <input
            type="checkbox"
            checked={auto}
            onChange={(e: ChangeEvent<HTMLInputElement>) => setAutoMorph(e.target.checked)}
          />
          <span>Always auto-morph</span>
        </label>
      </div>
    </div>
  );
}

function SuggestionChip() {
  const sug = useApp((s) => s.suggestion);
  if (!sug) return null;
  const gerund = paymentsDomain.intents.find((i) => i.id === sug.intent)?.gerund ?? sug.intent;
  return (
    <div className="suggestion" role="status">
      <Icon name="sparkle" size={16} />
      <span>
        Looks like you’re <b>{gerund}</b> — morph? <span className="muted">({sug.reason})</span>
      </span>
      <button type="button" className="btn btn--sm btn--primary" onClick={acceptSuggestion}>
        Morph
      </button>
      <button
        type="button"
        className="iconbtn"
        onClick={dismissSuggestion}
        aria-label="Dismiss suggestion"
      >
        <Icon name="close" size={15} />
      </button>
    </div>
  );
}

function WorkspaceHeader() {
  const spec = useApp((s) => s.spec);
  const vote = useApp((s) => s.morphVote[s.spec.id]);
  const h1 = useRef<HTMLHeadingElement | null>(null);
  const lastId = useRef(spec.id);
  useEffect(() => {
    if (
      lastId.current !== spec.id &&
      (document.activeElement === document.body ||
        document.activeElement?.closest('.palette, .banner, .suggestion'))
    ) {
      h1.current?.focus({ preventScroll: true });
    }
    lastId.current = spec.id;
  }, [spec.id]);
  const removeFilter = (type: string, value: string) =>
    morph({
      entities: store.get().current.entities.filter((e) => !(e.type === type && e.value === value)),
      trigger: 'nav',
      label: 'Removed a filter',
      keepStep: true,
    });
  return (
    <div className="ws-head">
      <div className="ws-head__titles">
        <p className="ws-head__eyebrow mono">
          {spec.navigation.mode} · {spec.density} ·{' '}
          {spec.zones.reduce((n, z) => n + z.components.length, 0)} panels
          {spec.explain.source !== 'manual' &&
            ` · ${pct(spec.explain.confidence, 0)} ${spec.explain.source}`}
        </p>
        <h1 ref={h1} tabIndex={-1}>
          {spec.title}
        </h1>
        <div className="ws-head__sub">
          {spec.filters.length ? (
            spec.filters.map((f) => (
              <button
                key={f.type + f.value}
                type="button"
                className="chip chip--entity"
                onClick={() => removeFilter(f.type, f.value)}
                aria-label={`Remove filter ${f.label}`}
              >
                <span className="muted">{f.type}</span> {f.label} <Icon name="close" size={12} />
              </button>
            ))
          ) : (
            <span className="muted">{spec.subtitle}</span>
          )}
          {spec.modifiers.length > 0 && (
            <button
              type="button"
              className="chip chip--accent"
              onClick={() =>
                morph({
                  modifiers: [],
                  trigger: 'accessibility',
                  label: 'Accessibility mode off',
                  keepStep: true,
                })
              }
            >
              <Icon name="a11y" size={13} /> Accessibility mode · turn off
            </button>
          )}
        </div>
      </div>
      <div className="ws-head__actions">
        <span className="muted hide-sm">Was this layout right?</span>
        <button
          type="button"
          className={clsx('iconbtn', vote === 'up' && 'is-on')}
          aria-pressed={vote === 'up'}
          aria-label="Good layout"
          onClick={() => voteMorph(true)}
        >
          <Icon name="thumbUp" />
        </button>
        <button
          type="button"
          className={clsx('iconbtn', vote === 'down' && 'is-on')}
          aria-pressed={vote === 'down'}
          aria-label="Bad layout"
          onClick={() => voteMorph(false)}
        >
          <Icon name="thumbDown" />
        </button>
        <button
          type="button"
          className="btn btn--sm btn--ghost"
          onClick={() => store.set({ inspector: 'why' })}
        >
          <Icon name="info" size={15} /> Why this layout?
        </button>
        <button
          type="button"
          className="btn btn--sm btn--ghost hide-sm"
          onClick={() => store.set({ inspector: 'timeline' })}
        >
          <Icon name="history" size={15} /> Timeline
        </button>
      </div>
    </div>
  );
}

const PILL_VERB: Partial<Record<string, string>> = {
  feedback: 'Re-ranked from your feedback',
  rollback: 'Restored from the timeline',
  device: 'Re-laid out for this device',
  accessibility: 'Accessibility re-layout',
  incident: 'Morphed for the live incident',
  auto: 'Auto-morphed for the live incident',
  suggestion: 'Morphed from your behaviour',
};

/** A brief, decorative confirmation of each morph (screen readers get the aria-live text). */
function MorphPill() {
  const latest = useApp((s) => s.timeline[0]);
  const [shown, setShown] = useState<typeof latest | null>(null);
  useEffect(() => {
    if (!latest || latest.trigger === 'start') return;
    setShown(latest);
    const id = window.setTimeout(() => setShown(null), 2600);
    return () => window.clearTimeout(id);
  }, [latest?.n]);
  if (!shown) return null;
  const panels = shown.spec.zones.reduce((n, z) => n + z.components.length, 0);
  const verb = PILL_VERB[shown.trigger] ?? 'Morphed';
  return (
    <div className="morph-pill" aria-hidden="true" key={shown.n}>
      <span className="morph-pill__glyph" />
      <span>
        {verb}: {shown.from !== shown.spec.title && <span className="muted">{shown.from} → </span>}
        <b>{shown.spec.title}</b>
      </span>
      <span className="mono morph-pill__meta">
        {shown.spec.navigation.mode} · {panels} panels
      </span>
    </div>
  );
}

function Toast() {
  const t = useApp((s) => s.toast);
  return (
    <div className="toast-region" aria-live="polite">
      {t && (
        <div className="toast" key={t.id}>
          {t.text}
        </div>
      )}
    </div>
  );
}

export function Console() {
  useConsoleEffects();
  const data = useData();
  const spec = useApp((s) => s.spec);
  const announcement = useApp((s) => s.announcement);
  const inspector = useApp((s) => s.inspector);
  const fraud =
    data && spec.intent === 'fraud'
      ? data.derive('fraud', () => fraudQueue(data.ds, data.now))
      : null;
  useKeyboard(fraud);
  const a = spec.accessibility;
  useEffect(() => {
    document.title = `${spec.title} · MorphOps`;
  }, [spec.title]);
  return (
    <div
      className={clsx(
        'console',
        `nav-${spec.navigation.mode}`,
        `density-${spec.density}`,
        a.highContrast && 'hc',
        inspector && 'has-inspector',
        spec.navigation.mode === 'single-column' && 'is-linear',
      )}
      style={{ '--font-scale': a.fontScale, '--target': `${a.minTarget}px` }}
      data-device={spec.explain.signals[0]?.value.split(' ')[0]}
    >
      <a className="skip" href="#workspace">
        Skip to workspace
      </a>
      <TopBar />
      <IncidentBanner />
      <div className="console__body">
        <main id="workspace" className="console__main">
          <WorkspaceHeader />
          {data ? (
            <Workspace data={data} />
          ) : (
            <div className="loading" role="status">
              <span className="loading__bar" />
              <p>Generating 30 days of synthetic payments (seeded, ~110k transactions)…</p>
            </div>
          )}
          <footer className="console__foot muted">
            Synthetic data — generated in your browser from a seeded PRNG. No real payments, banks’
            systems or customers are involved.
          </footer>
        </main>
        <Inspector />
      </div>
      <MorphPill />
      <SuggestionChip />
      <button
        type="button"
        className="fab show-sm"
        aria-label="Tell MorphOps what you are doing"
        onClick={() => store.set({ paletteOpen: true, paletteSeed: '' })}
      >
        <Icon name="sparkle" size={22} />
      </button>
      <CommandPalette />
      <DemoOverlay />
      <Toast />
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
    </div>
  );
}
