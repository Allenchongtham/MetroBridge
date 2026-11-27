import clsx from 'clsx';
import { MonitorSmartphone, Moon, Pause, Play, Route, SlidersHorizontal, Sun } from 'lucide-react';
import { METRO_LINE_NAME } from '@/data/network/networkData';
import type { ScenarioId } from '@/data/scenarios/scenarioTypes';
import { formatClock } from '@/lib/format';
import { DATA_SOURCE } from '@/lib/stream/createDataStream';
import { SPEED_OPTIONS } from '@/lib/stream/MockStream';
import { useControlRoomStore } from '@/store/controlRoomStore';
import type { IncidentPhase, PlanStatus } from '@/store/storeTypes';
import type { DemoTrigger } from '@/types/contracts';

interface PillStyle {
  text: string;
  /** Status dot colour. */
  dot: string;
}

function incidentPill(phase: IncidentPhase, planStatus?: PlanStatus): PillStyle {
  switch (phase) {
    case 'normal':
      return { text: 'NORMAL OPERATIONS', dot: 'bg-emerald-500' };
    case 'assessing':
      return { text: 'DISRUPTION · ASSESSING', dot: 'bg-amber-500' };
    case 'deploying':
      return planStatus && planStatus !== 'rejected'
        ? { text: 'DISRUPTION · PLAN READY', dot: 'bg-red-500' }
        : { text: 'DISRUPTION · PLANNING', dot: 'bg-red-500' };
    case 'live':
      return { text: 'LIVE RESPONSE · ACTIVE', dot: 'bg-blue-500' };
    case 'recovery':
      return { text: 'RECOVERY', dot: 'bg-blue-500' };
    case 'resolved':
      return { text: 'INCIDENT RESOLVED', dot: 'bg-emerald-500' };
  }
}

interface QuickScenario {
  id: string;
  label: string;
  scenario: ScenarioId;
  then?: DemoTrigger;
}

const QUICK_SCENARIOS: QuickScenario[] = [
  { id: 'idle', label: 'Idle', scenario: 'idle' },
  { id: 'glitch', label: 'Glitch', scenario: 'short_glitch' },
  { id: 'main', label: 'Disruption', scenario: 'main_disruption' },
  { id: 'plan', label: 'Plan', scenario: 'main_disruption', then: 'skip_to_plan' },
  { id: 'live', label: 'Live', scenario: 'main_disruption', then: 'skip_to_live' },
  { id: 'summary', label: 'Summary', scenario: 'main_disruption', then: 'skip_to_summary' },
];

const CONNECTION_STYLE = {
  live: { label: 'LIVE', dot: 'bg-emerald-500', text: 'text-emerald-400' },
  connecting: { label: 'CONNECTING', dot: 'bg-gray-400', text: 'text-sec' },
  reconnecting: { label: 'RECONNECTING', dot: 'bg-amber-400', text: 'text-amber-400' },
  error: { label: 'ERROR', dot: 'bg-red-400', text: 'text-red-400' },
} as const;

export function TopBar() {
  const phase = useControlRoomStore((s) => s.incident.phase);
  const planStatus = useControlRoomStore((s) => s.plan?.status);
  const now = useControlRoomStore((s) => s.simClock.now);
  const connection = useControlRoomStore((s) => s.connection);
  const demo = useControlRoomStore((s) => s.demo);
  const theme = useControlRoomStore((s) => s.ui.theme);
  const { setTheme, setPlaying, setSpeed, loadScenario, clearSelection } =
    useControlRoomStore.getState();
  const startTrigger = useControlRoomStore((s) => s.demo.startTrigger);

  const isActive = (q: QuickScenario) => q.scenario === demo.scenarioId && q.then === startTrigger;
  const pill = incidentPill(phase, planStatus);
  const conn = CONNECTION_STYLE[connection];
  const awaitingApproval =
    DATA_SOURCE === 'mock' &&
    phase === 'deploying' &&
    (planStatus === 'proposed' || planStatus === 'editing');

  const cycleSpeed = () => {
    const i = SPEED_OPTIONS.indexOf(demo.speed as (typeof SPEED_OPTIONS)[number]);
    setSpeed(SPEED_OPTIONS[(i + 1) % SPEED_OPTIONS.length]);
  };

  return (
    <header className="z-30 grid h-12 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-line bg-panel px-3.5">
      <div className="flex min-w-0 items-center gap-3">
        <button
          onClick={clearSelection}
          className="group flex min-w-0 items-center gap-2.5 text-left"
          title="Return to overview"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[5px] border border-line-strong bg-elevated text-purple-400">
            <Route className="h-3.5 w-3.5" aria-hidden />
          </span>
          <span className="text-[15px] font-semibold tracking-tight text-pri group-hover:text-blue-400">
            MetroBridge
          </span>
          <span className="hidden truncate text-xs text-mut 2xl:inline">
            Bengaluru · {METRO_LINE_NAME} (simulated)
          </span>
        </button>

        <button
          onClick={clearSelection}
          className="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-[5px] border border-line-strong bg-elevated px-2.5 py-1 text-xs font-semibold tracking-wide text-pri hover:bg-hover"
          aria-live="polite"
        >
          <span className={clsx('h-2 w-2 rounded-full', pill.dot)} aria-hidden />
          <span>{pill.text}</span>
        </button>
      </div>

      <div className="hidden items-center gap-0.5 rounded-md border border-line bg-base p-0.5 xl:flex">
        {QUICK_SCENARIOS.map((q) => (
          <button
            key={q.id}
            onClick={() => loadScenario(q.scenario, q.then)}
            aria-pressed={isActive(q)}
            className={clsx(
              'rounded-[4px] px-2.5 py-1 text-xs font-medium',
              isActive(q)
                ? 'border border-line-strong bg-elevated text-pri'
                : 'border border-transparent text-sec hover:text-pri',
            )}
          >
            {q.label}
          </button>
        ))}
      </div>

      <div className="flex min-w-0 items-center justify-end gap-2">
        <div className="flex items-center gap-2 rounded-[5px] border border-line bg-base px-2 py-1">
          <button
            onClick={() => setPlaying(!demo.playing)}
            className="text-sec hover:text-pri"
            title={demo.playing ? 'Pause simulation' : 'Resume simulation'}
            aria-label={demo.playing ? 'Pause simulation' : 'Resume simulation'}
          >
            {demo.playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
          <span
            className="font-mono text-[13px] font-semibold tabular-nums text-pri"
            title="Simulation clock (IST)"
          >
            {now ? formatClock(now) : '--:--:--'}
          </span>
          <button
            onClick={cycleSpeed}
            aria-label={`Simulation speed ${awaitingApproval ? '1× hold, while the plan awaits approval' : `${demo.speed}×`}`}
            className="rounded-[3px] border border-line-strong px-1 font-mono text-[11px] text-sec hover:text-pri"
            title={
              awaitingApproval
                ? 'Clock runs at 1× while the plan awaits approval'
                : 'Cycle simulation speed'
            }
          >
            {awaitingApproval ? `1× hold` : `${demo.speed}×`}
          </button>
        </div>

        <span className="hidden rounded-[4px] border border-amber-500/40 bg-amber-500/10 px-2 py-1 font-mono text-[11px] font-semibold tracking-wide text-amber-400 sm:inline-flex">
          SIMULATION
        </span>

        <div
          className={clsx(
            'hidden items-center gap-1.5 rounded-[4px] border border-line px-2 py-1 font-mono text-[11px] md:flex',
            conn.text,
          )}
          title={
            DATA_SOURCE === 'mock' ? 'Mock event stream (browser)' : 'Backend WebSocket stream'
          }
        >
          <span className={clsx('h-1.5 w-1.5 rounded-full', conn.dot)} aria-hidden />
          <span>{conn.label}</span>
        </div>

        <button
          onClick={() => useControlRoomStore.getState().setPassengerPreviewOpen(true)}
          className="btn-matte flex items-center gap-1.5 px-2.5 py-1.5"
          title="Passenger display preview"
          aria-label="Open Passenger Display preview"
        >
          <MonitorSmartphone className="h-3.5 w-3.5 text-sec" aria-hidden />
          <span className="hidden 2xl:inline">Passenger Display</span>
        </button>

        <button
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className="btn-matte p-1.5 text-sec hover:text-pri"
          title="Toggle dark / light theme"
          aria-label="Toggle dark or light theme"
        >
          {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </button>

        <button
          onClick={() => useControlRoomStore.getState().setDemoControlsOpen(true)}
          className="btn-matte p-1.5 text-sec hover:text-pri"
          title="Scenario & demo controls"
          aria-label="Open scenario and demo controls"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
  );
}
