<div align="center">

<img src="public/favicon.svg" width="72" alt="MorphOps logo" />

# MorphOps

### Interfaces that reorganise around what you're trying to do.

**Type a goal, hit a live incident, or just keep clicking: the whole console restructures.**
Hierarchy, navigation, interaction sequence, density and controls change, not just the breakpoints.

[![Live demo](https://img.shields.io/badge/▶_live_demo-morphops.vercel.app-ffc23d?style=for-the-badge)](https://morphops.vercel.app/)
[![Demo video](https://img.shields.io/badge/🎬_demo_video-94_s-1b2531?style=for-the-badge)](docs/video/morphops-demo.mp4)

![TypeScript strict](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)
![Zod](https://img.shields.io/badge/specs-Zod_validated-3068b7)
![Tests](https://img.shields.io/badge/tests-45_unit_+_e2e-3ddc97)
![No API key](https://img.shields.io/badge/API_keys_needed-0-ffc23d)
![Data](https://img.shields.io/badge/data-100%25_synthetic-7d8d9e)

**SpectoV National Hackathon 2026 · Web Development · SNH-WD-02 “WebMorph”**

</div>

<p align="center">
  <img src="docs/morph.gif" width="100%" alt="MorphOps morphing live: a dense overview becomes a 4-step incident investigation, then a fraud queue, a reconciliation split view and an executive summary" />
  <br/><sub>Real recording, no editing: overview → live incident → root cause → fraud queue → reconciliation → executive summary → back.</sub>
</p>

<p align="center">
  <b>🌐 Live:</b> <a href="https://morphops.vercel.app/">morphops.vercel.app</a> ·
  <a href="https://morphops.vercel.app/console">/console</a> ·
  <a href="https://morphops.vercel.app/benchmark">/benchmark</a> ·
  <b>🎬</b> <a href="docs/video/morphops-demo.mp4">94-second demo video</a>
</p>

---

## 📝 Description

**MorphOps** is an intent-adaptive operations console for an Indian digital-payments company (UPI, cards, netbanking, wallets), built for **SNH-WD-02 “WebMorph: Interfaces That Reconfigure Around User Intent”**.

Instead of one static dashboard for every job, MorphOps works out what the user is trying to do. They can type it (“investigate HDFC UPI failures since 2pm”), let a live failure spike signal it, or MorphOps can notice the panels they keep drilling into. It then rebuilds the whole interface for that task:

- **Overview** → a dense 20-panel dashboard with a sidebar
- **Investigate failures** → a 4-step workflow: *Failed transactions → Root cause → Related events → Resolution*, with the root cause **computed from the data**
- **Fraud review** → a keyboard-first queue, one case at a time (A / R / E)
- **Settlement reconciliation** → split panes, mismatches first, bulk actions
- **Executive summary** → four big numbers and a narrative where every figure is computed
- **Accessibility** (“I have low vision”) and **phones** → simpler, larger, linear layouts that compose with any task

Under the hood, a domain-agnostic **Morph Engine** (pure TypeScript) turns *signals → intent → task plan → scored widgets* into a **Zod-validated Layout Spec**, and React renders only that spec, with FLIP animation so panels visibly travel, resize and re-rank. Feedback (👍/👎, pin, hide, reorder, clarification picks) updates a transparent preference model that changes future layouts. **Why this layout?**, **Timeline** and **Spec JSON** views make every decision inspectable and undoable.

It runs fully offline with **no API key**, on **synthetic, seeded data**, and the same engine powers a second, unrelated domain (a support desk) to prove it generalises.

---

## ⚡ The 30-second version

A payments-ops analyst chasing a **UPI failure spike** needs a different screen from one **reconciling settlements** or **briefing the CEO**, and a different one again on a **phone** or with **low vision**. Most dashboards show the same 20 widgets anyway.

MorphOps turns *what you're trying to do* into a **validated Layout Spec** (JSON), and React draws only that spec. The intent can come from a sentence, a live signal or your behaviour. Panels **travel, resize and re-rank** into a task-shaped workspace. The root cause is **computed from the data**, every decision is **explainable**, every morph can be **undone**, and the layout **learns from your feedback**.

The console is the showcase. The product is the **Morph Engine**: a framework-agnostic TypeScript SDK that any dashboard can adopt by writing one config file.

> All data is **synthetic**, generated in your browser from a seeded PRNG. No real payments, customers or bank systems are involved.

---

## 🧭 Try it in 60 seconds

| Do this | You'll see |
|---|---|
| Open the **[live demo](https://morphops.vercel.app/)** → **Play 90-second demo** | All six WD-02 capabilities, driving the real app (no video, no fake data) |
| Console → <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>K</kbd> → `investigate HDFC UPI failures since 2pm` | Live intent, confidence and entity chips, then a 4-step investigation pre-filtered to your words |
| Same box → `investigate failures between 10am and 11am` | A **different** root cause (SBI) from the same code, which proves it isn't hard-coded |
| `I have low vision` | Accessibility composes with your current task: bigger, simpler, linear, announced |
| Click 👎, hide a panel, drag one up | Inspector → **Learned** lists what changed and lets you forget it |
| `/benchmark` → **Run robot** on both lanes | Clicks, navigations and time, counted by instrumentation |

---

## 🎯 The six WD-02 capabilities, each visible

<table>
<tr>
<td width="50%"><img src="docs/screens/command-bar.png" alt="Command bar showing detected intent, confidence and entity chips"/></td>
<td width="50%"><img src="docs/screens/root-cause.png" alt="Investigation stepper on the computed root-cause step"/></td>
</tr>
<tr>
<td><b>1 · Intent detection.</b> An offline TF-IDF resolver with a synonym lexicon and entity extraction (banks, methods, merchants, cities, “since 2pm”, “above ₹5,000”). Below 50% confidence it asks with chips, and remembers your pick. Behaviour (“looks like you're investigating failures — morph?”) and a live p-chart monitor infer intent too.</td>
<td><b>2 · Dynamic UI generation.</b> Each intent produces a structurally different, <b>Zod-validated Layout Spec</b>: zones, order, variants, spans, navigation mode, density, controls and accessibility flags. The renderer contains no layout logic of its own.</td>
</tr>
<tr>
<td><img src="docs/screens/why-this-layout.png" alt="Why this layout panel with per-widget score breakdowns"/></td>
<td><img src="docs/screens/fraud.png" alt="Fraud review queue with keyboard shortcuts"/></td>
</tr>
<tr>
<td><b>3 · Component prioritisation.</b> <code>score = relevance × urgency × learned preference × device fit</code>, per widget, with reasons. Top panels <b>expand</b>, the next are <b>compact</b>, and the rest fold into a <b>tray</b> without being deleted. <b>Why this layout?</b> shows every number.</td>
<td><b>4 · Task-specific navigation.</b> Sidebar (overview) · 4-step <b>stepper</b> (investigate, <kbd>[</kbd>/<kbd>]</kbd>) · keyboard <b>queue</b> (fraud, <kbd>A</kbd> <kbd>R</kbd> <kbd>E</kbd> <kbd>J</kbd> <kbd>K</kbd>) · <b>split</b> panes (reconciliation) · <b>single column</b> (executive, accessibility, phone).</td>
</tr>
<tr>
<td><img src="docs/screens/overview-incident.png" alt="Overview with the live failure-spike banner offering to morph"/></td>
<td><img src="docs/screens/timeline.png" alt="Morph timeline with restore buttons"/></td>
</tr>
<tr>
<td><b>5 · Real-time transformation.</b> A simulated live stream feeds a p-chart monitor. When the failure rate crosses its <b>computed</b> threshold, a banner <i>asks</i> to morph (auto-morph is opt-in). Our own FLIP animator makes panels travel and resize, and leaving panels ghost out to the tray.</td>
<td><b>6 · Feedback & adaptation.</b> 👍/👎, pin, hide, promote, demote, drag-to-reorder and clarification picks update a stored, inspectable preference model that measurably changes the next layout. A <b>Timeline</b> restores any earlier layout in one click.</td>
</tr>
</table>

---

## 📈 Proof, computed (not claimed)

Every chart below is drawn from numbers the app's own code computes (`npm run docs:assets` regenerates them from `scripts/docs/`).

<img src="docs/charts/failure-rate.png" alt="Failure rate today with the computed p-chart threshold; two anomalous windows are shaded" width="100%"/>

<img src="docs/charts/root-cause.png" alt="Root-cause segments ranked by lift and z-score; HDFC Bank × UPI × Remitter bank timeout highlighted" width="100%"/>

<table>
<tr>
<td width="50%"><img src="docs/charts/scores.png" alt="Prioritizer scores for the investigate intent during the incident"/></td>
<td width="50%"><img src="docs/charts/layouts.png" alt="Panels on screen vs in the tray for each of the five layouts"/></td>
</tr>
</table>

<img src="docs/charts/benchmark.png" alt="Benchmark: 9 actions in a static dashboard vs 4 in MorphOps" width="100%"/>

<sub>Benchmark = robot runs of <code>/benchmark</code> on our build: the static robot already knows the answer, so its 9 actions are a <b>lower bound</b>. Times reflect a fixed 600 ms robot pace. Run it yourself for human numbers.</sub>

---

## 🖼️ The five workspaces

| Overview · sidebar · 20 panels | Investigate · stepper · 9 panels |
|---|---|
| ![Overview](docs/screens/overview-light.png) | ![Resolution step](docs/screens/resolution.png) |
| **Reconciliation · split · mismatches first** | **Executive · single column · print-ready** |
| ![Reconciliation](docs/screens/reconciliation.png) | ![Executive summary](docs/screens/executive.png) |

<table>
<tr>
<td width="56%"><img src="docs/screens/accessibility.png" alt="Accessibility mode: larger text and targets, fewer panels, linear navigation"/></td>
<td width="22%"><img src="docs/screens/phone-overview.png" alt="Phone overview"/></td>
<td width="22%"><img src="docs/screens/phone-root-cause.png" alt="Phone investigation"/></td>
</tr>
<tr>
<td><b>“I have low vision”</b> composes with any task: 1.25× text, 48 px targets, ≤ 6 panels, linear navigation, high contrast, and every morph announced via <code>aria-live</code>.</td>
<td colspan="2"><b>Phones get a real morph</b>: one column, ≤ 8 panels, wide or fiddly widgets down-ranked, a bottom-sheet command bar and a floating action button.</td>
</tr>
</table>

---

## 🧠 How it works

```mermaid
flowchart LR
  subgraph Signals
    T[Command bar / voice]
    B[Behaviour]
    L[Live stream → p-chart]
    D[Device]
    A[Accessibility]
  end
  T --> R[Intent Resolver<br/>TF-IDF · entities · learned boosts]
  B --> S[Behaviour inference]
  R --> P[Task Plan<br/>nav mode · zones · controls]
  S --> P
  A --> P
  P --> Z[Prioritizer<br/>relevance × urgency × preference × device]
  L --> Z
  D --> Z
  Z --> C[Composer → Layout Spec]
  C --> V{Zod}
  V --> X[React renderer + FLIP animator]
  X --> F[Feedback: 👍👎 pin hide reorder corrections]
  F --> M[(Preference model)]
  M --> R
  M --> Z
```

| Stage | In one line | Code |
|---|---|---|
| Intent resolver | normalise → synonyms → stem → TF-IDF cosine vs each intent; confidence = similarity + margin; clarify below 0.5 | [`resolver.ts`](src/morph-engine/resolver.ts), [`entities.ts`](src/morph-engine/entities.ts) |
| Prioritizer | four factors per widget, each with human-readable reasons | [`prioritizer.ts`](src/morph-engine/prioritizer.ts) |
| Composer | tiering → zones → variants/spans → navigation → accessibility → `LayoutSpecSchema.parse()` | [`composer.ts`](src/morph-engine/composer.ts) |
| Learning | explicit log-space weights; reorder computes the exact lift to reproduce your order | [`learning.ts`](src/morph-engine/learning.ts) |
| Root cause | anomalous window → segments vs their own 7-day baseline → excess, lift, z → drill-down | [`analytics.ts`](src/data/analytics.ts) |
| Animation | FLIP on the Web Animations API: travel, resize, stagger, ghost-out, reduced-motion aware | [`flip.ts`](src/app/lib/flip.ts) |

**Domain-agnostic for real.** [`src/domains/support-desk/`](src/domains/support-desk/config.ts) is an unrelated product (a support desk) running on the same engine with zero engine changes. It's the self-playing mini-console on the landing page, and it's covered by tests.

New to the code? **[LEARN.md](LEARN.md)** is a 30-minute guided tour.

---

## 🚀 Run it

```bash
npm install
npm run build
npm run start            # → http://localhost:3000
```

Deployed build: **https://morphops.vercel.app** (Vercel, zero config beyond `vercel.json`).

No environment variables required. Also: `npm run dev` (watch mode) · `npm test` (45 unit tests) · `npm run e2e` (Playwright happy path; `npx playwright install chromium` once) · `npm run typecheck` · `npm run lint` · `npm run build:static` (any static host, e.g. GitHub Pages).

Handy URLs: `/console?at=14:10&speed=60` (watch the spike arrive within ~20 s) · `/console?at=16:30` · `/benchmark`.

**Deploy on Vercel:** import the repo; `vercel.json` sets build, output and SPA rewrites (framework preset: *Other*). Add `ANTHROPIC_API_KEY` only if you want the optional LLM resolver.

**Any static host / GitHub Pages:** `npm run build:static`, then publish `dist/` (it uses `#console` routes and relative assets).

---

## 🧩 Built with

| | Why |
|---|---|
| **TypeScript (strict)** | The engine is a contract-heavy SDK; strict types + unused-code checks act as lint. |
| **React 19** | The renderer is just a projection of the spec. |
| **Zod** | Runtime validation of layout specs, the persisted preference model and LLM output. |
| **esbuild** | One static bundle in under a second; ≈134 kB gzipped JS. |
| **Our own FLIP animator, SVG charts, command palette, virtualised table, 30-line store** | No heavy dependencies, fully explainable, reduced-motion aware. |
| **node:test + tsx · Playwright** | 45 unit tests for the engine and data, plus a browser happy path. |

Fonts: Bricolage Grotesque · IBM Plex Sans · JetBrains Mono.

## 📦 Scalability

- **Engine as SDK:** no UI dependency, so a new dashboard is a `DomainConfig` (intents, widget metadata, synonyms, dictionaries).
- **Spec-driven:** plain JSON, so it can be generated server-side, cached, A/B-tested, logged, or rendered by Vue or React Native.
- **Server resolver option:** [`api/resolve.mjs`](api/_shared.mjs) shows an LLM behind the same schema, with the offline resolver as fallback.
- **Multi-tenant:** per-tenant configs plus per-user preference models (small, inspectable JSON).
- **Cheap at runtime:** the resolver is O(vocabulary) and scoring O(widgets), so microseconds per morph. Analytics are memoised and the long table is virtualised.

## ⚖️ Honest limitations

- The data, the incidents, the bank notices and the bank settlement files are **synthetic**. The analytics that find them are real and never read the scenario config.
- Retries are simulated (seeded outcome per payment).
- The offline NLU is lexical. Clarification chips and learned phrase boosts cover gaps; the optional LLM route widens coverage.
- Learning is per-browser (`localStorage`), with no accounts by design.
- Benchmark robot paths are fixed and printed on the page; use *Try it yourself* for human numbers.

## 🗺️ Roadmap

Server-synced preferences and team defaults · priors by role and time of day · a visual DomainConfig editor · morph analytics (which layouts resolve incidents fastest) · Vue and React Native renderers for the same spec.

## 📚 Docs

[LEARN.md](LEARN.md) (code tour) · [DECISIONS.md](DECISIONS.md) (every judgment call) · [PITCH.md](PITCH.md) (pitch + judge Q&A) · [DEMO_SCRIPT.md](DEMO_SCRIPT.md) (video script) · [Pitch deck (PPTX)](docs/MorphOps-SNH26-Deck.pptx) · [PDF](docs/MorphOps-SNH26-Deck.pdf) · [SUBMISSION.md](SUBMISSION.md) (form text)

## 🤖 AI, third-party & data disclosure

- **AI coding assistance:** built with significant help from an AI coding assistant (Anthropic's Claude) for code, tests and docs. The participant reviewed it and can explain every part (see LEARN.md).
- **Runtime AI:** none by default. The resolver is deterministic and offline. The optional LLM resolver runs only with `ANTHROPIC_API_KEY`.
- **Libraries:** React, React DOM, Zod (runtime); esbuild, TypeScript, tsx, Prettier, Playwright (dev). Charts in this README: Python + matplotlib.
- **Data:** fully synthetic and seeded (~110k simulated payments over 30 days). Bank names are used only for realism; merchants are fictional.

<div align="center"><sub>MIT · Made for SNH’26 by Aditya Singh</sub></div>
