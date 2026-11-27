import clsx from 'clsx';
import { LocateFixed, Megaphone } from 'lucide-react';
import { useMemo } from 'react';
import { StatusPill } from '@/components/common/StatusPill';
import { LazyStrandedChart } from '@/components/summary/LazyStrandedChart';
import { METRO_LINE_NAME, STATION_BY_ID } from '@/data/network/networkData';
import { corridorColor } from '@/lib/colors';
import { formatEstimate, formatTrend } from '@/lib/format';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { selectSuspendedStationIds } from '@/store/selectors';
import type { StationId } from '@/types/contracts';

/** Right panel for one station (brief 7.3 "station-detail"). */
export function StationDetail({ stationId }: { stationId: StationId }) {
  const info = STATION_BY_ID[stationId];
  const station = useControlRoomStore((s) => s.stations[stationId]);
  const passenger = useControlRoomStore((s) => s.passengerInfo[stationId]);
  const suspended = useControlRoomStore((s) => selectSuspendedStationIds(s).includes(stationId));
  const buses = useControlRoomStore((s) => s.buses);
  const { selectBus, locateOnMap, setPassengerPreviewOpen } = useControlRoomStore.getState();

  const arriving = useMemo(
    () =>
      Object.values(buses)
        .filter(
          (b) =>
            b.corridorId &&
            b.nextStation === stationId &&
            (b.assignmentStatus === 'en_route' || b.assignmentStatus === 'serving'),
        )
        .sort((a, b) => (a.etaMin ?? 99) - (b.etaMin ?? 99)),
    [buses, stationId],
  );

  if (!info || !station) return null;
  const capacityPct = Math.min(100, Math.round((station.waiting / info.capacity) * 100));
  const dest = Object.entries(station.destSplit).sort((a, b) => b[1] - a[1]);

  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold text-pri">{info.name}</h3>
          <div className="text-xs text-sec" lang="kn">
            {info.nameKn} · {METRO_LINE_NAME}
            {suspended && <span className="text-purple-300"> · inside affected section</span>}
          </div>
        </div>
        <StatusPill status={station.status} />
      </div>

      <div className="flex items-baseline justify-between rounded-lg border border-line bg-base p-3.5">
        <div>
          <div className="text-xs text-sec">Estimated waiting</div>
          <div className="text-2xl font-semibold tabular-nums text-pri">
            {formatEstimate(station.waiting)}
          </div>
          <div className="text-[11px] text-mut">
            {capacityPct}% of platform capacity ({info.capacity.toLocaleString('en-IN')})
          </div>
        </div>
        <div className="text-right">
          <div className="text-xs text-sec">Queue trend</div>
          <div
            className={clsx(
              'font-mono text-lg font-semibold',
              station.growthPerMin > 0
                ? 'text-red-400'
                : station.growthPerMin < 0
                  ? 'text-blue-400'
                  : 'text-sec',
            )}
          >
            {formatTrend(station.growthPerMin)}
          </div>
          {station.estWaitMin !== undefined && station.waiting > 0 && (
            <div className="text-[11px] text-mut">~{station.estWaitMin} min wait</div>
          )}
        </div>
      </div>

      <section className="space-y-1.5">
        <h4 className="section-label">Waiting over time</h4>
        <div className="rounded-lg border border-line bg-base p-2">
          <LazyStrandedChart points={station.history} noun="waiting" heightClass="h-32" />
        </div>
      </section>

      <section className="space-y-1.5">
        <h4 className="section-label">Where people are going</h4>
        {dest.length === 0 ? (
          <div className="text-xs text-mut">No destination estimate yet.</div>
        ) : (
          <div className="space-y-1.5">
            {dest.map(([name, pct]) => (
              <div
                key={name}
                className="grid grid-cols-[110px_1fr_36px] items-center gap-2 text-xs"
              >
                <span className="truncate text-pri">{name}</span>
                <div className="h-2 overflow-hidden rounded-full bg-base">
                  <div className="h-full rounded-full bg-cyan-500" style={{ width: `${pct}%` }} />
                </div>
                <span className="text-right font-mono text-sec">{pct}%</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-1.5">
        <h4 className="section-label">Shuttles arriving ({arriving.length})</h4>
        {arriving.length === 0 ? (
          <div className="text-xs text-mut">No shuttles heading here right now.</div>
        ) : (
          <div className="space-y-1">
            {arriving.slice(0, 6).map((b) => (
              <button
                key={b.id}
                onClick={() => selectBus(b.id)}
                className="flex w-full items-center justify-between rounded border border-line bg-base px-2.5 py-1.5 text-xs hover:border-cyan-500/50"
              >
                <span className="flex items-center gap-1.5">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ background: corridorColor(b.corridorId!) }}
                  />
                  <span className="font-mono font-semibold text-pri">{b.id}</span>
                  <span className="text-sec">{b.corridorId}</span>
                </span>
                <span
                  className={clsx('font-mono', b.delayMin > 0 ? 'text-amber-400' : 'text-cyan-400')}
                >
                  {b.etaMin !== undefined ? `${b.etaMin} min` : '—'}
                  {b.delayMin > 0 ? ` (+${b.delayMin})` : ''}
                </span>
              </button>
            ))}
            {arriving.length > 6 && (
              <div className="text-[11px] text-mut">+{arriving.length - 6} more</div>
            )}
          </div>
        )}
      </section>

      <div className="grid grid-cols-3 gap-2 text-xs">
        <Tile label="Gate entries" value={station.gateEntries} hint="last tick" />
        <Tile label="Gate exits" value={station.gateExits} hint="last tick" />
        <Tile label="Boarded shuttles" value={station.boardedTotal} hint="total" />
      </div>

      <section className="space-y-1.5">
        <h4 className="section-label">Passenger message</h4>
        {passenger?.lines.length ? (
          <div className="space-y-1 rounded-lg border border-line bg-base p-2.5 text-xs">
            {passenger.lines.map((l) => (
              <div key={l.corridor_id} className="flex items-center justify-between gap-2">
                <span className="text-pri">
                  <span
                    className="font-mono font-semibold"
                    style={{ color: corridorColor(l.corridor_id) }}
                  >
                    {l.corridor_id}
                  </span>{' '}
                  to {l.to} · {l.gate}
                </span>
                <span className="font-mono text-emerald-400">every {l.every_min} min</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-xs text-mut">No passenger message published for this station.</div>
        )}
      </section>

      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={() => locateOnMap('station', stationId)}
          className="btn-ghost flex h-9 items-center justify-center gap-1.5"
        >
          <LocateFixed className="h-3.5 w-3.5" /> Locate on map
        </button>
        <button
          onClick={() => setPassengerPreviewOpen(true, stationId)}
          className="btn-ghost flex h-9 items-center justify-center gap-1.5"
        >
          <Megaphone className="h-3.5 w-3.5" /> Passenger preview
        </button>
      </div>
    </>
  );
}

function Tile({ label, value, hint }: { label: string; value?: number; hint: string }) {
  return (
    <div className="rounded-lg border border-line bg-base p-2.5">
      <div className="text-mut">{label}</div>
      <div className="text-base font-semibold tabular-nums text-pri">
        {value !== undefined ? value.toLocaleString('en-IN') : '—'}
      </div>
      <div className="text-[10px] text-mut">{hint}</div>
    </div>
  );
}
