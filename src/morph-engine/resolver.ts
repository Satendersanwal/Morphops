/**
 * Intent Resolver — deterministic, offline NLU.
 *
 *   text ─► normalise/synonyms/stem ─► TF-IDF vector ─► cosine vs. every intent "document"
 *        └► entity extractors (time, amount, dictionaries)
 *
 * Each intent's document is built from its label, keywords (weighted ×3) and example
 * utterances. Learned phrase boosts (from user corrections) are added on top. Confidence blends
 * absolute similarity with the margin over the runner-up; below CLARIFY_THRESHOLD we return
 * clarification alternatives instead of guessing.
 */
import type { DomainConfig, IntentDef, IntentResult, PreferenceModel } from './types.ts';
import { buildLexicon, tokenize, type Lexicon } from './text.ts';
import { extractEntities, type Clock } from './entities.ts';

export const CLARIFY_THRESHOLD = 0.5;

type Vector = Map<string, number>;

export interface ResolverIndex {
  lexicon: Lexicon;
  idf: Map<string, number>;
  tasks: Array<{ def: IntentDef; vec: Vector; norm: number }>;
  modifiers: Array<{ def: IntentDef; vec: Vector; norm: number; keywords: Set<string> }>;
}

function termFreq(tokens: string[]): Vector {
  const tf: Vector = new Map();
  for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
  return tf;
}

function weigh(tf: Vector, idf: Map<string, number>): { vec: Vector; norm: number } {
  const vec: Vector = new Map();
  let sq = 0;
  for (const [t, f] of tf) {
    const w = (1 + Math.log(f)) * (idf.get(t) ?? 0);
    if (w > 0) {
      vec.set(t, w);
      sq += w * w;
    }
  }
  return { vec, norm: Math.sqrt(sq) };
}

function cosine(a: Vector, an: number, b: Vector, bn: number): number {
  if (!an || !bn) return 0;
  let dot = 0;
  for (const [t, w] of a) dot += w * (b.get(t) ?? 0);
  return dot / (an * bn);
}

function intentTokens(def: IntentDef, lexicon: Lexicon): string[] {
  const kw = def.keywords.flatMap((k) => tokenize(k, lexicon));
  return [
    ...tokenize(def.label, lexicon),
    ...kw,
    ...kw,
    ...kw,
    ...def.examples.flatMap((e) => tokenize(e, lexicon)),
  ];
}

/** Pre-compute everything that does not depend on the query. O(vocabulary). */
export function buildResolverIndex(domain: DomainConfig): ResolverIndex {
  const lexicon = buildLexicon(domain.synonyms);
  const docs = domain.intents.map((def) => ({ def, tf: termFreq(intentTokens(def, lexicon)) }));
  const df = new Map<string, number>();
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const n = docs.length;
  const idf = new Map<string, number>();
  for (const [t, c] of df) idf.set(t, Math.log((n + 1) / (c + 0.5)));
  const tasks: ResolverIndex['tasks'] = [];
  const modifiers: ResolverIndex['modifiers'] = [];
  for (const d of docs) {
    const w = weigh(d.tf, idf);
    if (d.def.kind === 'task') tasks.push({ def: d.def, ...w });
    else {
      const keywords = new Set(d.def.keywords.flatMap((k) => tokenize(k, lexicon)));
      modifiers.push({ def: d.def, ...w, keywords });
    }
  }
  return { lexicon, idf, tasks, modifiers };
}

export interface ResolveOptions {
  clock: Clock;
  prefs?: PreferenceModel;
  /** Intent currently on screen — used when the text only carries a modifier or filters. */
  currentIntent?: string;
}

export function resolveIntent(
  text: string,
  domain: DomainConfig,
  index: ResolverIndex,
  opts: ResolveOptions,
): IntentResult {
  const tokens = tokenize(text, index.lexicon);
  const entities = extractEntities(text, opts.clock, domain.dictionaries);
  const q = weigh(termFreq(tokens), index.idf);

  // Modifiers (e.g. accessibility) compose with any task, so they are detected independently.
  const modifiers: string[] = [];
  for (const m of index.modifiers) {
    const sim = cosine(q.vec, q.norm, m.vec, m.norm);
    const direct = tokens.some((t) => m.keywords.has(t));
    if (sim > 0.2 || direct) modifiers.push(m.def.id);
  }

  const scored = index.tasks
    .map(({ def, vec, norm }) => {
      let score = cosine(q.vec, q.norm, vec, norm);
      // Learned phrase → intent boosts (from clarification picks and corrections).
      if (opts.prefs) for (const t of tokens) score += (opts.prefs.phrases[t]?.[def.id] ?? 0) * 0.5;
      return { intent: def.id, score };
    })
    .sort((a, b) => b.score - a.score);

  const best = scored[0] ?? { intent: domain.defaultIntent, score: 0 };
  const second = scored[1]?.score ?? 0;
  const absolute = Math.min(1, best.score / 0.45);
  const margin = best.score > 0 ? (best.score - second) / best.score : 0;
  let confidence = best.score > 0 ? Math.min(1, 0.65 * absolute + 0.35 * margin) : 0;

  const matchedTerms = [...new Set(tokens.filter((t) => (index.idf.get(t) ?? 0) > 0))];
  let intent = best.intent;
  let needsClarification = confidence < CLARIFY_THRESHOLD;

  // "I have low vision" carries a modifier but no task → keep the current task, don't ask.
  const modifierOnly = modifiers.length > 0 && best.score < 0.12;
  if (modifierOnly) {
    intent = opts.currentIntent ?? domain.defaultIntent;
    confidence = 0.9;
    needsClarification = false;
  }
  // Filters only ("HDFC UPI since 2pm") → apply to what's on screen but still offer choices.
  if (best.score === 0 && entities.length > 0 && !modifierOnly) {
    intent = opts.currentIntent ?? domain.defaultIntent;
  }

  const total = scored.reduce((s, x) => s + Math.max(0, x.score), 0) || 1;
  const alternatives = scored
    .filter((s) => s.intent !== intent)
    .slice(0, 3)
    .map((s) => ({
      intent: s.intent,
      confidence: Math.round((Math.max(0, s.score) / total) * 100) / 100,
    }));

  return {
    intent,
    confidence: Math.round(confidence * 100) / 100,
    entities,
    alternatives,
    modifiers,
    needsClarification,
    source: 'deterministic',
    matchedTerms,
    query: text,
  };
}
