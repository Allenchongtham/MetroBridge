import clsx from 'clsx';
import { useShallow } from 'zustand/react/shallow';
import { AnimatedNumber } from '@/components/common/AnimatedNumber';
import { Skeleton } from '@/components/common/Skeleton';
import { PROTECTED_ROUTES, stationName } from '@/data/network/networkData';
import { formatTrend } from '@/lib/format';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { selectKpis } from '@/store/selectors';

interface KpiTileProps {
  label: string;
  tooltip: string;
  value: React.ReactNode;
  sub: string;
  subClass: string;
}

function KpiTile({ label, tooltip, value, sub, subClass }: KpiTileProps) {
  return (
    <div
      className="flex flex-col justify-between rounded-lg border border-line bg-base/70 px-3 py-1.5"
      title={tooltip}
    >
      <span className="truncate text-[11px] font-medium text-sec">{label}</span>
      <div className="mt-0.5 whitespace-nowrap text-2xl font-semibold leading-tight tabular-nums text-pri">
        {value}
      </div>
      <div className={clsx('truncate text-[11px] font-medium', subClass)}>{sub}</div>
    </div>
  );
}

/** Situation at a glance (brief 7.2). All values are derived from the store. */
export function KpiStrip() {
  const k = useControlRoomStore(useShallow(selectKpis));
  const metro = useControlRoomStore((s) => s.incident.metro);
  const loading = useControlRoomStore((s) => s.lastMessageAt === null);
  const idle = k.phase === 'normal';
  const resolved = k.phase === 'resolved';
  const planPending =
    k.planStatus === 'proposed' || k.planStatus === 'editing' || k.planStatus === 'approving';
  const suspended =
    metro && (metro.status === 'suspended' || metro.status === 'partial') && metro.from && metro.to;

  const trendClass =
    k.strandedTrend > 5
      ? 'text-red-400'
      : k.strandedTrend < -5
        ? 'text-blue-400'
        : 'text-emerald-400';
  const trendText =
    k.strandedTrend > 5
      ? `↑ ${formatTrend(k.strandedTrend)}`
      : k.strandedTrend < -5
        ? `↓ ${formatTrend(k.strandedTrend)}`
        : 'Stable';

  if (loading) {
    return (
      <section
        aria-busy
        aria-label="Key figures (loading)"
        className="shrink-0 border-b border-line bg-panel px-4 py-2.5"
      >
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: 6 }, (_, n) => (
            <Skeleton key={n} className="h-[78px]" />
          ))}
        </div>
      </section>
    );
  }

  return (
    <section
      aria-live="polite"
      aria-label="Key figures"
      className="shrink-0 border-b border-line bg-panel px-4 py-2.5"
    >
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <KpiTile
          label="People stranded (est.)"
          tooltip="Estimated from metro gate counts and historical destination splits."
          value={
            k.stranded > 0 ? (
              <AnimatedNumber
                value={k.stranded}
                format={(v) => `~${Math.round(v).toLocaleString('en-IN')}`}
              />
            ) : (
              '0'
            )
          }
          sub={idle || resolved ? 'All lines normal' : trendText}
          subClass={idle || resolved ? 'text-emerald-400' : trendClass}
        />
        <KpiTile
          label="Stations affected"
          tooltip="Stations with active queues or inside the suspended section."
          value={`${k.stationsAffected} of ${k.stationsTotal}`}
          sub={
            suspended
              ? `${stationName(metro.from!)} ↔ ${stationName(metro.to!)} ${metro.status === 'suspended' ? 'suspended' : 'disrupted'}`
              : k.stationsAffected > 0
                ? 'Queues clearing'
                : 'Line clear'
          }
          subClass={k.stationsAffected > 0 ? 'text-amber-400' : 'text-emerald-400'}
        />
        <KpiTile
          label="Buses deployed"
          tooltip="Buses assigned to shuttle corridors."
          value={
            k.busesDeployed > 0 ? (
              <AnimatedNumber value={k.busesDeployed} />
            ) : planPending ? (
              `${k.busesRecommended} rec.`
            ) : (
              '0'
            )
          }
          sub={
            k.busesDeployed > 0
              ? `${k.busesEnRoute} en route · ${k.busesServing} serving`
              : planPending
                ? 'Awaiting approval'
                : 'Depot spares ready'
          }
          subClass={
            k.busesDeployed > 0 ? 'text-cyan-400' : planPending ? 'text-amber-400' : 'text-sec'
          }
        />
        <KpiTile
          label="Avg wait at stations"
          tooltip="Estimated average wait across affected stations (queue ÷ clearing rate)."
          value={
            k.avgWaitMin !== undefined ? (
              <AnimatedNumber value={k.avgWaitMin} format={(v) => `~${Math.round(v)} min`} />
            ) : (
              '—'
            )
          }
          sub={k.avgWaitMin !== undefined ? 'Est. across affected stops' : 'Normal headways'}
          subClass="text-sec"
        />
        <KpiTile
          label="People moved"
          tooltip="Total commuters carried by MetroBridge shuttles."
          value={<AnimatedNumber value={k.peopleMoved} />}
          sub={
            k.busesDeployed > 0 || k.peopleMoved > 0
              ? 'Cumulative by shuttles'
              : 'No shuttles running'
          }
          subClass={k.peopleMoved > 0 ? 'text-emerald-400' : 'text-sec'}
        />
        <KpiTile
          label="Busy routes protected"
          tooltip="High-load routes are locked so their riders are never stranded."
          value={`${k.protectedRoutes} routes`}
          sub={`${k.protectedBusesTaken} buses taken (${PROTECTED_ROUTES.map((r) => r.id).join(', ')})`}
          subClass={k.protectedBusesTaken === 0 ? 'text-emerald-400' : 'text-red-400'}
        />
      </div>
    </section>
  );
}
