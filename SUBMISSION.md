# Submission form: ready-to-paste text

The SNH'26 submission form (snh.hiringspectov.com/submission) has 11 required fields. The text below matches them. A longer version of each section follows for documentation.

---

## Form fields

**Registration ID:** `<your SNH'26 registration ID>`

**Project ID:** `SNH-WD-02` *(check your confirmation email in case a different project ID was issued)*

**Full Name:** Aditya Singh

**Email ID:** `<your registered email>`

**Mobile Number:** `<10-digit Indian mobile number>`

**Problem Statement**

> Most web apps have static layouts, but the optimal interface changes with the user's task, device, screen space, interaction history, urgency, workflow and accessibility needs. In payments operations this is acute: the same 20-widget dashboard is used to watch traffic, chase a UPI failure spike, triage fraud, reconcile settlements and brief leadership. Users rebuild the right interface in their heads through tabs and filters, which slows incident response and excludes users on phones or with accessibility needs. (SNH-WD-02 “WebMorph: Interfaces That Reconfigure Around User Intent”.)

**Proposed Solution**

> MorphOps is an intent-adaptive payments operations console built on a domain-agnostic Morph Engine. Signals go in: a typed or spoken goal, repeated interactions, a live failure spike detected by a statistical monitor, the device, and accessibility needs. An offline intent resolver (TF-IDF + synonym lexicon + entity extraction for banks, methods, times and ₹ amounts) detects the task, and asks with clarification chips when unsure. A prioritizer scores every widget as relevance × urgency × learned preference × device fit. A composer emits a Zod-validated Layout Spec (zones, order, variants, navigation mode, density, controls, accessibility), and React renders only that spec, with a FLIP animation so panels visibly travel, resize and re-rank.
>
> Each task gets a structurally different interface. The overview is a dense sidebar dashboard. Failure investigation is a stepper (Failed transactions → Root cause → Related events → Resolution) with a root cause computed from the data by segment lift and z-scores. Fraud review is a keyboard queue (A/R/E). Settlement reconciliation is a split view with mismatches first and bulk actions. The executive summary is a low-density narrative where every figure is computed. Accessibility (“I have low vision”) composes with any task: larger text and targets, fewer panels, linear navigation, aria-live announcements. Phones get a real single-column morph.
>
> Feedback (👍/👎, pin, hide, promote, drag-to-reorder, clarification picks) updates a transparent stored preference model that measurably changes future layouts. A “Why this layout?” inspector shows the intent, confidence, entities, signals, per-widget score breakdowns and the raw spec, and a Morph Timeline offers one-click rollback. A built-in benchmark runs the same task in a static dashboard and in MorphOps and counts real clicks, navigations and time. All data is synthetic and seeded, and the app works fully offline with no API key.

**Technologies Used**

> TypeScript (strict), React 19, Zod (runtime validation of layout specs, preference model and LLM output), esbuild, a custom FLIP animation engine on the Web Animations API, hand-built SVG charts and command palette, CSS design tokens (dark and light, density and accessibility scaling), node:test + tsx (45 unit tests), Playwright (end-to-end test), Vercel (static hosting + optional serverless LLM route). Optional: Anthropic API for an LLM intent resolver with deterministic fallback. Development was assisted by an AI coding assistant (Claude); see the AI disclosure in the README.

**PPT (Drive Link):** `<upload MorphOps-deck.pdf (or .pptx) to Google Drive → Share → “Anyone with the link: Viewer” → paste link>`

**GitHub / Source Code Repository Link:** https://github.com/Satendersanwal/Morphops

**Live demo (mention in Proposed Solution or the PPT):** https://morphops.vercel.app

**Demo Video:** `<YouTube (unlisted) or Drive link, ≤ 5 minutes; follow DEMO_SCRIPT.md>`

---

## Longer versions (if the form or judges ask for more detail)

### Project title
MorphOps: interfaces that reorganise around what you're trying to do.

### Key features
1. Offline intent detection with live confidence, entity chips and clarification chips; optional voice input.
2. Implicit intent from behaviour (“Looks like you're investigating failures — morph?”) and live urgency (a p-chart failure monitor offers incident mode; auto-morph is opt-in).
3. Five structurally different workspaces: sidebar overview, investigation stepper, fraud queue, reconciliation split view, executive single column.
4. A root cause computed from data (bank × method × error code, baseline comparison, lift and z-score, drill-down), related events ranked by time and entity overlap, and resolution actions that change state.
5. Prioritisation: relevance × urgency × preference × device fit; primary panels expanded, others compact, the rest in a tray (never deleted).
6. Real-time FLIP morph animation (shared elements travel and resize, leaving panels ghost out to the tray); reduced-motion aware.
7. Feedback and learning: thumbs, pin, hide, promote and demote, drag-to-reorder, clarification picks; a “Learned” panel with forget and reset; a Morph Timeline with rollback.
8. Accessibility as a composable intent, plus a genuine mobile morph and a device-preview signal.
9. Explainability: a “Why this layout?” score table and a live Layout Spec JSON view.
10. A benchmark page with instrumented static-vs-MorphOps runs (robot or human), and a guided 90-second demo that drives the real app.

### Technical architecture / workflow
`Signals → Intent Resolver → Task Plan → Prioritizer → Layout Spec (Zod) → Renderer → Feedback → (weights)`.
The engine (`src/morph-engine/`) is pure TypeScript with no UI dependency; a domain is a config file (intents, widget metadata, vocabulary, dictionaries). A second domain (support desk) runs on the landing page to prove it is domain-agnostic. The renderer draws only the spec. The data layer generates every simulated minute from its own seed, so history and the live stream share one generator.

### AI / model / dataset details
- **Dataset:** fully synthetic and seeded (mulberry32 PRNG keyed by date + minute). Roughly 3,900 simulated payments per day over 30 days (~110k), across 10 Indian banks, UPI, cards, netbanking and wallets, 12 fictional merchants and 12 cities. Injected, discoverable scenarios: an SBI UPI network-error blip (10:15–10:50) and an HDFC UPI remitter-timeout incident (14:05–15:45); fraud rings (card-testing probes followed by high-value payments from new devices); settlement-file perturbations (missing credits, a mis-applied fee rate, duplicates, unknown credits). The analytics never read the scenario config; they discover the scenarios from the transactions.
- **Models:** no ML model is required. Intent detection is deterministic (TF-IDF cosine + synonym lexicon + regex and dictionary entity extraction). Fraud risk is an explainable logistic score over seven computed signals. The alert threshold is a statistical p-chart.
- **Optional LLM:** if `ANTHROPIC_API_KEY` is set, a server route asks an Anthropic model for `{intent, confidence, modifiers}` as strict JSON validated with Zod; any failure falls back to the deterministic resolver. Entities always come from the deterministic extractors.
- **AI assistance during development:** this project was built with significant assistance from an AI coding assistant (Anthropic's Claude), for code, tests and documentation. All design decisions are documented in DECISIONS.md and the code is explained in LEARN.md.
- **Third-party libraries:** React, React DOM and Zod (runtime); esbuild, TypeScript, tsx, Prettier and Playwright (development). Fonts: Bricolage Grotesque, IBM Plex Sans and JetBrains Mono (Google Fonts, SIL OFL).
