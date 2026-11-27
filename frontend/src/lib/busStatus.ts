/** Plain-language status and plan reasons for one bus (bus detail and bus pool). */
import { routeLabel, stationName } from '@/data/network/networkData';
import { isBusStale } from '@/store/selectors';
import type { BusState, PlanState } from '@/store/storeTypes';

const ASSIGNMENT_LABEL = {
  assigned: 'Assigned',
  en_route: 'En route to corridor',
  serving: 'Serving corridor',
  returning: 'Returning to depot',
  released: 'Released',
} as const;

export function busStatusLabel(bus: BusState, nowTs?: string): string {
  if (isBusStale(bus, nowTs)) return 'GPS stale';
  if (bus.assignmentStatus) return ASSIGNMENT_LABEL[bus.assignmentStatus];
  if (bus.busClass === 'spare') return 'Parked at depot';
  if (bus.route) return `On ${routeLabel(bus.route)}`;
  return 'Unknown';
}

export type PlanVerdict = 'chosen' | 'not_chosen' | 'not_in_plan';

/** Why the plan chose (or skipped) this bus, from the plan first, then the bus pool. */
export function busPlanReasons(
  bus: BusState,
  plan?: PlanState,
): { verdict: PlanVerdict; reasons: string[] } {
  const assignment = plan?.assignments.find((a) => a.bus_id === bus.id);
  if (assignment) return { verdict: 'chosen', reasons: assignment.reasons };
  const rejected = plan?.rejected.find((r) => r.bus_id === bus.id);
  if (rejected) return { verdict: 'not_chosen', reasons: rejected.reasons };
  return { verdict: 'not_in_plan', reasons: bus.poolReasons };
}

export function nextStopLabel(bus: BusState): string | undefined {
  if (!bus.nextStation) return undefined;
  return `${stationName(bus.nextStation)}${bus.etaMin !== undefined ? ` in ${bus.etaMin} min` : ''}`;
}
