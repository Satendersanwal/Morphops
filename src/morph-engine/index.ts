/**
 * Morph Engine — public API.
 *
 *   Signals → Intent Resolver → Task Plan → Prioritizer → Layout Spec (Zod) → Renderer → Feedback
 *
 * Framework-agnostic: no React, no DOM. Give it a DomainConfig and it works for any dashboard.
 */
import { composeLayout, type ComposeInput } from './composer.ts';
import { buildResolverIndex, resolveIntent, type ResolveOptions } from './resolver.ts';
import { tokenize } from './text.ts';
import type { DomainConfig, IntentResult, LayoutSpec } from './types.ts';

export * from './types.ts';
export { composeLayout, validateLayoutSpec, type ComposeInput } from './composer.ts';
export { buildResolverIndex, resolveIntent, CLARIFY_THRESHOLD } from './resolver.ts';
export { extractEntities, startOfLocalDay, formatINR, type Clock } from './entities.ts';
export { scoreWidgets, tagOverlap } from './prioritizer.ts';
export {
  applyFeedback,
  describeModel,
  emptyModel,
  forget,
  loadModel,
  STEP,
  type FeedbackEvent,
  type LearnedItem,
} from './learning.ts';
export {
  classifyDevice,
  defaultSignals,
  inferFromBehaviour,
  type InteractionRecord,
  type BehaviourSuggestion,
} from './signals.ts';
export { tokenize, buildLexicon } from './text.ts';

export interface MorphEngine {
  domain: DomainConfig;
  resolve(text: string, opts: ResolveOptions): IntentResult;
  compose(input: Omit<ComposeInput, 'domain'>): LayoutSpec;
  tokens(text: string): string[];
}

export function createMorphEngine(domain: DomainConfig): MorphEngine {
  const index = buildResolverIndex(domain);
  return {
    domain,
    resolve: (text, opts) => resolveIntent(text, domain, index, opts),
    compose: (input) => composeLayout({ ...input, domain }),
    // Tokenizer bound to this domain's lexicon (used for learned phrase boosts).
    tokens: (text) => [...new Set(tokenize(text, index.lexicon))],
  };
}
