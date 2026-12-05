/**
 * Morph Engine — shared types and Zod schemas.
 *
 * The engine is domain-agnostic: everything domain-specific (intents, widgets, vocabulary,
 * entity dictionaries) arrives through a DomainConfig. The engine turns signals + text into a
 * validated LayoutSpec, which any renderer (React here) can draw.
 */
import { z } from 'zod';

export const DensitySchema = z.enum(['compact', 'regular', 'comfortable']);
export const NavModeSchema = z.enum(['sidebar', 'stepper', 'queue', 'split', 'single-column']);
export const VariantSchema = z.enum(['expanded', 'regular', 'compact', 'collapsed']);
export const DeviceClassSchema = z.enum(['phone', 'tablet', 'desktop']);

export type Density = z.infer<typeof DensitySchema>;
export type NavMode = z.infer<typeof NavModeSchema>;
export type Variant = z.infer<typeof VariantSchema>;
export type DeviceClass = z.infer<typeof DeviceClassSchema>;

// ---------------------------------------------------------------------------------------------
// Entities & intent results
// ---------------------------------------------------------------------------------------------

export const EntitySchema = z.object({
  type: z.string(),
  value: z.string(),
  label: z.string(),
  raw: z.string(),
  /** Absolute time range in epoch ms (time entities). */
  range: z.object({ start: z.number(), end: z.number() }).optional(),
  /** Numeric comparison (amount entities). */
  num: z
    .object({
      op: z.enum(['gt', 'lt', 'between']),
      value: z.number(),
      value2: z.number().optional(),
    })
    .optional(),
});
export type Entity = z.infer<typeof EntitySchema>;

export const IntentResultSchema = z.object({
  intent: z.string(),
  confidence: z.number().min(0).max(1),
  entities: z.array(EntitySchema),
  alternatives: z.array(z.object({ intent: z.string(), confidence: z.number() })),
  modifiers: z.array(z.string()),
  needsClarification: z.boolean(),
  source: z.enum(['deterministic', 'llm', 'behavior', 'signal', 'manual']),
  matchedTerms: z.array(z.string()),
  query: z.string(),
});
export type IntentResult = z.infer<typeof IntentResultSchema>;

// ---------------------------------------------------------------------------------------------
// Domain configuration (what a host app provides)
// ---------------------------------------------------------------------------------------------

export interface ZoneDef {
  id: string;
  label: string;
  /** Widgets whose tags overlap these tags are placed in this zone. */
  tags: string[];
  description?: string;
}

export interface ControlDef {
  id: string;
  label: string;
  shortcut?: string;
}

export interface IntentDef {
  id: string;
  label: string;
  /** Short verb phrase used in announcements: "investigating failures". */
  gerund: string;
  description: string;
  /** 'task' intents replace the workspace; 'modifier' intents compose with any task. */
  kind: 'task' | 'modifier';
  keywords: string[];
  examples: string[];
  navigation: NavMode;
  density: Density;
  zones: ZoneDef[];
  /** Tags that make a widget relevant to this intent (in addition to explicit widget weights). */
  tags: string[];
  maxVisible: number;
  maxPrimary: number;
  /** Variant given to primary widgets (default 'expanded'). Dense overviews use 'regular'. */
  primaryVariant?: Variant;
  /** Widgets below this relevance go to the tray rather than the workspace. */
  minRelevance: number;
  controls?: ControlDef[];
  /** Live-signal tags that make this intent urgent (e.g. "incident"). */
  urgentTags?: string[];
  /** Modifier intents only: how they reshape any layout they compose with. */
  profile?: ModifierProfile;
}

export interface ModifierProfile {
  fontScale?: number;
  minTarget?: number;
  highContrast?: boolean;
  /** Force linear navigation (single column / stepper, no side-by-side panes). */
  linear?: boolean;
  maxVisible?: number;
  density?: Density;
}

export interface WidgetMeta {
  id: string;
  title: string;
  description: string;
  tags: string[];
  /** Explicit relevance per intent, 0..1. Unlisted intents fall back to tag overlap. */
  intents: Record<string, number>;
  dataDeps: string[];
  variants: Variant[];
  /** Grid column span (of 12) per variant. */
  sizes: Partial<Record<Variant, number>>;
  minCols: number;
  /** 1 (glanceable) .. 5 (needs many precise interactions). */
  interactionCost: number;
  /** Entity types this widget can be filtered by. */
  filterable: string[];
}

export interface DictionaryEntry {
  value: string;
  label: string;
  aliases: string[];
}

export interface DomainConfig {
  id: string;
  name: string;
  defaultIntent: string;
  intents: IntentDef[];
  widgets: WidgetMeta[];
  /** canonical term → variants that should be read as it ("declined" → "failure"). */
  synonyms: Record<string, string[]>;
  /** entity type → dictionary (banks, methods, merchants…). */
  dictionaries: Record<string, DictionaryEntry[]>;
}

// ---------------------------------------------------------------------------------------------
// Signals
// ---------------------------------------------------------------------------------------------

export interface DeviceSignal {
  deviceClass: DeviceClass;
  width: number;
  height: number;
  pointer: 'fine' | 'coarse';
  orientation: 'portrait' | 'landscape';
}

export interface AccessibilitySignal {
  reducedMotion: boolean;
  highContrast: boolean;
}

export interface UrgencySignal {
  /** 0 = calm, 1 = full incident. */
  level: number;
  tags: string[];
  reason: string;
}

export interface Signals {
  device: DeviceSignal;
  accessibility: AccessibilitySignal;
  urgency: UrgencySignal;
}

// ---------------------------------------------------------------------------------------------
// Layout spec (the contract between engine and renderer)
// ---------------------------------------------------------------------------------------------

export const ScoreBreakdownSchema = z.object({
  widgetId: z.string(),
  relevance: z.number(),
  urgency: z.number(),
  preference: z.number(),
  deviceFit: z.number(),
  total: z.number(),
  reasons: z.array(z.string()),
});
export type ScoreBreakdown = z.infer<typeof ScoreBreakdownSchema>;

export const SpecComponentSchema = z.object({
  widgetId: z.string(),
  variant: VariantSchema,
  span: z.number().int().min(1).max(12),
  rank: z.number().int().min(1),
  score: z.number(),
  pinned: z.boolean(),
});
export type SpecComponent = z.infer<typeof SpecComponentSchema>;

export const ZoneSpecSchema = z.object({
  id: z.string(),
  label: z.string(),
  description: z.string().optional(),
  components: z.array(SpecComponentSchema),
});
export type ZoneSpec = z.infer<typeof ZoneSpecSchema>;

export const LayoutSpecSchema = z
  .object({
    version: z.literal(1),
    id: z.string(),
    domain: z.string(),
    intent: z.string(),
    intentLabel: z.string(),
    modifiers: z.array(z.string()),
    title: z.string(),
    subtitle: z.string(),
    navigation: z.object({
      mode: NavModeSchema,
      items: z.array(z.object({ id: z.string(), label: z.string(), count: z.number().int() })),
    }),
    density: DensitySchema,
    zones: z.array(ZoneSpecSchema).min(1),
    tray: z.array(z.object({ widgetId: z.string(), hidden: z.boolean(), score: z.number() })),
    filters: z.array(EntitySchema),
    controls: z.array(
      z.object({ id: z.string(), label: z.string(), shortcut: z.string().optional() }),
    ),
    accessibility: z.object({
      fontScale: z.number().min(0.8).max(2),
      minTarget: z.number().int().min(24).max(64),
      highContrast: z.boolean(),
      reducedMotion: z.boolean(),
      linear: z.boolean(),
    }),
    announcement: z.string(),
    explain: z.object({
      confidence: z.number(),
      source: z.string(),
      query: z.string(),
      matchedTerms: z.array(z.string()),
      signals: z.array(z.object({ name: z.string(), value: z.string(), effect: z.string() })),
      scores: z.array(ScoreBreakdownSchema),
    }),
  })
  .superRefine((spec, ctx) => {
    // Every widget may appear at most once across zones + tray.
    const seen = new Set<string>();
    const all = [
      ...spec.zones.flatMap((z) => z.components.map((c) => c.widgetId)),
      ...spec.tray.map((t) => t.widgetId),
    ];
    for (const id of all) {
      if (seen.has(id))
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `Duplicate widget ${id}` });
      seen.add(id);
    }
    if (spec.navigation.mode === 'stepper' && spec.navigation.items.length < 1) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Stepper navigation needs steps' });
    }
  });
export type LayoutSpec = z.infer<typeof LayoutSpecSchema>;

// ---------------------------------------------------------------------------------------------
// Preference model (learning)
// ---------------------------------------------------------------------------------------------

export const PreferenceModelSchema = z.object({
  version: z.literal(1),
  /** intent → widgetId → log-weight. '*' is the global (all-intents) bucket. */
  weights: z.record(z.record(z.number())),
  pinned: z.record(z.array(z.string())),
  hidden: z.record(z.array(z.string())),
  /** token → intent → boost added to resolver scores (learned from corrections). */
  phrases: z.record(z.record(z.number())),
  votes: z.record(z.object({ up: z.number(), down: z.number() })),
});
export type PreferenceModel = z.infer<typeof PreferenceModelSchema>;
