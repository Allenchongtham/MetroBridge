import { Radio } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { stationName } from '@/data/network/networkData';
import { formatClock, minutesBetween } from '@/lib/format';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { selectKpis } from '@/store/selectors';
import { CorridorProgress } from './CorridorProgress';
import { EscalationCard } from './EscalationCard';
import { RebalanceCard } from './RebalanceCard';

/** Right panel while shuttles run (brief 7.3 "live" mode). */
export function LiveOperationPanel() {
  const plan = useControlRoomStore((s) => s.plan);
  const startedAt = useControlRoomStore((s) => s.incident.startedAt);
  const metro = useControlRoomStore((s) => s.incident.metro);
  const now = useControlRoomStore((s) => s.simClock.now);
  const kpis = useControlRoomStore(useShallow(selectKpis));
  const section =
    metro?.from && metro?.to
      ? `${stationName(metro.from)} ↔ ${stationName(metro.to)}`
      : metro?.line;
  const runningFor = startedAt && now ? Math.round(minutesBetween(startedAt, now)) : undefined;

  return (
    <>
      <div className="flex items-start gap-2.5 rounded-lg border border-blue-500/30 bg-blue-500/10 p-3 text-xs">
        <Radio className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
        <div className="min-w-0">
          <div className="font-semibold text-pri">
            Plan {plan?.plan_id} live · {kpis.busesDeployed} buses
          </div>
          <div className="text-sec">
            {metro?.line} {metro?.status} {section}
            {runningFor !== undefined && ` · incident ${runningFor} min old`}
            {now && ` · ${formatClock(now, false)}`}
          </div>
        </div>
      </div>
      <RebalanceCard />
      <EscalationCard />
      <CorridorProgress />
    </>
  );
}

/** Demo-only footer: the metro restoration is simulated (never claims real integration). */
export function LiveOperationFooter() {
  const triggerDemo = useControlRoomStore((s) => s.triggerDemo);
  return (
    <button
      onClick={() => triggerDemo('restore_metro')}
      className="h-10 w-full rounded-md border border-emerald-500/50 bg-emerald-600/20 text-xs font-semibold text-emerald-300 hover:bg-emerald-600/30"
      title="Demo control: simulate the metro coming back"
    >
      Simulate metro restored → recovery
    </button>
  );
}
