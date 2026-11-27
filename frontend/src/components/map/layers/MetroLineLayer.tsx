import { Marker, Polyline, Tooltip } from 'react-leaflet';
import { useShallow } from 'zustand/react/shallow';
import { STATIONS } from '@/data/network/networkData';
import { METRO_LINE_COLOR } from '@/lib/colors';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { selectSuspendedStationIds } from '@/store/selectors';
import { suspendedEndIcon } from '../mapIcons';

type LatLng = [number, number];
const coord = (i: number): LatLng => [STATIONS[i].lat, STATIONS[i].lng];

/** Purple Line; the suspended section is drawn faded and dashed with ✕ at both ends. */
export function MetroLineLayer() {
  const suspended = useControlRoomStore(useShallow(selectSuspendedStationIds));
  const metroStatus = useControlRoomStore((s) => s.incident.metro?.status);

  if (!suspended.length) {
    return (
      <Polyline
        positions={STATIONS.map((_, i) => coord(i))}
        pathOptions={{ color: METRO_LINE_COLOR, weight: 6, opacity: 0.9 }}
      />
    );
  }

  const lo = STATIONS.findIndex((s) => s.id === suspended[0]);
  const hi = STATIONS.findIndex((s) => s.id === suspended[suspended.length - 1]);
  const before = STATIONS.slice(0, lo + 1).map((_, i) => coord(i));
  const section = STATIONS.slice(lo, hi + 1).map((_, i) => coord(lo + i));
  const after = STATIONS.slice(hi).map((_, i) => coord(hi + i));
  const label = metroStatus === 'partial' ? 'Partial service' : 'Suspended';

  return (
    <>
      {before.length > 1 && (
        <Polyline
          positions={before}
          pathOptions={{ color: METRO_LINE_COLOR, weight: 6, opacity: 0.9 }}
        />
      )}
      {after.length > 1 && (
        <Polyline
          positions={after}
          pathOptions={{ color: METRO_LINE_COLOR, weight: 6, opacity: 0.9 }}
        />
      )}
      <Polyline
        positions={section}
        pathOptions={{ color: METRO_LINE_COLOR, weight: 6, opacity: 0.4, dashArray: '8 8' }}
      >
        <Tooltip sticky>{label} section</Tooltip>
      </Polyline>
      <Marker position={section[0]} icon={suspendedEndIcon} interactive={false} />
      <Marker position={section[section.length - 1]} icon={suspendedEndIcon} interactive={false} />
    </>
  );
}
