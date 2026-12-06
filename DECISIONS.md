# Decisions log

Every judgment call made while building MorphOps autonomously, and why.

## Process and environment

1. **Stack changed from Next.js + Framer Motion + Zustand + cmdk + Recharts to React 19 + esbuild + hand-written equivalents.**
   The build machine had no access to the npm registry. React 19, Zod, TypeScript, esbuild, tsx, Prettier and Playwright were already installed; Next.js, Framer Motion, Zustand, cmdk, Recharts, Vitest and ESLint were not. Writing a Next.js app that could not be compiled or run before the deadline was too risky. With what *was* installed, every feature has been built, type-checked, unit-tested and exercised in a real browser.
   What replaced what:
   - Framer Motion `layout`/`layoutId` → `src/app/lib/flip.ts`, a FLIP animator on the Web Animations API with shared elements, resizing, stagger, ghost-out and reduced motion.
   - Zustand → `src/app/lib/store.ts` (~30 lines on `useSyncExternalStore`).
   - cmdk → `src/app/components/CommandPalette.tsx` (combobox ARIA, arrow keys, live intent preview).
   - Recharts → `src/app/charts/Charts.tsx` (SVG line, sparkline, bar list, heatmap, meter).
   - Next.js routing and API routes → a tiny history router plus `api/*.mjs` (Vercel functions, also served by `scripts/serve.mjs`).
   - Vitest → `node:test` run through `tsx` (same `describe`/`it` style).
   - ESLint → `tsc` with `strict`, `noUnusedLocals`, `noUnusedParameters` and `noImplicitReturns`, plus a Prettier check (`npm run lint`).
   This is also a better story for "Technical implementation": the motion system and the engine are ours and fully explainable.
2. **React types:** `@types/react` was not installed, so `src/types/react-shim.d.ts` provides strict typings for the hooks, events and components we use (intrinsic HTML attributes are permissive). To switch to the official types later: `npm i -D @types/react @types/react-dom` and delete the shim.
3. **No lockfile is committed.** It could not be generated offline. `npm install` creates one. Dependency ranges are conservative.
4. **Tailwind was not used.** The Tailwind v4 CLI and PostCSS plugin weren't installed. A hand-written token-based stylesheet (`src/styles/app.css`) gives a more distinctive look and keeps density and accessibility scaling in CSS variables driven by the spec.
5. **Name kept as MorphOps.** It is short, says "morphing ops console" and is easy to say in a pitch.

## Product and engine

6. **Intents are config, not code.** Intents, zones, controls and widget metadata live in `src/domains/payments/config.ts`. A second domain (`support-desk`) proves the engine is domain-agnostic. It runs live on the landing page and in tests.
7. **Accessibility is a modifier intent, not a task.** “I have low vision” keeps you in the current task and reshapes it (font ×1.25, 48 px targets, ≤ 6 panels, linear navigation, high contrast). This matches the brief: accessibility composes with any intent.
8. **Confidence formula:** `0.65 × min(1, top/0.45) + 0.35 × margin over runner-up`. Below 0.5 we show clarification chips instead of guessing. The thresholds were calibrated on ~20 probe phrases (see `tests/engine.test.ts`).
9. **Entity-only queries** (“HDFC UPI since 2pm”) apply to the current task but still ask which task you mean.
10. **Bare clock times 1–7 without am/pm are read as pm** (“since 2” → 14:00). In an ops context afternoon is far more likely. This is documented in `entities.ts`.
11. **Tiering:** relevance must clear an intent's `minRelevance` *and* the widget must fit one of the intent's zones, otherwise it goes to the tray. The tray is never empty-handed: you can pin anything back.
12. **Learning is explicit log-space weights.** It is not a black-box model. Each event maps to a documented update: promote ±0.5, thumbs ±0.15/−0.25, implicit +0.04 capped at +0.4, and reorder computes exactly the lift needed to reproduce your order. This makes "what it learned" listable and forgettable item by item.
13. **Never force a morph.** Live incidents show a banner. Auto-morph is an opt-in toggle. Behavioural suggestions are a dismissible chip, snoozed for 60 s after "×".
14. **Rollback re-composes from the stored inputs** (intent, modifiers, entities) instead of replaying a stale spec. A restored layout therefore respects current device and accessibility signals.

## Data

15. **Volume:** ~3,900 simulated payments per day over 30 days (~110k). That is more than the brief's "~20k", because a 20k dataset leaves only a handful of payments in the incident segment, too few for a statistically meaningful root cause (z-test). Today and yesterday are kept at row level. The 28 days before are rolled up into 15-minute aggregates (like a warehouse would), which keeps browser memory small. Generation takes ~0.2 s.
16. **Every minute has its own seed (date + minute).** History and the live stream share one generator, any minute regenerates identically, and jumping the clock backwards rebuilds today deterministically.
17. **Simulated clock.** The console opens at 14:06 IST today at 20× speed. The demo incident begins at 14:05 and the p-chart monitor crosses its threshold around 14:15–14:30 (≈ 30–70 s of real time). URL overrides (`?at=15:10&speed=60`) and a pause/speed control make demos reproducible. The clock is clearly labelled “sim”.
18. **Two injected incidents** (SBI UPI network errors 10:15–10:50; HDFC UPI remitter timeouts 14:05–15:45). Root-cause analysis finds whichever window you ask about, which shows it is computed rather than hard-coded. The analytics never read the scenario config.
19. **Root-cause window selection:** an *ongoing* anomaly wins; otherwise the window with the most excess failures. Other anomalous windows are listed with a ready-to-type query.
20. **Alert threshold = p-chart control limit** (pooled 7-day rate for that time of day + 3 standard errors for the current window size). An earlier "mean + 3σ of daily rates" version was too noisy at low volume.
21. **Merchants are fictional; banks are real names** (the brief asks for realistic Indian banks). Every screen and doc labels the data synthetic, and the incidents and notices are fictional.
22. **UPI MDR is 0** in the synthetic fee table, which reflects Indian P2M UPI practice. The fee-mismatch scenario is on Axis Bank netbanking (1.5% applied vs 1.2% contracted).
23. **Fraud risk** is a logistic over seven explainable signals, σ(2.2·Σ − 3.4), with a queue threshold of 0.70. Rings are injected as card-testing probes followed by high-value payments from a new device.

## UX

24. **Mission-control aesthetic:** near-black blue base, one marigold accent (a nod to India and to cockpit warning lights), and semantic status colours. Bricolage Grotesque, IBM Plex Sans and JetBrains Mono.
25. **Device preview selector** (Auto / Desktop / Tablet / Phone) feeds a device *signal* to the engine. Judges on a laptop can see the phone morph; real phones get it automatically.
26. **The benchmark robot's static path is a lower bound.** It already knows the answer and only performs the minimum UI steps needed to *see* bank, method and error code. The MorphOps robot accepts the live banner. Both paths are printed on the page. Time for robot runs mostly reflects action count (fixed 600 ms pace), which the page says.
27. **No Lighthouse score is claimed.** It could not be run on the build machine. Measures taken: one static bundle (≈134 kB gzipped JS), virtualised table, memoised analytics and no layout thrash outside morphs.
28. **Optional LLM:** only intent, confidence and modifiers come from the model. Entities always come from the deterministic extractors, so exact time ranges and amounts never depend on an LLM.

## Final polish (submission day)

29. **Stricter root-cause bar:** a segment must have z ≥ 4, at least 4 excess failures and at least 20% of the window's excess. With dozens of segments tested, the earlier 3σ bar sometimes named a tiny blip (e.g. on a calm full-day range) as a root cause.
30. **Readable windows:** ranges that span a day print as “yesterday” or “the selected period” instead of “00:00–00:00”. The executive narrative and KPIs only compare with last week for the unfiltered live view.
31. **Fresh command bar per open:** the palette remounts on every open, and Ctrl/⌘+K always opens (Esc closes), so text from the previous command can never leak into the next one.
32. **Morph confirmation pill** (“Morphed: Overview → Investigate failures · stepper · 9 panels”) is decorative and `aria-hidden`; screen readers get the `aria-live` announcement instead.
33. **Static-host build** (`npm run build:static`): relative asset URLs and `#console` routes for hosts with no SPA rewrites. Vercel uses the normal build with path routes.
34. **README visuals are reproducible:** charts are drawn from `docs/data/readme-data.json`, which `scripts/docs/export-data.ts` computes with the app's own code for a fixed date and time.

