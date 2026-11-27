import { MapPin, PanelLeftClose } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { STATIONS } from '@/data/network/networkData';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { selectSuspendedStationIds, sortStationIds } from '@/store/selectors';
import { Skeleton } from '@/components/common/Skeleton';
import { StationCard } from './StationCard';

/** Left panel: the 8 stations in line order (or by severity). */
export function StationList() {
  const order = useControlRoomStore(useShallow(sortStationIds));
  const suspended = useControlRoomStore(useShallow(selectSuspendedStationIds));
  const sort = useControlRoomStore((s) => s.ui.stationSort);
  const loading = useControlRoomStore((s) => s.lastMessageAt === null);
  const { toggleStationSort, setLeftCollapsed } = useControlRoomStore.getState();

  return (
    <aside
      className="z-20 flex w-[300px] shrink-0 flex-col border-r border-line bg-panel"
      aria-label="Stations"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-purple-400" />
          <h2 className="text-sm font-semibold text-pri">Stations ({STATIONS.length})</h2>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={toggleStationSort}
            className="rounded border border-line bg-base px-2 py-1 text-[11px] font-medium text-sec hover:text-pri"
            title="Toggle line order / severity"
          >
            {sort === 'line' ? 'Line order' : 'By severity'}
          </button>
          <button
            onClick={() => setLeftCollapsed(true)}
            className="rounded p-1 text-sec hover:bg-elevated hover:text-pri"
            title="Collapse stations panel"
            aria-label="Collapse stations panel"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto p-2.5" aria-busy={loading}>
        {loading
          ? STATIONS.map((s) => <Skeleton key={s.id} className="h-[68px]" />)
          : order.map((id) => (
              <StationCard key={id} stationId={id} insideSuspended={suspended.includes(id)} />
            ))}
      </div>
    </aside>
  );
}
