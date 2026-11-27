import { Info, X } from 'lucide-react';
import { useState } from 'react';
import { BUS_CLASS_STYLE, STATION_STATUS_STYLE, corridorColor } from '@/lib/colors';

function Swatch({ color, round = true }: { color: string; round?: boolean }) {
  return (
    <span
      className={round ? 'h-2.5 w-2.5 rounded-full' : 'h-2.5 w-2.5 rounded'}
      style={{ background: color }}
    />
  );
}

/** Collapsible legend explaining every map symbol (brief 7.2). */
export function MapLegend() {
  const [open, setOpen] = useState(false);
  return (
    <div className="absolute bottom-3 left-3 z-[400]">
      <button
        onClick={() => setOpen((v) => !v)}
        className="card-elevated flex items-center gap-1.5 rounded-md border border-line h-8 px-2.5 text-xs font-medium text-pri backdrop-blur hover:border-cyan-500/50"
        aria-expanded={open}
      >
        <Info className="h-3.5 w-3.5 text-cyan-400" /> Legend
      </button>
      {open && (
        <div className="card-elevated mt-1.5 w-72 space-y-2 rounded-lg border border-line p-3 text-xs shadow-xl">
          <div className="flex items-center justify-between font-semibold text-pri">
            <span>Map legend</span>
            <button
              onClick={() => setOpen(false)}
              className="text-sec hover:text-pri"
              aria-label="Close legend"
            >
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
              <span className="h-2.5 w-2.5 rounded border border-dashed border-gray-400" /> ⚠ Stale
              GPS
            </div>
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-cyan-500" /> Depot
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
                className="rounded px-1.5 py-0.5 font-mono"
                style={{ color: corridorColor(id), background: `${corridorColor(id)}22` }}
              >
                {id}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
