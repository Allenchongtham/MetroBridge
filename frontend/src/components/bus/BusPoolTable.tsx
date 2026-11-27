import clsx from 'clsx';
import { ArrowDown, ArrowUp, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BUS_CLASS_STYLE, corridorColor } from '@/lib/colors';
import { busStatusLabel } from '@/lib/busStatus';
import { routeLabel, stationName } from '@/data/network/networkData';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { isBusStale } from '@/store/selectors';
import type { BusState } from '@/store/storeTypes';

type Filter = 'all' | 'deployed' | 'spare' | 'protected' | 'stale';
type SortKey = 'id' | 'class' | 'where' | 'status' | 'corridor' | 'eta' | 'load';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'deployed', label: 'Deployed' },
  { id: 'spare', label: 'Depot spares' },
  { id: 'protected', label: 'Protected' },
  { id: 'stale', label: 'Stale GPS' },
];

const COLUMNS: { key: SortKey; label: string; className?: string }[] = [
  { key: 'id', label: 'Bus' },
  { key: 'class', label: 'Class' },
  { key: 'where', label: 'Route / depot' },
  { key: 'status', label: 'Status' },
  { key: 'corridor', label: 'Corridor' },
  { key: 'eta', label: 'Next stop', className: 'text-right' },
  { key: 'load', label: 'Load', className: 'text-right' },
];

/** Bus pool tab (brief 7.1): every bus, filterable, searchable (/), sortable. */
export function BusPoolTable() {
  const buses = useControlRoomStore((s) => s.buses);
  const now = useControlRoomStore((s) => s.simClock.now);
  const selectedId = useControlRoomStore((s) =>
    s.ui.selected?.kind === 'bus' ? s.ui.selected.id : undefined,
  );
  const focusToken = useControlRoomStore((s) => s.ui.busSearchFocusToken);
  const selectBus = useControlRoomStore((s) => s.selectBus);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: 'id', asc: true });
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focusToken > 0) searchRef.current?.focus();
  }, [focusToken]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = (b: BusState) => {
      if (
        filter === 'deployed' &&
        !(b.corridorId && b.assignmentStatus && b.assignmentStatus !== 'released')
      )
        return false;
      if (filter === 'spare' && b.busClass !== 'spare') return false;
      if (filter === 'protected' && b.busClass !== 'busy') return false;
      if (filter === 'stale' && !isBusStale(b, now)) return false;
      if (!q) return true;
      return [b.id, b.route, b.depot, b.corridorId].some((v) => v?.toLowerCase().includes(q));
    };
    const value = (b: BusState): string | number => {
      switch (sort.key) {
        case 'id':
          return b.id;
        case 'class':
          return b.busClass ?? '';
        case 'where':
          return b.route ?? b.depot ?? '';
        case 'status':
          return busStatusLabel(b, now);
        case 'corridor':
          return b.corridorId ?? '~';
        case 'eta':
          return b.etaMin ?? 999;
        case 'load':
          return b.loadPct ?? -1;
      }
    };
    return Object.values(buses)
      .filter(matches)
      .sort((a, b) => {
        const va = value(a);
        const vb = value(b);
        const cmp =
          typeof va === 'number' && typeof vb === 'number'
            ? va - vb
            : String(va).localeCompare(String(vb));
        return sort.asc ? cmp : -cmp;
      });
  }, [buses, now, query, filter, sort]);

  const toggleSort = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, asc: !s.asc } : { key, asc: true }));

  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex items-center gap-2">
        <label className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-mut" />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search bus, route, depot, corridor  ( / )"
            aria-label="Search buses"
            className="h-7 w-72 rounded-[5px] border border-line-strong bg-base pl-7 pr-2 text-xs text-pri placeholder:text-mut focus:border-blue-500 focus:outline-none"
          />
        </label>
        <div
          className="flex items-center gap-0.5 rounded-[5px] border border-line bg-base p-0.5"
          role="group"
          aria-label="Filter buses"
        >
          {FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
              className={clsx(
                'rounded-[4px] border px-2.5 py-0.5 text-[11px] font-medium',
                filter === f.id
                  ? 'border-line-strong bg-elevated text-pri'
                  : 'border-transparent text-sec hover:text-pri',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <span className="ml-auto text-[11px] text-mut">
          {rows.length} of {Object.keys(buses).length} buses
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full text-xs">
          <thead className="sticky top-0 border-b border-line bg-panel text-left font-mono text-[10px] uppercase tracking-wider text-mut">
            <tr>
              {COLUMNS.map((c) => (
                <th
                  key={c.key}
                  className={clsx('px-2.5 py-1.5 font-normal', c.className)}
                  aria-sort={sort.key === c.key ? (sort.asc ? 'ascending' : 'descending') : 'none'}
                >
                  <button
                    onClick={() => toggleSort(c.key)}
                    className="inline-flex items-center gap-1 hover:text-pri"
                  >
                    {c.label}
                    {sort.key === c.key &&
                      (sort.asc ? (
                        <ArrowUp className="h-3 w-3" />
                      ) : (
                        <ArrowDown className="h-3 w-3" />
                      ))}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((b) => {
              const stale = isBusStale(b, now);
              const cls = b.busClass ? BUS_CLASS_STYLE[b.busClass] : undefined;
              return (
                <tr
                  key={b.id}
                  onClick={() => selectBus(b.id)}
                  className={clsx(
                    'cursor-pointer border-t border-line hover:bg-elevated',
                    selectedId === b.id && 'bg-blue-500/[0.07]',
                  )}
                >
                  <td className="px-2.5 py-1 font-mono font-semibold text-pri">
                    <button className="hover:text-blue-400" onClick={() => selectBus(b.id)}>
                      {b.id}
                    </button>
                  </td>
                  <td className="px-2.5 py-1">
                    <span className="inline-flex items-center gap-1.5 text-sec">
                      <span className="h-2 w-2 rounded-sm" style={{ background: cls?.color }} />
                      {cls?.label ?? '—'}
                    </span>
                  </td>
                  <td className="px-2.5 py-1 text-sec">
                    {b.route ? routeLabel(b.route) : (b.depot ?? '—')}
                  </td>
                  <td className={clsx('px-2.5 py-1', stale ? 'text-amber-400' : 'text-pri')}>
                    {stale && '⚠ '}
                    {busStatusLabel(b, now)}
                  </td>
                  <td className="px-2.5 py-1">
                    {b.corridorId ? (
                      <span className="inline-flex items-center gap-1 font-mono text-pri">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ background: corridorColor(b.corridorId) }}
                        />
                        {b.corridorId}
                      </span>
                    ) : (
                      <span className="text-mut">—</span>
                    )}
                  </td>
                  <td className="px-2.5 py-1 text-right font-mono text-sec">
                    {b.nextStation ? `${stationName(b.nextStation)} · ${b.etaMin ?? '—'}m` : '—'}
                    {b.delayMin > 0 && <span className="text-amber-400"> +{b.delayMin}</span>}
                  </td>
                  <td className="px-2.5 py-1 text-right font-mono text-sec">
                    {b.loadPct !== undefined ? `${b.loadPct}%` : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && (
          <div className="p-3.5 text-center text-xs text-mut">No buses match.</div>
        )}
      </div>
    </div>
  );
}
