import { useMemo } from 'react';
import { Polyline, Tooltip } from 'react-leaflet';
import { STATION_BY_ID, stationName } from '@/data/network/networkData';
import { corridorColor } from '@/lib/colors';
import { useControlRoomStore } from '@/store/controlRoomStore';

interface EtaLine {
  busId: string;
  corridorId: string;
  from: [number, number];
  to: [number, number];
  stationId: string;
  etaMin?: number;
  delayMin: number;
}

/** Thin dashed line from each active shuttle to its next stop, labelled with the ETA. */
export function EtaLineLayer() {
  const buses = useControlRoomStore((s) => s.buses);
  const lines = useMemo(() => {
    const out: EtaLine[] = [];
    for (const b of Object.values(buses)) {
      if (b.assignmentStatus !== 'en_route' && b.assignmentStatus !== 'serving') continue;
      if (!b.corridorId || !b.nextStation || b.lat === undefined || b.lng === undefined) continue;
      const st = STATION_BY_ID[b.nextStation];
      if (!st) continue;
      out.push({
        busId: b.id,
        corridorId: b.corridorId,
        from: [b.lat, b.lng],
        to: [st.lat, st.lng],
        stationId: st.id,
        etaMin: b.etaMin,
        delayMin: b.delayMin,
      });
    }
    return out;
  }, [buses]);

  return (
    <>
      {lines.map((l) => (
        <Polyline
          key={l.busId}
          positions={[l.from, l.to]}
          pathOptions={{
            color: l.delayMin > 0 ? '#F59E0B' : corridorColor(l.corridorId),
            weight: 1.5,
            opacity: 0.75,
            dashArray: '2 5',
          }}
        >
          <Tooltip sticky>
            {l.busId} → {stationName(l.stationId)}
            {l.etaMin !== undefined ? ` · ETA ${l.etaMin} min` : ''}
            {l.delayMin > 0 ? ` (+${l.delayMin} min delay)` : ''}
          </Tooltip>
        </Polyline>
      ))}
    </>
  );
}
