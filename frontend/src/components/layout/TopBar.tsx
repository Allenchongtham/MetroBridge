import clsx from 'clsx';
import {
  MonitorSmartphone,
  SlidersHorizontal,
  CircleCheck,
  OctagonAlert,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Sun,
  Moon,
  TrainFront,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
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
  icon: LucideIcon;
  className: string;
}

const GREEN = 'bg-emerald-500/15 text-emerald-400 border-emerald-500/40';
const AMBER = 'bg-amber-500/15 text-amber-400 border-amber-500/40';
const RED = 'bg-red-500/15 text-red-400 border-red-500/40';
const BLUE = 'bg-blue-500/15 text-blue-400 border-blue-500/40';

function incidentPill(phase: IncidentPhase, planStatus?: PlanStatus): PillStyle {
  switch (phase) {
    case 'normal':
      return { text: 'NORMAL', icon: CircleCheck, className: GREEN };
    case 'assessing':
      return { text: 'DISRUPTION · ASSESSING', icon: TriangleAlert, className: AMBER };
    case 'deploying':
      return planStatus && planStatus !== 'rejected'
        ? { text: 'DISRUPTION · PLAN READY', icon: OctagonAlert, className: RED }
        : { text: 'DISRUPTION · PLANNING', icon: OctagonAlert, className: RED };
    case 'live':
      return { text: 'LIVE RESPONSE', icon: Radio, className: BLUE };
    case 'recovery':
      return { text: 'RECOVERY', icon: RotateCcw, className: BLUE };
    case 'resolved':
      return { text: 'RESOLVED', icon: CircleCheck, className: GREEN };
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
  { id: 'plan', label: 'Plan review', scenario: 'main_disruption', then: 'skip_to_plan' },
  { id: 'live', label: 'Live + rebalance', scenario: 'main_disruption', then: 'skip_to_live' },
  { id: 'summary', label: 'Summary', scenario: 'main_disruption', then: 'skip_to_summary' },
];

const CONNECTION_STYLE = {
  live: { label: 'Live', dot: 'bg-emerald-400', text: 'text-emerald-400' },
  connecting: { label: 'Connecting…', dot: 'bg-gray-400', text: 'text-sec' },
  reconnecting: { label: 'Reconnecting…', dot: 'bg-amber-400', text: 'text-amber-400' },
  error: { label: 'Error', dot: 'bg-red-400', text: 'text-red-400' },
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
  const PillIcon = pill.icon;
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
    <header className="z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-panel px-4">
      <div className="flex min-w-0 items-center gap-3">
        <button
          onClick={clearSelection}
          className="group flex items-center gap-2.5 text-left"
          title="Return to overview"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-purple-500 to-cyan-500 text-white shadow-sm">
            <TrainFront className="h-4 w-4" />
          </div>
          <div>
            <div className="text-base font-semibold leading-none tracking-tight text-pri transition-colors group-hover:text-cyan-400">
              MetroBridge
            </div>
            <div className="hidden text-[11px] leading-tight text-sec sm:block">
              Bengaluru · {METRO_LINE_NAME} (simulated)
            </div>
          </div>
        </button>

        <div className="hidden h-5 w-px bg-line md:block" />

        <button
          onClick={clearSelection}
          className={clsx(
            'flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold',
            pill.className,
          )}
          aria-live="polite"
        >
          <PillIcon className="h-3.5 w-3.5" />
          <span>{pill.text}</span>
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-2.5">
        <div className="hidden items-center gap-1 rounded-lg border border-line bg-base p-0.5 xl:flex">
          {QUICK_SCENARIOS.map((q) => (
            <button
              key={q.id}
              onClick={() => loadScenario(q.scenario, q.then)}
              aria-pressed={isActive(q)}
              className={clsx(
                'rounded px-2 py-1 text-xs font-medium',
                isActive(q) ? 'bg-elevated text-pri' : 'text-sec hover:text-pri',
              )}
            >
              {q.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 rounded-lg border border-line bg-base px-2.5 py-1">
          <button
            onClick={() => setPlaying(!demo.playing)}
            className="p-0.5 text-sec hover:text-pri"
            title={demo.playing ? 'Pause simulation' : 'Resume simulation'}
            aria-label={demo.playing ? 'Pause simulation' : 'Resume simulation'}
          >
            {demo.playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
          <span
            className="font-mono text-xs font-semibold tabular-nums text-pri"
            title="Simulation clock (IST)"
          >
            {now ? formatClock(now) : '--:--:--'}
          </span>
          <button
            onClick={cycleSpeed}
            aria-label={`Simulation speed ${awaitingApproval ? '1× hold, while the plan awaits approval' : `${demo.speed}×`}`}
            className="card-elevated ml-1 rounded border border-line px-1.5 py-0.5 font-mono text-[11px] text-cyan-400 hover:border-cyan-500/50"
            title={
              awaitingApproval
                ? 'Clock runs at 1× while the plan awaits approval'
                : 'Cycle simulation speed'
            }
          >
            {awaitingApproval ? `1× hold` : `${demo.speed}×`}
          </button>
        </div>

        <span className="hidden items-center gap-1 rounded-full border border-amber-500/50 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold tracking-wide text-amber-400 sm:inline-flex">
          SIMULATION
        </span>

        <div
          className={clsx(
            'hidden items-center gap-1.5 px-2 py-1 text-xs font-medium md:flex',
            conn.text,
          )}
          title={
            DATA_SOURCE === 'mock' ? 'Mock event stream (browser)' : 'Backend WebSocket stream'
          }
        >
          <span className={clsx('h-2 w-2 rounded-full', conn.dot)} />
          <span>{conn.label}</span>
        </div>

        <button
          onClick={() => useControlRoomStore.getState().setPassengerPreviewOpen(true)}
          className="btn-ghost flex items-center gap-1.5 px-2.5 py-1.5"
          title="Passenger info preview"
          aria-label="Open passenger info preview"
        >
          <MonitorSmartphone className="h-3.5 w-3.5 text-cyan-400" />
          <span className="hidden 2xl:inline">Passenger info</span>
        </button>

        <button
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className="btn-ghost p-1.5 text-sec hover:text-pri"
          title="Toggle dark / light theme"
          aria-label="Toggle dark or light theme"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>

        <button
          onClick={() => useControlRoomStore.getState().setDemoControlsOpen(true)}
          className="btn-ghost p-1.5 text-sec hover:text-pri"
          title="Scenario & demo controls"
          aria-label="Open scenario and demo controls"
        >
          <SlidersHorizontal className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}
