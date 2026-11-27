import { memo } from 'react';
import { CircleMarker, Tooltip } from 'react-leaflet';
import { STATIONS, type StationInfo } from '@/data/network/networkData';
import { STATION_STATUS_STYLE } from '@/lib/colors';
import { formatEstimate } from '@/lib/format';
import { useControlRoomStore } from '@/store/controlRoomStore';

/** Label placement so neighbouring stations don't overlap. */
const LABEL_DIRECTION: Record<string, 'top' | 'bottom' | 'right'> = {
  magadi_road: 'top',
  majestic: 'bottom',
  cubbon_park: 'top',
  mg_road: 'bottom',
  indiranagar: 'top',
  baiyappanahalli: 'right',
  kr_puram: 'top',
  whitefield: 'bottom',
};

function radiusFor(waiting: number): number {
  return waiting > 0 ? Math.min(22, Math.max(8, 7 + Math.sqrt(waiting) * 0.28)) : 7;
}

const StationMarker = memo(function StationMarker({ info }: { info: StationInfo }) {
  const station = useControlRoomStore((s) => s.stations[info.id]);
  const selected = useControlRoomStore(
    (s) => s.ui.selected?.kind === 'station' && s.ui.selected.id === info.id,
  );
  const selectStation = useControlRoomStore((s) => s.selectStation);
  const style = STATION_STATUS_STYLE[station.status];
  const radius = radiusFor(station.waiting);
  const direction = LABEL_DIRECTION[info.id] ?? 'top';
  const offset: [number, number] =
    direction === 'top' ? [0, -radius] : direction === 'bottom' ? [0, radius] : [radius, 0];
  const label =
    station.waiting > 0 ? `${info.name} · ${formatEstimate(station.waiting)}` : info.name;

  return (
    <>
      {station.status === 'critical' && (
        <CircleMarker
          center={[info.lat, info.lng]}
          radius={radius + 7}
          interactive={false}
          pathOptions={{
            color: '#EF4444',
            weight: 1.5,
            opacity: 0.6,
            fillOpacity: 0.08,
            className: 'station-pulse-ring',
          }}
        />
      )}
      <CircleMarker
        center={[info.lat, info.lng]}
        radius={radius}
        pathOptions={{
          color: selected ? '#FFFFFF' : style.color,
          weight: selected ? 3 : 2,
          fillColor: style.color,
          fillOpacity: 0.85,
        }}
        eventHandlers={{ click: () => selectStation(info.id) }}
      >
        <Tooltip permanent direction={direction} offset={offset} className="station-label-tooltip">
          {label}
        </Tooltip>
      </CircleMarker>
    </>
  );
});

/** Stations sized by people waiting and coloured by status. */
export function StationLayer() {
  return (
    <>
      {STATIONS.map((s) => (
        <StationMarker key={s.id} info={s} />
      ))}
    </>
  );
}
