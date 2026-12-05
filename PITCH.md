# Pitch

## 30 seconds

> Dashboards are static, but work isn't. A payments-ops analyst chasing a UPI failure spike needs a different interface than one reconciling settlements or briefing the CEO, and a different one again on a phone or with low vision. **MorphOps** turns what you're trying to do into a validated layout spec. You can type a sentence, or let it notice a live spike or the panels you keep drilling into. The whole console restructures: navigation becomes a step-by-step workflow, the right panels lead, the rest fold away, and the root cause is computed, not guessed. Every decision is explainable, every morph can be undone, and it learns from your feedback. The engine is a domain-agnostic SDK; payments is just the first customer.

## Likely judge questions

**How is this different from responsive design?**
Responsive design changes *size* based on the *viewport*. MorphOps changes *structure* based on the *task*. The same desktop screen becomes a sidebar dashboard, a four-step investigation, a keyboard queue, split panes or a single-column brief. Information hierarchy (which panel leads), navigation (sidebar → stepper → queue), interaction sequence (step 1 → 4), density, and controls (A/R/E shortcuts, bulk actions, print) all change. The device is one of five signals, not the whole story.

**How does it scale?**
The engine (`src/morph-engine/`) is pure TypeScript with no UI dependency. A new product writes a `DomainConfig`: intents, widget metadata, vocabulary. We ship a second domain (a support desk) to prove it, with tests. The output is plain JSON with a Zod schema, so it can be generated server-side, cached, logged, A/B-tested, or rendered by any framework. Per query, the resolver is O(vocabulary) and scoring is O(widgets): microseconds, not model calls.

**What if intent detection is wrong?**
Four safety nets. (1) Below 50% confidence it asks with chips instead of guessing, and remembers your choice for that phrase. (2) The live preview shows the detected intent *before* you press Enter. (3) 👎 lowers that phrase→intent link and the lead panels. (4) The Timeline restores any previous layout in one click. Live signals never force a morph unless you opt in to auto-morph.

**What about privacy of behaviour data?**
Everything is local by default. The preference model is a small JSON object in the browser's `localStorage`, readable in the **Learned** tab, forgettable item by item or all at once. We store weights, not click logs (only the last two minutes of interactions are kept in memory for suggestions). There is no login and no tracking. The optional LLM resolver sends only the typed sentence, and only if an operator configures a key.

**Is the root cause real?**
Yes. It groups the failures in the anomalous window by bank × method × error code, compares each segment against its own 7-day baseline, and ranks by excess failures with z-scores and lift. Ask about the morning window and the same code finds a different incident. The data is synthetic, but the analysis is computed live.

**Who would pay for this?**
- *Payment companies and banks' ops teams*: mean-time-to-resolution is money. Every minute of a UPI outage is failed revenue and support tickets.
- *Internal-tools and BI platforms* (the dashboard builders): an SDK or plug-in that makes any dashboard intent-adaptive. Priced per seat or per configured domain.
- *Regulated industries with accessibility obligations*: composable accessibility modes for existing dashboards.

**Why build your own animation and charts instead of libraries?**
Partly circumstance: the build environment was offline. But it's also deliberate. The FLIP animator is ~150 lines we fully understand. It handles shared elements, resizing, stagger, ghost-out-to-tray and reduced motion, and it ships with no extra dependency.

**What's next?**
Server-side preference sync and team defaults, learned priors by role and time of day, a visual DomainConfig editor, and morph analytics that show which layouts lead to faster resolution.
