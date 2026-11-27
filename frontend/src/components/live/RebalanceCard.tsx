import { ArrowRight, Lightbulb } from 'lucide-react';
import { corridorColor } from '@/lib/colors';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { pendingSuggestion } from '@/store/selectors';

/** Condense's rebalance suggestion: accept moves the buses, dismiss keeps them (brief 7.3). */
export function RebalanceCard() {
  const suggestion = useControlRoomStore(pendingSuggestion);
  const respond = useControlRoomStore((s) => s.respondToRebalance);
  if (!suggestion) return null;
  const n = suggestion.bus_ids.length;

  return (
    <section
      aria-label="Rebalancing suggestion"
      className="space-y-2.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 p-3.5"
    >
      <div className="flex items-center gap-2 text-xs font-semibold text-cyan-300">
        <Lightbulb className="h-4 w-4" />
        <span>Rebalancing suggestion</span>
        <span className="ml-auto flex items-center gap-1 font-mono">
          <span style={{ color: corridorColor(suggestion.from) }}>●</span>
          {suggestion.from}
          <ArrowRight className="h-3 w-3" />
          <span style={{ color: corridorColor(suggestion.to) }}>●</span>
          {suggestion.to}
        </span>
      </div>
      <p className="text-xs text-pri">{suggestion.reason}</p>
      <div className="font-mono text-[11px] text-sec">{suggestion.bus_ids.join(' · ')}</div>
      <div className="flex gap-2">
        <button
          onClick={() => respond(suggestion.suggestion_id, true)}
          className="flex-1 rounded-md bg-cyan-600 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
        >
          Accept (move {n} bus{n === 1 ? '' : 'es'})
        </button>
        <button
          onClick={() => respond(suggestion.suggestion_id, false)}
          className="rounded-md border border-line px-3 py-1.5 text-xs text-sec hover:text-pri"
        >
          Dismiss
        </button>
      </div>
    </section>
  );
}
