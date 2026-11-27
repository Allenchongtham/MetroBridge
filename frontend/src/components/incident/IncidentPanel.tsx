import clsx from 'clsx';
import { LoaderCircle } from 'lucide-react';
import { stationName } from '@/data/network/networkData';
import { formatClock, formatEstimate } from '@/lib/format';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { selectKpis } from '@/store/selectors';
import { DecisionCard } from './DecisionCard';

/** Disruption facts + the deploy decision (brief 7.3 "incident" mode). */
export function IncidentPanel() {
  const incident = useControlRoomStore((s) => s.incident);
  const plan = useControlRoomStore((s) => s.plan);
  const stranded = useControlRoomStore((s) => selectKpis(s).stranded);
  const metro = incident.metro;
  const suspended = metro?.status === 'suspended';
  const section =
    metro?.from && metro?.to
      ? `${stationName(metro.from)} ↔ ${stationName(metro.to)}`
      : metro?.line;
  const replanning = incident.decision?.decision === 'standby' || plan?.status === 'rejected';

  return (
    <>
      <div
        className={clsx(
          'space-y-3 rounded-md border p-3.5',
          suspended
            ? 'border-red-500/40 bg-red-500/[0.07]'
            : 'border-amber-500/40 bg-amber-500/[0.07]',
        )}
      >
        <div
          className={clsx(
            'flex items-center justify-between font-mono text-xs',
            suspended ? 'text-red-400' : 'text-amber-400',
          )}
        >
          <span>
            DISRUPTION DETECTED ·{' '}
            {incident.startedAt ? formatClock(incident.startedAt, false) : '--:--'}
          </span>
          <span>{incident.id ?? '—'}</span>
        </div>
        <div>
          <div className="text-base font-semibold text-pri">
            {metro?.line}{' '}
            {suspended
              ? 'suspended'
              : metro?.status === 'partial'
                ? 'partially running'
                : metro?.status}
          </div>
          <div className="mt-0.5 text-xs text-sec">{section}</div>
        </div>
        <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
          <Fact label="Cause" value={metro?.cause ?? 'Under investigation'} />
          <Fact
            label="Est. duration"
            value={
              metro?.est_duration_min
                ? `${metro.est_duration_min[0]}–${metro.est_duration_min[1]} min`
                : 'Unknown'
            }
          />
          <Fact
            label="Stations affected"
            value={
              incident.affected.length
                ? `${incident.affected.length} (${incident.severity ?? '—'} severity)`
                : 'Assessing…'
            }
          />
          <Fact label="Stranded (est.)" value={stranded > 0 ? formatEstimate(stranded) : '—'} />
        </div>
      </div>

      <DecisionCard decision={incident.decision} />

      {replanning && (
        <div className="flex items-center gap-2 rounded-md border border-line bg-base p-3 text-xs text-sec">
          <LoaderCircle className="h-4 w-4 animate-spin text-blue-400" />
          Plan rejected. Condense is preparing a revised plan…
        </div>
      )}
      {incident.decision?.decision === 'none' && (
        <p className="text-xs text-sec">
          MetroBridge keeps watching the queues and will recommend buses if the situation worsens.
        </p>
      )}
    </>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-line bg-panel p-2">
      <div className="text-mut">{label}</div>
      <div className="font-medium text-pri">{value}</div>
    </div>
  );
}
