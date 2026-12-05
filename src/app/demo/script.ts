/**
 * Guided 90-second demo. It drives the real app through the same actions a user would take
 * (no pre-recorded video, no fake data): every number on screen is still computed live.
 */
import { MINUTE } from '../../data/model.ts';
import { rootCause } from '../../data/analytics.ts';
import { createStore, useStore } from '../lib/store.ts';
import { navigate } from '../lib/router.ts';
import { markIncident } from '../widgets/investigate.tsx';
import {
  DEFAULT_SPEED,
  SIM_START_MIN,
  feedback,
  initData,
  morph,
  runCommand,
  setSim,
  setStep,
  store,
  type DevicePreview,
} from '../state.ts';

interface DemoState {
  running: boolean;
  step: number;
  total: number;
  caption: string;
  title: string;
}

export const demo = createStore<DemoState>({
  running: false,
  step: 0,
  total: 0,
  caption: '',
  title: '',
});
export const useDemo = <S>(sel: (s: DemoState) => S) => useStore(demo, sel);

let token = 0;
let skip: (() => void) | null = null;

const sleep = (ms: number, t: number) =>
  new Promise<void>((resolve, reject) => {
    const id = setTimeout(() => (t === token ? resolve() : reject(new Error('cancelled'))), ms);
    skip = () => {
      clearTimeout(id);
      t === token ? resolve() : reject(new Error('cancelled'));
    };
  });

async function until(pred: () => boolean, timeout: number, t: number) {
  const start = Date.now();
  while (!pred() && Date.now() - start < timeout) await sleep(250, t);
}

async function typeInto(text: string, t: number) {
  store.set({ paletteOpen: true, paletteSeed: '', clarification: null });
  await sleep(350, t);
  const input = document.querySelector<HTMLInputElement>('.palette input');
  if (!input) return;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  for (let i = 1; i <= text.length; i++) {
    setter.call(input, text.slice(0, i));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(38, t);
  }
  await sleep(700, t);
}

function setDevice(p: DevicePreview, label: string) {
  store.set({ devicePreview: p });
  morph({ trigger: 'demo', keepStep: true, label });
}

interface Step {
  title: string;
  caption: string;
  run: (t: number) => Promise<void>;
}

const STEPS: Step[] = [
  {
    title: 'A static dashboard',
    caption:
      'This is the default overview of a payments ops console: ~20 dense panels and a sidebar. It is what most dashboards look like all the time.',
    run: async (t) => {
      const s = store.get();
      setSim({
        jumpTo: (s.ds?.dayStart ?? 0) + SIM_START_MIN * MINUTE,
        speed: DEFAULT_SPEED,
        paused: false,
      });
      store.set({
        devicePreview: 'auto',
        inspector: null,
        bannerDismissedAt: null,
        incidents: [],
        notified: [],
        retried: {},
      });
      morph({
        intent: 'overview',
        modifiers: [],
        entities: [],
        trigger: 'demo',
        label: 'Demo: overview',
      });
      await sleep(6500, t);
    },
  },
  {
    title: 'Live signal',
    caption:
      'A simulated live stream feeds a statistical monitor (p-chart: 7-day baseline + 3σ). Fast-forwarding the clock…',
    run: async (t) => {
      setSim({ speed: 240 });
      await until(() => Boolean(store.get().live?.breach), 40_000, t);
      setSim({ speed: DEFAULT_SPEED });
      window.scrollTo({ top: 0, behavior: 'smooth' });
      await sleep(1200, t);
    },
  },
  {
    title: 'Ask, don’t force',
    caption:
      'The failure rate crossed its computed threshold. MorphOps proposes a morph instead of hijacking the screen (auto-morph is opt-in).',
    run: async (t) => {
      await sleep(4500, t);
    },
  },
  {
    title: 'Real-time transformation',
    caption:
      'Accepted. The same console restructures into a 4-step workflow: panels travel, resize and re-rank; irrelevant ones fold into the tray — nothing is deleted.',
    run: async (t) => {
      const btn = document.querySelector<HTMLButtonElement>('[data-bench="banner-morph"]');
      if (btn) btn.click();
      else
        morph({
          intent: 'investigate',
          entities: [],
          trigger: 'incident',
          label: 'Incident mode (from live spike)',
        });
      await sleep(6500, t);
    },
  },
  {
    title: 'Root cause, computed',
    caption:
      'Step 2: failures in the anomalous window are grouped by bank × method × error code and ranked by excess over each segment’s 7-day baseline.',
    run: async (t) => {
      setStep(1);
      await sleep(7500, t);
    },
  },
  {
    title: 'Related events',
    caption:
      'Step 3: operational events are ranked by time overlap and entity match with the root-cause segment — the bank’s status notice rises to the top.',
    run: async (t) => {
      setStep(2);
      await sleep(6000, t);
    },
  },
  {
    title: 'Resolution',
    caption:
      'Step 4: act. Marking the incident records its computed impact; retries and the bank notification change app state too.',
    run: async (t) => {
      setStep(3);
      await sleep(1600, t);
      const s = store.get();
      if (s.ds) markIncident(rootCause(s.ds, {}, s.simNow), 'demo');
      await sleep(4200, t);
    },
  },
  {
    title: 'Feedback → adaptation',
    caption:
      'Feedback is learned: hiding the KPI card and promoting the failure table updates a stored preference model, so the next morph differs. See “Learned”.',
    run: async (t) => {
      setStep(0);
      await sleep(1600, t);
      feedback(
        { type: 'hide', intent: 'investigate', widgetId: 'kpi-failed' },
        { toast: 'Moved “Failed payments” to the tray for Investigate failures.' },
      );
      await sleep(1400, t);
      feedback(
        { type: 'promote', intent: 'investigate', widgetId: 'failed-txns' },
        { toast: 'Promoted “Failed transactions”.' },
      );
      await sleep(1200, t);
      store.set({ inspector: 'learned' });
      await sleep(4500, t);
      store.set({ inspector: null });
    },
  },
  {
    title: 'Accessibility intent',
    caption:
      '“I have low vision” is a modifier that composes with the current task: larger text and targets, fewer panels, linear navigation, high contrast — every morph announced via aria-live.',
    run: async (t) => {
      await typeInto('I have low vision', t);
      await runCommand('I have low vision', 'demo');
      await sleep(6500, t);
    },
  },
  {
    title: 'Device morph',
    caption:
      'Device is a signal too. On a phone the engine picks a single column, max 8 panels, touch-sized targets and a bottom-sheet command bar.',
    run: async (t) => {
      morph({ modifiers: [], trigger: 'demo', keepStep: true, label: 'Accessibility off' });
      await sleep(900, t);
      setDevice('phone', 'Device preview: phone');
      await sleep(6500, t);
      setDevice('auto', 'Device preview: this device');
    },
  },
  {
    title: 'Explainable by design',
    caption:
      'Every decision is inspectable: detected intent, confidence, entities, signals and each panel’s score breakdown — plus the raw, Zod-validated Layout Spec.',
    run: async (t) => {
      await sleep(700, t);
      store.set({ inspector: 'why' });
      await sleep(5500, t);
      store.set({ inspector: 'spec' });
      await sleep(3500, t);
      store.set({ inspector: 'timeline' });
      await sleep(3000, t);
    },
  },
  {
    title: 'Your turn',
    caption:
      'Intent in → a validated layout spec out → a UI that learns. Press ⌘K / Ctrl+K and try: “review suspicious payments above ₹10,000”.',
    run: async (t) => {
      store.set({ inspector: null });
      await sleep(5000, t);
    },
  },
];

export async function startDemo() {
  const t = ++token;
  if (window.location.pathname !== '/console') navigate('/console');
  initData();
  store.set({ demoRunning: true, paletteOpen: false });
  demo.set({ running: true, step: 0, total: STEPS.length });
  try {
    for (let i = 0; i < STEPS.length; i++) {
      if (t !== token) return;
      const st = STEPS[i]!;
      demo.set({ step: i, title: st.title, caption: st.caption });
      await st.run(t);
    }
  } catch {
    /* cancelled */
  } finally {
    if (t === token) stopDemo();
  }
}

export function nextDemoStep() {
  skip?.();
}

export function stopDemo() {
  token += 1;
  demo.set({ running: false });
  store.set({ demoRunning: false, paletteOpen: false });
  if (store.get().devicePreview !== 'auto') {
    store.set({ devicePreview: 'auto' });
    morph({ trigger: 'device', keepStep: true, label: 'Device preview: this device' });
  }
}
