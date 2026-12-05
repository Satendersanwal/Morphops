import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyFeedback,
  CLARIFY_THRESHOLD,
  classifyDevice,
  createMorphEngine,
  defaultSignals,
  describeModel,
  emptyModel,
  forget,
  inferFromBehaviour,
  loadModel,
  validateLayoutSpec,
  type LayoutSpec,
} from '../src/morph-engine/index.ts';
import { paymentsDomain } from '../src/domains/payments/config.ts';
import { supportDomain } from '../src/domains/support-desk/config.ts';

// Fixed clock: 6 Dec 2026, 16:30 IST.
const TZ = 330;
const NOW = Date.UTC(2026, 11, 6, 11, 0, 0);
const clock = { now: NOW, tzOffsetMin: TZ };
const engine = createMorphEngine(paymentsDomain);
const resolve = (t: string) => engine.resolve(t, { clock });
const istMinutes = (epoch: number) => {
  const d = new Date(epoch + TZ * 60_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
};
const visibleIds = (spec: LayoutSpec) =>
  spec.zones.flatMap((z) => z.components.map((c) => c.widgetId));

describe('intent resolver', () => {
  const cases: Array<[string, string]> = [
    ["Investigate today's failed transactions", 'investigate'],
    ['why are payments failing', 'investigate'],
    ['find the root cause of the UPI timeout spike', 'investigate'],
    ['review suspicious transactions', 'fraud'],
    ['open the fraud queue', 'fraud'],
    ["reconcile yesterday's settlements", 'reconcile'],
    ['why do payouts not match the ledger', 'reconcile'],
    ['give me an executive summary for the CEO', 'executive'],
    ['back to the dashboard', 'overview'],
  ];
  for (const [text, expected] of cases) {
    it(`"${text}" → ${expected}`, () => {
      const r = resolve(text);
      assert.equal(r.intent, expected, JSON.stringify(r));
      assert.ok(r.confidence >= CLARIFY_THRESHOLD, `confidence ${r.confidence} for "${text}"`);
      assert.equal(r.needsClarification, false);
    });
  }

  it('asks for clarification on vague input instead of guessing', () => {
    const r = resolve('hmm what about the numbers');
    assert.equal(r.needsClarification, true);
    assert.ok(r.alternatives.length >= 2);
  });

  it('treats an accessibility request as a modifier that keeps the current task', () => {
    const r = engine.resolve('I have low vision', { clock, currentIntent: 'investigate' });
    assert.deepEqual(r.modifiers, ['accessibility']);
    assert.equal(r.intent, 'investigate');
    assert.equal(r.needsClarification, false);
  });

  it('handles compound intents with entities', () => {
    const r = resolve('investigate HDFC UPI failures since 2pm');
    assert.equal(r.intent, 'investigate');
    const byType = Object.fromEntries(r.entities.map((e) => [e.type, e]));
    assert.equal(byType.bank?.value, 'HDFC');
    assert.equal(byType.method?.value, 'UPI');
    assert.ok(byType.time?.range);
    assert.equal(istMinutes(byType.time!.range!.start), 14 * 60);
    assert.equal(byType.time!.range!.end, NOW);
  });

  it('learns from a correction: a phrase leans towards the chosen intent', () => {
    const before = resolve('show me the stuck stuff');
    let prefs = emptyModel();
    prefs = applyFeedback(prefs, {
      type: 'correction',
      tokens: engine.tokens('show me the stuck stuff'),
      toIntent: 'fraud',
    });
    prefs = applyFeedback(prefs, {
      type: 'correction',
      tokens: engine.tokens('show me the stuck stuff'),
      toIntent: 'fraud',
    });
    const after = engine.resolve('show me the stuck stuff', { clock, prefs });
    assert.notEqual(before.intent, 'fraud');
    assert.equal(after.intent, 'fraud');
  });
});

describe('entity extraction', () => {
  const ents = (t: string) => resolve(t).entities;
  it('time ranges', () => {
    const today = ents('failures today')[0]!;
    assert.equal(today.type, 'time');
    assert.equal(istMinutes(today.range!.start), 0);
    const between = ents('between 2pm and 3:30pm')[0]!;
    assert.equal(istMinutes(between.range!.start), 14 * 60);
    assert.equal(istMinutes(between.range!.end), 15 * 60 + 30);
    const last = ents('last 2 hours')[0]!;
    assert.equal(last.range!.end - last.range!.start, 2 * 3_600_000);
    assert.equal(ents('yesterday')[0]!.label, 'yesterday');
    assert.equal(ents('last 7 days')[0]!.value, 'last-7-day');
  });
  it('amounts in rupees, lakhs and k', () => {
    const a = ents('payments above ₹5,000')[0]!;
    assert.deepEqual(a.num, { op: 'gt', value: 5000 });
    assert.deepEqual(ents('under 2 lakh')[0]!.num, { op: 'lt', value: 200000 });
    assert.deepEqual(ents('more than 10k')[0]!.num, { op: 'gt', value: 10000 });
  });
  it('banks, methods, merchants and cities including aliases', () => {
    const e = ents('state bank netbanking for kiranakart in bangalore');
    const types = Object.fromEntries(e.map((x) => [x.type, x.value]));
    assert.deepEqual(types, {
      bank: 'SBI',
      method: 'NETBANKING',
      merchant: 'kiranakart',
      city: 'Bengaluru',
    });
  });
});

describe('prioritizer + layout spec', () => {
  const signals = defaultSignals();
  it('overview is dense with sidebar navigation', () => {
    const spec = engine.compose({ intent: 'overview', signals });
    assert.equal(spec.navigation.mode, 'sidebar');
    assert.ok(visibleIds(spec).length >= 18, `visible ${visibleIds(spec).length}`);
    assert.equal(spec.density, 'compact');
  });

  it('investigate becomes a 4-step workflow led by failures and root cause', () => {
    const spec = engine.compose({ intent: 'investigate', signals });
    assert.equal(spec.navigation.mode, 'stepper');
    assert.deepEqual(
      spec.navigation.items.map((i) => i.id),
      ['failed', 'rootcause', 'related', 'resolution'],
    );
    assert.equal(spec.zones[1]!.components[0]!.widgetId, 'root-cause');
    assert.equal(spec.zones[1]!.components[0]!.variant, 'expanded');
    assert.ok(!visibleIds(spec).includes('top-merchants'), 'irrelevant widgets go to the tray');
    assert.ok(
      spec.tray.some((t) => t.widgetId === 'top-merchants'),
      'tray keeps them',
    );
  });

  it('every intent produces a structurally different, valid spec', () => {
    const modes = new Set<string>();
    for (const i of paymentsDomain.intents.filter((x) => x.kind === 'task')) {
      const spec = engine.compose({ intent: i.id, signals });
      assert.equal(validateLayoutSpec(spec).ok, true);
      modes.add(spec.navigation.mode);
      const all = [...visibleIds(spec), ...spec.tray.map((t) => t.widgetId)].sort();
      assert.deepEqual(
        all,
        paymentsDomain.widgets.map((w) => w.id).sort(),
        'no widget is ever lost',
      );
    }
    assert.deepEqual([...modes].sort(), ['queue', 'sidebar', 'single-column', 'split', 'stepper']);
  });

  it('score = relevance × urgency × preference × deviceFit', () => {
    const spec = engine.compose({ intent: 'investigate', signals });
    for (const s of spec.explain.scores) {
      const product = s.relevance * s.urgency * s.preference * s.deviceFit;
      assert.ok(Math.abs(product - s.total) < 0.01, `${s.widgetId}`);
    }
  });

  it('live urgency boosts incident widgets in the overview', () => {
    const calm = engine.compose({ intent: 'overview', signals });
    const hot = engine.compose({
      intent: 'overview',
      signals: {
        ...signals,
        urgency: { level: 1, tags: ['incident', 'failures'], reason: 'failure spike' },
      },
    });
    const rank = (spec: LayoutSpec, id: string) =>
      spec.explain.scores.findIndex((s) => s.widgetId === id);
    assert.ok(rank(hot, 'failure-rate') < rank(calm, 'failure-rate'));
  });

  it('phones get a single column with at most 8 panels', () => {
    const phone = { ...signals, device: classifyDevice(375, 812, true) };
    const spec = engine.compose({ intent: 'overview', signals: phone });
    assert.equal(spec.navigation.mode, 'single-column');
    assert.ok(visibleIds(spec).length <= 8);
    assert.ok(spec.zones.every((z) => z.components.every((c) => c.span === 12)));
    assert.equal(spec.accessibility.minTarget, 44);
  });

  it('accessibility composes with any intent', () => {
    const spec = engine.compose({ intent: 'reconcile', modifiers: ['accessibility'], signals });
    assert.equal(spec.navigation.mode, 'single-column');
    assert.equal(spec.accessibility.fontScale, 1.25);
    assert.equal(spec.accessibility.minTarget, 48);
    assert.ok(visibleIds(spec).length <= 6);
    assert.match(spec.announcement, /accessibility mode on/);
  });

  it('rejects malformed specs', () => {
    const spec = engine.compose({ intent: 'overview', signals });
    const broken = { ...spec, zones: [...spec.zones, spec.zones[0]] };
    assert.equal(validateLayoutSpec(broken).ok, false);
    assert.equal(validateLayoutSpec({ ...spec, density: 'tiny' }).ok, false);
  });
});

describe('preference learning', () => {
  const signals = defaultSignals();
  it('hide moves a widget to the tray; pin forces it into the workspace', () => {
    let prefs = applyFeedback(emptyModel(), {
      type: 'hide',
      intent: 'investigate',
      widgetId: 'failure-heatmap',
    });
    prefs = applyFeedback(prefs, { type: 'pin', intent: 'investigate', widgetId: 'top-merchants' });
    const spec = engine.compose({ intent: 'investigate', signals, prefs });
    assert.ok(!visibleIds(spec).includes('failure-heatmap'));
    assert.ok(spec.tray.find((t) => t.widgetId === 'failure-heatmap')?.hidden);
    assert.ok(visibleIds(spec).includes('top-merchants'));
  });

  it('demote measurably lowers future scores; forget() restores them', () => {
    const base = engine.compose({ intent: 'overview', signals });
    let prefs = applyFeedback(emptyModel(), {
      type: 'demote',
      intent: 'overview',
      widgetId: 'volume-trend',
    });
    const after = engine.compose({ intent: 'overview', signals, prefs });
    const score = (s: LayoutSpec) =>
      s.explain.scores.find((x) => x.widgetId === 'volume-trend')!.total;
    assert.ok(score(after) < score(base) * 0.7);
    prefs = forget(prefs, 'weight|overview|volume-trend');
    assert.equal(score(engine.compose({ intent: 'overview', signals, prefs })), score(base));
  });

  it('manual reorder is reproduced by learned weights', () => {
    const base = engine.compose({ intent: 'investigate', signals });
    const zone = base.zones[1]!.components.map((c) => c.widgetId);
    const reversed = [...zone].reverse();
    const scores = Object.fromEntries(base.explain.scores.map((s) => [s.widgetId, s.total]));
    const prefs = applyFeedback(emptyModel(), {
      type: 'reorder',
      intent: 'investigate',
      order: reversed,
      scores,
    });
    const after = engine.compose({ intent: 'investigate', signals, prefs });
    assert.deepEqual(
      after.zones[1]!.components.map((c) => c.widgetId),
      reversed,
    );
  });

  it('thumbs down lowers the primary widgets and records the vote', () => {
    const prefs = applyFeedback(emptyModel(), {
      type: 'thumb',
      intent: 'overview',
      up: false,
      primary: ['kpi-latency'],
    });
    assert.ok((prefs.weights.overview?.['kpi-latency'] ?? 0) < 0);
    assert.deepEqual(prefs.votes.overview, { up: 0, down: 1 });
    assert.ok(describeModel(prefs, paymentsDomain).length >= 2);
  });

  it('implicit interactions are capped', () => {
    let prefs = emptyModel();
    for (let i = 0; i < 50; i++)
      prefs = applyFeedback(prefs, {
        type: 'interaction',
        intent: 'overview',
        widgetId: 'city-split',
      });
    assert.ok((prefs.weights.overview?.['city-split'] ?? 0) <= 0.4 + 1e-9);
  });

  it('corrupt persisted state falls back to an empty model', () => {
    assert.deepEqual(loadModel('{not json'), emptyModel());
    assert.deepEqual(loadModel(JSON.stringify({ version: 2 })), emptyModel());
  });
});

describe('implicit intent from behaviour', () => {
  it('suggests investigating after repeated drilling into failure widgets', () => {
    const history = ['failed-txns', 'error-codes', 'failure-heatmap'].map((widgetId, i) => ({
      widgetId,
      at: NOW - i * 5000,
    }));
    const s = inferFromBehaviour(history, paymentsDomain, 'overview', NOW);
    assert.equal(s?.intent, 'investigate');
  });
  it('stays quiet for scattered interactions', () => {
    const history = ['city-split', 'kpi-volume'].map((widgetId) => ({ widgetId, at: NOW }));
    assert.equal(inferFromBehaviour(history, paymentsDomain, 'overview', NOW), null);
  });
});

describe('domain-agnostic engine', () => {
  const support = createMorphEngine(supportDomain);
  it('works with a completely different domain config', () => {
    const r = support.resolve('which tickets are about to breach SLA', { clock });
    assert.equal(r.intent, 'breach');
    const spec = support.compose({ intent: r.intent, signals: defaultSignals() });
    assert.equal(spec.navigation.mode, 'stepper');
    assert.equal(spec.zones[0]!.components[0]!.widgetId, 'sla-risk');
  });
});
