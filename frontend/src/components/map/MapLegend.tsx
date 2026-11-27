import { X } from 'lucide-react';
import { BUS_CLASS_STYLE, STATION_STATUS_STYLE, corridorColor } from '@/lib/colors';

function Swatch({ color, round = true }: { color: string; round?: boolean }) {
  return (
    <span
      className={round ? 'h-2.5 w-2.5 rounded-full' : 'h-2.5 w-2.5 rounded'}
      style={{ background: color }}
    />
  );
}

/** Map key explaining every symbol (brief 7.2); opened from the map toolbar. */
export function MapLegend({ onClose }: { onClose: () => void }) {
  return (
    <div className="mt-1.5 w-72 space-y-2 rounded-[5px] border border-line-strong bg-panel p-3 text-xs shadow-[var(--panel-shadow)]">
      <div className="flex items-center justify-between">
        <span className="section-label text-sec">Map key</span>
        <button onClick={onClose} className="text-sec hover:text-pri" aria-label="Close map key">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-1.5 text-[11px] text-sec">
        {(['critical', 'building', 'recovering', 'normal'] as const).map((s) => (
          <div key={s} className="flex items-center gap-1.5">
            <Swatch color={STATION_STATUS_STYLE[s].color} /> {STATION_STATUS_STYLE[s].symbol}{' '}
            {STATION_STATUS_STYLE[s].label}
          </div>
        ))}
        <div className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-purple-500" /> Purple Line
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-4 border-t-2 border-dashed border-purple-400" /> ✕ Suspended
        </div>
        {(['spare', 'finishing', 'light'] as const).map((c) => (
          <div key={c} className="flex items-center gap-1.5">
            <Swatch color={BUS_CLASS_STYLE[c].color} round={false} /> {BUS_CLASS_STYLE[c].label}
          </div>
        ))}
        <div className="flex items-center gap-1.5">
          <Swatch color={BUS_CLASS_STYLE.busy.color} round={false} /> Busy (protected)
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded border border-dashed border-gray-400" /> ⚠ Stale GPS
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-blue-500" /> Depot
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-4 border-t-2 border-dotted border-gray-400" /> Protected route
        </div>
      </div>
      <div className="flex items-center gap-2 border-t border-line pt-1.5 text-[11px]">
        <span className="font-medium text-sec">Corridors:</span>
        {['S1', 'S2', 'S3', 'S4'].map((id) => (
          <span
            key={id}
            className="rounded-[3px] px-1.5 py-px font-mono text-[10px] font-semibold text-[#0c1017]"
            style={{ background: corridorColor(id) }}
          >
            {id}
          </span>
        ))}
      </div>
    </div>
  );
}
