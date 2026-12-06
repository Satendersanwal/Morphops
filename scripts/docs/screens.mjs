// Captures the README screenshots and the morph GIF from the running app.
// Usage: npm run build && npm run start (port 3000), then: node scripts/docs/screens.mjs [baseUrl]
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';

const B = process.argv[2] ?? 'http://localhost:3000';
const out = 'docs/screens';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();

async function shots() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });
  const cmd = async (t) => {
    await page.keyboard.press('Control+k');
    await page.locator('.palette input').fill(t);
    await page.waitForTimeout(350);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(3200); // let the morph pill fade
  };
  await page.goto(`${B}/`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(5200);
  await shot('landing');
  await page.goto(`${B}/console?at=14:40&speed=1`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1800);
  await shot('overview-incident');
  await page.keyboard.press('Control+k');
  await page.locator('.palette input').fill('investigate HDFC UPI failures above ₹500 since 2pm');
  await page.waitForTimeout(500);
  await shot('command-bar');
  await page.keyboard.press('Escape');
  await page.click('[data-bench="banner-morph"]');
  await page.waitForTimeout(3200);
  await page.click('.stepper__step:nth-child(2) button');
  await page.waitForTimeout(1200);
  await shot('root-cause');
  await page.click('.stepper__step:nth-child(3) button');
  await page.waitForTimeout(1200);
  await shot('related-events');
  await page.click('.stepper__step:nth-child(4) button');
  await page.waitForTimeout(800);
  await page.click('[data-bench="mark-incident"]');
  await page.waitForTimeout(4500);
  await shot('resolution');
  await page.click('.stepper__step:nth-child(2) button');
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: 'Why this layout?' }).click();
  await page.waitForTimeout(900);
  await shot('why-this-layout');
  await page.getByRole('tab', { name: 'Timeline' }).click();
  await page.waitForTimeout(600);
  await shot('timeline');
  await page.keyboard.press('Escape');
  await page.goto(`${B}/console?at=16:30&speed=1`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await cmd('review suspicious payments');
  await shot('fraud');
  await cmd("reconcile yesterday's settlements");
  await shot('reconciliation');
  await cmd('executive summary for the CEO');
  await shot('executive');
  await cmd('I have low vision');
  await shot('accessibility');
  await cmd('back to the overview and turn off accessibility');
  await page.click('[aria-label^="Switch to light"]');
  await page.waitForTimeout(800);
  await shot('overview-light');
  await page.click('[aria-label^="Switch to dark"]');
  await page.close();

  const m = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  await m.goto(`${B}/console?at=14:40&speed=1`, { waitUntil: 'networkidle' });
  await m.waitForTimeout(1500);
  await m.screenshot({ path: `${out}/phone-overview.png` });
  await m.click('[data-bench="banner-morph"]');
  await m.waitForTimeout(3200);
  await m.click('.stepper__step:nth-child(2) button');
  await m.waitForTimeout(1200);
  await m.screenshot({ path: `${out}/phone-root-cause.png` });
  await m.close();
}

async function gif() {
  const dir = '/tmp/morph-video';
  rmSync(dir, { recursive: true, force: true });
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 760 },
    recordVideo: { dir, size: { width: 1280, height: 760 } },
  });
  const page = await ctx.newPage();
  const t0 = Date.now();
  await page.goto(`${B}/console?at=14:40&speed=1`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1800);
  const start = (Date.now() - t0) / 1000;
  await page.waitForTimeout(1600);
  await page.click('[data-bench="banner-morph"]');
  await page.waitForTimeout(2200);
  await page.click('.stepper__step:nth-child(2) button');
  await page.waitForTimeout(2400);
  for (const t of [
    'review suspicious payments',
    "reconcile yesterday's settlements",
    'executive summary for the CEO',
    'back to the overview',
  ]) {
    await page.keyboard.press('Control+k');
    await page.locator('.palette input').pressSequentially(t, { delay: 18 });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(2200);
  }
  const dur = (Date.now() - t0) / 1000 - start;
  await ctx.close();
  const video = `${dir}/${readdirSync(dir)[0]}`;
  const palette = '/tmp/morph-palette.png';
  const vf = 'fps=10,scale=800:-1:flags=lanczos';
  execFileSync('ffmpeg', [
    '-y',
    '-v',
    'error',
    '-ss',
    String(start),
    '-t',
    String(dur),
    '-i',
    video,
    '-vf',
    `${vf},palettegen=max_colors=96:stats_mode=diff`,
    palette,
  ]);
  execFileSync('ffmpeg', [
    '-y',
    '-v',
    'error',
    '-ss',
    String(start),
    '-t',
    String(dur),
    '-i',
    video,
    '-i',
    palette,
    '-lavfi',
    `${vf} [x]; [x][1:v] paletteuse=dither=none:diff_mode=rectangle`,
    'docs/morph.gif',
  ]);
  renameSync(video, '/tmp/morph-raw.webm');
}

await shots();
await gif();
await browser.close();
console.log('screens + gif written');
