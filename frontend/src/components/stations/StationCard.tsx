import clsx from 'clsx';
import { Bus } from 'lucide-react';
import { memo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { StatusPill } from '@/components/common/StatusPill';
import { STATION_BY_ID } from '@/data/network/networkData';
import { STATION_STATUS_STYLE } from '@/lib/colors';
import { formatEstimate, formatTrend } from '@/lib/format';
import { useControlRoomStore } from '@/store/controlRoomStore';
import type { StationId } from '@/types/contracts';

interface StationCardProps {
  stationId: StationId;
  insideSuspended: boolean;
}

/** One station in the left panel: waiting, trend, crowding gauge, destinations, arriving buses. */
export const StationCard = memo(function StationCard({
  stationId,
  insideSuspended,
}: StationCardProps) {
  const station = useControlRoomStore((s) => s.stations[stationId]);
  const metroPartial = useControlRoomStore((s) => s.incident.metro?.status === 'partial');
  const selected = useControlRoomStore(
    (s) => s.ui.selected?.kind === 'station' && s.ui.selected.id === stationId,
  );
  const arrivingEtas = useControlRoomStore(
    useShallow((s) =>
      Object.values(s.buses)
        .filter(
          (b) =>
            b.corridorId &&
            b.nextStation === stationId &&
            (b.assignmentStatus === 'en_route' || b.assignmentStatus === 'serving'),
        )
        .map((b) => b.etaMin ?? 0),
    ),
  );
  const selectStation = useControlRoomStore((s) => s.selectStation);

  const info = STATION_BY_ID[stationId];
  const style = STATION_STATUS_STYLE[station.status];
  const quiet =
    station.waiting === 0 &&
    !insideSuspended &&
    (station.status === 'normal' || station.status === 'cleared');

  if (quiet) {
    return (
      <button
        onClick={() => selectStation(stationId)}
        className={clsx(
          'flex w-full items-center justify-between rounded-lg border bg-base/60 px-3 py-2 text-left transition-colors hover:border-cyan-500/50',
          selected ? 'border-cyan-400' : 'border-line',
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: style.color }} />
          <span className="truncate text-sm font-medium text-pri">{info.name}</span>
        </div>
        <span className="flex shrink-0 items-center gap-1 text-[11px] font-medium text-emerald-400">
          ✓ {station.status === 'cleared' ? 'Cleared' : 'Normal'}
        </span>
      </button>
    );
  }

  const gaugePct = Math.min(100, Math.round((station.waiting / info.capacity) * 100));
  const topDestinations = Object.entries(station.destSplit)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([dest, pct]) => `${dest} ${pct}%`)
    .join(' · ');
  const nextEta = arrivingEtas.length ? Math.min(...arrivingEtas) : undefined;

  return (
    <button
      onClick={() => selectStation(stationId)}
      className={clsx(
        'card-elevated w-full space-y-2 rounded-lg border p-3 text-left transition-all hover:border-cyan-500/50',
        selected ? 'border-cyan-400' : 'border-line',
        insideSuspended && 'border-l-4 border-l-purple-500',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={clsx(
              'h-2.5 w-2.5 shrink-0 rounded-full',
              station.status === 'critical' && 'pulse-critical',
            )}
            style={{ background: style.color }}
          />
          <span className="truncate text-sm font-semibold text-pri">{info.name}</span>
        </div>
        <StatusPill status={station.status} />
      </div>

      {insideSuspended && (
        <div className="text-[11px] font-medium text-purple-300">
          ✕ Inside {metroPartial ? 'disrupted' : 'suspended'} section
        </div>
      )}

      <div className="flex items-baseline justify-between">
        <span className="text-base font-semibold tabular-nums text-pri">
          {formatEstimate(station.waiting)}{' '}
          <span className="text-xs font-normal text-sec">waiting</span>
        </span>
        <span
          className={clsx(
            'font-mono text-xs font-medium',
            station.growthPerMin > 0
              ? 'text-red-400'
              : station.growthPerMin < 0
                ? 'text-blue-400'
                : 'text-sec',
          )}
        >
          {formatTrend(station.growthPerMin)}
        </span>
      </div>

      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-base"
        role="meter"
        aria-label="Crowding"
        aria-valuenow={gaugePct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{ width: `${gaugePct}%`, background: style.color }}
        />
      </div>

      {topDestinations && <div className="truncate text-[11px] text-sec">→ {topDestinations}</div>}

      <div
        className={clsx(
          'flex items-center gap-1.5 text-[11px] font-medium',
          arrivingEtas.length ? 'text-cyan-400' : 'text-amber-400',
        )}
      >
        <Bus className="h-3.5 w-3.5" aria-hidden />
        <span>
          {arrivingEtas.length
            ? `${arrivingEtas.length} arriving · ${nextEta === 0 ? 'next arriving now' : `next in ${nextEta} min`}`
            : 'No buses assigned'}
        </span>
      </div>
    </button>
  );
});
