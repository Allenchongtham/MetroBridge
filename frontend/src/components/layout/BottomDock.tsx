import clsx from 'clsx';
import { Bus, ChevronDown, ChevronUp, ListOrdered, Workflow } from 'lucide-react';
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
        'flex items-center gap-1.5 rounded-[5px] border px-2.5 py-1 text-xs font-medium',
        active
          ? 'border-line-strong bg-elevated text-pri'
          : 'border-transparent text-sec hover:text-pri',
      )}
      role="tab"
      aria-selected={active}
      title={`Shortcut: ${shortcut}`}
    >
      {children}
    </button>
  );
}

/** Bottom dock (brief 7.1): Condense pipeline · Event log · Fleet pool. Collapsible. */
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
        collapsed ? 'h-9' : 'h-[220px]',
      )}
    >
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-line px-3">
        <div className="flex items-center gap-1" role="tablist" aria-label="Dock">
          <TabButton tab="pipeline" active={tab === 'pipeline'} shortcut="1">
            <Workflow className="h-3.5 w-3.5" aria-hidden /> Condense pipeline
            <span className="pulse-critical h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden />
          </TabButton>
          <TabButton tab="timeline" active={tab === 'timeline'} shortcut="2">
            <ListOrdered className="h-3.5 w-3.5" aria-hidden /> Event log
            <span className="font-mono text-[11px] font-normal text-mut">{timelineCount}</span>
          </TabButton>
          <TabButton tab="pool" active={tab === 'pool'} shortcut="3">
            <Bus className="h-3.5 w-3.5" aria-hidden /> Fleet pool
            <span className="font-mono text-[11px] font-normal text-mut">{busCount}</span>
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
