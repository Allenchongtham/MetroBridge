import { Polyline, Tooltip } from 'react-leaflet';
import { useShallow } from 'zustand/react/shallow';
import { STATION_BY_ID } from '@/data/network/networkData';
import { corridorColor } from '@/lib/colors';
import { corridorRouteName, groupPlanByCorridor, isPlanPending } from '@/lib/corridors';
import { useControlRoomStore } from '@/store/controlRoomStore';

/**
 * Shuttle corridors: faded and dashed ("ghost") while the plan awaits approval, solid once
 * approved. Each corridor is nudged slightly so overlapping corridors stay distinguishable.
 */
export function CorridorLayer() {
  const corridors = useControlRoomStore(useShallow((s) => Object.values(s.corridors)));
  const plan = useControlRoomStore((s) => s.plan);
  const phase = useControlRoomStore((s) => s.incident.phase);

  if (!plan || plan.status === 'rejected') return null;
  if (phase !== 'deploying' && phase !== 'live' && phase !== 'recovery') return null;

  const ghost = isPlanPending(plan);
  const counts = new Map(
    groupPlanByCorridor(plan).groups.map((g) => [g.corridorId, g.busIds.length]),
  );

  return (
    <>
      {corridors.map((c, i) => {
        const positions = c.stops.map((id) => {
          const s = STATION_BY_ID[id];
          return [s.lat + i * 0.0006, s.lng + i * 0.0004] as [number, number];
        });
        return (
          <Polyline
            key={`${c.id}-${ghost ? 'ghost' : 'solid'}`}
            positions={positions}
            pathOptions={{
              color: corridorColor(c.id),
              weight: ghost ? 4 : 5,
              opacity: ghost ? 0.7 : 0.92,
              dashArray: ghost ? '8 7' : undefined,
            }}
          >
            <Tooltip sticky>
              {c.id} · {corridorRouteName(c.stops)} · {counts.get(c.id) ?? 0} buses
              {ghost ? ' (proposed)' : ''}
            </Tooltip>
          </Polyline>
        );
      })}
    </>
  );
}
