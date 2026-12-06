// Exports the numbers behind the README charts, computed by the same code the app runs.
// Fixed date + time so the charts are reproducible:  node --import tsx scripts/docs/export-data.ts
import { writeFileSync } from 'node:fs';
import { buildDataset } from '../../src/data/generate.ts';
import { failureRateSeries, rootCause, scope, volumeByHour, fraudQueue } from '../../src/data/analytics.ts';
import { reconcile } from '../../src/data/recon.ts';
import { MINUTE, istDayStart } from '../../src/data/model.ts';
import { createMorphEngine, defaultSignals } from '../../src/morph-engine/index.ts';
import { paymentsDomain } from '../../src/domains/payments/config.ts';

const dayStart = istDayStart(Date.UTC(2026, 11, 6, 6));
const minute = 16 * 60 + 30;
const now = dayStart + minute * MINUTE;
const ds = buildDataset(dayStart, minute);
const rows = scope(ds, {}, now);
const series = failureRateSeries(ds, rows, now).filter((p) => p.bucket >= 24 && p.bucket * 15 <= minute);
const rc = rootCause(ds, {}, now);
const morning = rootCause(ds, { range: { start: dayStart + 600 * MINUTE, end: dayStart + 660 * MINUTE } }, now);
const engine = createMorphEngine(paymentsDomain);
const signals = defaultSignals();
const hot = { ...signals, urgency: { level: 1, tags: ['incident', 'failures'], reason: 'spike' } };
const spec = (intent: string, s = signals) => engine.compose({ intent, signals: s });
const rec = reconcile(ds.yesterday, ds.date);

const out = {
  meta: { date: ds.date, at: '16:30 IST', todayRows: ds.today.length, yesterdayRows: ds.yesterday.length },
  failure: series.map((p) => ({ t: p.label, rate: p.rate, threshold: p.threshold, breach: p.breach })),
  volume: volumeByHour(ds, rows, now),
  rootCause: { top: rc.top?.label, narrative: rc.narrative, ranking: rc.ranking.map((s) => ({ label: s.label, lift: s.lift, z: s.z, share: s.share, rate: s.rate, baseline: s.baseline })) },
  morning: { narrative: morning.narrative, top: morning.top?.label },
  scores: spec('investigate', hot).explain.scores.slice(0, 12),
  layouts: paymentsDomain.intents
    .filter((i) => i.kind === 'task')
    .map((i) => {
      const sp = spec(i.id);
      return { intent: i.label, nav: sp.navigation.mode, density: sp.density, panels: sp.zones.reduce((n, z) => n + z.components.length, 0), zones: sp.zones.length, tray: sp.tray.length };
    }),
  fraud: fraudQueue(ds, now).length,
  recon: { mismatches: rec.mismatches.length, diff: rec.totals.diff },
};
writeFileSync('docs/data/readme-data.json', JSON.stringify(out, null, 2));
console.log(rc.narrative);
console.log(out.layouts);
