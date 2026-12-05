/**
 * Composer — turns (intent, modifiers, entities, signals, preferences) into a validated
 * LayoutSpec. This is the "Task Plan → Prioritizer → Layout Spec" part of the pipeline.
 *
 * Tiering: top-scored widgets get hierarchy (expanded variant, wide span, first position);
 * the next ones are compact; everything else is collapsed into the tray — never deleted.
 */
import { scoreWidgets, tagOverlap } from './prioritizer.ts';
import {
  LayoutSpecSchema,
  type DomainConfig,
  type Entity,
  type IntentDef,
  type IntentResult,
  type LayoutSpec,
  type ModifierProfile,
  type NavMode,
  type PreferenceModel,
  type ScoreBreakdown,
  type Signals,
  type SpecComponent,
  type Variant,
  type WidgetMeta,
} from './types.ts';

export interface ComposeInput {
  domain: DomainConfig;
  intent: string;
  modifiers?: string[];
  entities?: Entity[];
  signals: Signals;
  prefs?: PreferenceModel;
  resolution?: Pick<IntentResult, 'confidence' | 'source' | 'query' | 'matchedTerms'>;
  id?: string;
}

const DEFAULT_SPAN: Record<Variant, number> = {
  expanded: 12,
  regular: 6,
  compact: 4,
  collapsed: 3,
};
const PHONE_MAX_VISIBLE = 8;

function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

function mergeProfiles(defs: IntentDef[]): ModifierProfile {
  const out: ModifierProfile = {};
  for (const d of defs) {
    const p = d.profile ?? {};
    if (p.fontScale) out.fontScale = Math.max(out.fontScale ?? 1, p.fontScale);
    if (p.minTarget) out.minTarget = Math.max(out.minTarget ?? 0, p.minTarget);
    if (p.highContrast) out.highContrast = true;
    if (p.linear) out.linear = true;
    if (p.maxVisible) out.maxVisible = Math.min(out.maxVisible ?? Infinity, p.maxVisible);
    if (p.density) out.density = p.density;
  }
  return out;
}

function pickVariant(
  widget: WidgetMeta,
  primary: boolean,
  primaryVariant: Variant = 'expanded',
): Variant {
  const want: Variant[] = primary
    ? primaryVariant === 'expanded'
      ? ['expanded', 'regular', 'compact']
      : ['regular', 'expanded', 'compact']
    : ['compact', 'regular', 'expanded'];
  return want.find((v) => widget.variants.includes(v)) ?? 'regular';
}

function adaptNavigation(base: NavMode, signals: Signals, linear: boolean): NavMode {
  const phone = signals.device.deviceClass === 'phone';
  if (base === 'sidebar' && (phone || linear)) return 'single-column';
  if (base === 'split' && (phone || linear)) return 'single-column';
  return base;
}

export function composeLayout(input: ComposeInput): LayoutSpec {
  const { domain, signals, prefs } = input;
  const entities = input.entities ?? [];
  const intent = domain.intents.find((i) => i.id === input.intent && i.kind === 'task');
  if (!intent) throw new Error(`Unknown task intent "${input.intent}" for domain ${domain.id}`);
  const modifierDefs = (input.modifiers ?? [])
    .map((m) => domain.intents.find((i) => i.id === m && i.kind === 'modifier'))
    .filter((d): d is IntentDef => Boolean(d));
  const profile = mergeProfiles(modifierDefs);
  const accessible = modifierDefs.length > 0;
  const phone = signals.device.deviceClass === 'phone';
  const linear = Boolean(profile.linear);

  const scores = scoreWidgets(domain.widgets, intent, entities, signals, prefs, accessible);
  const widgetById = new Map(domain.widgets.map((w) => [w.id, w]));
  const pinned = new Set([...(prefs?.pinned[intent.id] ?? []), ...(prefs?.pinned['*'] ?? [])]);
  const hidden = new Set([...(prefs?.hidden[intent.id] ?? []), ...(prefs?.hidden['*'] ?? [])]);

  const ordered = [...scores].sort((a, b) => {
    const pa = pinned.has(a.widgetId) ? 1 : 0;
    const pb = pinned.has(b.widgetId) ? 1 : 0;
    return pb - pa || b.total - a.total || a.widgetId.localeCompare(b.widgetId);
  });

  const maxVisible = Math.min(
    intent.maxVisible,
    profile.maxVisible ?? Infinity,
    phone ? PHONE_MAX_VISIBLE : Infinity,
  );
  const visible: ScoreBreakdown[] = [];
  const tray: LayoutSpec['tray'] = [];
  const isSectioned = intent.navigation === 'sidebar';

  for (const s of ordered) {
    const w = widgetById.get(s.widgetId);
    if (!w) continue;
    const zoneMatch = intent.zones.some((z) => tagOverlap(w.tags, z.tags) > 0);
    const eligible =
      !hidden.has(s.widgetId) &&
      (pinned.has(s.widgetId) ||
        (s.relevance >= intent.minRelevance && (zoneMatch || isSectioned)));
    if (eligible && visible.length < maxVisible) visible.push(s);
    else tray.push({ widgetId: s.widgetId, hidden: hidden.has(s.widgetId), score: s.total });
  }

  // Place each visible widget in the zone its tags fit best (pinned strays go to the first zone).
  const zoneMembers = new Map<string, ScoreBreakdown[]>(intent.zones.map((z) => [z.id, []]));
  for (const s of visible) {
    const w = widgetById.get(s.widgetId)!;
    let best = intent.zones[0]!;
    let bestFit = -1;
    for (const z of intent.zones) {
      const fit = tagOverlap(w.tags, z.tags);
      if (fit > bestFit) {
        best = z;
        bestFit = fit;
      }
    }
    if (bestFit <= 0 && isSectioned) best = intent.zones[intent.zones.length - 1]!;
    zoneMembers.get(best.id)!.push(s);
  }

  const primaryIds = new Set(visible.slice(0, intent.maxPrimary).map((s) => s.widgetId));
  if (intent.navigation !== 'sidebar') {
    // Focused workspaces: the top widget of every zone leads that zone.
    for (const members of zoneMembers.values()) if (members[0]) primaryIds.add(members[0].widgetId);
  }

  let rank = 0;
  const zones = intent.zones
    .map((z) => {
      const members = zoneMembers.get(z.id) ?? [];
      const components: SpecComponent[] = members.map((s) => {
        const w = widgetById.get(s.widgetId)!;
        const variant = pickVariant(w, primaryIds.has(s.widgetId), intent.primaryVariant);
        const span = phone || linear ? 12 : (w.sizes[variant] ?? DEFAULT_SPAN[variant]);
        rank += 1;
        return {
          widgetId: s.widgetId,
          variant,
          span,
          rank,
          score: s.total,
          pinned: pinned.has(s.widgetId),
        };
      });
      return { id: z.id, label: z.label, description: z.description, components };
    })
    .filter((z) => z.components.length > 0);

  if (zones.length === 0) {
    zones.push({
      id: 'empty',
      label: 'Nothing to show',
      description: 'Every widget is hidden for this task.',
      components: [],
    });
  }

  const mode = adaptNavigation(intent.navigation, signals, linear);
  const density =
    profile.density ?? (phone && intent.density === 'compact' ? 'regular' : intent.density);
  const filters = entities;
  const subtitle = filters.length ? filters.map((f) => f.label).join(' · ') : intent.description;
  const unit = mode === 'stepper' ? 'step' : 'section';
  const a11yNote = accessible
    ? `, ${modifierDefs.map((m) => m.label.toLowerCase()).join(', ')} on`
    : '';
  const filterNote = filters.length ? ` (${filters.map((f) => f.label).join(', ')})` : '';
  const announcement =
    `Interface reorganized for ${intent.gerund}${filterNote}: ${zones.length} ${unit}${zones.length === 1 ? '' : 's'}, ` +
    `${visible.length} panel${visible.length === 1 ? '' : 's'}${a11yNote}.`;

  const learnedCount = scores.filter((s) => s.preference !== 1).length + pinned.size + hidden.size;
  const signalRows: LayoutSpec['explain']['signals'] = [
    {
      name: 'Device',
      value: `${signals.device.deviceClass} · ${signals.device.width}px · ${signals.device.pointer} pointer`,
      effect: phone ? 'single column, max 8 panels, wide widgets penalised' : 'full grid',
    },
    {
      name: 'Urgency',
      value:
        signals.urgency.level > 0
          ? `${Math.round(signals.urgency.level * 100)}% — ${signals.urgency.reason}`
          : 'calm',
      effect:
        signals.urgency.level > 0
          ? `boosts ${signals.urgency.tags.join(', ')} widgets`
          : 'no boost',
    },
    {
      name: 'Accessibility',
      value:
        [
          accessible ? modifierDefs.map((m) => m.label).join(', ') : null,
          signals.accessibility.reducedMotion ? 'prefers reduced motion' : null,
          signals.accessibility.highContrast ? 'prefers contrast' : null,
        ]
          .filter(Boolean)
          .join(' · ') || 'none requested',
      effect: accessible
        ? `font ×${profile.fontScale ?? 1}, ${profile.minTarget ?? 32}px targets, ≤${maxVisible} panels`
        : 'defaults',
    },
    {
      name: 'Entities',
      value: filters.length ? filters.map((f) => `${f.type}: ${f.label}`).join(', ') : 'none',
      effect: filters.length ? 'pre-filters every widget; boosts filterable widgets' : 'unfiltered',
    },
    {
      name: 'Learned preferences',
      value: `${learnedCount} adjustment${learnedCount === 1 ? '' : 's'}`,
      effect: learnedCount ? 'pins, hides and weights applied' : 'none yet',
    },
  ];

  const spec: LayoutSpec = {
    version: 1,
    id:
      input.id ??
      `${intent.id}-${hash(JSON.stringify([input.modifiers, entities.map((e) => e.value), signals.device.deviceClass, zones]))}`,
    domain: domain.id,
    intent: intent.id,
    intentLabel: intent.label,
    modifiers: modifierDefs.map((m) => m.id),
    title: intent.label,
    subtitle,
    navigation: {
      mode,
      items: zones.map((z) => ({ id: z.id, label: z.label, count: z.components.length })),
    },
    density,
    zones,
    tray,
    filters,
    controls: intent.controls ?? [],
    accessibility: {
      fontScale: profile.fontScale ?? 1,
      minTarget: profile.minTarget ?? (signals.device.pointer === 'coarse' ? 44 : 32),
      highContrast: Boolean(profile.highContrast) || signals.accessibility.highContrast,
      reducedMotion: signals.accessibility.reducedMotion,
      linear,
    },
    announcement,
    explain: {
      confidence: input.resolution?.confidence ?? 1,
      source: input.resolution?.source ?? 'manual',
      query: input.resolution?.query ?? '',
      matchedTerms: input.resolution?.matchedTerms ?? [],
      signals: signalRows,
      scores: ordered,
    },
  };
  return LayoutSpecSchema.parse(spec);
}

export function validateLayoutSpec(
  spec: unknown,
): { ok: true; spec: LayoutSpec } | { ok: false; errors: string[] } {
  const r = LayoutSpecSchema.safeParse(spec);
  return r.success
    ? { ok: true, spec: r.data }
    : { ok: false, errors: r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) };
}
