/**
 * Memoised analytics for widgets. Every derived value is keyed by
 * (name, dataset version, filters), so 20 widgets re-rendering cost one computation each.
 */
import { useMemo } from 'react';
import { filterFromEntities, filterKey, scope, type Filter } from '../../data/analytics.ts';
import type { Dataset } from '../../data/generate.ts';
import type { Txn } from '../../data/model.ts';
import { useApp } from '../state.ts';

const cache = new Map<string, unknown>();

export function memo<T>(key: string, fn: () => T): T {
  if (cache.has(key)) return cache.get(key) as T;
  const v = fn();
  if (cache.size > 300) cache.clear();
  cache.set(key, v);
  return v;
}

export interface DataCtx {
  ds: Dataset;
  now: number;
  filter: Filter;
  fkey: string;
  version: number;
  rows: Txn[];
  derive<T>(name: string, fn: () => T): T;
}

export function useData(): DataCtx | null {
  const ds = useApp((s) => s.ds);
  const version = useApp((s) => s.dataVersion);
  const now = useApp((s) => s.simNow);
  const entities = useApp((s) => s.current.entities);
  return useMemo(() => {
    if (!ds) return null;
    const filter = filterFromEntities(entities);
    const fkey = filterKey(filter);
    // `now` only matters at minute resolution; the version already advances per minute.
    const k = `${version}|${fkey}`;
    const rows = memo(`rows|${k}`, () => scope(ds, filter, now));
    return {
      ds,
      now,
      filter,
      fkey,
      version,
      rows,
      derive: <T,>(name: string, fn: () => T) => memo(`${name}|${k}`, fn),
    };
    // `now` is deliberately captured per data version (it advances with every new minute).
  }, [ds, version, entities]);
}
