// Production build: bundles the SPA with esbuild and copies static assets into dist/.
//   node scripts/build.mjs          → dist/ for `npm run start` / Vercel (path routes: /console)
//   node scripts/build.mjs --static → dist/ for any static host or sub-path, e.g. GitHub Pages
//                                     (relative asset URLs + #console routes, no server needed)
import { build } from 'esbuild';
import { cp, mkdir, rm, readFile, writeFile } from 'node:fs/promises';

const started = Date.now();
await rm('dist', { recursive: true, force: true });
await mkdir('dist/assets', { recursive: true });
await cp('public', 'dist', { recursive: true });

const result = await build({
  entryPoints: { app: 'src/app/main.tsx' },
  bundle: true,
  minify: true,
  sourcemap: true,
  format: 'esm',
  splitting: false,
  target: ['es2022'],
  outdir: 'dist/assets',
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  metafile: true,
  logLevel: 'warning',
});

// Cache-bust asset URLs with the build time.
const v = started.toString(36);
const staticHost = process.argv.includes('--static');
let html = await readFile('dist/index.html', 'utf8');
html = html
  .replace('/assets/app.js', `/assets/app.js?v=${v}`)
  .replace('/assets/app.css', `/assets/app.css?v=${v}`);
if (staticHost) {
  html = html
    .replaceAll('"/assets/', '"assets/')
    .replace('href="/favicon.svg"', 'href="favicon.svg"')
    .replace('content="/og.png"', 'content="og.png"')
    .replace(
      '<meta charset="utf-8" />',
      '<meta charset="utf-8" />\n    <meta name="morphops-router" content="hash" />',
    );
  await writeFile('dist/.nojekyll', '');
}
await writeFile('dist/index.html', html);

const outputs = Object.entries(result.metafile.outputs)
  .filter(([f]) => !f.endsWith('.map'))
  .map(([f, o]) => `${f} ${(o.bytes / 1024).toFixed(1)} kB`);
console.log(`Built in ${Date.now() - started} ms\n  ${outputs.join('\n  ')}`);
