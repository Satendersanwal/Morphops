/**
 * Entity extraction. Generic extractors (time ranges, amounts) live here; domain vocabularies
 * (banks, payment methods, merchants…) are supplied as dictionaries by the DomainConfig.
 */
import type { DictionaryEntry, Entity } from './types.ts';
import { normalize } from './text.ts';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export interface Clock {
  /** Epoch ms of "now". */
  now: number;
  /** Minutes east of UTC for the user's local day (IST = 330). */
  tzOffsetMin: number;
}

export function startOfLocalDay(clock: Clock, epoch = clock.now): number {
  const offset = clock.tzOffsetMin * MIN;
  return Math.floor((epoch + offset) / DAY) * DAY - offset;
}

function fmtClock(minutesOfDay: number): string {
  const h = Math.floor(minutesOfDay / 60);
  const m = minutesOfDay % 60;
  const suffix = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${h12}${suffix}` : `${h12}:${String(m).padStart(2, '0')}${suffix}`;
}

/** Parse "2pm", "2:30 pm", "14:00", "14" → minutes of day. */
function parseClockTime(raw: string): number | null {
  const m = raw.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  const ap = m[3];
  if (h > 23 || min > 59) return null;
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  // A bare "2" with no am/pm in an ops context almost always means 2pm during business hours.
  if (!ap && !m[2] && h >= 1 && h <= 7) h += 12;
  return h * 60 + min;
}

const TIME = String.raw`(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)`;
const UNIT: Record<string, number> = {
  min: MIN,
  mins: MIN,
  minute: MIN,
  minutes: MIN,
  hr: HOUR,
  hrs: HOUR,
  hour: HOUR,
  hours: HOUR,
  day: DAY,
  days: DAY,
  week: 7 * DAY,
  weeks: 7 * DAY,
};

interface Match {
  entity: Entity;
  index: number;
  length: number;
}

export function extractTime(text: string, clock: Clock): Match[] {
  const s = normalize(text);
  const day0 = startOfLocalDay(clock);
  const out: Match[] = [];
  const push = (
    re: RegExp,
    build: (m: RegExpMatchArray) => Omit<Entity, 'type' | 'raw'> | null,
  ) => {
    for (const m of s.matchAll(re)) {
      const e = build(m);
      if (e)
        out.push({
          entity: { type: 'time', raw: m[0], ...e },
          index: m.index ?? 0,
          length: m[0].length,
        });
    }
  };

  push(new RegExp(String.raw`\b(?:between|from)\s+${TIME}\s+(?:and|to|-)\s+${TIME}`, 'g'), (m) => {
    const a = parseClockTime(m[1] ?? '');
    const b = parseClockTime(m[2] ?? '');
    if (a === null || b === null || b <= a) return null;
    return {
      value: `${a}-${b}`,
      label: `${fmtClock(a)}–${fmtClock(b)} today`,
      range: { start: day0 + a * MIN, end: day0 + b * MIN },
    };
  });
  push(new RegExp(String.raw`\b(?:since|after|from)\s+${TIME}`, 'g'), (m) => {
    const a = parseClockTime(m[1] ?? '');
    if (a === null) return null;
    return {
      value: `since-${a}`,
      label: `since ${fmtClock(a)}`,
      range: { start: day0 + a * MIN, end: clock.now },
    };
  });
  push(new RegExp(String.raw`\b(?:before|until|till)\s+${TIME}`, 'g'), (m) => {
    const a = parseClockTime(m[1] ?? '');
    if (a === null) return null;
    return {
      value: `before-${a}`,
      label: `before ${fmtClock(a)}`,
      range: { start: day0, end: day0 + a * MIN },
    };
  });
  push(/\b(?:last|past|previous)\s+(\d+)?\s*(mins?|minutes?|hrs?|hours?|days?|weeks?)\b/g, (m) => {
    const n = m[1] ? Number(m[1]) : 1;
    const unit = UNIT[m[2] ?? ''] ?? DAY;
    const word = (m[2] ?? '').replace(/s$/, '');
    return {
      value: `last-${n}-${word}`,
      label: `last ${n === 1 ? '' : `${n} `}${word}${n === 1 ? '' : 's'}`,
      range: { start: clock.now - n * unit, end: clock.now },
    };
  });
  push(/\bthis week\b/g, () => ({
    value: 'last-7-day',
    label: 'last 7 days',
    range: { start: day0 - 6 * DAY, end: clock.now },
  }));
  push(/\b(?:this|last)\s+month\b/g, () => ({
    value: 'last-30-day',
    label: 'last 30 days',
    range: { start: day0 - 29 * DAY, end: clock.now },
  }));
  push(/\byesterday\b/g, () => ({
    value: 'yesterday',
    label: 'yesterday',
    range: { start: day0 - DAY, end: day0 },
  }));
  push(/\b(?:today|todays|right now|currently|so far)\b/g, () => ({
    value: 'today',
    label: 'today',
    range: { start: day0, end: clock.now },
  }));
  const parts: Array<[RegExp, string, number, number]> = [
    [/\bthis morning\b/g, 'this morning', 6 * 60, 12 * 60],
    [/\bthis afternoon\b/g, 'this afternoon', 12 * 60, 17 * 60],
    [/\b(?:this evening|tonight)\b/g, 'this evening', 17 * 60, 23 * 60],
  ];
  for (const [re, label, a, b] of parts) {
    push(re, () => ({
      value: label.replace(' ', '-'),
      label,
      range: {
        start: day0 + a * MIN,
        end: Math.min(day0 + b * MIN, Math.max(clock.now, day0 + a * MIN)),
      },
    }));
  }
  return out;
}

function parseAmount(num: string, unit?: string): number {
  const n = Number(num.replace(/,/g, ''));
  switch (unit) {
    case 'k':
    case 'thousand':
      return n * 1_000;
    case 'l':
    case 'lakh':
    case 'lakhs':
    case 'lac':
      return n * 100_000;
    case 'cr':
    case 'crore':
    case 'crores':
      return n * 10_000_000;
    default:
      return n;
  }
}

const AMT = String.raw`(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)\s*(k|thousand|lakhs?|lac|l|cr|crores?)?\b(?:\s*(?:rupees|rs|inr))?`;

export function formatINR(n: number): string {
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}

export function extractAmounts(text: string): Match[] {
  const s = normalize(text);
  const out: Match[] = [];
  const between = new RegExp(String.raw`\bbetween\s+${AMT}\s+and\s+${AMT}`, 'g');
  for (const m of s.matchAll(between)) {
    // Only treat as an amount range if a currency marker or unit is present (avoid clock times).
    if (!/₹|rs|inr|k\b|lakh|lac|cr/.test(m[0])) continue;
    const a = parseAmount(m[1] ?? '0', m[2]);
    const b = parseAmount(m[3] ?? '0', m[4]);
    out.push({
      entity: {
        type: 'amount',
        raw: m[0],
        value: `${a}-${b}`,
        label: `${formatINR(a)}–${formatINR(b)}`,
        num: { op: 'between', value: a, value2: b },
      },
      index: m.index ?? 0,
      length: m[0].length,
    });
  }
  const cmp = new RegExp(
    String.raw`\b(above|over|more than|greater than|at least|exceeding|below|under|less than|upto|up to)\s+${AMT}`,
    'g',
  );
  for (const m of s.matchAll(cmp)) {
    const op = /above|over|more|greater|least|exceed/.test(m[1] ?? '') ? 'gt' : 'lt';
    const v = parseAmount(m[2] ?? '0', m[3]);
    if (!Number.isFinite(v) || v <= 0) continue;
    out.push({
      entity: {
        type: 'amount',
        raw: m[0],
        value: `${op}-${v}`,
        label: `${op === 'gt' ? 'above' : 'below'} ${formatINR(v)}`,
        num: { op, value: v },
      },
      index: m.index ?? 0,
      length: m[0].length,
    });
  }
  return out;
}

export function extractFromDictionaries(
  text: string,
  dictionaries: Record<string, DictionaryEntry[]>,
): Match[] {
  const s = ` ${normalize(text)} `;
  const candidates: Array<{ type: string; entry: DictionaryEntry; alias: string }> = [];
  for (const [type, entries] of Object.entries(dictionaries)) {
    for (const entry of entries) {
      for (const alias of [entry.label, ...entry.aliases]) {
        candidates.push({ type, entry, alias: normalize(alias) });
      }
    }
  }
  candidates.sort((a, b) => b.alias.length - a.alias.length); // longest match wins
  const taken: Array<[number, number]> = [];
  const out: Match[] = [];
  for (const c of candidates) {
    if (!c.alias) continue;
    let from = 0;
    for (;;) {
      const i = s.indexOf(` ${c.alias} `, from);
      if (i < 0) break;
      const start = i; // index in the unpadded normalised string
      const end = start + c.alias.length;
      from = end;
      if (taken.some(([a, b]) => start < b && end > a)) continue;
      if (out.some((o) => o.entity.type === c.type && o.entity.value === c.entry.value)) continue;
      taken.push([start, end]);
      out.push({
        entity: { type: c.type, value: c.entry.value, label: c.entry.label, raw: c.alias },
        index: start,
        length: c.alias.length,
      });
    }
  }
  return out;
}

/** Run every extractor, drop overlaps (longest first), return entities in reading order. */
export function extractEntities(
  text: string,
  clock: Clock,
  dictionaries: Record<string, DictionaryEntry[]>,
): Entity[] {
  const all = [
    ...extractTime(text, clock),
    ...extractAmounts(text),
    ...extractFromDictionaries(text, dictionaries),
  ];
  all.sort((a, b) => b.length - a.length);
  const kept: Match[] = [];
  for (const m of all) {
    const overlaps = kept.some((k) => m.index < k.index + k.length && m.index + m.length > k.index);
    const dupType = m.entity.type === 'time' && kept.some((k) => k.entity.type === 'time');
    if (!overlaps && !dupType) kept.push(m);
  }
  kept.sort((a, b) => a.index - b.index);
  return kept.map((k) => k.entity);
}
