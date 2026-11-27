import type { LatLngTuple } from 'leaflet';
import { memo, useMemo, useState } from 'react';
import { Marker, Tooltip, useMapEvents } from 'react-leaflet';
import { useShallow } from 'zustand/react/shallow';
import { STALE_DISPLAY, busDisplay } from '@/lib/busDisplay';
import { isPlanPending, plannedCorridorFor } from '@/lib/corridors';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { isBusStale } from '@/store/selectors';
import { busIcon } from '../mapIcons';

/** Below this zoom buses are drawn as small squares to keep the map readable. */
const BADGE_MIN_ZOOM = 13;

const BusMarker = memo(function BusMarker({ busId, compact }: { busId: string; compact: boolean }) {
  const bus = useControlRoomStore((s) => s.buses[busId]);
  // A boolean, not the clock itself: markers only re-render when their own bus changes.
  const stale = useControlRoomStore((s) => {
    const b = s.buses[busId];
    return b ? isBusStale(b, s.simClock.now) : false;
  });
  const selected = useControlRoomStore(
    (s) => s.ui.selected?.kind === 'bus' && s.ui.selected.id === busId,
  );
  const proposed = useControlRoomStore((s) =>
    isPlanPending(s.plan) ? plannedCorridorFor(s.plan, busId) : undefined,
  );
  const lat = bus?.lat;
  const lng = bus?.lng;
  const position = useMemo<LatLngTuple | null>(
    () => (lat === undefined || lng === undefined ? null : [lat, lng]),
    [lat, lng],
  );
  const eventHandlers = useMemo(
    () => ({ click: () => useControlRoomStore.getState().selectBus(busId) }),
    [busId],
  );
  if (!bus || !position) return null;

  const shown = stale ? STALE_DISPLAY : busDisplay(bus, undefined, proposed);
  return (
    <Marker
      position={position}
      icon={busIcon(shown.color, shown.badge, shown.stale, selected, compact && !selected)}
      eventHandlers={eventHandlers}
      keyboard={false}
    >
      <Tooltip direction="top" offset={[0, -8]}>
        {busId} · {bus.route ?? bus.depot ?? 'Depot'}
        {bus.loadPct !== undefined ? ` (${bus.loadPct}% full)` : ''} · {shown.label}
      </Tooltip>
    </Marker>
  );
});

/** Every bus with a GPS fix. Markers are reused and glide between updates (CSS transition). */
export function BusLayer() {
  const ids = useControlRoomStore(useShallow((s) => Object.keys(s.buses)));
  const [zoom, setZoom] = useState<number | null>(null);
  const map = useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  const compact = (zoom ?? map.getZoom()) < BADGE_MIN_ZOOM;
  return (
    <>
      {ids.map((id) => (
        <BusMarker key={id} busId={id} compact={compact} />
      ))}
    </>
  );
}
