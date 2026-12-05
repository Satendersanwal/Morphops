// Production build: bundles the SPA with esbuild and copies static assets into dist/.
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
const html = await readFile('dist/index.html', 'utf8');
await writeFile(
  'dist/index.html',
  html
    .replace('/assets/app.js', `/assets/app.js?v=${v}`)
    .replace('/assets/app.css', `/assets/app.css?v=${v}`),
);

const outputs = Object.entries(result.metafile.outputs)
  .filter(([f]) => !f.endsWith('.map'))
  .map(([f, o]) => `${f} ${(o.bytes / 1024).toFixed(1)} kB`);
console.log(`Built in ${Date.now() - started} ms\n  ${outputs.join('\n  ')}`);
