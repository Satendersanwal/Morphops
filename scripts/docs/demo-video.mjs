// Records the guided demo (≈90 s) as an MP4 for the submission video.
// Usage: node scripts/docs/demo-video.mjs [baseUrl] [out.mp4]
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';

const B = process.argv[2] ?? 'http://localhost:3000';
const OUT = process.argv[3] ?? 'morphops-demo.mp4';
const dir = '/tmp/morphops-demo-video';
rmSync(dir, { recursive: true, force: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  recordVideo: { dir, size: { width: 1440, height: 900 } },
});
const page = await ctx.newPage();
const t0 = Date.now();
await page.goto(`${B}/`, { waitUntil: 'networkidle' });
const start = (Date.now() - t0) / 1000;
await page.waitForTimeout(6500); // landing: rotating headline + self-playing mini-morph
await page.getByRole('button', { name: /Play 90-second demo/ }).click();
await page.waitForSelector('.demo');
await page.waitForSelector('.demo', { state: 'detached', timeout: 180_000 });
await page.waitForTimeout(2500);
await ctx.close();
await browser.close();
const raw = `${dir}/${readdirSync(dir)[0]}`;
execFileSync('ffmpeg', [
  '-y',
  '-v',
  'error',
  '-ss',
  String(start),
  '-i',
  raw,
  '-c:v',
  'libx264',
  '-preset',
  'veryfast',
  '-crf',
  '20',
  '-pix_fmt',
  'yuv420p',
  '-movflags',
  '+faststart',
  OUT,
]);
console.log(`wrote ${OUT}`);
