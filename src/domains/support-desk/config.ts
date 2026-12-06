/**
 * A second, unrelated domain — a customer-support desk — used on the landing page's live
 * mini-morph and in tests. It proves the Morph Engine is domain-agnostic: no engine code
 * changes, only this config.
 */
import type { DomainConfig, WidgetMeta } from '../../morph-engine/index.ts';

const widget = (
  id: string,
  title: string,
  tags: string[],
  intents: Record<string, number>,
  span = 4,
): WidgetMeta => ({
  id,
  title,
  description: title,
  tags,
  intents,
  dataDeps: ['tickets'],
  variants: ['expanded', 'regular', 'compact', 'collapsed'],
  sizes: { expanded: Math.max(span, 6), regular: span, compact: 4 },
  minCols: 3,
  interactionCost: 1,
  filterable: ['priority', 'channel', 'time'],
});

export const supportDomain: DomainConfig = {
  id: 'support',
  name: 'Support desk',
  defaultIntent: 'home',
  intents: [
    {
      id: 'home',
      label: 'Team overview',
      gerund: 'the team overview',
      description: 'Queues, SLAs and satisfaction at a glance.',
      kind: 'task',
      keywords: ['overview', 'dashboard', 'team', 'home'],
      examples: ['show the team overview', 'back to dashboard'],
      navigation: 'sidebar',
      density: 'compact',
      zones: [
        { id: 'queues', label: 'Queues', tags: ['queue', 'sla'] },
        { id: 'quality', label: 'Quality', tags: ['csat', 'trend'] },
      ],
      tags: ['queue', 'sla', 'csat'],
      maxVisible: 6,
      maxPrimary: 2,
      primaryVariant: 'regular',
      minRelevance: 0,
    },
    {
      id: 'breach',
      label: 'Rescue SLA breaches',
      gerund: 'rescuing SLA breaches',
      description: 'Tickets about to breach → owner → reply.',
      kind: 'task',
      keywords: ['sla', 'breach', 'overdue', 'late', 'urgent', 'escalation'],
      examples: [
        'which tickets are about to breach sla',
        'show overdue urgent tickets',
        'rescue late tickets',
      ],
      navigation: 'stepper',
      density: 'regular',
      zones: [
        { id: 'at-risk', label: 'At risk', tags: ['sla'] },
        { id: 'owner', label: 'Owner', tags: ['agents'] },
        { id: 'reply', label: 'Reply', tags: ['reply'] },
      ],
      tags: ['sla', 'agents', 'reply'],
      maxVisible: 6,
      maxPrimary: 3,
      minRelevance: 0.4,
    },
    {
      id: 'quality',
      label: 'Coach on quality',
      gerund: 'quality coaching',
      description: 'Low-CSAT conversations and coaching notes.',
      kind: 'task',
      keywords: ['csat', 'quality', 'coach', 'unhappy', 'complaints', 'satisfaction'],
      examples: [
        'why are customers unhappy',
        'review low csat conversations',
        'coach agents on quality',
      ],
      navigation: 'single-column',
      density: 'comfortable',
      zones: [{ id: 'quality', label: 'Quality', tags: ['csat'] }],
      tags: ['csat', 'trend'],
      maxVisible: 3,
      maxPrimary: 2,
      minRelevance: 0.4,
    },
  ],
  widgets: [
    widget('open-tickets', 'Open tickets', ['queue'], { home: 0.9 }),
    widget('sla-risk', 'About to breach', ['sla', 'queue'], { home: 0.8, breach: 1 }, 6),
    widget('agents', 'Agent load', ['agents', 'queue'], { home: 0.6, breach: 0.85 }),
    widget('macro-reply', 'Suggested reply', ['reply'], { breach: 0.8 }),
    widget('breach-timer', 'Minutes to breach', ['sla', 'trend'], { home: 0.5, breach: 0.9 }),
    widget('customer-history', 'Customer history', ['reply', 'csat'], {
      breach: 0.7,
      quality: 0.6,
    }),
    widget('csat-trend', 'CSAT trend', ['csat', 'trend'], { home: 0.7, quality: 1 }, 6),
    widget('low-csat', 'Unhappy conversations', ['csat'], { home: 0.3, quality: 0.95 }),
  ],
  synonyms: {
    breach: ['breaching', 'breached', 'overdue', 'late', 'about to breach'],
    csat: ['satisfaction', 'unhappy', 'angry', 'complaint', 'complaints', 'rating'],
    overview: ['dashboard', 'home'],
  },
  dictionaries: {
    priority: [
      { value: 'P1', label: 'Urgent', aliases: ['urgent', 'p1'] },
      { value: 'P2', label: 'High', aliases: ['high priority', 'p2'] },
    ],
    channel: [
      { value: 'email', label: 'Email', aliases: ['email'] },
      { value: 'chat', label: 'Chat', aliases: ['chat', 'whatsapp'] },
    ],
  },
};
