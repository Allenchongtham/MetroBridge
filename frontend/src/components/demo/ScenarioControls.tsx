import clsx from 'clsx';
import { Pause, Play, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { SCENARIO_LIST } from '@/data/scenarios/scenarioCatalog';
import { SPEED_OPTIONS } from '@/lib/stream/MockStream';
import { useControlRoomStore } from '@/store/controlRoomStore';
import type { DemoTrigger } from '@/types/contracts';

const TRIGGERS: { id: DemoTrigger; label: string; className: string }[] = [
  {
    id: 'restore_metro',
    label: 'Restore metro',
    className: 'border-emerald-500/40 bg-emerald-500/[0.07] text-emerald-300',
  },
  {
    id: 'delay_bus',
    label: 'Delay a bus',
    className: 'border-amber-500/40 bg-amber-500/[0.07] text-amber-300',
  },
  {
    id: 'freeze_bus_gps',
    label: 'Freeze bus GPS',
    className: 'border-gray-500/40 bg-gray-500/15 text-gray-300',
  },
  {
    id: 'toggle_disconnect',
    label: 'Toggle disconnect',
    className: 'border-line bg-elevated text-sec',
  },
];

const SKIPS: { id: DemoTrigger; label: string }[] = [
  { id: 'skip_to_plan', label: 'Plan' },
  { id: 'skip_to_live', label: 'Live' },
  { id: 'skip_to_summary', label: 'Summary' },
];

const SHORTCUTS = [
  ['Approve plan', 'A'],
  ['Edit plan / done', 'E'],
  ['Search bus pool', '/'],
  ['Condense pipeline · Event log · Fleet pool', '1 2 3'],
  ['Close panel / dialog', 'Esc'],
];

/** Demo-only drawer (brief 7.1): scenario, playback, speed, seed, manual triggers. */
export function ScenarioControls() {
  const open = useControlRoomStore((s) => s.ui.demoControlsOpen);
  const demo = useControlRoomStore((s) => s.demo);
  const { setDemoControlsOpen, loadScenario, setPlaying, setSpeed, setSeed, triggerDemo } =
    useControlRoomStore.getState();
  const [seedText, setSeedText] = useState(String(demo.seed));

  useEffect(() => setSeedText(String(demo.seed)), [demo.seed]);
  if (!open) return null;

  const applySeed = () => {
    const seed = Number.parseInt(seedText, 10);
    if (!Number.isFinite(seed)) return;
    setSeed(seed);
    loadScenario(demo.scenarioId);
  };

  return (
    <div
      className="fixed inset-0 z-[1000]"
      onMouseDown={(e) => e.target === e.currentTarget && setDemoControlsOpen(false)}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Demo and scenario controls"
        className="absolute inset-y-0 right-0 flex w-80 flex-col border-l border-line bg-panel shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3.5">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-amber-400" />
            <h3 className="text-sm font-semibold text-pri">Demo & scenario controls</h3>
          </div>
          <button
            onClick={() => setDemoControlsOpen(false)}
            className="p-1 text-sec hover:text-pri"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto p-3.5 text-xs">
          <div className="rounded-md border border-amber-500/30 bg-amber-500/[0.07] p-2.5 text-amber-300">
            Demo-only controls. All telemetry and Condense events are simulated.
          </div>

          <section className="space-y-1.5">
            <h4 className="section-label">Scenario</h4>
            <div className="space-y-1.5">
              {SCENARIO_LIST.map((sc, i) => (
                <button
                  key={sc.id}
                  onClick={() => loadScenario(sc.id)}
                  aria-current={demo.scenarioId === sc.id}
                  className={clsx(
                    'w-full rounded-md border px-3 py-2 text-left',
                    demo.scenarioId === sc.id
                      ? 'border-blue-500/60 bg-blue-500/[0.07]'
                      : 'border-line bg-elevated hover:border-blue-500/50',
                  )}
                >
                  <div className="font-medium text-pri">
                    {i + 1}. {sc.title}
                  </div>
                  <div className="text-[11px] text-sec">{sc.description}</div>
                </button>
              ))}
            </div>
          </section>

          <section className="space-y-2 border-t border-line pt-3">
            <h4 className="section-label">Playback</h4>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => setPlaying(!demo.playing)}
                className="btn-ghost flex h-8 items-center justify-center gap-1.5"
              >
                {demo.playing ? (
                  <Pause className="h-3.5 w-3.5" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                {demo.playing ? 'Pause' : 'Play'}
              </button>
              <button
                onClick={() => loadScenario(demo.scenarioId)}
                className="btn-ghost flex h-8 items-center justify-center gap-1.5"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Restart
              </button>
            </div>
            <div className="flex items-center gap-1" role="group" aria-label="Simulation speed">
              {SPEED_OPTIONS.map((sp) => (
                <button
                  key={sp}
                  onClick={() => setSpeed(sp)}
                  aria-pressed={demo.speed === sp}
                  className={clsx(
                    'flex-1 rounded border py-1 font-mono text-[11px]',
                    demo.speed === sp
                      ? 'border-blue-500/60 bg-blue-500/[0.07] text-blue-300'
                      : 'border-line text-sec',
                  )}
                >
                  {sp}×
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-sec">Jump to</span>
              {SKIPS.map((s) => (
                <button
                  key={s.id}
                  onClick={() => triggerDemo(s.id)}
                  className="flex-1 rounded border border-line py-1 text-[11px] text-pri hover:border-blue-500/50"
                >
                  {s.label}
                </button>
              ))}
            </div>
            <form
              className="flex items-center gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                applySeed();
              }}
            >
              <label htmlFor="demo-seed" className="text-sec">
                Seed
              </label>
              <input
                id="demo-seed"
                inputMode="numeric"
                value={seedText}
                onChange={(e) => setSeedText(e.target.value)}
                className="h-7 w-20 rounded border border-line bg-base px-2 font-mono text-pri"
              />
              <button type="submit" className="btn-ghost h-7 flex-1">
                Apply & restart
              </button>
            </form>
          </section>

          <section className="space-y-1.5 border-t border-line pt-3">
            <h4 className="section-label">Manual triggers</h4>
            <div className="grid grid-cols-2 gap-1.5">
              {TRIGGERS.map((t) => (
                <button
                  key={t.id}
                  onClick={() => triggerDemo(t.id)}
                  className={clsx(
                    'rounded-md border px-2.5 py-2 font-medium hover:brightness-125',
                    t.className,
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </section>

          <section className="space-y-1.5 border-t border-line pt-3">
            <h4 className="section-label">Keyboard shortcuts</h4>
            <div className="space-y-1 font-mono text-[11px] text-sec">
              {SHORTCUTS.map(([label, key]) => (
                <div key={label} className="flex justify-between">
                  <span>{label}</span>
                  <kbd className="rounded border border-line bg-base px-1.5 py-0.5 text-pri">
                    {key}
                  </kbd>
                </div>
              ))}
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
}
