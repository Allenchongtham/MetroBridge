/** Display helpers for shuttle corridors and plan allocations. */
import { stationName } from '@/data/network/networkData';
import type { PlanState } from '@/store/storeTypes';

/** "MG Road → KR Puram → Whitefield" */
export function corridorRouteName(stops: string[]): string {
  return stops.map(stationName).join(' → ');
}

/** Corridor for a bus under the plan, including uncommitted edits (null = not in plan). */
export function plannedCorridorFor(
  plan: PlanState | undefined,
  busId: string,
): string | null | undefined {
  if (!plan) return undefined;
  if (busId in plan.edits) return plan.edits[busId];
  return plan.assignments.find((a) => a.bus_id === busId)?.corridor_id ?? null;
}

export interface CorridorGroup {
  corridorId: string;
  busIds: string[];
}

/** Bus IDs per corridor (plan order), with edits applied. */
export function groupPlanByCorridor(plan: PlanState): {
  groups: CorridorGroup[];
  unassigned: string[];
} {
  const corridorIds = [...new Set(plan.assignments.map((a) => a.corridor_id))];
  const groups = new Map<string, string[]>(corridorIds.map((id) => [id, []]));
  const unassigned: string[] = [];
  const allBusIds = [
    ...plan.assignments.map((a) => a.bus_id),
    ...plan.rejected.map((r) => r.bus_id),
  ];
  for (const busId of allBusIds) {
    const corridor = plannedCorridorFor(plan, busId);
    if (corridor && groups.has(corridor)) groups.get(corridor)!.push(busId);
    else unassigned.push(busId);
  }
  return {
    groups: corridorIds.map((id) => ({ corridorId: id, busIds: groups.get(id)! })),
    unassigned,
  };
}

/** True while the plan is still a proposal the controller can act on. */
export function isPlanPending(plan: PlanState | undefined): boolean {
  return Boolean(
    plan &&
    (plan.status === 'proposed' || plan.status === 'editing' || plan.status === 'approving'),
  );
}
