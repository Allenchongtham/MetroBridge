import { Polyline, Tooltip } from 'react-leaflet';
import { PROTECTED_ROUTES } from '@/data/network/networkData';

/** Busy regular routes whose buses are never diverted. */
export function ProtectedRouteLayer() {
  return (
    <>
      {PROTECTED_ROUTES.map((r) => (
        <Polyline
          key={r.id}
          positions={r.path}
          pathOptions={{ color: '#9CA3AF', weight: 3, opacity: 0.5, dashArray: '2 6' }}
        >
          <Tooltip sticky>
            {r.name} ({r.loadPct}% full · protected, never diverted)
          </Tooltip>
        </Polyline>
      ))}
    </>
  );
}
