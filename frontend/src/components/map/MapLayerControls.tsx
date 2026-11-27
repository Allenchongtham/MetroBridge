import { BookOpen, Layers, Maximize2 } from 'lucide-react';
import { useState } from 'react';
import { useControlRoomStore } from '@/store/controlRoomStore';
import type { MapLayerId } from '@/store/storeTypes';
import { MapLegend } from './MapLegend';

const LAYER_LABELS: Record<MapLayerId, string> = {
  corridors: 'Shuttle corridors',
  etaLines: 'Bus → station ETAs',
  depots: 'Depots',
  protectedRoutes: 'Protected routes',
};

const TOOL_BUTTON =
  'flex h-8 items-center gap-1.5 px-2.5 text-xs font-medium text-pri hover:bg-hover';

/** Map toolbar (top-left): fit, layer toggles and the map key. */
export function MapLayerControls({ onFit }: { onFit: () => void }) {
  const [open, setOpen] = useState<'layers' | 'key' | null>(null);
  const layers = useControlRoomStore((s) => s.ui.mapLayers);
  const toggle = useControlRoomStore((s) => s.toggleMapLayer);
  const flip = (panel: 'layers' | 'key') => setOpen((v) => (v === panel ? null : panel));

  return (
    <div className="absolute left-3 top-3 z-[400]">
      <div className="flex divide-x divide-[var(--border-strong)] overflow-hidden rounded-[5px] border border-line-strong bg-panel shadow-[var(--panel-shadow)]">
        <button onClick={onFit} className={TOOL_BUTTON}>
          <Maximize2 className="h-3.5 w-3.5 text-sec" aria-hidden /> Fit corridor
        </button>
        <button
          onClick={() => flip('layers')}
          className={TOOL_BUTTON}
          aria-expanded={open === 'layers'}
        >
          <Layers className="h-3.5 w-3.5 text-sec" aria-hidden /> Layers
        </button>
        <button onClick={() => flip('key')} className={TOOL_BUTTON} aria-expanded={open === 'key'}>
          <BookOpen className="h-3.5 w-3.5 text-sec" aria-hidden /> Key
        </button>
      </div>
      {open === 'layers' && (
        <div className="mt-1.5 w-56 space-y-2 rounded-[5px] border border-line-strong bg-panel p-3 shadow-[var(--panel-shadow)]">
          <div className="section-label text-sec">Map layers</div>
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
                className="accent-blue-500"
              />
            </label>
          ))}
        </div>
      )}
      {open === 'key' && <MapLegend onClose={() => setOpen(null)} />}
    </div>
  );
}
