import clsx from 'clsx';
import { ChevronDown, ChevronUp, Lock, TriangleAlert, X } from 'lucide-react';
import { useState } from 'react';
import { ReasonChip } from '@/components/common/ReasonChip';
import { groupPlanByCorridor, plannedCorridorFor } from '@/lib/corridors';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { isBusStale } from '@/store/selectors';
import type { PlanState } from '@/store/storeTypes';

/**
 * Section C: buses not chosen, each with its reason. In edit mode eligible buses can be added;
 * protected (busy) and stale-GPS buses are locked (brief 12).
 */
export function RejectedBusList({ plan }: { plan: PlanState }) {
  const [open, setOpen] = useState(true);
  const buses = useControlRoomStore((s) => s.buses);
  const now = useControlRoomStore((s) => s.simClock.now);
  const selectBus = useControlRoomStore((s) => s.selectBus);
  const setPlanEdit = useControlRoomStore((s) => s.setPlanEdit);
  const editing = plan.status === 'editing';
  const { groups, unassigned } = groupPlanByCorridor(plan);
  const rejectedReasons = new Map(plan.rejected.map((r) => [r.bus_id, r.reasons]));
  const changed = new Set(plan.conflict?.changedBusIds ?? []);

  return (
    <section className="space-y-1.5">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between"
        aria-expanded={open}
      >
        <span className="section-label">C. Buses not chosen ({unassigned.length})</span>
        {open ? (
          <ChevronUp className="h-3.5 w-3.5 text-sec" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 text-sec" />
        )}
      </button>
      {open && (
        <div className="space-y-1.5">
          {unassigned.map((busId) => {
            const bus = buses[busId];
            const busy = bus?.busClass === 'busy';
            const stale = bus ? isBusStale(bus, now) : false;
            const locked = busy || stale;
            const reasons =
              plannedCorridorFor(plan, busId) === null && busId in plan.edits
                ? ['✗ Removed by controller']
                : (rejectedReasons.get(busId) ?? ['✗ Not needed']);
            const Icon = busy ? Lock : stale ? TriangleAlert : X;
            return (
              <div
                key={busId}
                className={clsx(
                  'flex items-center justify-between gap-2 rounded-md border border-dashed bg-base/40 p-2 text-xs',
                  changed.has(busId) ? 'border-blue-500/60' : 'border-line',
                )}
              >
                <button onClick={() => selectBus(busId)} className="min-w-0 text-left">
                  <div className="flex items-center gap-1.5">
                    <Icon
                      className={clsx(
                        'h-3.5 w-3.5 shrink-0',
                        stale ? 'text-amber-400' : 'text-gray-400',
                      )}
                    />
                    <span className="font-mono font-semibold text-sec">{busId}</span>
                    <span className="text-[11px] text-mut">{bus?.route ?? bus?.depot ?? ''}</span>
                  </div>
                  <div className="truncate">
                    <ReasonChip reason={reasons[0]} variant="inline" />
                  </div>
                </button>
                {editing && !locked ? (
                  <select
                    aria-label={`Add ${busId} to a corridor`}
                    value=""
                    onChange={(e) => e.target.value && setPlanEdit(busId, e.target.value)}
                    className="rounded border border-line bg-base px-1.5 py-0.5 text-[11px] text-pri"
                  >
                    <option value="">Add to…</option>
                    {groups.map((g) => (
                      <option key={g.corridorId} value={g.corridorId}>
                        {g.corridorId}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="shrink-0 rounded bg-elevated px-1.5 py-0.5 text-[10px] text-mut">
                    {busy ? 'Protected' : stale ? 'Untrusted' : 'Not chosen'}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
