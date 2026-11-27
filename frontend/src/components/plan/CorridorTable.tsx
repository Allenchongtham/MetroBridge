import { corridorColor } from '@/lib/colors';
import { corridorRouteName, groupPlanByCorridor } from '@/lib/corridors';
import { formatEstimate } from '@/lib/format';
import { useControlRoomStore } from '@/store/controlRoomStore';
import type { PlanState } from '@/store/storeTypes';

/** Section A: shuttle corridors with demand, first ETA and bus count. */
export function CorridorTable({ plan }: { plan: PlanState }) {
  const corridors = useControlRoomStore((s) => s.corridors);
  const { groups } = groupPlanByCorridor(plan);
  const etaByBus = new Map(plan.assignments.map((a) => [a.bus_id, a.eta_min]));

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="section-label">A. Shuttle corridors ({groups.length})</h3>
        <span className="text-[11px] text-mut">Dashed on map until approved</span>
      </div>
      <div className="divide-y divide-[var(--border-default)] overflow-hidden rounded-lg border border-line">
        {groups.map(({ corridorId, busIds }) => {
          const c = corridors[corridorId];
          const etas = busIds
            .map((id) => etaByBus.get(id))
            .filter((v): v is number => v !== undefined);
          const needed = c?.busesNeeded;
          return (
            <div
              key={corridorId}
              className="flex items-center justify-between gap-2 bg-base/60 p-2.5 text-xs"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 font-semibold text-pri">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ background: corridorColor(corridorId) }}
                  />
                  <span>{corridorId}</span>
                  <span className="truncate font-medium text-sec">
                    {c ? corridorRouteName(c.stops) : '—'}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] text-mut">
                  {c ? `${formatEstimate(c.waiting)} waiting` : 'Demand pending'} · First ETA{' '}
                  {etas.length ? `${Math.min(...etas)} min` : '—'}
                </div>
              </div>
              <span
                className="shrink-0 rounded-full border border-line bg-elevated px-2 py-0.5 font-mono text-[11px] text-pri"
                title={needed !== undefined ? `Demand suggests ${needed} buses` : undefined}
              >
                {busIds.length} buses
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
