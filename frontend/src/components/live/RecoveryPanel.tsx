import { CircleCheck, LoaderCircle } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { formatClock, formatEstimate, formatTrend } from '@/lib/format';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { selectKpis } from '@/store/selectors';
import { CorridorProgress } from './CorridorProgress';

/**
 * Metro is back: shuttles finish their trips and return (brief 7.3 "recovery" mode). Crowding
 * escalations from the live phase are no longer actionable, so they stay in the timeline only.
 */
export function RecoveryPanel() {
  const metro = useControlRoomStore((s) => s.incident.metro);
  const restoredAt = useControlRoomStore((s) => s.incident.restoredAt);
  const kpis = useControlRoomStore(useShallow(selectKpis));
  const fleet = useControlRoomStore(
    useShallow((s) => {
      const counts = { serving: 0, returning: 0, released: 0 };
      for (const b of Object.values(s.buses)) {
        if (!b.corridorId) continue;
        if (b.assignmentStatus === 'returning') counts.returning += 1;
        else if (b.assignmentStatus === 'released') counts.released += 1;
        else if (b.assignmentStatus) counts.serving += 1;
      }
      return counts;
    }),
  );

  return (
    <>
      <div className="space-y-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/[0.07] p-3.5">
        <div className="flex items-center gap-2 text-sm font-semibold text-emerald-400">
          <CircleCheck className="h-4 w-4" />
          <span>
            {metro?.line ?? 'Metro'} restored
            {restoredAt ? ` at ${formatClock(restoredAt, false)}` : ''}
          </span>
        </div>
        <p className="text-xs text-sec">
          Recovery mode: trains are clearing the backlog. Shuttles finish their current trips, then
          return to depot. No new buses are dispatched.
        </p>
      </div>

      <div className="grid grid-cols-3 gap-2 text-xs">
        <Tile label="Still serving" value={fleet.serving} />
        <Tile label="Returning" value={fleet.returning} />
        <Tile label="Back at depot" value={fleet.released} tone="text-emerald-400" />
      </div>

      <div className="flex items-center justify-between rounded-md border border-line bg-base p-3 text-xs">
        <span className="text-sec">Still waiting across stations</span>
        <span className="font-semibold text-pri">
          {formatEstimate(kpis.stranded)}{' '}
          <span className={kpis.strandedTrend < 0 ? 'text-blue-400' : 'text-sec'}>
            {formatTrend(kpis.strandedTrend)}
          </span>
        </span>
      </div>

      <CorridorProgress />

      <div className="flex items-center gap-2 rounded-md border border-line bg-base p-3 text-xs text-sec">
        <LoaderCircle className="h-4 w-4 animate-spin text-blue-400" />
        Incident summary is generated once queues have cleared.
      </div>
    </>
  );
}

function Tile({
  label,
  value,
  tone = 'text-pri',
}: {
  label: string;
  value: number;
  tone?: string;
}) {
  return (
    <div className="rounded-md border border-line bg-base p-2.5">
      <div className="text-mut">{label}</div>
      <div className={`text-lg font-semibold tabular-nums ${tone}`}>{value}</div>
    </div>
  );
}
