/**
 * Minimal SVG charts (no chart library): line/area with threshold & highlight band, sparkline,
 * horizontal bars and a heatmap. Each has an accessible text summary.
 */
import { useEffect, useId, useRef, useState } from 'react';
import type { MouseEvent } from 'react';

/** Measure an element's width so SVG text stays at its real pixel size at any card width. */
function useWidth(fallback: number) {
  const ref = useRef<HTMLElement | null>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const next = Math.round(entries[0]?.contentRect.width ?? fallback);
      if (next > 0) setW(next);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fallback]);
  return [ref, w] as const;
}

export interface Series {
  id: string;
  label: string;
  values: Array<number | null>;
  tone: 'accent' | 'muted' | 'bad' | 'ok' | 'line';
  dashed?: boolean;
  area?: boolean;
}

interface LineProps {
  series: Series[];
  labels: string[];
  height?: number;
  yFormat?: (v: number) => string;
  highlight?: { from: number; to: number; label?: string } | null;
  summary: string;
  yMax?: number;
}

export function LineChart({
  series,
  labels,
  height = 200,
  yFormat = (v) => String(Math.round(v)),
  highlight,
  summary,
  yMax,
}: LineProps) {
  const [hover, setHover] = useState<number | null>(null);
  const [ref, W] = useWidth(520);
  const gid = useId().replace(/:/g, '');
  const pad = { l: 44, r: 12, t: 12, b: 24 };
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const max = yMax ?? Math.max(1e-9, ...all) * 1.12;
  const n = labels.length;
  const x = (i: number) => pad.l + (i / Math.max(1, n - 1)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v / max) * (height - pad.t - pad.b);
  const path = (vals: Array<number | null>) => {
    let d = '';
    let pen = false;
    vals.forEach((v, i) => {
      if (v === null) {
        pen = false;
        return;
      }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const area = (vals: Array<number | null>) => {
    const idx = vals.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0);
    if (!idx.length) return '';
    const first = idx[0]!;
    const last = idx[idx.length - 1]!;
    return `${path(vals)}L${x(last)},${y(0)}L${x(first)},${y(0)}Z`;
  };
  const ticks = [0, 0.5, 1].map((f) => f * max);
  const step = Math.max(1, Math.ceil(n / Math.max(3, Math.floor(W / 70))));
  const onMove = (e: MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((px - pad.l) / (W - pad.l - pad.r)) * (n - 1));
    setHover(i >= 0 && i < n ? i : null);
  };
  return (
    <figure className="chart" ref={ref}>
      <svg
        viewBox={`0 0 ${W} ${height}`}
        width={W}
        height={height}
        role="img"
        aria-label={summary}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id={`g${gid}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--accent)" stopOpacity="0.28" />
            <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {highlight && (
          <g>
            <rect
              className="chart-band"
              x={x(highlight.from)}
              y={pad.t}
              width={Math.max(2, x(highlight.to) - x(highlight.from))}
              height={height - pad.t - pad.b}
            />
            {highlight.label && (
              <text className="chart-band-label" x={x(highlight.from) + 4} y={pad.t + 12}>
                {highlight.label}
              </text>
            )}
          </g>
        )}
        {ticks.map((t) => (
          <g key={t}>
            <line className="chart-grid" x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} />
            <text className="chart-axis" x={pad.l - 6} y={y(t) + 4} textAnchor="end">
              {yFormat(t)}
            </text>
          </g>
        ))}
        {labels.map((l, i) =>
          i % step === 0 ? (
            <text key={l + i} className="chart-axis" x={x(i)} y={height - 6} textAnchor="middle">
              {l}
            </text>
          ) : null,
        )}
        {series.map((s) =>
          s.area ? <path key={`${s.id}-a`} d={area(s.values)} fill={`url(#g${gid})`} /> : null,
        )}
        {series.map((s) => (
          <path
            key={s.id}
            d={path(s.values)}
            className={`chart-line tone-${s.tone}`}
            strokeDasharray={s.dashed ? '5 5' : undefined}
          />
        ))}
        {hover !== null && (
          <g>
            <line
              className="chart-cursor"
              x1={x(hover)}
              x2={x(hover)}
              y1={pad.t}
              y2={height - pad.b}
            />
            {series.map((s) => {
              const v = s.values[hover];
              return v === null || v === undefined ? null : (
                <circle
                  key={s.id}
                  cx={x(hover)}
                  cy={y(v)}
                  r={3.5}
                  className={`chart-dot tone-${s.tone}`}
                />
              );
            })}
          </g>
        )}
      </svg>
      <figcaption className="chart-legend">
        {hover !== null ? (
          <span className="mono">
            {labels[hover]} ·{' '}
            {series
              .map(
                (s) =>
                  `${s.label} ${s.values[hover] === null || s.values[hover] === undefined ? '—' : yFormat(s.values[hover]!)}`,
              )
              .join(' · ')}
          </span>
        ) : (
          series.map((s) => (
            <span key={s.id} className="legend-item">
              <i className={`legend-swatch tone-${s.tone}${s.dashed ? ' dashed' : ''}`} />
              {s.label}
            </span>
          ))
        )}
      </figcaption>
    </figure>
  );
}

export function Sparkline({
  values,
  tone = 'accent',
  label,
}: {
  values: Array<number | null>;
  tone?: Series['tone'];
  label: string;
}) {
  const vals = values.map((v) => v ?? 0);
  const max = Math.max(1e-9, ...vals);
  const pts = vals
    .map((v, i) => `${(i / Math.max(1, vals.length - 1)) * 100},${28 - (v / max) * 26}`)
    .join(' ');
  return (
    <svg
      className="spark"
      viewBox="0 0 100 30"
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
    >
      <polyline
        points={pts}
        className={`chart-line tone-${tone}`}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export interface BarRow {
  key: string;
  label: string;
  value: number;
  display: string;
  sub?: string;
  tone?: 'accent' | 'bad' | 'ok' | 'muted' | 'warn';
}

export function BarList({
  rows,
  max,
  onSelect,
  label,
}: {
  rows: BarRow[];
  max?: number;
  onSelect?: (key: string) => void;
  label: string;
}) {
  const m = max ?? Math.max(1e-9, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="empty">No data in scope.</p>;
  return (
    <ul className="barlist" aria-label={label}>
      {rows.map((r) => {
        const inner = (
          <>
            <span className="barlist__label">{r.label}</span>
            <span className="barlist__value mono">{r.display}</span>
            <span className="barlist__track" aria-hidden="true">
              <span
                className={`barlist__fill tone-${r.tone ?? 'accent'}`}
                style={{ width: `${Math.max(2, (r.value / m) * 100)}%` }}
              />
            </span>
            {r.sub && <span className="barlist__sub">{r.sub}</span>}
          </>
        );
        return (
          <li key={r.key}>
            {onSelect ? (
              <button type="button" className="barlist__row" onClick={() => onSelect(r.key)}>
                {inner}
              </button>
            ) : (
              <div className="barlist__row">{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export interface HeatCellView {
  row: string;
  col: number;
  value: number;
  n: number;
  flagged: boolean;
  title: string;
}

export function Heatmap({
  rows,
  cols,
  cells,
  label,
  max,
}: {
  rows: Array<{ key: string; label: string }>;
  cols: number[];
  cells: HeatCellView[];
  label: string;
  max: number;
}) {
  const byKey = new Map(cells.map((c) => [`${c.row}|${c.col}`, c]));
  return (
    <div className="heatmap" role="table" aria-label={label}>
      <div className="heatmap__row heatmap__head" role="row">
        <span role="columnheader" className="heatmap__rowlabel" />
        {cols.map((c) => (
          <span key={c} role="columnheader" className="heatmap__col mono">
            {c % 2 === 0 ? String(c).padStart(2, '0') : ''}
          </span>
        ))}
      </div>
      {rows.map((r) => (
        <div key={r.key} className="heatmap__row" role="row">
          <span role="rowheader" className="heatmap__rowlabel">
            {r.label}
          </span>
          {cols.map((c) => {
            const cell = byKey.get(`${r.key}|${c}`);
            const v = cell ? Math.min(1, cell.value / max) : 0;
            return (
              <span
                key={c}
                role="cell"
                className={`heatmap__cell${cell?.flagged ? ' is-flagged' : ''}`}
                style={{ '--heat': v.toFixed(3) }}
                title={cell?.title}
                aria-label={cell?.title}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}

export function Meter({
  value,
  label,
  tone = 'accent',
}: {
  value: number;
  label: string;
  tone?: 'accent' | 'bad' | 'ok' | 'warn';
}) {
  return (
    <span
      className="meter"
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      aria-label={label}
    >
      <span
        className={`meter__fill tone-${tone}`}
        style={{ width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%` }}
      />
    </span>
  );
}
