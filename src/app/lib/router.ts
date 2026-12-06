/**
 * Tiny router (three routes don't need a library).
 * Normal hosting uses real paths (/console). Hosts that only allow a plain #name (embedded
 * previews) set <meta name="morphops-router" content="hash"> and get #console instead.
 */
import { useSyncExternalStore } from 'react';

const hashMode =
  typeof document !== 'undefined' &&
  document.querySelector('meta[name="morphops-router"]')?.getAttribute('content') === 'hash';

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', notify);
  window.addEventListener('hashchange', notify);
}

function current(): string {
  if (!hashMode) return window.location.pathname;
  const name = window.location.hash.replace(/^#/, '');
  return name === 'console' || name === 'benchmark' ? `/${name}` : '/';
}

export function navigate(path: string) {
  if (path === current()) return;
  if (hashMode) window.location.hash = path === '/' ? '' : path.replace(/^\//, '');
  else window.history.pushState({}, '', path);
  window.scrollTo({ top: 0 });
  notify();
}

export function usePath(): string {
  return useSyncExternalStore((cb) => {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }, current);
}
