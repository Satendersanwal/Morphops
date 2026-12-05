// Dev server: esbuild watch + serve with live rebuilds. Open http://localhost:5173
import { context } from 'esbuild';
import { cp, mkdir } from 'node:fs/promises';
import { createServer, request } from 'node:http';

await mkdir('dist/assets', { recursive: true });
await cp('public', 'dist', { recursive: true });
const ctx = await context({
  entryPoints: { app: 'src/app/main.tsx' },
  bundle: true,
  sourcemap: true,
  format: 'esm',
  outdir: 'dist/assets',
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"development"' },
});
await ctx.watch();
const { port: esPort } = await ctx.serve({ servedir: 'dist', port: 5174 });

// SPA fallback proxy in front of esbuild's server.
const port = Number(process.env.PORT ?? 5173);
createServer((req, res) => {
  const isAsset = /\.[a-z0-9]+(\?|$)/i.test(req.url ?? '');
  const path = isAsset ? req.url : '/index.html';
  const proxy = request(
    { hostname: '127.0.0.1', port: esPort, path, method: req.method, headers: req.headers },
    (r) => {
      res.writeHead(r.statusCode ?? 200, r.headers);
      r.pipe(res);
    },
  );
  req.pipe(proxy);
}).listen(port, () => console.log(`MorphOps dev server → http://localhost:${port}`));
