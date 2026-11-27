import clsx from 'clsx';
import { Bus, ChevronDown, ChevronUp, Clock, Workflow } from 'lucide-react';
import type { ReactNode } from 'react';
import { BusPoolTable } from '@/components/bus/BusPoolTable';
import { PipelineView } from '@/components/pipeline/PipelineView';
import { Timeline } from '@/components/timeline/Timeline';
import { useControlRoomStore } from '@/store/controlRoomStore';
import type { DockTab } from '@/store/storeTypes';

interface TabButtonProps {
  tab: DockTab;
  active: boolean;
  shortcut: string;
  children: ReactNode;
}

function TabButton({ tab, active, shortcut, children }: TabButtonProps) {
  const setDockTab = useControlRoomStore((s) => s.setDockTab);
  return (
    <button
      onClick={() => setDockTab(tab)}
      className={clsx(
        'flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold',
        active ? 'bg-elevated text-pri' : 'text-sec hover:text-pri',
      )}
      role="tab"
      aria-selected={active}
      title={`Shortcut: ${shortcut}`}
    >
      {children}
    </button>
  );
}

/** Bottom dock (brief 7.1): Timeline · Pipeline · Bus pool. Collapsible. */
export function BottomDock() {
  const tab = useControlRoomStore((s) => s.ui.dockTab);
  const collapsed = useControlRoomStore((s) => s.ui.dockCollapsed);
  const toggleDock = useControlRoomStore((s) => s.toggleDock);
  const timelineCount = useControlRoomStore((s) => s.timeline.length);
  const busCount = useControlRoomStore((s) => Object.keys(s.buses).length);

  return (
    <section
      className={clsx(
        'z-20 flex shrink-0 flex-col border-t border-line bg-panel transition-[height] duration-200',
        collapsed ? 'h-10' : 'h-[220px]',
      )}
    >
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-line px-4">
        <div className="flex items-center gap-1" role="tablist" aria-label="Dock">
          <TabButton tab="timeline" active={tab === 'timeline'} shortcut="1">
            <Clock className="h-3.5 w-3.5" /> Timeline
            <span className="rounded-full bg-base px-1.5 font-mono text-[10px] text-sec">
              {timelineCount}
            </span>
          </TabButton>
          <TabButton tab="pipeline" active={tab === 'pipeline'} shortcut="2">
            <Workflow className="h-3.5 w-3.5 text-cyan-400" /> Pipeline (Condense live flow)
            <span className="pulse-critical h-1.5 w-1.5 rounded-full bg-cyan-400" />
          </TabButton>
          <TabButton tab="pool" active={tab === 'pool'} shortcut="3">
            <Bus className="h-3.5 w-3.5" /> Bus pool
            <span className="rounded-full bg-base px-1.5 font-mono text-[10px] text-sec">
              {busCount}
            </span>
          </TabButton>
        </div>
        <button
          onClick={toggleDock}
          className="rounded px-2 py-1 text-sec hover:bg-elevated hover:text-pri"
          aria-label={collapsed ? 'Expand dock' : 'Collapse dock'}
          title={collapsed ? 'Expand dock' : 'Collapse dock'}
        >
          {collapsed ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
      </div>
      {!collapsed && (
        <div className="flex-1 overflow-auto p-3">
          {tab === 'pipeline' && <PipelineView />}
          {tab === 'timeline' && <Timeline />}
          {tab === 'pool' && <BusPoolTable />}
        </div>
      )}
    </section>
  );
}
