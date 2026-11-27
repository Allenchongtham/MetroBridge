/** How a bus is drawn and labelled: by corridor when assigned, by class otherwise, grey when stale. */
import { BUS_CLASS_STYLE, STALE_COLOR, corridorColor } from '@/lib/colors';
import { isBusStale } from '@/store/selectors';
import type { BusState } from '@/store/storeTypes';

export interface BusDisplay {
  color: string;
  badge: string;
  label: string;
  stale: boolean;
}

export const STALE_DISPLAY: BusDisplay = {
  color: STALE_COLOR,
  badge: '⚠ Stale',
  label: 'Stale GPS',
  stale: true,
};

export function busDisplay(
  bus: BusState,
  nowTs?: string,
  proposedCorridor?: string | null,
): BusDisplay {
  if (isBusStale(bus, nowTs)) {
    return STALE_DISPLAY;
  }
  if (bus.corridorId && bus.assignmentStatus) {
    return {
      color: corridorColor(bus.corridorId),
      badge: bus.corridorId,
      label: `Corridor ${bus.corridorId}`,
      stale: false,
    };
  }
  if (proposedCorridor) {
    return {
      color: corridorColor(proposedCorridor),
      badge: proposedCorridor,
      label: `Proposed for ${proposedCorridor}`,
      stale: false,
    };
  }
  const style = BUS_CLASS_STYLE[bus.busClass ?? 'spare'];
  return { color: style.color, badge: style.badge, label: style.label, stale: false };
}
