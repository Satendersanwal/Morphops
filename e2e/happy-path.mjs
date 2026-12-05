// End-to-end happy path (Playwright, no test runner needed).
// Usage: npm run build && npm run e2e   (or BASE_URL=https://your-deploy npm run e2e)
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const PORT = 4321;
const BASE = process.env.BASE_URL ?? `http://localhost:${PORT}`;
let server = null;
if (!process.env.BASE_URL) {
  server = spawn(process.execPath, ['scripts/serve.mjs'], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: 'ignore',
  });
  await new Promise((r) => setTimeout(r, 800));
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => {
  // Web fonts may be blocked on offline machines; that is not an app error.
  if (
    m.type() === 'error' &&
    !/fonts\.(googleapis|gstatic)|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|Failed to load resource/.test(
      m.text(),
    )
  )
    errors.push(m.text());
});

const step = (name) => console.log(`✓ ${name}`);
try {
  await page.goto(`${BASE}/`);
  await page.getByRole('heading', { level: 1 }).waitFor();
  step('landing renders');

  await page.goto(`${BASE}/console?at=16:30&speed=1`);
  await page.locator('[data-morph-id="kpi-volume"]').waitFor();
  assert.ok((await page.locator('[data-morph-id]').count()) >= 18, 'overview is dense');
  step('overview: dense sidebar layout');

  await page.keyboard.press('Control+k');
  await page.locator('.palette input').waitFor();
  await page.locator('.palette input').fill('investigate HDFC UPI failures since 2pm');
  await page.locator('.chip--entity', { hasText: 'HDFC Bank' }).waitFor();
  step('command bar extracts entities live');
  await page.keyboard.press('Enter');
  await page.locator('.stepper__step').first().waitFor();
  assert.equal(await page.locator('.stepper__step').count(), 4);
  step('morphs into a 4-step investigation');

  await page.locator('.chip--entity', { hasText: 'bank' }).first().click(); // remove a filter
  await page.locator('.chip--entity', { hasText: 'method' }).first().click();
  await page.locator('.chip--entity', { hasText: 'time' }).first().click();
  await page.locator('.stepper__step:nth-child(2) button').click();
  await page.locator('.rc-headline.is-found').waitFor();
  const headline = await page.locator('.rc-headline').innerText();
  assert.match(headline, /HDFC Bank × UPI/);
  step(`root cause computed: ${headline.slice(0, 70)}…`);

  await page.locator('.stepper__step:nth-child(4) button').click();
  await page.locator('[data-bench="mark-incident"]').click();
  await page.locator('.incident', { hasText: 'INC-001' }).waitFor();
  step('incident recorded from resolution step');

  await page.locator('[data-morph-id="incident-log"] button[aria-label^="Hide"]').click();
  await page.getByRole('button', { name: 'Why this layout?' }).click();
  await page.getByRole('tab', { name: 'Learned' }).click();
  await page.locator('.learned__item', { hasText: 'Incident log' }).waitFor();
  step('feedback is learned and listed');

  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+k');
  await page.locator('.palette input').waitFor();
  await page.locator('.palette input').fill('review suspicious payments');
  await page.keyboard.press('Enter');
  await page
    .locator('.case__amount')
    .waitFor({ timeout: 5000 })
    .catch(async (e) => {
      await page.screenshot({ path: '/tmp/shots/e2e-fail.png' });
      throw e;
    });
  await page.keyboard.press('a');
  await page.getByText(/· 1 decided/).waitFor();
  step('fraud queue: keyboard decision');

  assert.deepEqual(errors, []);
  step('no console errors');
} finally {
  await browser.close();
  server?.kill();
}
