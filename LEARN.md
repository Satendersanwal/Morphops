# LEARN.md: understand MorphOps in 30 minutes

This is a plain-language tour so you can explain every part to judges. Read it top to bottom with the code open.

---

## 1. The one-sentence idea (2 min)

A **sentence or a signal** goes in, a **Layout Spec** (validated JSON) comes out, and React draws *only* what the spec says. Feedback changes the weights used to build the next spec.

```
Signals → Intent Resolver → Task Plan → Prioritizer → Layout Spec (Zod) → Renderer → Feedback → (weights)
```

## 2. Map of the code (3 min)

| Folder / file | What it is | Say this to a judge |
|---|---|---|
| `src/morph-engine/` | The SDK. Pure TypeScript, no React. | "This folder is the product. The console is one customer of it." |
| `types.ts` | Zod schemas: `LayoutSpecSchema`, `IntentResultSchema`, `PreferenceModelSchema`; the `DomainConfig` and `WidgetMeta` interfaces. | "The spec is a contract, validated at runtime." |
| `text.ts` | normalise → join phrases → synonyms → stem. | "Deterministic NLU preprocessing." |
| `entities.ts` | Time, ₹ amount and dictionary extractors. | "We pull out banks, methods, times and amounts." |
| `resolver.ts` | TF-IDF cosine against each intent, confidence, clarification. | "Offline intent detection, no API key." |
| `prioritizer.ts` | `relevance × urgency × preference × deviceFit`. | "Every panel gets a score with reasons." |
| `composer.ts` | Tiering, zones, navigation, accessibility → spec. | "This builds the layout." |
| `learning.ts` | Feedback events → weight updates; `describeModel`, `forget`. | "Learning is transparent and reversible." |
| `signals.ts` | Device classification; behaviour → suggested intent. | "Implicit intent." |
| `src/domains/payments/config.ts` | 5 task intents + 1 modifier, 27 widgets with metadata, synonyms, dictionaries. | "Swap this file and the engine serves another product." |
| `src/domains/support-desk/config.ts` | A second, unrelated domain. | "Proof that it's domain-agnostic." |
| `src/data/` | Seeded generator, analytics, root cause, fraud, reconciliation. | "Every number is computed from synthetic transactions." |
| `src/app/state.ts` | App store + actions: `morph`, `runCommand`, `feedback`, `tick`. | "Glue between live signals, the engine and React." |
| `src/app/components/Workspace.tsx` | The renderer. | "No layout logic in React, only the spec." |
| `src/app/lib/flip.ts` | The morph animation. | "Our own shared-layout animation engine." |

## 3. How a command becomes a layout (7 min)

Example: you type **“investigate HDFC UPI failures since 2pm”** and press Enter.

**Step 1: tokenise** (`text.ts`). Lowercase, strip punctuation, map synonyms, stem:

```
"investigate HDFC UPI failures since 2pm"
→ tokens: ["investigate", "hdfc", "upi", "failure", "since", "2pm"]
   ("hdfc" scores nothing because no intent mentions banks; "since 2pm" is also parsed as a time entity)
```

`"failures"`, `"declined"` and `"errors"` all map to the canonical token `failure` through the synonym table in the domain config.

**Step 2: entities** (`entities.ts`). Regexes and dictionaries find:

```json
[{ "type": "bank", "value": "HDFC" }, { "type": "method", "value": "UPI" },
 { "type": "time", "label": "since 2pm", "range": { "start": <14:00 IST>, "end": <now> } }]
```

**Step 3: score intents** (`resolver.ts`). Each intent has a "document" built from its label, keywords (×3) and example sentences. We compute TF-IDF vectors and cosine similarity:

```ts
const idf = Math.log((nIntents + 1) / (docFreq + 0.5));   // rare words matter more
score(intent) = cosine(queryVector, intentVector) + learnedPhraseBoost
confidence = 0.65 * min(1, top / 0.45) + 0.35 * (top - second) / top
```

If `confidence < 0.5`, we show **clarification chips**. Picking one calls `applyFeedback({type: 'correction'})`, so next time that phrase leans to your choice. That is learning in intent detection, not just in layout.

**Step 4: task plan** (`config.ts`). The `investigate` intent says: `navigation: 'stepper'`, zones *Failed transactions → Root cause → Related events → Resolution*, at most 9 panels, `minRelevance` 0.45.

**Step 5: prioritise** (`prioritizer.ts`). For each of the 27 widgets:

```ts
relevance  = max(widget.intents[intent], tagOverlap(widget.tags, intent.tags) * 0.8) (+0.08 if filterable by your entities)
urgency    = 1 + 0.6 * liveLevel        // only for widgets tagged with the live incident tags
preference = e^(learned weight), clamped to [0.25, 3]
deviceFit  = penalties for wide widgets on phones, fiddly widgets on touch or in accessibility mode
total      = relevance * urgency * preference * deviceFit
```

**Step 6: compose** (`composer.ts`). Sort by (pinned, score). Keep the top N that clear `minRelevance` and fit a zone; the rest go to the **tray**. Put each widget in the zone whose tags fit it best. The top widget of each zone is **expanded**, the others **compact**. Phones and accessibility force span 12 and linear navigation. Then:

```ts
return LayoutSpecSchema.parse(spec);   // Zod: throws if the spec is malformed
```

**Step 7: render** (`Workspace.tsx`). A `switch` on `spec.navigation.mode` picks the frame (sidebar, stepper, queue, split, single column). Each `SpecComponent` becomes a card with `gridColumn: span N` and its variant. That is all React does.

**Step 8: animate** (`flip.ts`). Just before the state update we `capture()` every `[data-morph-id]` element's rect and clone it. After React commits, `play()` runs:
- the element still exists → animate from the old position and size to the new one (*it travels*);
- the element is new → fade and rise in, staggered;
- the element is gone → its clone fades out where it was, drifting toward the tray.

## 4. Where the live signal comes from (4 min)

- `src/data/generate.ts` generates every **minute** from its own seed (`hash(date, minute)`). The console's 1-second `tick()` extends today up to the simulated clock, so history and the "stream" are the same code path.
- `src/data/analytics.ts → failureRateSeries()` computes a 30-minute rolling failure rate every 15 minutes and a **p-chart control limit**:

```ts
threshold = p̄ + 3 * sqrt(p̄ * (1 - p̄) / n)   // p̄ = pooled 7-day rate for this time of day; n = current window size
```

- `liveStatus()` flags a breach and sets the urgency level. `state.ts` shows the banner. If auto-morph is on, it morphs.

## 5. How root cause is really computed (4 min)

`rootCause()` in `analytics.ts`:
1. Find the anomalous window: contiguous breaches of the threshold. An ongoing one wins; otherwise the one with the most excess.
2. For every segment in `bank`, `method`, `errorCode`, `merchant`, `city` and their combinations (bank×method, bank×method×errorCode, …):
   - `baseline` = the same segment's failure rate over the trailing 7 days (or the same segment outside the window today);
   - `expected = n × baseline`, `excess = failures − expected`, `z = excess / sqrt(n·p·(1−p))`, `lift = rate / baseline`.
3. Keep the significant segments: z ≥ 4, at least 4 excess failures, and at least 20% of the window's excess. Dozens of segments are tested, so the bar is stricter than 3σ to keep one-off blips out. Start from the one that explains the most excess and **drill down** to a more specific child while it still explains ≥ 60% of its parent's excess and is at least as significant.

The result: *"HDFC Bank × UPI × Remitter bank timeout explains ~100% of excess failures … 82% failed vs a 0.24% baseline"*. Ask about the morning (“investigate failures between 10am and 11am”) and the **same code** finds the SBI incident. That is the proof it isn't hard-coded.

## 6. How learning works (4 min)

`learning.ts` stores weights in log space per intent and widget:

| Event | Update |
|---|---|
| Promote / demote | ±0.5 (≈ ×1.65 / ×0.61) |
| Pin / hide | forced into the workspace / into the tray for that task |
| 👍 / 👎 on a layout | ±0.15 / −0.25 on the lead panels (and 👎 lowers the phrase→intent link) |
| Implicit interaction | +0.04, capped at +0.4 so clicks can't hijack the layout |
| Drag to reorder | computes the exact log-lift needed so your order is reproduced next time |
| Clarification pick | phrase tokens → +0.25 towards the chosen intent |

Everything is persisted in `localStorage` (`morphops:v1:prefs`), validated with Zod on load, and listed in **Learned** with **Forget** buttons. The tests prove the effect: e.g. *"demote measurably lowers future scores; forget() restores them"*.

## 7. Questions you might get (and the file to show)

- *"Show me the spec."* → Inspector → **Spec JSON**, or `composer.ts`.
- *"Is the root cause fake?"* → `analytics.ts → rootCause()`, then ask about the morning window live.
- *"What if the intent is wrong?"* → the clarification threshold, 👎 (lowers the phrase link) and the Timeline **Restore** button.
- *"Does it work for another product?"* → the landing page mini-morph (support desk) and `tests/engine.test.ts → domain-agnostic engine`.
- *"Why no Framer Motion?"* → DECISIONS.md #1. Then show `flip.ts`: a FLIP animator in ~150 lines.

## 8. Commands to remember

```bash
npm install && npm run build && npm run start   # http://localhost:3000
npm test                                        # 45 unit tests
npm run e2e                                     # browser happy path
```

Demo URLs: `/console?at=14:10&speed=60` (watch the spike arrive) · `/console?at=16:30` (incident already over) · `/benchmark`.
