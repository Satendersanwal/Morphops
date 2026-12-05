# SUMMARY: read this first (Dev)

## What was built

**MorphOps**, an intent-adaptive payments-ops console on a domain-agnostic **Morph Engine**. Everything in the brief's must-have list works. So do all the should-haves (fraud queue, reconciliation split view, executive summary, benchmark page, guided demo, landing mini-morph) and most nice-to-haves (voice input, optional LLM resolver, a Playwright e2e test, a second domain config).

Verified on the build machine:
- `npm run build` ✓ · 45/45 unit tests ✓ · `tsc` strict typecheck ✓ · Prettier check ✓.
- Browser e2e happy path (9 checks) ✓ with no console errors.
- The guided demo runs end to end in ~83 s.
- The benchmark robots complete correctly: 9 actions (static) vs 4 (MorphOps).
- Screenshots were checked at 375 px (phone), 768 px (tablet) and 1440/1600 px (desktop), in dark and light themes.

## What changed from your prompt, and why (details in DECISIONS.md)

1. **No Next.js, Framer Motion, Zustand, cmdk, Recharts, Vitest or ESLint.** The build machine could not download npm packages, so I used what was installed: React 19, TypeScript, Zod, esbuild, tsx, Prettier and Playwright. I wrote the animation engine (`src/app/lib/flip.ts`), store, command palette and charts myself. All of it is explained in LEARN.md. `npm install` on your machine fetches the few dependencies normally.
2. **Type-checking uses a small React typings shim** (`src/types/react-shim.d.ts`) because `@types/react` wasn't available. Optional upgrade: `npm i -D @types/react @types/react-dom`, delete the shim, run `npm run typecheck`, and fix anything it flags (only `typecheck` is affected; the build doesn't depend on it).
3. **The dataset is ~110k simulated payments, not ~20k.** Roughly 20k left too few payments in the incident segment for a meaningful statistical root cause.
4. **The submission form needs a PPT and a ≤ 5-minute video**, which your prompt didn't list. I made a 13-slide deck with real screenshots (https://claude.ai/artifact/PpyBNuCEACYCgRaHQdhpfc) and kept the video script at 3:00.

## What's incomplete or honest caveats

- **Not run on your machine or on Vercel yet.** No lockfile could be generated offline, so the first `npm install` creates one. If anything fails, the fix is almost certainly a version range in `package.json`.
- **Fonts** load from Google Fonts. On the build machine they were blocked, so screenshots use the fallback font (Inter). On your machine and on Vercel they will load.
- **No Lighthouse score is claimed.** It couldn't be run here. The bundle is ≈134 kB gzipped JS.
- **LLM resolver untested against the real API** (no key here). The app never needs it.
- **Learning is per-browser** (`localStorage`). There are no accounts, by design.
- README screenshot slots are placeholders (`docs/screens/*.png`). Add your own, or reuse the ones in the deck.

## How to run

```bash
cd morphops
npm install
npm run build
npm run start        # http://localhost:3000
```

`npm test` (unit) · `npm run e2e` (needs `npx playwright install chromium` once) · `npm run dev` (watch mode on :5173).

## What to show judges first (in this order)

1. **`/` → “Play 90-second demo”.** All six WD-02 capabilities in ~83 s, driving the real app.
2. **`/console?at=16:30` → ⌘K → “investigate failures between 10am and 11am”.** The root cause changes (SBI instead of HDFC), which proves it is computed.
3. **“Why this layout?” → Spec JSON.** The machinery.
4. **`/benchmark` → Run robot on both lanes.** Measured numbers.
5. **Hide or pin a panel, then Inspector → Learned → Forget.** Adaptation you can undo.

Handy URL: `/console?at=14:10&speed=60` makes the live spike arrive within ~20 s.

## Checklist: what you must do manually

- [ ] Unzip, `npm install && npm run build && npm run start`, and click through `/`, `/console`, `/benchmark`.
- [ ] `git remote add origin https://github.com/<you>/morphops.git && git push -u origin main`. The repo already has commits; keep it public or give the judges access.
- [ ] Deploy on Vercel: Import the repo; `vercel.json` handles build, output and rewrites. Open the deployed `/console` once.
- [ ] Record the video with DEMO_SCRIPT.md (3:00; the limit is 5:00). Upload it to YouTube (unlisted) or Drive with “Anyone with the link”.
- [ ] Deck: open the MorphOps deck, fill the three links on the last slide, export as **PowerPoint or PDF**, upload to Google Drive, share as “Anyone with the link: Viewer”.
- [ ] Fill the form using SUBMISSION.md: Registration ID, Project ID (check your email; I put `SNH-WD-02` as a guess), email, mobile, and the three links.
- [ ] Skim LEARN.md (30 min) so you can explain every part.
