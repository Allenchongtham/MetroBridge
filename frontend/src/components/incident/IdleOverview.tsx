import { CircleCheck, Play } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { DEPOTS, METRO_LINE_NAME, STATIONS } from '@/data/network/networkData';
import { useControlRoomStore } from '@/store/controlRoomStore';

/** Right panel when nothing is happening: line status, standby fleet, demo launch. */
export function IdleOverview() {
  const sparesByDepot = useControlRoomStore(
    useShallow((s) => {
      const counts: Record<string, number> = {};
      for (const b of Object.values(s.buses)) {
        if (b.busClass === 'spare' && b.depot && !b.corridorId)
          counts[b.depot] = (counts[b.depot] ?? 0) + 1;
      }
      return DEPOTS.map((d) => counts[d.name] ?? 0);
    }),
  );
  const loadScenario = useControlRoomStore((s) => s.loadScenario);

  return (
    <>
      <div className="space-y-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
        <div className="flex items-center gap-2 text-base font-semibold text-emerald-400">
          <CircleCheck className="h-5 w-5" />
          <span>All lines normal</span>
        </div>
        <p className="text-xs text-sec">
          {METRO_LINE_NAME} running normally across all {STATIONS.length} monitored stations. The
          Condense pipeline is streaming gate counts and bus telemetry.
        </p>
      </div>

      <div className="space-y-2.5 rounded-lg border border-line bg-base p-3.5">
        <div className="section-label">Standby fleet</div>
        {DEPOTS.map((d, i) => (
          <div key={d.id} className="flex items-center justify-between text-sm">
            <span className="font-medium text-pri">{d.name}</span>
            <span className="rounded-full bg-teal-500/15 px-2 py-0.5 font-mono text-xs text-teal-400">
              {sparesByDepot[i]} spare{sparesByDepot[i] === 1 ? '' : 's'} ready
            </span>
          </div>
        ))}
      </div>

      <div className="space-y-2 rounded-lg border border-line bg-base p-3.5">
        <div className="section-label">Demo</div>
        <p className="text-xs text-sec">
          Replay an evening-peak train fault (modelled on the 23 June 2026 Purple Line disruption)
          or a short signal glitch. Everything is simulated.
        </p>
        <button
          onClick={() => loadScenario('main_disruption')}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-purple-600 py-2.5 text-xs font-semibold text-white hover:bg-purple-500"
        >
          <Play className="h-3.5 w-3.5" /> Simulate main disruption
        </button>
        <button
          onClick={() => loadScenario('short_glitch')}
          className="w-full rounded-md border border-line py-2 text-xs font-medium text-sec hover:text-pri"
        >
          Simulate short glitch
        </button>
      </div>
    </>
  );
}
