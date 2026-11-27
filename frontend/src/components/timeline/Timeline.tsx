import clsx from 'clsx';
import {
  Activity,
  Bus,
  CircleAlert,
  ClipboardList,
  Gavel,
  Lightbulb,
  type LucideIcon,
  MousePointerClick,
  Radio,
  TrainFront,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatClock } from '@/lib/format';
import { useControlRoomStore } from '@/store/controlRoomStore';
import type { TimelineEvent, TimelineKind } from '@/store/storeTypes';

const KIND_ICON: Record<TimelineKind, LucideIcon> = {
  metro: TrainFront,
  demand: Activity,
  decision: Gavel,
  plan: ClipboardList,
  action: MousePointerClick,
  bus: Bus,
  alert: CircleAlert,
  rebalance: Lightbulb,
  system: Radio,
};

const TONE_CLASS: Record<TimelineEvent['tone'], string> = {
  info: 'text-blue-400',
  success: 'text-emerald-400',
  warning: 'text-amber-400',
  critical: 'text-red-400',
  neutral: 'text-sec',
};

const FILTERS: { id: string; label: string; kinds?: TimelineKind[] }[] = [
  { id: 'all', label: 'All' },
  { id: 'metro', label: 'Metro', kinds: ['metro'] },
  { id: 'demand', label: 'Stations', kinds: ['demand'] },
  { id: 'decision', label: 'Decisions & plans', kinds: ['decision', 'plan'] },
  { id: 'action', label: 'Controller actions', kinds: ['action'] },
  { id: 'bus', label: 'Buses', kinds: ['bus'] },
  { id: 'alert', label: 'Alerts', kinds: ['alert'] },
  { id: 'rebalance', label: 'Rebalancing', kinds: ['rebalance'] },
];

/** Timeline tab (brief 7.1): everything that happened, newest first, filterable. */
export function Timeline() {
  const events = useControlRoomStore((s) => s.timeline);
  const { selectBus, selectStation } = useControlRoomStore.getState();
  const [filter, setFilter] = useState('all');
  const kinds = FILTERS.find((f) => f.id === filter)?.kinds;
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: events.length };
    for (const f of FILTERS)
      if (f.kinds) c[f.id] = events.filter((e) => f.kinds!.includes(e.kind)).length;
    return c;
  }, [events]);
  const shown = kinds ? events.filter((e) => kinds.includes(e.kind)) : events;

  return (
    <div className="flex h-full flex-col gap-2">
      <div
        className="flex w-fit flex-wrap items-center gap-0.5 rounded-[5px] border border-line bg-base p-0.5"
        role="group"
        aria-label="Filter timeline"
      >
        {FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            aria-pressed={filter === f.id}
            className={clsx(
              'rounded-[4px] border px-2.5 py-0.5 text-[11px] font-medium',
              filter === f.id
                ? 'border-line-strong bg-elevated text-pri'
                : 'border-transparent text-sec hover:text-pri',
            )}
          >
            {f.label} <span className="font-mono text-mut">{counts[f.id] ?? 0}</span>
          </button>
        ))}
      </div>
      <ol className="min-h-0 flex-1 overflow-auto" aria-label="Timeline events">
        {shown.length === 0 && (
          <li className="p-3.5 text-center text-xs text-mut">
            {events.length === 0 ? 'Nothing has happened yet.' : 'No events of this type.'}
          </li>
        )}
        {shown.map((e) => {
          const target = e.target;
          const onClick =
            target?.kind === 'bus'
              ? () => selectBus(target.id)
              : target?.kind === 'station'
                ? () => selectStation(target.id)
                : undefined;
          return (
            <li key={e.id} className="event-flash rounded hover:bg-elevated">
              {onClick ? (
                <button
                  onClick={onClick}
                  className="flex min-h-8 w-full items-center gap-2.5 px-2 text-left text-xs text-pri hover:text-blue-400"
                >
                  <EventBody event={e} />
                </button>
              ) : (
                <div className="flex min-h-8 items-center gap-2.5 px-2 text-xs text-pri">
                  <EventBody event={e} />
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function EventBody({ event }: { event: TimelineEvent }) {
  const Icon = KIND_ICON[event.kind];
  return (
    <>
      <span className="w-16 shrink-0 font-mono text-[11px] text-mut">{formatClock(event.ts)}</span>
      <Icon className={clsx('h-3.5 w-3.5 shrink-0', TONE_CLASS[event.tone])} aria-hidden />
      <span>{event.message}</span>
    </>
  );
}
