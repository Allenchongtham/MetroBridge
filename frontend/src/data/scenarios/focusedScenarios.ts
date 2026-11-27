/**
 * Focused demo scenarios (brief 9.2). Each replays the main disruption but starts at the moment
 * that shows one behaviour, and opens the relevant bus where that helps.
 */
import { mainDisruptionScenario } from './mainDisruptionScenario';
import type { ScenarioDefinition } from './scenarioTypes';

/** Bus on Route 201 (95% full) parked closest to MG Road: rejected to protect its riders. */
export const PROTECTED_BUS_ID = 'KA-01-F-0456';
/** Bus whose GPS freezes while the plan is on screen. */
export const STALE_BUS_ID = 'KA-01-F-3501';

export const busyRouteProtectionScenario: ScenarioDefinition = {
  ...mainDisruptionScenario,
  id: 'busy_route_protection',
  title: 'Busy route protection',
  description: 'Nearest bus is on Route 201 (95% full): rejected with reason',
  demoStart: ['skip_to_plan'],
  focus: { kind: 'bus', id: PROTECTED_BUS_ID },
};

export const staleBusScenario: ScenarioDefinition = {
  ...mainDisruptionScenario,
  id: 'stale_bus',
  title: 'Stale bus GPS',
  description: 'A planned bus stops reporting GPS: greyed, excluded, plan flagged as changed',
  steps: [
    ...mainDisruptionScenario.steps,
    // ~30 s after the plan appears (the clock runs at 1× while the plan awaits approval).
    { id: 'gps-freeze', atMin: 12, run: (w) => w.freezeBusGps(STALE_BUS_ID) },
  ],
  demoStart: ['skip_to_plan'],
  focus: { kind: 'bus', id: STALE_BUS_ID },
};

export const rebalanceScenario: ScenarioDefinition = {
  ...mainDisruptionScenario,
  id: 'rebalance',
  title: 'Rebalancing',
  description: 'Majestic clears early: suggestion to move 2 buses towards MG Road',
  demoStart: ['skip_to_live'],
};

export const recoveryScenario: ScenarioDefinition = {
  ...mainDisruptionScenario,
  id: 'recovery',
  title: 'Recovery',
  description: 'Metro restored: shuttles finish trips and return, then the summary',
  demoStart: ['skip_to_live', 'restore_metro'],
};
