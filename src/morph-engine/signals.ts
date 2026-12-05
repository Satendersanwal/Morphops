/**
 * Signal helpers: device classification and implicit-intent detection from behaviour.
 * Pure functions — the host app feeds them raw observations.
 */
import { tagOverlap } from './prioritizer.ts';
import type { DeviceSignal, DomainConfig, Signals } from './types.ts';

export function classifyDevice(
  width: number,
  height: number,
  coarsePointer: boolean,
): DeviceSignal {
  const deviceClass = width < 640 ? 'phone' : width < 1024 ? 'tablet' : 'desktop';
  return {
    deviceClass,
    width: Math.round(width),
    height: Math.round(height),
    pointer: coarsePointer ? 'coarse' : 'fine',
    orientation: width >= height ? 'landscape' : 'portrait',
  };
}

export function defaultSignals(overrides: Partial<Signals> = {}): Signals {
  return {
    device: classifyDevice(1440, 900, false),
    accessibility: { reducedMotion: false, highContrast: false },
    urgency: { level: 0, tags: [], reason: '' },
    ...overrides,
  };
}

export interface InteractionRecord {
  widgetId: string;
  at: number;
}

export interface BehaviourSuggestion {
  intent: string;
  count: number;
  reason: string;
}

/**
 * If the user keeps working with widgets that belong to another intent (≥ threshold
 * interactions inside the window), suggest morphing to that intent. Never forces it.
 */
export function inferFromBehaviour(
  history: InteractionRecord[],
  domain: DomainConfig,
  currentIntent: string,
  now: number,
  { windowMs = 90_000, threshold = 3 } = {},
): BehaviourSuggestion | null {
  const recent = history.filter((h) => now - h.at <= windowMs);
  if (recent.length < threshold) return null;
  const tally = new Map<string, { score: number; count: number }>();
  for (const h of recent) {
    const w = domain.widgets.find((x) => x.id === h.widgetId);
    if (!w) continue;
    for (const intent of domain.intents) {
      if (intent.kind !== 'task' || intent.id === domain.defaultIntent) continue;
      const fit = Math.max(w.intents[intent.id] ?? 0, tagOverlap(w.tags, intent.tags));
      if (fit < 0.6) continue;
      const t = tally.get(intent.id) ?? { score: 0, count: 0 };
      tally.set(intent.id, { score: t.score + fit, count: t.count + 1 });
    }
  }
  const best = [...tally.entries()].sort((a, b) => b[1].score - a[1].score)[0];
  if (!best || best[0] === currentIntent || best[1].count < threshold) return null;
  const def = domain.intents.find((i) => i.id === best[0])!;
  return {
    intent: best[0],
    count: best[1].count,
    reason: `${best[1].count} of your last interactions were with panels for ${def.gerund} (within ${Math.round(windowMs / 1000)}s)`,
  };
}
