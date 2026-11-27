import clsx from 'clsx';
import { ReasonChip } from '@/components/common/ReasonChip';
import { corridorColor } from '@/lib/colors';
import { groupPlanByCorridor } from '@/lib/corridors';
import { useControlRoomStore } from '@/store/controlRoomStore';
import type { PlanState } from '@/store/storeTypes';

export const REMOVE_OPTION = '__remove__';

/** Section B: chosen buses grouped by corridor; in edit mode each can be reassigned or removed. */
export function BusChoiceList({ plan }: { plan: PlanState }) {
  const buses = useControlRoomStore((s) => s.buses);
  const selectBus = useControlRoomStore((s) => s.selectBus);
  const setPlanEdit = useControlRoomStore((s) => s.setPlanEdit);
  const editing = plan.status === 'editing';
  const { groups } = groupPlanByCorridor(plan);
  const corridorIds = groups.map((g) => g.corridorId);
  const assignment = new Map(plan.assignments.map((a) => [a.bus_id, a]));
  const changed = new Set(plan.conflict?.changedBusIds ?? []);
  const total = groups.reduce((n, g) => n + g.busIds.length, 0);

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="section-label">B. Buses chosen ({total})</h3>
        {editing && (
          <span className="text-[11px] font-medium text-cyan-400">
            Edit mode: reassign corridors
          </span>
        )}
      </div>
      <div className="space-y-2">
        {groups.map(({ corridorId, busIds }) => (
          <div
            key={corridorId}
            className="space-y-1.5 rounded-lg border border-line bg-base/50 p-2"
          >
            <div
              className="flex items-center gap-1.5 text-[11px] font-semibold"
              style={{ color: corridorColor(corridorId) }}
            >
              <span>● {corridorId}</span>
              <span className="font-normal text-sec">· {busIds.length} buses</span>
            </div>
            {busIds.length === 0 && (
              <div className="px-2 text-[11px] text-amber-400">⚠ No buses on this corridor</div>
            )}
            {busIds.map((busId) => {
              const bus = buses[busId];
              const a = assignment.get(busId);
              const edited = busId in plan.edits;
              const reasons = a?.reasons ?? bus?.poolReasons ?? [];
              return (
                <div
                  key={busId}
                  className={clsx(
                    'flex items-center justify-between gap-2 rounded border bg-panel px-2 py-1.5 text-xs',
                    changed.has(busId) || edited ? 'border-cyan-500/60' : 'border-line',
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => selectBus(busId)}
                        className="font-mono font-semibold text-pri hover:text-cyan-400"
                      >
                        {busId}
                      </button>
                      <span className="truncate text-[11px] text-sec">
                        {bus?.route ?? bus?.depot ?? ''}
                      </span>
                      {edited && (
                        <span className="text-[10px] font-medium text-cyan-400">edited</span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-x-2 truncate">
                      {reasons.map((r) => (
                        <ReasonChip key={r} reason={r} variant="inline" />
                      ))}
                    </div>
                  </div>
                  {editing ? (
                    <select
                      aria-label={`Corridor for ${busId}`}
                      value={corridorId}
                      onChange={(e) =>
                        setPlanEdit(busId, e.target.value === REMOVE_OPTION ? null : e.target.value)
                      }
                      className="rounded border border-line bg-base px-1.5 py-0.5 font-mono text-[11px] text-pri"
                    >
                      {corridorIds.map((id) => (
                        <option key={id} value={id}>
                          {id}
                        </option>
                      ))}
                      <option value={REMOVE_OPTION}>Remove</option>
                    </select>
                  ) : (
                    <span className="shrink-0 font-mono text-[11px] text-cyan-400">
                      {a ? `ETA ${a.eta_min}m` : '—'}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}
