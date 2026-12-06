# Demo video script (3:00, word for word)

The submission form allows up to **5 minutes**. This script runs **3:00**, which leaves a buffer.

**Setup before recording**
- Run `npm run build && npm run start` (or use https://morphops.vercel.app), Chrome at 1440×900, dark theme, browser zoom 100%.
- Open a fresh profile or clear site data so no learned preferences exist (or Inspector → Learned → *Reset all learning*).
- Tabs ready: `/` (landing) · `/console?at=16:30&speed=1` · `/benchmark` (e.g. https://morphops.vercel.app/console?at=16:30&speed=1).
- A ready-made 94-second recording of the guided demo (no voiceover) is in `docs/video/morphops-demo.mp4`; you can narrate over it instead of recording live.
- Record with OBS, Loom or the built-in screen recorder at 1080p. Speak slowly; the captions in the guided demo help you pace.

---

### 0:00 – 0:15 · The problem (landing page, hero visible)

> “Every ops dashboard looks the same whatever you're doing. Watching traffic, chasing a failure spike, triaging fraud, reconciling settlements: same twenty widgets, same sidebar. People rebuild the right interface in their heads, one tab at a time. MorphOps rebuilds it for them.”

### 0:15 – 0:30 · The engine, on a different domain (mini-morph on the landing page)

*Click “Which tickets are about to breach SLA?”, then “Back to the team overview”.*

> “Under the hood is a morph engine. Intent goes in, a validated layout spec comes out. This little console is a support desk, not payments: same engine, different config file. Watch the navigation switch from a sidebar to a stepper.”

### 0:30 – 1:55 · Guided demo (click **Play 90-second demo**, narrate over the captions)

| Time | On screen (caption) | Say |
|---|---|---|
| 0:30 | 1/12 A static dashboard | “This is our payments ops console for UPI, cards and netbanking. All data is synthetic and seeded. Right now it's the generic overview.” |
| 0:37 | 2/12 Live signal | “A simulated live stream feeds a statistical monitor: a p-chart against a 7-day baseline. I'm fast-forwarding the clock.” |
| 0:40 | 3/12 Ask, don't force | “The failure rate just crossed its computed threshold. MorphOps doesn't hijack the screen. It asks. Auto-morph is opt-in.” |
| 0:45 | 4/12 Real-time transformation | “Accept, and the whole console restructures into a four-step investigation. Panels travel and resize, and the irrelevant ones fold into a tray. Nothing is deleted.” |
| 0:52 | 5/12 Root cause | “Step two, root cause, computed live. Failures are grouped by bank, method and error code and ranked by excess over each segment's baseline. HDFC UPI remitter-bank timeouts, with most of those payments failing against a normal rate well under one percent.” *(Read the exact figures on screen.)* |
| 0:59 | 6/12 Related events | “Step three ranks operational events by time overlap and entity match. The bank's own status notice rises to the top.” |
| 1:05 | 7/12 Resolution | “Step four: act. Marking the incident records its computed impact.” |
| 1:11 | 8/12 Feedback → adaptation | “Feedback is learned. I hide one panel and promote another, and that updates a stored preference model.” |
| 1:20 | 9/12 Accessibility intent | “Accessibility is an intent too. ‘I have low vision’ composes with the current task: bigger text and targets, fewer panels, linear flow, and every change announced to screen readers.” |
| 1:28 | 10/12 Device morph | “Device is a signal. On a phone, the same task becomes a single column with touch-sized targets.” |
| 1:35 | 11/12 Explainable by design | “And everything is inspectable: the detected intent, confidence, signals, each panel's score, and the raw layout spec, validated with Zod.” |
| 1:48 | 12/12 Your turn | *(let it finish)* |

### 1:55 – 2:25 · Prove it's computed, not scripted (`/console?at=16:30&speed=1`)

*Press Ctrl+K and type slowly: “investigate failures between 10am and 11am”. Pause on the live preview, then press Enter and click step 2.*

> “Typing a goal shows the detected intent, confidence and entities live. Here's a different question: the morning. Same code, different answer: State Bank UPI network errors. The root cause is computed from the data, not hard-coded.”

*Open **Why this layout?** for two seconds.*

> “Every panel's score is relevance times urgency times learned preference times device fit.”

### 2:25 – 2:45 · Measured, not claimed (`/benchmark`)

*Click **Run robot** on Static, then on MorphOps; show the results table.*

> “Same task in a conventional dashboard and in MorphOps, counted by instrumented listeners. On this run it's nine actions versus four, and the static robot even knew the answer in advance. Judges can run it themselves.”

> (Read the numbers actually on screen; they are measured live.)

### 2:45 – 3:00 · Close on learning (`/console`, Inspector → **Learned**)

> “And it keeps adapting. Everything it learned is listed here, and you can forget any item. Signals in, a validated layout out, an interface that learns. That's MorphOps.”

---

**If something goes wrong while recording:** the guided demo has **Next** and **Exit** buttons, the clock can be paused, and `/console?at=14:10&speed=60` replays the spike within ~20 seconds.
