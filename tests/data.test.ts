import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildDataset, extendToday, generateMinute } from '../src/data/generate.ts';
import {
  fraudQueue,
  liveStatus,
  relatedEvents,
  rootCause,
  filterFromEntities,
} from '../src/data/analytics.ts';
import { reconcile } from '../src/data/recon.ts';
import { MINUTE, istDayStart } from '../src/data/model.ts';
import { createMorphEngine } from '../src/morph-engine/index.ts';
import { paymentsDomain } from '../src/domains/payments/config.ts';

const dayStart = istDayStart(Date.UTC(2026, 11, 6, 6));
const at = (h: number, m = 0) => dayStart + (h * 60 + m) * MINUTE;
const ds = buildDataset(dayStart, 16 * 60 + 30);
const now = at(16, 30);

describe('synthetic dataset', () => {
  it('is deterministic for the same date and minute', () => {
    assert.deepEqual(
      generateMinute('2026-12-06', dayStart, 845, 0),
      generateMinute('2026-12-06', dayStart, 845, 0),
    );
  });
  it('has a month of history and row-level data for yesterday and today', () => {
    assert.equal(ds.days.filter(Boolean).length, 30);
    assert.ok(ds.yesterday.length > 3000);
    assert.ok(ds.today.length > 2000);
  });
  it('the live stream extends today without regenerating history', () => {
    const copy = buildDataset(dayStart, 14 * 60);
    const before = copy.today.length;
    const added = extendToday(copy, 14 * 60 + 30);
    assert.ok(added.length > 30);
    assert.equal(copy.today.length, before + added.length);
  });
});

describe('root cause (computed, not hard-coded)', () => {
  it('finds the afternoon HDFC × UPI × remitter-timeout incident', () => {
    const rc = rootCause(ds, {}, now);
    assert.ok(rc.window.detected, 'anomalous window detected');
    assert.equal(rc.top?.dims.bank, 'HDFC');
    assert.equal(rc.top?.dims.method, 'UPI');
    assert.equal(rc.top?.dims.errorCode, 'TIMEOUT_REMITTER_BANK');
    assert.ok(rc.top!.z > 3 && rc.top!.lift > 5, rc.narrative);
  });
  it('finds the different morning SBI incident when asked about the morning', () => {
    const r = createMorphEngine(paymentsDomain).resolve(
      'investigate failures between 10am and 11am',
      { clock: { now, tzOffsetMin: 330 } },
    );
    const rc = rootCause(ds, filterFromEntities(r.entities), now);
    assert.equal(rc.top?.dims.bank, 'SBI');
    assert.equal(rc.top?.dims.method, 'UPI');
  });
  it('reports no significant segment on a calm morning window', () => {
    const rc = rootCause(ds, { range: { start: at(7), end: at(9) } }, now);
    assert.equal(rc.top, null);
  });
  it('ranks the HDFC status notice as the most related event', () => {
    const rc = rootCause(ds, {}, now);
    const events = relatedEvents(ds, now, rc.window, rc.top);
    assert.equal(events[0]?.id, 'ev-1411');
  });
});

describe('live monitor', () => {
  it('is calm before the incident and breaches during it', () => {
    const calm = buildDataset(dayStart, 14 * 60);
    assert.equal(liveStatus(calm, at(14)).breach, false);
    const hot = buildDataset(dayStart, 14 * 60 + 50);
    const s = liveStatus(hot, at(14, 50));
    assert.equal(s.breach, true, JSON.stringify(s));
    assert.ok(s.level >= 0.6);
  });
});

describe('fraud queue', () => {
  it('surfaces injected rings with explainable signals', () => {
    const q = fraudQueue(ds, now);
    assert.ok(q.length >= 5, `queue ${q.length}`);
    const top = q[0]!;
    assert.ok(top.risk >= 0.7);
    assert.ok(top.signals.some((s) => s.id === 'device' && s.contribution > 0));
  });
});

describe('reconciliation', () => {
  const rec = reconcile(ds.yesterday, ds.date);
  it('detects every class of mismatch', () => {
    const kinds = new Set(rec.mismatches.map((m) => m.kind));
    assert.deepEqual([...kinds].sort(), [
      'amount-mismatch',
      'duplicate',
      'missing-in-bank',
      'unexpected-credit',
    ]);
  });
  it('explains the mis-applied fee on the Axis netbanking batch', () => {
    const axis = rec.mismatches.filter(
      (m) => m.bank === 'AXIS' && m.method === 'NETBANKING' && m.kind === 'amount-mismatch',
    );
    assert.ok(axis.length > 3);
    assert.match(axis[0]!.note, /1\.50% vs contracted 1\.20%/);
  });
  it('totals add up', () => {
    const sumDiff = rec.batches.reduce((s, b) => s + b.diff, 0);
    assert.ok(Math.abs(sumDiff - rec.totals.diff) < 1);
  });
});
