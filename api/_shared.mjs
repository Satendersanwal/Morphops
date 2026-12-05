// Optional server routes shared by `npm run start` (scripts/serve.mjs) and Vercel functions.
// Without ANTHROPIC_API_KEY everything still works: the client uses the offline resolver.
import { z } from 'zod';

const RequestSchema = z.object({
  text: z.string().min(1).max(500),
  intents: z
    .array(
      z.object({
        id: z.string(),
        kind: z.enum(['task', 'modifier']),
        label: z.string(),
        description: z.string(),
      }),
    )
    .min(1)
    .max(30),
});

const ResultSchema = z.object({
  intent: z.string(),
  confidence: z.number().min(0).max(1),
  modifiers: z.array(z.string()).default([]),
});

export const llmEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY);

async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body; // Vercel pre-parses JSON
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(body));
}

/** Ask an LLM to classify the request into the given intent ids. Strict JSON, Zod-validated. */
export async function resolveWithLlm(text, intents) {
  const catalog = intents
    .map((i) => `- ${i.id} (${i.kind}): ${i.label} — ${i.description}`)
    .join('\n');
  const prompt =
    `Classify an operations-console user's request into exactly one task intent, plus any modifier intents that apply.\n` +
    `Intents:\n${catalog}\n\nRequest: ${JSON.stringify(text)}\n\n` +
    `Reply with ONLY a JSON object: {"intent": "<task id>", "confidence": <0..1>, "modifiers": ["<modifier id>", ...]}`;
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5',
      max_tokens: 120,
      messages: [{ role: 'user', content: prompt }],
    }),
    signal: AbortSignal.timeout(3500),
  });
  if (!r.ok) throw new Error(`LLM HTTP ${r.status}`);
  const j = await r.json();
  const textOut = (j.content ?? []).map((c) => c.text ?? '').join('');
  const match = textOut.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('No JSON in LLM output');
  const parsed = ResultSchema.parse(JSON.parse(match[0]));
  const ids = new Set(intents.map((i) => i.id));
  if (!ids.has(parsed.intent)) throw new Error('Unknown intent from LLM');
  return { ...parsed, modifiers: parsed.modifiers.filter((m) => ids.has(m)) };
}

export async function handleApi(req, res, url) {
  try {
    if (url.pathname === '/api/health') return send(res, 200, { ok: true, llm: llmEnabled() });
    if (url.pathname === '/api/resolve' && req.method === 'POST') {
      if (!llmEnabled()) return send(res, 404, { error: 'LLM resolver not configured' });
      const body = RequestSchema.parse(await readJson(req));
      return send(res, 200, await resolveWithLlm(body.text, body.intents));
    }
    return send(res, 404, { error: 'Not found' });
  } catch (e) {
    // Any failure → the client falls back to the deterministic resolver.
    return send(res, 502, { error: e instanceof Error ? e.message : 'error' });
  }
}
