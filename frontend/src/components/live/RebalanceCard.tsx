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
      className="space-y-2.5 rounded-md border border-blue-500/40 bg-blue-500/[0.07] p-3.5"
    >
      <div className="flex items-center gap-2 text-xs font-semibold text-blue-300">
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
          className="btn-primary flex-1 py-1.5"
        >
          Accept (move {n} bus{n === 1 ? '' : 'es'})
        </button>
        <button
          onClick={() => respond(suggestion.suggestion_id, false)}
          className="btn-matte px-3 py-1.5"
        >
          Dismiss
        </button>
      </div>
    </section>
  );
}
