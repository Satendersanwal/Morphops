/**
 * Preference learning — a tiny, inspectable model that changes future scoring.
 *
 * Every feedback event maps to an explicit, explainable weight update. Weights are stored in
 * log space and enter the prioritizer as e^(weight), so +0.5 ≈ ×1.65 and −0.5 ≈ ×0.61.
 * All functions are pure: (model, event) → new model.
 */
import { PreferenceModelSchema, type DomainConfig, type PreferenceModel } from './types.ts';

export type FeedbackEvent =
  | {
      type: 'pin' | 'unpin' | 'hide' | 'unhide' | 'promote' | 'demote';
      intent: string;
      widgetId: string;
    }
  | { type: 'interaction'; intent: string; widgetId: string }
  | { type: 'thumb'; intent: string; up: boolean; primary: string[]; queryTokens?: string[] }
  | { type: 'reorder'; intent: string; order: string[]; scores: Record<string, number> }
  | { type: 'correction'; tokens: string[]; toIntent: string; fromIntent?: string };

export const STEP = {
  promote: 0.5,
  thumbUp: 0.15,
  thumbDown: -0.25,
  interaction: 0.04,
  interactionCap: 0.4,
  phrase: 0.25,
};
const CLAMP = 1.5;

export function emptyModel(): PreferenceModel {
  return { version: 1, weights: {}, pinned: {}, hidden: {}, phrases: {}, votes: {} };
}

const clamp = (n: number) => Math.max(-CLAMP, Math.min(CLAMP, Math.round(n * 1000) / 1000));

function addWeight(
  m: PreferenceModel,
  intent: string,
  widgetId: string,
  delta: number,
  cap?: number,
): PreferenceModel {
  const bucket = { ...(m.weights[intent] ?? {}) };
  const next = (bucket[widgetId] ?? 0) + delta;
  bucket[widgetId] = clamp(cap !== undefined ? Math.min(cap, next) : next);
  if (bucket[widgetId] === 0) delete bucket[widgetId];
  return { ...m, weights: { ...m.weights, [intent]: bucket } };
}

function toggleList(
  list: Record<string, string[]>,
  intent: string,
  id: string,
  on: boolean,
): Record<string, string[]> {
  const cur = new Set(list[intent] ?? []);
  if (on) cur.add(id);
  else cur.delete(id);
  return { ...list, [intent]: [...cur] };
}

export function applyFeedback(model: PreferenceModel, ev: FeedbackEvent): PreferenceModel {
  switch (ev.type) {
    case 'pin':
    case 'unpin': {
      const pinned = toggleList(model.pinned, ev.intent, ev.widgetId, ev.type === 'pin');
      const hidden =
        ev.type === 'pin' ? toggleList(model.hidden, ev.intent, ev.widgetId, false) : model.hidden;
      return { ...model, pinned, hidden };
    }
    case 'hide':
    case 'unhide': {
      const hidden = toggleList(model.hidden, ev.intent, ev.widgetId, ev.type === 'hide');
      const pinned =
        ev.type === 'hide' ? toggleList(model.pinned, ev.intent, ev.widgetId, false) : model.pinned;
      return { ...model, hidden, pinned };
    }
    case 'promote':
      return addWeight(model, ev.intent, ev.widgetId, STEP.promote);
    case 'demote':
      return addWeight(model, ev.intent, ev.widgetId, -STEP.promote);
    case 'interaction':
      // Implicit signal: small, capped, so a few clicks can't hijack the layout.
      return addWeight(model, ev.intent, ev.widgetId, STEP.interaction, STEP.interactionCap);
    case 'thumb': {
      let m = model;
      const delta = ev.up ? STEP.thumbUp : STEP.thumbDown;
      for (const id of ev.primary) m = addWeight(m, ev.intent, id, delta);
      const v = m.votes[ev.intent] ?? { up: 0, down: 0 };
      m = {
        ...m,
        votes: {
          ...m.votes,
          [ev.intent]: { up: v.up + (ev.up ? 1 : 0), down: v.down + (ev.up ? 0 : 1) },
        },
      };
      if (!ev.up && ev.queryTokens?.length) {
        const phrases = { ...m.phrases };
        for (const t of ev.queryTokens) {
          const row = { ...(phrases[t] ?? {}) };
          row[ev.intent] = clamp((row[ev.intent] ?? 0) - STEP.phrase);
          phrases[t] = row;
        }
        m = { ...m, phrases };
      }
      return m;
    }
    case 'reorder': {
      // Make the learned weights reproduce the user's manual order: walking bottom-up, each
      // widget must outscore the one below it by 5%. The required lift is stored in log space.
      let m = model;
      const effective: Record<string, number> = { ...ev.scores };
      for (let i = ev.order.length - 2; i >= 0; i--) {
        const id = ev.order[i]!;
        const below = ev.order[i + 1]!;
        const need = (effective[below] ?? 0) * 1.05;
        const have = effective[id] ?? 0;
        if (have < need && have > 0) {
          const lift = Math.log(need / have);
          m = addWeight(m, ev.intent, id, lift);
          effective[id] = need;
        }
      }
      return m;
    }
    case 'correction': {
      const phrases = { ...model.phrases };
      for (const t of ev.tokens) {
        const row = { ...(phrases[t] ?? {}) };
        row[ev.toIntent] = clamp((row[ev.toIntent] ?? 0) + STEP.phrase);
        if (ev.fromIntent && ev.fromIntent !== ev.toIntent)
          row[ev.fromIntent] = clamp((row[ev.fromIntent] ?? 0) - STEP.phrase / 2);
        phrases[t] = row;
      }
      return { ...model, phrases };
    }
  }
}

export interface LearnedItem {
  key: string;
  kind: 'pinned' | 'hidden' | 'weight' | 'phrase' | 'votes';
  text: string;
  value: number;
}

/** Human-readable list of everything the model has learned, each with a reset key. */
export function describeModel(model: PreferenceModel, domain: DomainConfig): LearnedItem[] {
  const intentLabel = (id: string) =>
    id === '*' ? 'every task' : (domain.intents.find((i) => i.id === id)?.label ?? id);
  const widgetTitle = (id: string) => domain.widgets.find((w) => w.id === id)?.title ?? id;
  const items: LearnedItem[] = [];
  for (const [intent, ids] of Object.entries(model.pinned))
    for (const id of ids)
      items.push({
        key: `pinned|${intent}|${id}`,
        kind: 'pinned',
        value: 1,
        text: `Always show “${widgetTitle(id)}” in ${intentLabel(intent)}`,
      });
  for (const [intent, ids] of Object.entries(model.hidden))
    for (const id of ids)
      items.push({
        key: `hidden|${intent}|${id}`,
        kind: 'hidden',
        value: -1,
        text: `Keep “${widgetTitle(id)}” in the tray for ${intentLabel(intent)}`,
      });
  for (const [intent, row] of Object.entries(model.weights))
    for (const [id, w] of Object.entries(row)) {
      const pct = Math.round((Math.exp(w) - 1) * 100);
      items.push({
        key: `weight|${intent}|${id}`,
        kind: 'weight',
        value: w,
        text: `${pct >= 0 ? 'Boost' : 'Lower'} “${widgetTitle(id)}” in ${intentLabel(intent)} (${pct >= 0 ? '+' : ''}${pct}%)`,
      });
    }
  for (const [token, row] of Object.entries(model.phrases))
    for (const [intent, w] of Object.entries(row)) {
      if (Math.abs(w) < 0.01) continue;
      items.push({
        key: `phrase|${token}|${intent}`,
        kind: 'phrase',
        value: w,
        text: `When you say “${token}”, ${w > 0 ? 'lean towards' : 'lean away from'} ${intentLabel(intent)}`,
      });
    }
  for (const [intent, v] of Object.entries(model.votes))
    items.push({
      key: `votes|${intent}`,
      kind: 'votes',
      value: v.up - v.down,
      text: `${intentLabel(intent)} layout rated 👍 ${v.up} · 👎 ${v.down}`,
    });
  return items.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
}

export function forget(model: PreferenceModel, key: string): PreferenceModel {
  const [kind, a, b] = key.split('|');
  if (!kind || !a) return model;
  switch (kind) {
    case 'pinned':
      return { ...model, pinned: toggleList(model.pinned, a, b ?? '', false) };
    case 'hidden':
      return { ...model, hidden: toggleList(model.hidden, a, b ?? '', false) };
    case 'weight': {
      const row = { ...(model.weights[a] ?? {}) };
      delete row[b ?? ''];
      return { ...model, weights: { ...model.weights, [a]: row } };
    }
    case 'phrase': {
      const row = { ...(model.phrases[a] ?? {}) };
      delete row[b ?? ''];
      return { ...model, phrases: { ...model.phrases, [a]: row } };
    }
    case 'votes': {
      const votes = { ...model.votes };
      delete votes[a];
      return { ...model, votes };
    }
    default:
      return model;
  }
}

/** Parse persisted JSON defensively; corrupt storage never breaks the app. */
export function loadModel(json: string | null): PreferenceModel {
  if (!json) return emptyModel();
  try {
    const parsed = PreferenceModelSchema.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : emptyModel();
  } catch {
    return emptyModel();
  }
}
