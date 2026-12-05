import { fmtTime } from '../../data/model.ts';
export { inr } from '../../data/analytics.ts';

export const pct = (x: number, digits = 1) => `${(x * 100).toFixed(digits)}%`;
export const num = (n: number) => Math.round(n).toLocaleString('en-IN');
export const time = (ts: number) => fmtTime(ts);
export const clsx = (...parts: Array<string | false | null | undefined>) =>
  parts.filter(Boolean).join(' ');

export function delta(cur: number, prev: number): { text: string; dir: 'up' | 'down' | 'flat' } {
  if (!prev) return { text: '—', dir: 'flat' };
  const d = ((cur - prev) / prev) * 100;
  if (Math.abs(d) < 0.5) return { text: '±0%', dir: 'flat' };
  return { text: `${d > 0 ? '+' : ''}${d.toFixed(1)}%`, dir: d > 0 ? 'up' : 'down' };
}

export function relTime(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m}m ago` : `${Math.round(m / 60)}h ago`;
}

export function downloadCsv(name: string, rows: Array<Record<string, string | number | null>>) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]!);
  const esc = (v: string | number | null) => {
    const s = v === null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [
    cols.join(','),
    ...rows.map((r) => cols.map((c) => esc(r[c] ?? null)).join(',')),
  ].join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
