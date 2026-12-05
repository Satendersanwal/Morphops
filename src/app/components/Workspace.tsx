/**
 * The Renderer: draws a LayoutSpec. It contains no layout decisions of its own — navigation
 * mode, zones, order, variant and span all come from the spec.
 */
import { Component, useLayoutEffect, useRef, useState } from 'react';
import type { DragEvent, ErrorInfo, PointerEvent, ReactNode } from 'react';
import type { LayoutSpec, SpecComponent, ZoneSpec } from '../../morph-engine/index.ts';
import { paymentsDomain } from '../../domains/payments/config.ts';
import { play } from '../lib/flip.ts';
import type { DataCtx } from '../lib/derive.ts';
import { clsx } from '../lib/format.ts';
import { WIDGETS } from '../widgets/registry.tsx';
import { feedback, morph, recordInteraction, setStep, useApp } from '../state.ts';
import { Icon } from './Icon.tsx';

const meta = (id: string) => paymentsDomain.widgets.find((w) => w.id === id)!;

class WidgetBoundary extends Component<
  { children?: ReactNode; title: string },
  { error: string | null }
> {
  constructor(props: { children?: ReactNode; title: string }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e.message : 'Unknown error' };
  }
  componentDidCatch(_e: unknown, _info: ErrorInfo) {
    /* shown inline; the rest of the workspace keeps working */
  }
  render() {
    if (this.state.error)
      return (
        <div className="error-state" role="alert">
          <b>{this.props.title} couldn’t render.</b>
          <span className="muted">{this.state.error}</span>
          <button
            type="button"
            className="btn btn--sm"
            onClick={() => this.setState({ error: null })}
          >
            Try again
          </button>
        </div>
      );
    return this.props.children;
  }
}

let dragging: { id: string; zone: string } | null = null;

function WidgetCard({
  c,
  zone,
  data,
  spec,
}: {
  c: SpecComponent;
  zone: ZoneSpec;
  data: DataCtx;
  spec: LayoutSpec;
}) {
  const m = meta(c.widgetId);
  const Body = WIDGETS[c.widgetId];
  const [over, setOver] = useState(false);
  const intent = spec.intent;
  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest('.card__actions, .card__grip')) return;
    recordInteraction(c.widgetId);
  };
  const onDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setOver(false);
    if (!dragging || dragging.zone !== zone.id || dragging.id === c.widgetId) return;
    const ids = zone.components.map((x) => x.widgetId).filter((x) => x !== dragging!.id);
    ids.splice(ids.indexOf(c.widgetId), 0, dragging.id);
    const scores = Object.fromEntries(spec.explain.scores.map((s) => [s.widgetId, s.total]));
    feedback(
      { type: 'reorder', intent, order: ids, scores },
      { toast: `Learned your order for ${zone.label}.` },
    );
    dragging = null;
  };
  return (
    <section
      className={clsx('card', `v-${c.variant}`, c.pinned && 'is-pinned', over && 'is-drop')}
      style={{ gridColumn: `span ${c.span}` }}
      data-morph-id={c.widgetId}
      data-variant={c.variant}
      aria-labelledby={`w-${c.widgetId}`}
      onPointerDown={onPointerDown}
      onDragOver={(e: DragEvent<HTMLElement>) => {
        if (dragging && dragging.zone === zone.id) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
    >
      <header className="card__head">
        <span
          className="card__grip"
          draggable
          title="Drag to reorder (MorphOps learns your order)"
          onDragStart={(e: DragEvent<HTMLElement>) => {
            dragging = { id: c.widgetId, zone: zone.id };
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', c.widgetId);
          }}
          aria-hidden="true"
        >
          <Icon name="grip" size={14} />
        </span>
        <h3 className="card__title" id={`w-${c.widgetId}`} title={m.description}>
          {m.title}
        </h3>
        {c.pinned && <span className="tag tag--accent">pinned</span>}
        <div className="card__actions" role="group" aria-label={`${m.title} layout feedback`}>
          <button
            type="button"
            className="iconbtn"
            title="Promote (learned)"
            aria-label={`Promote ${m.title}`}
            onClick={() =>
              feedback(
                { type: 'promote', intent, widgetId: c.widgetId },
                { toast: `Promoted “${m.title}”.` },
              )
            }
          >
            <Icon name="up" size={15} />
          </button>
          <button
            type="button"
            className="iconbtn"
            title="Demote (learned)"
            aria-label={`Demote ${m.title}`}
            onClick={() =>
              feedback(
                { type: 'demote', intent, widgetId: c.widgetId },
                { toast: `Demoted “${m.title}”.` },
              )
            }
          >
            <Icon name="down" size={15} />
          </button>
          <button
            type="button"
            className={clsx('iconbtn', c.pinned && 'is-on')}
            title={c.pinned ? 'Unpin' : 'Pin to this task'}
            aria-pressed={c.pinned}
            aria-label={`${c.pinned ? 'Unpin' : 'Pin'} ${m.title}`}
            onClick={() =>
              feedback(
                { type: c.pinned ? 'unpin' : 'pin', intent, widgetId: c.widgetId },
                {
                  toast: c.pinned
                    ? `Unpinned “${m.title}”.`
                    : `Pinned “${m.title}” to ${spec.intentLabel}.`,
                },
              )
            }
          >
            <Icon name="pin" size={15} />
          </button>
          <button
            type="button"
            className="iconbtn"
            title="Hide for this task"
            aria-label={`Hide ${m.title}`}
            onClick={() =>
              feedback(
                { type: 'hide', intent, widgetId: c.widgetId },
                { toast: `Moved “${m.title}” to the tray for ${spec.intentLabel}.` },
              )
            }
          >
            <Icon name="eyeOff" size={15} />
          </button>
        </div>
      </header>
      <div className="card__body">
        <WidgetBoundary title={m.title}>
          {Body ? (
            <Body variant={c.variant} data={data} />
          ) : (
            <p className="empty">Unknown widget.</p>
          )}
        </WidgetBoundary>
      </div>
    </section>
  );
}

function ZoneGrid({ zone, data, spec }: { zone: ZoneSpec; data: DataCtx; spec: LayoutSpec }) {
  if (!zone.components.length)
    return (
      <div className="empty-zone">
        <p>Every panel for this step is hidden.</p>
        <p className="muted">Open the tray below or reset learning in the inspector.</p>
      </div>
    );
  return (
    <div className="grid12">
      {zone.components.map((c) => (
        <WidgetCard key={c.widgetId} c={c} zone={zone} data={data} spec={spec} />
      ))}
    </div>
  );
}

function Tray({ spec }: { spec: LayoutSpec }) {
  const [open, setOpen] = useState(false);
  if (!spec.tray.length) return null;
  return (
    <section className="tray" data-morph-tray aria-label="More panels">
      <button
        type="button"
        className="tray__toggle"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon name="tray" size={16} /> More panels <span className="tag">{spec.tray.length}</span>
        <span className="muted tray__hint">ranked lower for this task — nothing is deleted</span>
      </button>
      {open && (
        <ul className="tray__list">
          {spec.tray.map((t) => (
            <li key={t.widgetId}>
              <button
                type="button"
                className={clsx('chip', t.hidden && 'is-hidden')}
                title={
                  t.hidden ? 'Hidden by you — click to bring it back' : 'Pin into this workspace'
                }
                onClick={() =>
                  feedback(
                    {
                      type: t.hidden ? 'unhide' : 'pin',
                      intent: spec.intent,
                      widgetId: t.widgetId,
                    },
                    { toast: `${t.hidden ? 'Restored' : 'Pinned'} “${meta(t.widgetId).title}”.` },
                  )
                }
              >
                {t.hidden && <Icon name="eyeOff" size={13} />} {meta(t.widgetId).title}{' '}
                <span className="mono muted">{t.score.toFixed(2)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const TASKS = paymentsDomain.intents.filter((i) => i.kind === 'task');

function SideNav({ spec }: { spec: LayoutSpec }) {
  return (
    <nav className="sidenav" aria-label="Workspace">
      <p className="sidenav__label">Sections</p>
      <ul>
        {spec.navigation.items.map((it) => (
          <li key={it.id}>
            <a href={`#zone-${it.id}`} className="sidenav__link">
              {it.label} <span className="mono muted">{it.count}</span>
            </a>
          </li>
        ))}
      </ul>
      <p className="sidenav__label">Jump to a task</p>
      <ul>
        {TASKS.filter((t) => t.id !== spec.intent).map((t) => (
          <li key={t.id}>
            <button
              type="button"
              className="sidenav__link"
              onClick={() => morph({ intent: t.id, entities: [], trigger: 'nav', label: t.label })}
            >
              {t.label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Stepper({ spec, active }: { spec: LayoutSpec; active: number }) {
  return (
    <ol className="stepper" aria-label="Workflow">
      {spec.navigation.items.map((it, i) => (
        <li
          key={it.id}
          className={clsx('stepper__step', i === active && 'is-active', i < active && 'is-done')}
        >
          <button
            type="button"
            onClick={() => setStep(i)}
            aria-current={i === active ? 'step' : undefined}
          >
            <span className="stepper__n mono">
              {i < active ? <Icon name="check" size={13} /> : i + 1}
            </span>
            <span className="stepper__label">{it.label}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

export function Workspace({ data }: { data: DataCtx }) {
  const spec = useApp((s) => s.spec);
  const active = useApp((s) => s.activeStep);
  const reduced = useApp((s) => s.media.reducedMotion);
  const lastIntent = useRef(spec.intent);
  useLayoutEffect(() => {
    const changedTask = lastIntent.current !== spec.intent;
    lastIntent.current = spec.intent;
    play({ reducedMotion: reduced || spec.accessibility.reducedMotion, scrollTop: changedTask });
  }, [spec.id, active]);

  const mode = spec.navigation.mode;
  const zones = spec.zones;

  if (mode === 'stepper') {
    const z = zones[Math.min(active, zones.length - 1)]!;
    return (
      <div className="ws ws--stepper">
        <Stepper spec={spec} active={active} />
        <section className="zone" aria-labelledby="zone-title">
          <header className="zone__head">
            <p className="zone__eyebrow mono">
              Step {active + 1} of {zones.length}
            </p>
            <h2 id="zone-title">{z.label}</h2>
            {z.description && <p className="muted">{z.description}</p>}
          </header>
          <ZoneGrid zone={z} data={data} spec={spec} />
        </section>
        <div className="stepper-nav">
          <button
            type="button"
            className="btn"
            onClick={() => setStep(active - 1)}
            disabled={active === 0}
          >
            <Icon name="arrowLeft" size={16} /> Previous <kbd>[</kbd>
          </button>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => setStep(active + 1)}
            disabled={active >= zones.length - 1}
          >
            Next: {zones[active + 1]?.label ?? 'done'} <kbd>]</kbd>{' '}
            <Icon name="arrowRight" size={16} />
          </button>
        </div>
        <Tray spec={spec} />
      </div>
    );
  }

  if (mode === 'queue') {
    const main = zones.filter((z) => z.id !== 'queue');
    const side = zones.filter((z) => z.id === 'queue');
    return (
      <div className="ws ws--queue">
        <div className="queue-main">
          {main.map((z) => (
            <section key={z.id} className="zone" aria-label={z.label}>
              <ZoneGrid zone={z} data={data} spec={spec} />
            </section>
          ))}
        </div>
        <aside className="queue-side" aria-label="Queue">
          {side.map((z) => (
            <ZoneGrid key={z.id} zone={z} data={data} spec={spec} />
          ))}
        </aside>
        <Tray spec={spec} />
      </div>
    );
  }

  if (mode === 'split') {
    const [first, ...rest] = zones;
    return (
      <div className="ws ws--split">
        {first && (
          <section className="zone" aria-labelledby={`zone-${first.id}`}>
            <h2 className="zone__title" id={`zone-${first.id}`}>
              {first.label}
            </h2>
            <ZoneGrid zone={first} data={data} spec={spec} />
          </section>
        )}
        <div className="split">
          {rest.map((z) => (
            <section key={z.id} className="zone split__pane" aria-labelledby={`zone-${z.id}`}>
              <h2 className="zone__title" id={`zone-${z.id}`}>
                {z.label}
              </h2>
              <ZoneGrid zone={z} data={data} spec={spec} />
            </section>
          ))}
        </div>
        <Tray spec={spec} />
      </div>
    );
  }

  if (mode === 'single-column') {
    return (
      <div className="ws ws--single">
        {zones.map((z) => (
          <section
            key={z.id}
            className="zone"
            id={`zone-${z.id}`}
            aria-labelledby={`zone-t-${z.id}`}
          >
            <h2 className="zone__title" id={`zone-t-${z.id}`}>
              {z.label}
            </h2>
            <ZoneGrid zone={z} data={data} spec={spec} />
          </section>
        ))}
        <Tray spec={spec} />
      </div>
    );
  }

  // sidebar (dense overview)
  return (
    <div className="ws ws--sidebar">
      <SideNav spec={spec} />
      <div className="ws__main">
        {zones.map((z) => (
          <section
            key={z.id}
            className="zone"
            id={`zone-${z.id}`}
            aria-labelledby={`zone-t-${z.id}`}
          >
            <h2 className="zone__title" id={`zone-t-${z.id}`}>
              {z.label}
            </h2>
            <ZoneGrid zone={z} data={data} spec={spec} />
          </section>
        ))}
        <Tray spec={spec} />
      </div>
    </div>
  );
}
