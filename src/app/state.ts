/**
 * Application state and actions. The Morph Engine is pure; this file is the glue that feeds it
 * live signals, applies the resulting LayoutSpec (with FLIP animation), and records feedback.
 */
import {
  applyFeedback,
  classifyDevice,
  createMorphEngine,
  describeModel,
  emptyModel,
  forget,
  inferFromBehaviour,
  loadModel,
  type BehaviourSuggestion,
  type Entity,
  type FeedbackEvent,
  type IntentResult,
  type InteractionRecord,
  type LayoutSpec,
  type PreferenceModel,
  type Signals,
} from '../morph-engine/index.ts';
import { paymentsDomain } from '../domains/payments/config.ts';
import { buildDataset, extendToday, type Dataset } from '../data/generate.ts';
import { liveStatus, type LiveStatus } from '../data/analytics.ts';
import { DAY, MINUTE, istDayStart } from '../data/model.ts';
import { createStore, useStore } from './lib/store.ts';
import { capture } from './lib/flip.ts';

export const engine = createMorphEngine(paymentsDomain);

export type Trigger =
  | 'start'
  | 'command'
  | 'clarification'
  | 'suggestion'
  | 'incident'
  | 'auto'
  | 'feedback'
  | 'device'
  | 'accessibility'
  | 'rollback'
  | 'demo'
  | 'nav';

export interface TimelineEntry {
  n: number;
  at: number;
  simAt: number;
  trigger: Trigger;
  label: string;
  query?: string;
  from: string;
  spec: LayoutSpec;
  current: Current;
}

export interface Current {
  intent: string;
  modifiers: string[];
  entities: Entity[];
  resolution?: IntentResult;
}

export interface Incident {
  id: string;
  createdAt: number;
  title: string;
  segment: string;
  window: { start: number; end: number };
  failures: number;
  excess: number;
  status: 'open' | 'resolved';
  actions: string[];
  source: 'morph' | 'static' | 'demo';
}

export type DevicePreview = 'auto' | 'phone' | 'tablet' | 'desktop';

export interface Sim {
  /** Real time at which the sim was (re)anchored. */
  anchorReal: number;
  /** Simulated epoch at the anchor. */
  anchorSim: number;
  speed: number;
  paused: boolean;
}

export interface AppState {
  ds: Dataset | null;
  dataVersion: number;
  sim: Sim;
  simNow: number;
  live: LiveStatus | null;
  current: Current;
  spec: LayoutSpec;
  activeStep: number;
  timeline: TimelineEntry[];
  prefs: PreferenceModel;
  interactions: InteractionRecord[];
  suggestion: BehaviourSuggestion | null;
  suggestionSnoozedUntil: number;
  bannerDismissedAt: number | null;
  autoMorph: boolean;
  devicePreview: DevicePreview;
  viewport: { width: number; height: number; coarse: boolean };
  media: { reducedMotion: boolean; highContrast: boolean };
  theme: 'dark' | 'light';
  paletteOpen: boolean;
  paletteSeed: string;
  inspector: null | 'why' | 'spec' | 'learned' | 'timeline';
  clarification: IntentResult | null;
  announcement: string;
  lastMorphAt: number;
  morphVote: Record<string, 'up' | 'down'>;
  // Domain state (all of it changes what the widgets show)
  incidents: Incident[];
  retried: Record<string, 'queued' | 'recovered' | 'failed'>;
  notified: Array<{ bank: string; at: number; segment: string }>;
  fraudDecisions: Record<string, 'approved' | 'rejected' | 'escalated'>;
  fraudCursor: number;
  reconStatus: Record<string, 'resolved' | 'disputed'>;
  toast: { id: number; text: string } | null;
  demoRunning: boolean;
}

const LS = {
  prefs: 'morphops:v1:prefs',
  theme: 'morphops:v1:theme',
  auto: 'morphops:v1:automorph',
};

function readLS(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeLS(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable (private mode) — learning still works for the session */
  }
}

/** Simulated clock starts at 14:06 IST today; the injected incident begins at 14:05. */
export const SIM_START_MIN = 14 * 60 + 6;
export const DEFAULT_SPEED = 20;

function initialSignals(): Signals {
  return {
    device: classifyDevice(1440, 900, false),
    accessibility: { reducedMotion: false, highContrast: false },
    urgency: { level: 0, tags: [], reason: '' },
  };
}

const initialPrefs = typeof window !== 'undefined' ? loadModel(readLS(LS.prefs)) : emptyModel();
const initialSpec = engine.compose({
  intent: 'overview',
  signals: initialSignals(),
  prefs: initialPrefs,
});
const todayStart = istDayStart(Date.now());

export const store = createStore<AppState>({
  ds: null,
  dataVersion: 0,
  sim: {
    anchorReal: Date.now(),
    anchorSim: todayStart + SIM_START_MIN * MINUTE,
    speed: DEFAULT_SPEED,
    paused: false,
  },
  simNow: todayStart + SIM_START_MIN * MINUTE,
  live: null,
  current: { intent: 'overview', modifiers: [], entities: [] },
  spec: initialSpec,
  activeStep: 0,
  timeline: [],
  prefs: initialPrefs,
  interactions: [],
  suggestion: null,
  suggestionSnoozedUntil: 0,
  bannerDismissedAt: null,
  autoMorph: readLS(LS.auto) === '1',
  devicePreview: 'auto',
  viewport: { width: 1440, height: 900, coarse: false },
  media: { reducedMotion: false, highContrast: false },
  theme: (readLS(LS.theme) as 'dark' | 'light' | null) ?? 'dark',
  paletteOpen: false,
  paletteSeed: '',
  inspector: null,
  clarification: null,
  announcement: '',
  lastMorphAt: 0,
  morphVote: {},
  incidents: [],
  retried: {},
  notified: [],
  fraudDecisions: {},
  fraudCursor: 0,
  reconStatus: {},
  toast: null,
  demoRunning: false,
});

export const useApp = <S>(selector: (s: AppState) => S) => useStore(store, selector);

// ---------------------------------------------------------------------------------------------
// Signals
// ---------------------------------------------------------------------------------------------

const PREVIEW_SIZES: Record<Exclude<DevicePreview, 'auto'>, [number, number, boolean]> = {
  phone: [390, 844, true],
  tablet: [820, 1180, true],
  desktop: [1440, 900, false],
};

export function currentSignals(s: AppState = store.get()): Signals {
  const [w, h, coarse] =
    s.devicePreview === 'auto'
      ? [s.viewport.width, s.viewport.height, s.viewport.coarse]
      : PREVIEW_SIZES[s.devicePreview];
  const live = s.live;
  return {
    device: classifyDevice(w, h, coarse),
    accessibility: { ...s.media },
    urgency:
      live && live.breach
        ? {
            level: live.level,
            tags: ['incident', 'failures'],
            reason: `failure rate ${(live.rate * 100).toFixed(1)}% > threshold ${(live.threshold * 100).toFixed(1)}%`,
          }
        : { level: 0, tags: [], reason: '' },
  };
}

// ---------------------------------------------------------------------------------------------
// Morphing
// ---------------------------------------------------------------------------------------------

let timelineSeq = 0;

export function morph(
  next: Partial<Current> & {
    trigger: Trigger;
    label?: string;
    query?: string;
    keepStep?: boolean;
    silent?: boolean;
  },
): LayoutSpec {
  const s = store.get();
  const current: Current = {
    intent: next.intent ?? s.current.intent,
    modifiers: next.modifiers ?? s.current.modifiers,
    entities: next.entities ?? s.current.entities,
    resolution: next.resolution ?? (next.intent ? undefined : s.current.resolution),
  };
  const r = current.resolution;
  const spec = engine.compose({
    intent: current.intent,
    modifiers: current.modifiers,
    entities: current.entities,
    signals: currentSignals(s),
    prefs: s.prefs,
    resolution: r
      ? { confidence: r.confidence, source: r.source, query: r.query, matchedTerms: r.matchedTerms }
      : {
          confidence: 1,
          source: next.trigger === 'incident' || next.trigger === 'auto' ? 'signal' : 'manual',
          query: next.query ?? '',
          matchedTerms: [],
        },
  });
  capture();
  const entry: TimelineEntry = {
    n: ++timelineSeq,
    at: Date.now(),
    simAt: s.simNow,
    trigger: next.trigger,
    label: next.label ?? spec.title,
    query: next.query,
    from: s.spec.title,
    spec,
    current,
  };
  const sameShape = spec.intent === s.spec.intent;
  store.set({
    spec,
    current,
    activeStep: next.keepStep && sameShape ? Math.min(s.activeStep, spec.zones.length - 1) : 0,
    timeline: next.silent ? s.timeline : [entry, ...s.timeline].slice(0, 60),
    announcement: spec.announcement,
    lastMorphAt: Date.now(),
    clarification: null,
    suggestion: null,
  });
  return spec;
}

/** Explicit command from the command bar (or the guided demo). */
export async function runCommand(
  text: string,
  trigger: Trigger = 'command',
): Promise<IntentResult> {
  const s = store.get();
  const clock = { now: s.simNow, tzOffsetMin: 330 };
  // Close the palette straight away; it reopens only if we need to ask a clarifying question.
  store.set({ paletteOpen: false });
  let result = engine.resolve(text, { clock, prefs: s.prefs, currentIntent: s.current.intent });
  const llm = await tryLlm(text, result).catch(() => null);
  if (llm) result = llm;
  if (result.needsClarification) {
    store.set({ clarification: result, paletteOpen: true, paletteSeed: text });
    return result;
  }
  // "turn off accessibility", "normal view", "reset" remove modifiers; otherwise they accumulate.
  const modifierOff =
    /\b(turn off|switch off|disable|exit|stop|remove|without)\b[\w\s]*\b(accessibility|a11y|large|bigger|contrast|vision|accessible)\b/i.test(
      text,
    );
  const resetWords = /\b(reset|normal view|default view|standard view)\b/i.test(text);
  const modifiers =
    modifierOff || (resetWords && !result.modifiers.length)
      ? []
      : [...new Set([...s.current.modifiers, ...result.modifiers])];
  const keepEntities =
    result.intent === s.current.intent &&
    result.entities.length === 0 &&
    result.modifiers.length > 0;
  morph({
    intent: result.intent,
    modifiers,
    entities: keepEntities ? s.current.entities : result.entities,
    resolution: result,
    trigger:
      (result.modifiers.length || modifierOff) && result.intent === s.current.intent
        ? 'accessibility'
        : trigger,
    query: text,
  });
  store.set({ paletteOpen: false });
  return result;
}

/** User picked one of the clarification chips → morph and learn the phrase. */
export function chooseClarification(intent: string) {
  const s = store.get();
  const c = s.clarification;
  if (!c) return;
  const tokens = engine.tokens(c.query);
  setPrefs(
    applyFeedback(s.prefs, { type: 'correction', tokens, toIntent: intent, fromIntent: c.intent }),
  );
  morph({
    intent,
    entities: c.entities,
    resolution: { ...c, intent, needsClarification: false, source: 'manual' },
    trigger: 'clarification',
    query: c.query,
  });
  store.set({ paletteOpen: false });
}

export function rollback(n: number) {
  const entry = store.get().timeline.find((t) => t.n === n);
  if (!entry) return;
  morph({
    ...entry.current,
    trigger: 'rollback',
    label: `Rolled back to #${n} · ${entry.spec.title}`,
  });
}

export function setStep(i: number) {
  const s = store.get();
  const max = s.spec.zones.length - 1;
  const step = Math.max(0, Math.min(max, i));
  if (step === s.activeStep) return;
  capture();
  store.set({
    activeStep: step,
    announcement: `Step ${step + 1} of ${max + 1}: ${s.spec.zones[step]?.label}`,
  });
}

// ---------------------------------------------------------------------------------------------
// Feedback & learning
// ---------------------------------------------------------------------------------------------

function setPrefs(prefs: PreferenceModel) {
  store.set({ prefs });
  writeLS(LS.prefs, JSON.stringify(prefs));
}

export function feedback(ev: FeedbackEvent, opts: { recompose?: boolean; toast?: string } = {}) {
  const s = store.get();
  setPrefs(applyFeedback(s.prefs, ev));
  if (opts.recompose !== false)
    morph({ trigger: 'feedback', label: opts.toast ?? `Feedback: ${ev.type}`, keepStep: true });
  if (opts.toast) toast(opts.toast);
}

export function voteMorph(up: boolean) {
  const s = store.get();
  const primary = s.spec.zones.flatMap((z) =>
    z.components.filter((c) => c.variant === 'expanded' || c.rank <= 3).map((c) => c.widgetId),
  );
  const tokens = s.current.resolution?.query
    ? engine.tokens(s.current.resolution.query)
    : undefined;
  setPrefs(
    applyFeedback(s.prefs, {
      type: 'thumb',
      intent: s.spec.intent,
      up,
      primary,
      queryTokens: up ? undefined : tokens,
    }),
  );
  store.set({ morphVote: { ...s.morphVote, [s.spec.id]: up ? 'up' : 'down' } });
  toast(
    up
      ? 'Thanks — MorphOps will favour this arrangement.'
      : 'Noted — the lead panels of this layout were down-weighted for next time.',
  );
}

export function forgetLearned(key: string) {
  setPrefs(forget(store.get().prefs, key));
  morph({ trigger: 'feedback', label: 'Forgot a learned preference', keepStep: true });
}

export function resetLearning() {
  setPrefs(emptyModel());
  morph({ trigger: 'feedback', label: 'Reset everything MorphOps learned', keepStep: true });
  toast('Learning reset. Layouts are back to defaults.');
}

export const learnedItems = () => describeModel(store.get().prefs, paymentsDomain);

/** Implicit behaviour: record an interaction, maybe suggest a morph, nudge weights slightly. */
export function recordInteraction(widgetId: string) {
  const s = store.get();
  const now = Date.now();
  const interactions = [
    ...s.interactions.filter((i) => now - i.at < 120_000),
    { widgetId, at: now },
  ].slice(-30);
  const prefs = applyFeedback(s.prefs, { type: 'interaction', intent: s.spec.intent, widgetId });
  let suggestion = s.suggestion;
  if (!suggestion && now > s.suggestionSnoozedUntil && !s.demoRunning) {
    suggestion = inferFromBehaviour(interactions, paymentsDomain, s.current.intent, now);
  }
  store.set({ interactions, prefs, suggestion });
  writeLS(LS.prefs, JSON.stringify(prefs));
}

export function acceptSuggestion() {
  const sug = store.get().suggestion;
  if (!sug) return;
  morph({
    intent: sug.intent,
    entities: [],
    trigger: 'suggestion',
    label: `Suggested from behaviour: ${sug.reason}`,
  });
  store.set({ interactions: [] });
}

export function dismissSuggestion() {
  store.set({ suggestion: null, interactions: [], suggestionSnoozedUntil: Date.now() + 60_000 });
}

// ---------------------------------------------------------------------------------------------
// Data, simulated clock and the live monitor
// ---------------------------------------------------------------------------------------------

export function simNowFrom(sim: Sim, real = Date.now()): number {
  if (sim.paused) return sim.anchorSim;
  return Math.min(
    sim.anchorSim + (real - sim.anchorReal) * sim.speed,
    istDayStart(sim.anchorSim) + DAY - MINUTE,
  );
}

/** Optional URL overrides for demos: /console?at=15:10&speed=60 */
function applyUrlClock() {
  const q = new URLSearchParams(window.location.search);
  const at = q.get('at')?.match(/^(\d{1,2}):(\d{2})$/);
  const speed = Number(q.get('speed'));
  const s = store.get();
  const day = istDayStart(s.sim.anchorSim);
  const patch: Partial<Sim> = { anchorReal: Date.now() };
  if (at)
    patch.anchorSim =
      day + (Math.min(23, Number(at[1])) * 60 + Math.min(59, Number(at[2]))) * MINUTE;
  if (speed > 0 && speed <= 600) patch.speed = speed;
  if (at || speed) store.set({ sim: { ...s.sim, ...patch } });
}

export function initData() {
  if (store.get().ds) return;
  if (typeof window !== 'undefined') applyUrlClock();
  const s = store.get();
  const now = simNowFrom(s.sim);
  const ds = buildDataset(istDayStart(now), Math.floor((now - istDayStart(now)) / MINUTE) + 1);
  store.set({ ds, dataVersion: ds.version, simNow: now, live: liveStatus(ds, now) });
}

export function setSim(patch: Partial<Pick<Sim, 'speed' | 'paused'>> & { jumpTo?: number }) {
  const s = store.get();
  const now = patch.jumpTo ?? simNowFrom(s.sim);
  const sim: Sim = {
    anchorReal: Date.now(),
    anchorSim: now,
    speed: patch.speed ?? s.sim.speed,
    paused: patch.paused ?? s.sim.paused,
  };
  store.set({ sim });
  tick();
}

/** Advance the simulated stream; called every second by the console. */
export function tick() {
  const s = store.get();
  if (!s.ds) return;
  const now = simNowFrom(s.sim);
  const minute = Math.floor((now - s.ds.dayStart) / MINUTE) + 1;
  if (minute < s.ds.generatedUntil) {
    // Jumped backwards: rebuild today deterministically.
    const ds = buildDataset(s.ds.dayStart, minute);
    store.set({ ds, dataVersion: ds.version, simNow: now, live: liveStatus(ds, now) });
    return;
  }
  extendToday(s.ds, minute);
  const live = liveStatus(s.ds, now);
  const wasBreach = s.live?.breach ?? false;
  store.set({ simNow: now, dataVersion: s.ds.version, live });
  if (live.breach && !wasBreach) onIncidentDetected();
}

function onIncidentDetected() {
  const s = store.get();
  if (s.autoMorph && s.current.intent !== 'investigate' && !s.demoRunning) {
    morph({
      intent: 'investigate',
      entities: [],
      trigger: 'auto',
      label: 'Auto-morph: live failure spike',
    });
    toast(
      'Auto-morph: the failure spike crossed its threshold, so the console reorganised for investigation.',
    );
  }
}

export function setAutoMorph(on: boolean) {
  store.set({ autoMorph: on });
  writeLS(LS.auto, on ? '1' : '0');
}

export function setTheme(theme: 'dark' | 'light') {
  store.set({ theme });
  writeLS(LS.theme, theme);
}

let toastSeq = 0;
export function toast(text: string) {
  const id = ++toastSeq;
  store.set({ toast: { id, text } });
  setTimeout(() => {
    if (store.get().toast?.id === id) store.set({ toast: null });
  }, 4200);
}

// ---------------------------------------------------------------------------------------------
// Optional LLM resolver (server-side, only when configured). Falls back silently.
// ---------------------------------------------------------------------------------------------

let llmAvailable: boolean | null = null;

export async function probeLlm(): Promise<boolean> {
  if (llmAvailable !== null) return llmAvailable;
  try {
    const r = await fetch('/api/health', { signal: AbortSignal.timeout(1500) });
    const j = (await r.json()) as { llm?: boolean };
    llmAvailable = Boolean(j.llm);
  } catch {
    llmAvailable = false;
  }
  return llmAvailable;
}

async function tryLlm(text: string, base: IntentResult): Promise<IntentResult | null> {
  if (!(await probeLlm())) return null;
  const intents = paymentsDomain.intents.map((i) => ({
    id: i.id,
    kind: i.kind,
    label: i.label,
    description: i.description,
  }));
  const r = await fetch('/api/resolve', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text, intents }),
    signal: AbortSignal.timeout(4000),
  });
  if (!r.ok) return null;
  const j = (await r.json()) as { intent?: string; confidence?: number; modifiers?: string[] };
  const task = paymentsDomain.intents.find((i) => i.id === j.intent && i.kind === 'task');
  if (!task || typeof j.confidence !== 'number') return null;
  const modifiers = (j.modifiers ?? []).filter((m) =>
    paymentsDomain.intents.some((i) => i.id === m && i.kind === 'modifier'),
  );
  // Entities always come from the deterministic extractors (exact time ranges, amounts).
  return {
    ...base,
    intent: task.id,
    confidence: Math.max(0, Math.min(1, j.confidence)),
    modifiers: [...new Set([...base.modifiers, ...modifiers])],
    needsClarification: j.confidence < 0.5,
    source: 'llm',
  };
}
