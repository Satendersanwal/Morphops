import { useEffect } from 'react';
import { navigate, usePath } from './lib/router.ts';
import { useApp } from './state.ts';
import { Benchmark } from './views/Benchmark.tsx';
import { Console } from './views/Console.tsx';
import { Landing } from './views/Landing.tsx';

function NotFound() {
  return (
    <main className="notfound">
      <h1>Nothing here</h1>
      <p className="muted">This page doesn’t exist. The console is where the morphing happens.</p>
      <button type="button" className="btn btn--primary" onClick={() => navigate('/console')}>
        Open the console
      </button>
    </main>
  );
}

export function App() {
  const path = usePath().replace(/\/+$/, '') || '/';
  const theme = useApp((s) => s.theme);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  if (path === '/') return <Landing />;
  if (path === '/console') return <Console />;
  if (path === '/benchmark') return <Benchmark />;
  return <NotFound />;
}
