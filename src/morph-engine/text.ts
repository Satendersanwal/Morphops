/**
 * Text normalisation for the deterministic resolver: lowercasing, phrase joining, synonym
 * canonicalisation and a light suffix stemmer. Deliberately tiny and predictable — every
 * transformation can be explained to a judge in one sentence.
 */

const STOPWORDS = new Set(
  `a an the and or of to for in on at by with me my our us we i you your it its is are was were be
  been am do does did can could should would will please show give get let lets let's want need
  into from this that these those what whats which who how all any some just now there here so up
  out about as than then them they their have has had help mode view see look`
    .split(/\s+/)
    .filter(Boolean),
);

/** Lowercase, strip possessives and punctuation (keeping ₹ digits and colons for entities). */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’']s\b/g, '')
    .replace(/(\d),(?=\d)/g, '$1')
    .replace(/[^a-z0-9₹:.\s-]/g, ' ')
    .replace(/(\D)\.(\D|$)/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Very light stemmer: "failures"→"failur", "failed"→"fail", "investigating"→"investigat". */
export function stem(token: string): string {
  if (token.length <= 4 || /\d/.test(token)) return token;
  for (const suffix of ['ations', 'ation', 'ings', 'ing', 'ies', 'ed', 'es', 's']) {
    if (token.endsWith(suffix) && token.length - suffix.length >= 4) {
      const base = token.slice(0, -suffix.length);
      return suffix === 'ies' ? `${base}y` : base;
    }
  }
  return token;
}

export interface Lexicon {
  /** multiword phrase → single canonical token */
  phrases: Array<[string, string]>;
  /** stemmed token → canonical token */
  tokens: Map<string, string>;
}

/** Build a lexicon from canonical → variants, so both "net banking" and "declined" map cleanly. */
export function buildLexicon(synonyms: Record<string, string[]>): Lexicon {
  const phrases: Array<[string, string]> = [];
  const tokens = new Map<string, string>();
  for (const [key, variants] of Object.entries(synonyms)) {
    const canonical = normalize(key).replace(/\s+/g, ''); // "root cause" → "rootcause"
    for (const v of [key, ...variants]) {
      const n = normalize(v);
      if (n.includes(' ')) phrases.push([n, canonical]);
      else
        for (const form of [n, `${n}s`, `${n}es`, `${n}ed`, `${n}ing`])
          tokens.set(stem(form), canonical);
    }
  }
  phrases.sort((a, b) => b[0].length - a[0].length);
  return { phrases, tokens };
}

/** Normalise → join known phrases → split → drop stopwords → canonicalise synonyms → stem. */
export function tokenize(text: string, lexicon: Lexicon): string[] {
  let s = ` ${normalize(text)} `;
  for (const [phrase, canonical] of lexicon.phrases) {
    s = s.split(` ${phrase} `).join(` ${canonical} `);
  }
  const out: string[] = [];
  for (const raw of s.split(' ')) {
    if (!raw || STOPWORDS.has(raw) || /^[\d:.₹-]+$/.test(raw)) continue;
    const stemmed = stem(raw);
    out.push(lexicon.tokens.get(stemmed) ?? stemmed);
  }
  return out;
}
