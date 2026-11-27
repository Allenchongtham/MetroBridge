import clsx from 'clsx';
import { memo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { StatusPill } from '@/components/common/StatusPill';
import { STATION_BY_ID } from '@/data/network/networkData';
import { METRO_LINE_COLOR, STATION_STATUS_STYLE } from '@/lib/colors';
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

  const railColor = insideSuspended ? METRO_LINE_COLOR : style.color;
  const rail = (
    <div className="relative flex w-3 shrink-0 justify-center" aria-hidden>
      <span
        className={clsx(
          'absolute bottom-[-8px] top-4 w-px',
          insideSuspended ? 'border-l border-dashed' : 'bg-[var(--border-strong)]',
        )}
        style={insideSuspended ? { borderColor: railColor } : undefined}
      />
      <span
        className={clsx(
          'relative mt-3 h-[7px] w-[7px] rounded-full',
          station.status === 'critical' && 'pulse-critical',
        )}
        style={{ background: railColor }}
      />
    </div>
  );
  const cardClass = clsx(
    'min-w-0 flex-1 rounded-[5px] border text-left transition-colors',
    selected ? 'border-blue-500/60 bg-hover' : 'border-line bg-elevated hover:bg-hover',
  );

  if (quiet) {
    return (
      <div className="flex gap-2">
        {rail}
        <button
          onClick={() => selectStation(stationId)}
          className={clsx(cardClass, 'flex items-center justify-between gap-2 px-2.5 py-2')}
        >
          <span className="truncate text-[13px] font-medium text-pri">{info.name}</span>
          <StatusPill status={station.status === 'cleared' ? 'cleared' : 'normal'} />
        </button>
      </div>
    );
  }

  const gaugePct = Math.min(100, Math.round((station.waiting / info.capacity) * 100));
  const topDestinations = Object.entries(station.destSplit)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([dest, pct]) => `${dest} ${pct}%`)
    .join(' · ');
  const nextEta = arrivingEtas.length ? Math.min(...arrivingEtas) : undefined;
  const n = arrivingEtas.length;

  return (
    <div className="flex gap-2">
      {rail}
      <button
        onClick={() => selectStation(stationId)}
        className={clsx(cardClass, 'space-y-1.5 px-2.5 py-2')}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-[13px] font-medium text-pri">{info.name}</span>
          <StatusPill status={station.status} />
        </div>

        {insideSuspended && (
          <div className="font-mono text-[10px] font-medium uppercase tracking-wider text-purple-300">
            {metroPartial ? 'Disrupted' : 'Suspended'} section
          </div>
        )}

        <div className="flex items-baseline justify-between gap-2">
          <span className="tabular-nums">
            <span className="text-[15px] font-semibold text-pri">
              {formatEstimate(station.waiting)}
            </span>{' '}
            <span className="text-[11px] text-mut">/ {info.capacity.toLocaleString('en-IN')}</span>
          </span>
          <span
            className={clsx(
              'font-mono text-[11px]',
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
          className="h-[3px] w-full overflow-hidden rounded-full bg-base"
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

        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="truncate text-sec">{topDestinations}</span>
          <span className={clsx('shrink-0 font-mono', n ? 'text-blue-400' : 'text-amber-400')}>
            {n
              ? `${n} bus${n === 1 ? '' : 'es'} · ${nextEta === 0 ? 'now' : `${nextEta}m`}`
              : 'No bus'}
          </span>
        </div>
      </button>
    </div>
  );
});
