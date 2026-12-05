/**
 * Prioritizer — scores every widget for the current situation.
 *
 *   score = relevance × urgency × learned preference × device fit
 *
 * Each factor is kept separately so the "Why this layout?" panel can show the breakdown.
 */
import type {
  Entity,
  IntentDef,
  PreferenceModel,
  ScoreBreakdown,
  Signals,
  WidgetMeta,
} from './types.ts';

const round = (n: number) => Math.round(n * 1000) / 1000;

export function tagOverlap(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const sb = new Set(b);
  const hits = a.filter((t) => sb.has(t)).length;
  return hits / Math.min(a.length, b.length);
}

export function relevanceOf(
  widget: WidgetMeta,
  intent: IntentDef,
  entities: Entity[],
): { value: number; reasons: string[] } {
  const reasons: string[] = [];
  const explicit = widget.intents[intent.id];
  const byTags = tagOverlap(widget.tags, intent.tags) * 0.8;
  let value = Math.max(explicit ?? 0, byTags);
  if (explicit !== undefined && explicit >= byTags)
    reasons.push(`declared ${explicit} for ${intent.label}`);
  else if (byTags > 0) reasons.push(`tag match ${round(byTags)}`);
  const filterTypes = new Set(entities.map((e) => e.type));
  if (widget.filterable.some((t) => filterTypes.has(t)) && value > 0) {
    value += 0.08;
    reasons.push('filters by your entities');
  }
  return { value: Math.min(1, Math.max(0.02, value)), reasons };
}

export function urgencyOf(
  widget: WidgetMeta,
  signals: Signals,
): { value: number; reasons: string[] } {
  const { level, tags } = signals.urgency;
  if (level <= 0 || !widget.tags.some((t) => tags.includes(t))) return { value: 1, reasons: [] };
  const value = 1 + 0.6 * level;
  return { value, reasons: [`live urgency ×${round(value)}`] };
}

/** Learned preference multiplier, e^(global + per-intent), clamped to [0.25, 3]. */
export function preferenceOf(
  widget: WidgetMeta,
  intentId: string,
  prefs?: PreferenceModel,
): { value: number; reasons: string[] } {
  if (!prefs) return { value: 1, reasons: [] };
  const g = prefs.weights['*']?.[widget.id] ?? 0;
  const i = prefs.weights[intentId]?.[widget.id] ?? 0;
  const logW = Math.max(-1.4, Math.min(1.1, g + i));
  const value = Math.exp(logW);
  const reasons =
    Math.abs(logW) > 0.01
      ? [`learned ${logW > 0 ? '+' : ''}${round(logW)} → ×${round(value)}`]
      : [];
  return { value, reasons };
}

export function deviceFitOf(
  widget: WidgetMeta,
  signals: Signals,
  accessible: boolean,
): { value: number; reasons: string[] } {
  let value = 1;
  const reasons: string[] = [];
  const { deviceClass, pointer } = signals.device;
  if (deviceClass === 'phone' && widget.minCols > 6) {
    value *= 0.7;
    reasons.push('needs width (phone)');
  }
  if (deviceClass === 'phone' && widget.interactionCost >= 4) {
    value *= 0.85;
    reasons.push('high interaction cost on phone');
  }
  if (pointer === 'coarse' && widget.interactionCost >= 4) {
    value *= 0.9;
    reasons.push('touch input');
  }
  if (accessible && widget.interactionCost >= 3) {
    value *= 0.75;
    reasons.push('accessibility: prefers simple widgets');
  }
  return { value, reasons };
}

export function scoreWidgets(
  widgets: WidgetMeta[],
  intent: IntentDef,
  entities: Entity[],
  signals: Signals,
  prefs: PreferenceModel | undefined,
  accessible: boolean,
): ScoreBreakdown[] {
  return widgets.map((w) => {
    const r = relevanceOf(w, intent, entities);
    const u = urgencyOf(w, signals);
    const p = preferenceOf(w, intent.id, prefs);
    const d = deviceFitOf(w, signals, accessible);
    return {
      widgetId: w.id,
      relevance: round(r.value),
      urgency: round(u.value),
      preference: round(p.value),
      deviceFit: round(d.value),
      total: round(r.value * u.value * p.value * d.value),
      reasons: [...r.reasons, ...u.reasons, ...p.reasons, ...d.reasons],
    };
  });
}
