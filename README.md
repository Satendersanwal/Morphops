# MorphOps

**Interfaces that reorganise around what you're trying to do.**

MorphOps is an intent-adaptive operations console for an Indian digital-payments company (UPI, cards, netbanking, wallets). Tell it what you're doing, or let it infer the task from your behaviour and from live signals, and the whole interface restructures. Information hierarchy, navigation, interaction sequence, density and controls all change. It is not just responsive resizing.

The console is the showcase. The product is the **Morph Engine**, a framework-agnostic TypeScript engine that turns *signals + intent* into a **validated Layout Spec** (JSON). Any renderer can draw that spec. Point it at a different domain config and it works unchanged. The landing page runs it on a support-desk domain to prove the point.

> SpectoV National Hackathon 2026 · Web Development · **SNH-WD-02 “WebMorph: Interfaces That Reconfigure Around User Intent”** · individual entry.
>
> **All data is synthetic.** It is generated in the browser from a seeded PRNG. No real payments, customers or bank systems are involved. Bank names are used only for realism. The incidents, notices and settlement files are fictional.

---

## The problem

Ops dashboards are static. A payments-ops analyst sees the same 20 widgets whether they're watching traffic at 10 am, chasing a UPI failure spike at 2 pm, triaging fraud, or reconciling settlements. Each task needs a different interface: a different first panel, a different order of steps, different controls, different density. On a phone, or with low vision, it needs a different one again. Today people rebuild that interface in their heads, one tab and filter at a time.

## Who it's for

Payment-operations engineers, support leads, finance/settlement teams, fraud analysts, and the executives who want a one-page summary.

## The solution

```
Signals → Intent Resolver → Task Plan → Prioritizer → Layout Spec (Zod) → Renderer → Feedback → (weights)
```

| Stage | What it does | Where |
|---|---|---|
| **Signals** | Command bar text (⌘K / Ctrl+K, optional voice). Behaviour: repeated drilling into panels. Live urgency: a p-chart monitor on a simulated stream. Device: width, pointer, orientation. Accessibility: `prefers-reduced-motion`, `prefers-contrast`, or an in-app “I have low vision”. | `src/app/state.ts`, `src/morph-engine/signals.ts` |
| **Intent resolver** | Offline NLU with no API key: normalisation → synonym lexicon → light stemming → TF-IDF cosine against intent “documents”. Extracts entities: time ranges (“since 2pm”, “last 7 days”), ₹ amounts (“above ₹5,000”, “2 lakh”), banks, methods, merchants, cities. Below 50% confidence it asks with clarification chips, and remembers your pick. | `src/morph-engine/resolver.ts`, `entities.ts`, `text.ts` |
| **Task plan** | Each intent declares a navigation mode, density, zones (steps / panes / sections), controls and limits. Modifiers (accessibility) compose with any task. | `src/domains/payments/config.ts` |
| **Prioritizer** | `score = relevance × urgency × learned preference × device fit`, per widget, with reasons. | `src/morph-engine/prioritizer.ts` |
| **Layout Spec** | Top widgets get hierarchy (expanded variant, wide span, first slot). Mid widgets are compact. The rest fold into a tray and are never deleted. Validated by `LayoutSpecSchema` (Zod). | `src/morph-engine/composer.ts`, `types.ts` |
| **Renderer** | React draws *only* the spec. A hand-written FLIP animator makes panels travel, resize and re-rank, and fades leaving panels into the tray. | `src/app/components/Workspace.tsx`, `src/app/lib/flip.ts` |
| **Feedback** | 👍/👎 per layout. Pin, hide, promote, demote and drag-to-reorder per panel. Clarification picks and implicit interactions also count. Each event is a transparent weight update, persisted in `localStorage`. A Timeline offers one-click rollback. | `src/morph-engine/learning.ts` |

### How it maps to the six required WD-02 capabilities

| WD-02 capability | Where to see it (≤ 3 min) | How it works |
|---|---|---|
| **Intent detection** | ⌘K → type “investigate HDFC UPI failures since 2pm”. The intent, its confidence bar and entity chips update live as you type. A vague query (“hmm the numbers”) gets clarification chips. Repeatedly clicking failure panels produces a “Looks like you're investigating failures — morph?” chip. | TF-IDF resolver + entity extractors + behaviour inference (`inferFromBehaviour`) + live p-chart monitor |
| **Dynamic UI generation** | Each intent yields a structurally different spec: **sidebar** (overview), **stepper** (investigate), **queue** (fraud), **split** (reconciliation), **single-column** (executive / accessibility / phone). The **Spec JSON** tab shows the live object. | `composeLayout()` → Zod-validated `LayoutSpec` → spec-only renderer |
| **Component prioritisation** | **Why this layout?** lists every widget's relevance × urgency × preference × device-fit score. Primary panels are expanded, the rest compact, and low scorers go to the tray. | `scoreWidgets()` + tiering in the composer |
| **Task-specific navigation** | Investigate becomes *Failed transactions → Root cause → Related events → Resolution* with `[`/`]` keys. Fraud is one case at a time with **A / R / E / J / K**. Reconciliation is mismatches first with expected/settled panes. | Intent `navigation` + `zones` + `controls` |
| **Real-time interface transformation** | Let the simulated clock run, or use the guided demo. The failure rate crosses its computed threshold, a banner offers to morph, and panels animate into the new arrangement. | Simulated stream (`extendToday`), `liveStatus()` p-chart, FLIP animator |
| **User feedback & adaptation** | Hide or pin a panel, rate a layout 👎, or drag to reorder. The **Learned** tab lists each preference with *Forget*. The **Timeline** tab shows every morph with *Restore*. | `applyFeedback()` → persisted preference model → next `compose()` |

## Features

- **Five task workspaces** that differ in structure, not just filtering:
  - **Overview**: 20 dense panels with sidebar navigation.
  - **Investigate failures**: a 4-step workflow with a *really computed* root cause. Failures in the anomalous window are grouped by bank × method × error code and ranked by excess over each segment's 7-day baseline, with lift and z-scores. Related events are ranked by time overlap × entity match. The resolution step (retry, notify the bank, mark incident, export CSV) changes app state.
  - **Fraud review**: a keyboard-first queue with an explainable logistic risk score built from velocity, amount vs usual, new device, failed probes, location spread, night-time and merchant risk.
  - **Settlement reconciliation**: a real ledger ↔ bank-file join that classifies missing credits, amount and fee-rate mismatches, duplicates and unknown credits, with bulk resolve, dispute and export.
  - **Executive summary**: low density, four big numbers, and a narrative where every figure is computed. Print-ready (`P`).
- **Accessibility mode** composes with any task: 1.25× text, 48 px targets, at most 6 panels, linear navigation, high contrast. Every morph is announced via `aria-live`. Turn it on with “I have low vision”, “keyboard only” or “make text bigger”.
- **Compound intents.** “investigate HDFC UPI failures since 2pm” pre-filters every widget. Filters are removable chips.
- **Mobile is a real morph.** Single column, at most 8 panels, wide or high-effort widgets down-ranked, a compact stepper, a bottom-sheet command bar and a floating action button. A device-preview selector shows the phone and tablet morphs on a desktop.
- **Explainability.** *Why this layout?*, *Spec JSON*, *Learned* and *Timeline* tabs.
- **Live stream** with pause, speed (1×–120×) and URL control (`/console?at=15:10&speed=60`).
- **Guided 90-second demo** (≈83 s). It drives the real app, which also makes it the recording path for the video.
- **Benchmark page** (`/benchmark`). The same task runs in a conventional static dashboard and in MorphOps. Actions, navigations, keystrokes and time are counted by listeners on the arena. A robot can run either path, or you can.
- **Optional LLM resolver** (`ANTHROPIC_API_KEY`). A server route asks a model for `{intent, confidence, modifiers}` in strict JSON validated with Zod. Any failure falls back to the offline resolver. Entities always come from the deterministic extractors.
- Dark and light themes, loading, empty and error states (per-widget error boundary), and print styles.

## Architecture

```mermaid
flowchart LR
  subgraph Signals
    T[Command bar / voice]
    B[Behaviour: interactions]
    L[Live stream → p-chart monitor]
    D[Device: width · pointer]
    A[Accessibility: media queries · “low vision”]
  end
  T --> R[Intent Resolver<br/>TF-IDF + entities<br/>+ learned phrase boosts]
  B --> S[Behaviour inference]
  R --> P[Task Plan<br/>nav mode · zones · controls]
  S --> P
  P --> Z[Prioritizer<br/>relevance × urgency × preference × device]
  L --> Z
  D --> Z
  A --> P
  Z --> C[Composer → Layout Spec]
  C --> V{Zod validation}
  V --> X[React renderer<br/>+ FLIP animator]
  X --> F[Feedback<br/>👍👎 · pin · hide · reorder · corrections]
  F --> M[(Preference model<br/>localStorage)]
  M --> R
  M --> Z
```

```
src/
  morph-engine/        Pure TypeScript SDK (no React, no DOM) — the product
  domains/payments/    Showcase config: intents, 27 widgets, vocabulary, dictionaries
  domains/support-desk/ Second domain proving the engine is domain-agnostic
  data/                Seeded generator, analytics, root cause, fraud scoring, reconciliation
  app/                 React renderer, FLIP animator, command bar, inspector, views
tests/                 45 unit tests (node:test)
e2e/                   Playwright happy-path script
api/                   Optional LLM resolver routes (Vercel functions + local server)
```

## Tech stack and why

| Choice | Why |
|---|---|
| **TypeScript (strict)** | The engine is a contract-heavy SDK. Strict types plus `noUnusedLocals` act as our lint. |
| **React 19** | The renderer. It is only a projection of the Layout Spec. |
| **Zod** | Runtime validation of the Layout Spec, the persisted preference model and LLM output. |
| **esbuild** | Sub-second production builds, one static bundle, no framework lock-in. |
| **Hand-written FLIP animator** (Web Animations API) | Shared-layout morphs (travel, resize, ghost-out) without a dependency. It is ~150 lines and fully explainable, and it respects reduced motion. |
| **Hand-written SVG charts, command palette, virtualised table and store** | Small, accessible and themeable. The store is ~30 lines on `useSyncExternalStore`. |
| **node:test + tsx**, **Playwright** | Unit tests for the engine and data, plus one browser happy path. |
| **Plain CSS with design tokens** | A “mission control” theme with dark and light modes, density and accessibility scaling through CSS variables. |

Fonts: Bricolage Grotesque (display), IBM Plex Sans (UI), JetBrains Mono (data), from Google Fonts with local fallbacks.

## Run it locally (Node ≥ 20)

```bash
npm install
npm run build
npm run start          # → http://localhost:3000
```

Other scripts: `npm run dev` (watch mode on :5173), `npm test` (45 unit tests), `npm run e2e` (browser happy path; needs `npx playwright install chromium` once), `npm run typecheck`, `npm run lint`.

No environment variables are required. See `.env.example` for the optional LLM resolver.

Useful URLs: `/` landing · `/console` · `/console?at=15:10&speed=60` (start the simulated clock mid-incident) · `/benchmark`.

## Deploy to Vercel

1. Push the repo to GitHub.
2. In Vercel: **Add New → Project → Import** the repo. The included `vercel.json` sets the build command (`npm run build`), the output directory (`dist`) and the SPA rewrites. Leave the framework preset on **Other**.
3. (Optional) Add `ANTHROPIC_API_KEY` under **Settings → Environment Variables** to enable the LLM resolver. `api/*.mjs` deploy as serverless functions automatically.
4. Deploy, then open `/`, `/console` and `/benchmark`.

## Screenshots

> Replace with your own captures (e.g. from the guided demo).

| Overview (sidebar, dense) | Investigate → Root cause (stepper) | Fraud review (queue) |
|---|---|---|
| `docs/screens/overview.png` | `docs/screens/root-cause.png` | `docs/screens/fraud.png` |

| Reconciliation (split) | Executive (single column) | Phone morph | Why this layout? |
|---|---|---|---|
| `docs/screens/recon.png` | `docs/screens/exec.png` | `docs/screens/phone.png` | `docs/screens/why.png` |

## Scalability & feasibility

- **The engine is an SDK.** `src/morph-engine/` has no React or DOM dependency. A new dashboard supplies a `DomainConfig` (intents, widget metadata, synonyms, dictionaries) and gets a resolver, a prioritizer, a validated spec and a learning loop. `src/domains/support-desk/` is a second domain that works with zero engine changes, and is covered by tests.
- **Spec-driven rendering.** The Layout Spec is plain JSON with a Zod schema, so it can be produced server-side, cached, A/B-tested, logged for analytics, or rendered by another framework (Vue, native mobile).
- **Server-side resolver option.** `api/resolve.mjs` shows the pattern: an LLM or a fine-tuned classifier behind the same schema, with the deterministic resolver as the always-available fallback.
- **Multi-tenant.** Per-tenant `DomainConfig` plus per-user preference models keyed by tenant and user. The model is small, inspectable JSON, so syncing it to a backend is straightforward.
- **Performance.** The resolver is O(vocabulary) per query and the prioritizer is O(widgets). Analytics are memoised by data version and filters. The failure table is virtualised. The production bundle is 428 kB minified (≈134 kB gzipped).

## Limitations (honest)

- The data is synthetic. The incidents, the bank notices and the bank settlement files are generated or authored for the demo. The analytics that find them (root cause, related-event ranking, reconciliation, fraud scoring) are real computations and do not read the scenario config.
- Retries are simulated: the outcome per payment comes from a seeded PRNG.
- The offline NLU is lexical (TF-IDF + synonyms). It handles paraphrase within its vocabulary, and the clarification chips plus learned phrase boosts cover the rest. The optional LLM route improves coverage.
- Learning is per-browser (`localStorage`). There is no account system by design ("no login required").
- Behaviour inference is heuristic: ≥ 3 interactions in 90 s with widgets that belong to another intent.
- The benchmark robot follows a fixed minimal path. Use **Try it yourself** for human numbers.
- Not yet measured with Lighthouse on a deployed URL. Fonts load from Google Fonts, so offline machines fall back to system fonts.

## Roadmap

Server-persisted preference models and team-level defaults · learned intent priors from time of day and role · a visual DomainConfig editor · OpenTelemetry-style morph analytics (which layouts lead to faster resolution) · Vue and React Native renderers for the same spec.

## AI, third-party and data disclosure

- **AI coding assistance:** this project was built with significant help from an AI coding assistant (Anthropic's Claude) for code generation, testing and documentation. The participant reviewed it and can explain every part (see `LEARN.md`).
- **Runtime AI:** none by default. The intent resolver is deterministic and offline. An optional LLM resolver (Anthropic API) runs only if `ANTHROPIC_API_KEY` is set.
- **Libraries:** React, React DOM, Zod (runtime); esbuild, TypeScript, tsx, Prettier, Playwright (development).
- **Data:** a fully synthetic, seeded dataset (~110k simulated payments over 30 days). There are no external datasets.

## License

MIT
