import clsx from 'clsx';
import { OctagonAlert, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useControlRoomStore } from '@/store/controlRoomStore';

const MAX_VISIBLE = 2;

/** Open escalations (critical first, two shown until expanded). Critical ones are announced assertively (brief 6.7). */
export function EscalationCard() {
  const open = useControlRoomStore(
    useShallow((s) =>
      s.escalations
        .filter((e) => !e.acknowledged)
        .sort((a, b) => (a.level === b.level ? 0 : a.level === 'critical' ? -1 : 1)),
    ),
  );
  const acknowledge = useControlRoomStore((s) => s.acknowledgeEscalation);
  const selectStation = useControlRoomStore((s) => s.selectStation);
  const [showAll, setShowAll] = useState(false);
  if (open.length === 0) return null;
  const visible = showAll ? open : open.slice(0, MAX_VISIBLE);
  const hidden = open.length - visible.length;

  return (
    <div className="space-y-2">
      {visible.map((e) => {
        const critical = e.level === 'critical';
        const Icon = critical ? OctagonAlert : TriangleAlert;
        return (
          <section
            key={e.escalation_id}
            role={critical ? 'alert' : 'status'}
            aria-live={critical ? 'assertive' : 'polite'}
            className={clsx(
              'space-y-1 rounded-lg border p-2.5',
              critical ? 'border-red-500/40 bg-red-500/15' : 'border-amber-500/40 bg-amber-500/10',
            )}
          >
            <div
              className={clsx(
                'flex items-center gap-2 text-xs font-semibold',
                critical ? 'text-red-400' : 'text-amber-400',
              )}
            >
              <Icon className="h-4 w-4" />
              <span>{critical ? 'Escalation: critical' : 'Escalation: warning'}</span>
              <span className="ml-auto font-mono text-[10px] font-normal text-mut">{e.rule}</span>
            </div>
            <p className="text-xs text-pri">{e.message}</p>
            <div className="flex gap-2 pt-0.5">
              {e.station_id && (
                <button
                  onClick={() => selectStation(e.station_id!)}
                  className="rounded border border-line px-2 py-0.5 text-[11px] text-sec hover:text-pri"
                >
                  View station
                </button>
              )}
              <button
                onClick={() => acknowledge(e.escalation_id)}
                className="rounded border border-line px-2 py-0.5 text-[11px] text-sec hover:text-pri"
              >
                Acknowledge
              </button>
            </div>
          </section>
        );
      })}
      {open.length > MAX_VISIBLE && (
        <button
          onClick={() => setShowAll((v) => !v)}
          className="text-[11px] font-medium text-sec hover:text-pri"
        >
          {showAll
            ? 'Show fewer escalations'
            : `Show ${hidden} more escalation${hidden > 1 ? 's' : ''}`}
        </button>
      )}
    </div>
  );
}
