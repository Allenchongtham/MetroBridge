import clsx from 'clsx';
import { LocateFixed, SatelliteDish, TriangleAlert } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { ReasonChip } from '@/components/common/ReasonChip';
import { findBusRoute, stationName } from '@/data/network/networkData';
import { BUS_CLASS_STYLE, corridorColor } from '@/lib/colors';
import { busPlanReasons, busStatusLabel, nextStopLabel } from '@/lib/busStatus';
import { corridorRouteName } from '@/lib/corridors';
import { formatAge } from '@/lib/format';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { isBusStale } from '@/store/selectors';

const VERDICT = {
  chosen: { title: 'Why it was chosen', tone: 'border-emerald-500/30 bg-emerald-500/[0.07]' },
  not_chosen: { title: 'Why it was not chosen', tone: 'border-line bg-base' },
  not_in_plan: { title: 'Bus pool assessment', tone: 'border-line bg-base' },
};

/** Right panel for one bus (brief 7.3 "bus-detail"): status, ETA, load, why chosen / not, GPS. */
export function BusDetail({ busId }: { busId: string }) {
  const bus = useControlRoomStore((s) => s.buses[busId]);
  const plan = useControlRoomStore((s) => s.plan);
  const corridor = useControlRoomStore((s) =>
    bus?.corridorId ? s.corridors[bus.corridorId] : undefined,
  );
  const now = useControlRoomStore((s) => s.simClock.now);
  const locateOnMap = useControlRoomStore((s) => s.locateOnMap);

  if (!bus) {
    return <EmptyState title={busId} description="Waiting for this bus to report in…" />;
  }
  const stale = isBusStale(bus, now);
  const cls = bus.busClass ? BUS_CLASS_STYLE[bus.busClass] : undefined;
  const route = findBusRoute(bus.route);
  const { verdict, reasons } = busPlanReasons(bus, plan);
  const gpsTs = bus.lastGpsTs ?? bus.telemetryAt;
  const etas = Object.entries(bus.etaByStation)
    .filter((e): e is [string, number] => e[1] !== undefined)
    .sort((a, b) => a[1] - b[1])
    .slice(0, 3);

  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-mono text-lg font-semibold text-pri">{bus.id}</h3>
          <div className="text-xs text-sec">
            {route ? route.name : (bus.route ?? bus.depot ?? '—')}
            {route?.protected && <span className="text-gray-400"> · protected busy route</span>}
          </div>
        </div>
        {cls && (
          <span className="flex items-center gap-1.5 rounded-full border border-line bg-base px-2.5 py-0.5 text-xs font-medium text-pri">
            <span className="h-2 w-2 rounded-sm" style={{ background: cls.color }} />
            {cls.label}
          </span>
        )}
      </div>

      {stale && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/[0.07] p-2.5 text-xs text-amber-300"
        >
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            GPS is stale (last fix {formatAge(gpsTs, now)}). Position untrusted: this bus is
            excluded from plans.
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 text-xs">
        <Fact label="Status" value={busStatusLabel(bus, now)} />
        <Fact
          label="Corridor"
          value={bus.corridorId ? bus.corridorId : '—'}
          dot={bus.corridorId ? corridorColor(bus.corridorId) : undefined}
          hint={corridor ? corridorRouteName(corridor.stops) : undefined}
        />
        <Fact
          label="Next stop"
          value={nextStopLabel(bus) ?? '—'}
          hint={bus.delayMin > 0 ? `Delayed +${bus.delayMin} min` : undefined}
          warn={bus.delayMin > 0}
        />
        <Fact label="Load" value={bus.loadPct !== undefined ? `${bus.loadPct}%` : '—'} />
        <Fact
          label="Speed"
          value={bus.speedKmh !== undefined ? `${Math.round(bus.speedKmh)} km/h` : '—'}
        />
        <Fact
          label="Boarded"
          value={bus.boardedTotal ? bus.boardedTotal.toLocaleString('en-IN') : '0'}
          hint="shuttle passengers"
        />
      </div>

      <section className={clsx('space-y-1.5 rounded-md border p-3', VERDICT[verdict].tone)}>
        <h4 className="section-label">{VERDICT[verdict].title}</h4>
        {reasons.length ? (
          <div className="flex flex-wrap gap-1.5">
            {reasons.map((r) => (
              <ReasonChip key={r} reason={r} />
            ))}
          </div>
        ) : (
          <div className="text-xs text-mut">No assessment yet.</div>
        )}
        {bus.diversionCost && (
          <div className="text-[11px] text-sec">Diversion cost: {bus.diversionCost}</div>
        )}
      </section>

      {etas.length > 0 && (
        <section className="space-y-1.5">
          <h4 className="section-label">Could reach</h4>
          <div className="space-y-1 text-xs">
            {etas.map(([id, eta]) => (
              <div
                key={id}
                className="flex justify-between rounded border border-line bg-base px-2.5 py-1"
              >
                <span className="text-pri">{stationName(id)}</span>
                <span className="font-mono text-blue-400">{eta} min</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="flex items-center gap-2 rounded-md border border-line bg-base p-2.5 text-xs">
        <SatelliteDish className={clsx('h-4 w-4', stale ? 'text-amber-400' : 'text-emerald-400')} />
        <span className="text-sec">
          GPS {stale ? 'stale' : 'fresh'} · last fix {formatAge(gpsTs, now)}
          {bus.lat !== undefined && (
            <span className="font-mono text-mut">
              {' '}
              · {bus.lat.toFixed(4)}, {bus.lng?.toFixed(4)}
            </span>
          )}
        </span>
      </div>

      <button
        onClick={() => locateOnMap('bus', busId)}
        disabled={bus.lat === undefined}
        className="btn-ghost flex h-9 w-full items-center justify-center gap-1.5 disabled:opacity-50"
      >
        <LocateFixed className="h-3.5 w-3.5" /> Locate on map
      </button>
    </>
  );
}

function Fact({
  label,
  value,
  hint,
  dot,
  warn,
}: {
  label: string;
  value: string;
  hint?: string;
  dot?: string;
  warn?: boolean;
}) {
  return (
    <div className="rounded-md border border-line bg-base p-2.5">
      <div className="text-mut">{label}</div>
      <div className="flex items-center gap-1.5 font-medium text-pri">
        {dot && <span className="h-2 w-2 rounded-full" style={{ background: dot }} />}
        <span className="truncate">{value}</span>
      </div>
      {hint && (
        <div className={clsx('truncate text-[11px]', warn ? 'text-amber-400' : 'text-mut')}>
          {hint}
        </div>
      )}
    </div>
  );
}
