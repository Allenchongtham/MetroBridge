import { PanelLeftOpen, PanelRightOpen } from 'lucide-react';
import { BottomDock } from '@/components/layout/BottomDock';
import { DisconnectBanner } from '@/components/layout/DisconnectBanner';
import { KpiStrip } from '@/components/layout/KpiStrip';
import { RightPanel } from '@/components/layout/RightPanel';
import { TopBar } from '@/components/layout/TopBar';
import { LiveMap } from '@/components/map/LiveMap';
import { StationList } from '@/components/stations/StationList';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useStreamConnection } from '@/hooks/useStreamConnection';
import { useThemeClass } from '@/hooks/useThemeClass';
import { RejectPlanDialog } from '@/components/plan/RejectPlanDialog';
import { PipelineEventDrawer } from '@/components/pipeline/PipelineEventDrawer';
import { PassengerPreview } from '@/components/passenger/PassengerPreview';
import { ScenarioControls } from '@/components/demo/ScenarioControls';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { useControlRoomStore } from '@/store/controlRoomStore';

/** Control-room layout (brief 7.1): top bar, KPI strip, stations · map · context, bottom dock. */
export default function App() {
  useStreamConnection();
  useThemeClass();
  useKeyboardShortcuts();
  const leftCollapsed = useControlRoomStore((s) => s.ui.leftCollapsed);
  const rightCollapsed = useControlRoomStore((s) => s.ui.rightCollapsed);
  const { setLeftCollapsed, setRightCollapsed } = useControlRoomStore.getState();

  return (
    <div className="flex min-h-screen flex-col lg:h-screen lg:overflow-hidden">
      <DisconnectBanner />
      <TopBar />
      <ErrorBoundary
        region="Key figures"
        className="border-b border-line bg-panel p-3 text-center text-xs"
      >
        <KpiStrip />
      </ErrorBoundary>
      <main className="relative flex min-h-0 flex-1 overflow-hidden">
        {leftCollapsed ? (
          <button
            onClick={() => setLeftCollapsed(false)}
            className="card-elevated absolute left-2 top-14 z-[450] flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1.5 text-xs font-medium text-pri shadow-lg"
          >
            <PanelLeftOpen className="h-3.5 w-3.5" /> Stations
          </button>
        ) : (
          <ErrorBoundary
            region="Stations"
            className="flex w-[300px] shrink-0 flex-col items-center justify-center gap-2 border-r border-line bg-panel p-6 text-center"
          >
            <StationList />
          </ErrorBoundary>
        )}
        <ErrorBoundary region="Map">
          <LiveMap />
        </ErrorBoundary>
        {rightCollapsed ? (
          <button
            onClick={() => setRightCollapsed(false)}
            className="card-elevated absolute right-2 top-14 z-[450] flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1.5 text-xs font-medium text-pri shadow-lg"
          >
            <PanelRightOpen className="h-3.5 w-3.5" /> Context
          </button>
        ) : (
          <ErrorBoundary
            region="Context panel"
            className="flex w-[400px] shrink-0 flex-col items-center justify-center gap-2 border-l border-line bg-panel p-6 text-center"
          >
            <RightPanel />
          </ErrorBoundary>
        )}
      </main>
      <ErrorBoundary
        region="Bottom dock"
        className="flex h-24 shrink-0 flex-col items-center justify-center gap-2 border-t border-line bg-panel text-center"
      >
        <BottomDock />
      </ErrorBoundary>
      <RejectPlanDialog />
      <PipelineEventDrawer />
      <PassengerPreview />
      <ScenarioControls />
    </div>
  );
}
