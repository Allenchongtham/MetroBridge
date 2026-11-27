/** All scenarios the MockStream can play, in the order the demo controls list them. */
import {
  busyRouteProtectionScenario,
  rebalanceScenario,
  recoveryScenario,
  staleBusScenario,
} from './focusedScenarios';
import { idleScenario } from './idleScenario';
import { mainDisruptionScenario } from './mainDisruptionScenario';
import { shortGlitchScenario } from './shortGlitchScenario';
import type { ScenarioDefinition, ScenarioId } from './scenarioTypes';

export const SCENARIOS: Record<ScenarioId, ScenarioDefinition> = {
  main_disruption: mainDisruptionScenario,
  short_glitch: shortGlitchScenario,
  busy_route_protection: busyRouteProtectionScenario,
  stale_bus: staleBusScenario,
  rebalance: rebalanceScenario,
  recovery: recoveryScenario,
  idle: idleScenario,
};

export const SCENARIO_LIST: ScenarioDefinition[] = [
  mainDisruptionScenario,
  shortGlitchScenario,
  busyRouteProtectionScenario,
  staleBusScenario,
  rebalanceScenario,
  recoveryScenario,
  idleScenario,
];

export const DEFAULT_SCENARIO_ID: ScenarioId = 'main_disruption';

export function isScenarioId(id: string | undefined): id is ScenarioId {
  return Boolean(id && id in SCENARIOS);
}
