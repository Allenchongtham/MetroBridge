import { Marker, Tooltip } from 'react-leaflet';
import { DEPOTS } from '@/data/network/networkData';
import { depotIcon } from '../mapIcons';

export function DepotLayer() {
  return (
    <>
      {DEPOTS.map((d) => (
        <Marker
          key={d.id}
          position={[d.lat, d.lng]}
          icon={depotIcon(`${d.name} · ${d.spares} spare${d.spares > 1 ? 's' : ''}`)}
        >
          <Tooltip direction="top">
            {d.name}: {d.spares} spare bus{d.spares > 1 ? 'es' : ''} on standby
          </Tooltip>
        </Marker>
      ))}
    </>
  );
}
