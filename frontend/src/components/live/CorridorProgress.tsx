import clsx from 'clsx';
import { TriangleAlert } from 'lucide-react';
import { useMemo } from 'react';
import { stationName } from '@/data/network/networkData';
import { corridorColor } from '@/lib/colors';
import { corridorRouteName } from '@/lib/corridors';
import { formatEstimate, formatTrend } from '@/lib/format';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { selectCorridorStats } from '@/store/selectors';

/** One card per active shuttle corridor (brief 7.3 live mode). */
export function CorridorProgress() {
  const corridors = useControlRoomStore((s) => s.corridors);
  const buses = useControlRoomStore((s) => s.buses);
  const stations = useControlRoomStore((s) => s.stations);
  const stats = useMemo(
    () => selectCorridorStats({ corridors, buses, stations }),
    [corridors, buses, stations],
  );
  const selectBus = useControlRoomStore((s) => s.selectBus);

  return (
    <section className="space-y-2.5">
      <h3 className="section-label">Active shuttle corridors ({stats.length})</h3>
      {stats.map((c) => {
        const handled = c.boarded + c.waiting;
        const pct = handled > 0 ? Math.round((c.boarded / handled) * 100) : 0;
        return (
          <div
            key={c.id}
            className="space-y-2 rounded-md border border-line bg-elevated p-3"
            data-testid={`corridor-${c.id}`}
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-pri">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ background: corridorColor(c.id) }}
              />
              <span>{c.id}</span>
              <span className="truncate font-medium text-sec">{corridorRouteName(c.stops)}</span>
            </div>
            <div className="flex items-center justify-between text-xs text-sec">
              <span>
                Buses <strong className="text-pri">{c.total}</strong> ({c.serving} serving ·{' '}
                {c.enRoute} en route
                {c.returning ? ` · ${c.returning} returning` : ''})
              </span>
              <span className="font-mono text-blue-400">
                {c.nextEta !== undefined ? `Next ${c.nextEta}m` : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-pri">Waiting on corridor: {formatEstimate(c.waiting)}</span>
              <span
                className={clsx(
                  'font-mono',
                  c.trend > 0 ? 'text-red-400' : c.trend < 0 ? 'text-blue-400' : 'text-sec',
                )}
              >
                {formatTrend(c.trend)}
              </span>
            </div>
            <div>
              <div
                className="h-1.5 overflow-hidden rounded-full bg-base"
                role="progressbar"
                aria-label={`${c.id} share of demand moved`}
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full rounded-full transition-[width] duration-700"
                  style={{ width: `${pct}%`, background: corridorColor(c.id) }}
                />
              </div>
              <div className="mt-1 text-[11px] text-mut">
                {formatEstimate(c.boarded)} moved · {pct}% of demand so far
              </div>
            </div>
            {c.delayed.map((d) => (
              <button
                key={d.busId}
                onClick={() => selectBus(d.busId)}
                className="flex w-full items-center gap-1.5 rounded border border-amber-500/30 bg-amber-500/[0.07] px-2 py-1 text-left text-[11px] text-amber-300"
              >
                <TriangleAlert className="h-3.5 w-3.5 shrink-0" />
                <span className="font-mono">{d.busId}</span> delayed +{d.delayMin} min
                <span className="ml-auto text-mut">to {stationName(c.stops[0])}</span>
              </button>
            ))}
          </div>
        );
      })}
    </section>
  );
}
