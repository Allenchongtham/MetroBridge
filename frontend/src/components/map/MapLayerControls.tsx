import { Layers, Maximize2 } from 'lucide-react';
import { useState } from 'react';
import { useControlRoomStore } from '@/store/controlRoomStore';
import type { MapLayerId } from '@/store/storeTypes';

const LAYER_LABELS: Record<MapLayerId, string> = {
  corridors: 'Shuttle corridors',
  etaLines: 'Bus → station ETAs',
  depots: 'Depots',
  protectedRoutes: 'Protected routes',
};

/** "Fit all" and the layer toggles, top-left of the map. */
export function MapLayerControls({ onFit }: { onFit: () => void }) {
  const [open, setOpen] = useState(false);
  const layers = useControlRoomStore((s) => s.ui.mapLayers);
  const toggle = useControlRoomStore((s) => s.toggleMapLayer);

  return (
    <div className="absolute left-3 top-3 z-[400] flex flex-wrap items-start gap-1.5">
      <button
        onClick={onFit}
        className="card-elevated flex items-center gap-1.5 rounded-md border border-line h-8 px-2.5 text-xs font-medium text-pri hover:border-cyan-500/50"
      >
        <Maximize2 className="h-3.5 w-3.5 text-cyan-400" /> Fit all
      </button>
      <div className="relative">
        <button
          onClick={() => setOpen((v) => !v)}
          className="card-elevated flex items-center gap-1.5 rounded-md border border-line h-8 px-2.5 text-xs font-medium text-pri hover:border-cyan-500/50"
          aria-expanded={open}
        >
          <Layers className="h-3.5 w-3.5 text-purple-400" /> Layers
        </button>
        {open && (
          <div className="card-elevated absolute left-0 mt-1.5 w-52 space-y-1.5 rounded-lg border border-line p-2.5 shadow-xl">
            {(Object.keys(LAYER_LABELS) as MapLayerId[]).map((id) => (
              <label
                key={id}
                className="flex cursor-pointer items-center justify-between text-xs text-pri"
              >
                <span>{LAYER_LABELS[id]}</span>
                <input
                  type="checkbox"
                  checked={layers[id]}
                  onChange={() => toggle(id)}
                  className="accent-cyan-500"
                />
              </label>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
