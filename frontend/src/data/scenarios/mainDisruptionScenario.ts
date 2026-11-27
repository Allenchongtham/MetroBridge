/**
 * Main scenario (brief 9.2): 18:30 train fault near Cubbon Park suspends Magadi Road ↔ MG Road
 * at evening peak. DEPLOY → plan → approval → live shuttles, a delay, rebalancing → metro
 * restored ~20:15 → recovery → summary.
 */
import { METRO_LINE_NAME } from '@/data/network/networkData';
import { MAIN_DISRUPTION_PLAN } from './mainDisruptionPlan';
import type { ScenarioDefinition } from './scenarioTypes';

export const MAIN_INCIDENT_ID = 'INC-1128-01';

export const mainDisruptionScenario: ScenarioDefinition = {
  id: 'main_disruption',
  title: 'Main disruption',
  description: 'Peak-hour train fault; ~5,500 stranded; 4 corridors, 18 buses; restored ~20:15',
  date: '2026-11-28',
  startTime: '18:25:00',
  steps: [
    {
      id: 'metro-suspended',
      atMin: 5,
      run: (w) => {
        w.startIncident(MAIN_INCIDENT_ID);
        w.setMetroStatus({
          status: 'suspended',
          line: METRO_LINE_NAME,
          from: 'magadi_road',
          to: 'mg_road',
          est_duration_min: [60, 120],
          cause: 'Train fault near Cubbon Park',
        });
        // Calibrated so 18:40 roughly matches brief 9.3 (≈ 5,800 stranded in total).
        w.setStationInflow(
          'magadi_road',
          { surgePerMin: 62, basePerMin: 8 },
          {
            Majestic: 50,
            Vijayanagar: 30,
            Other: 20,
          },
        );
        w.setStationInflow(
          'majestic',
          { surgePerMin: 195, basePerMin: 26 },
          {
            Whitefield: 35,
            Indiranagar: 30,
            Other: 35,
          },
        );
        w.setStationInflow(
          'cubbon_park',
          { surgePerMin: 72, basePerMin: 10 },
          {
            'MG Road side': 60,
            Majestic: 40,
          },
        );
        w.setStationInflow(
          'mg_road',
          { surgePerMin: 430, basePerMin: 58 },
          {
            Whitefield: 40,
            'KR Puram': 25,
            Majestic: 20,
            Other: 15,
          },
        );
        w.setStationInflow(
          'indiranagar',
          { surgePerMin: 285, basePerMin: 38 },
          {
            Majestic: 45,
            'Magadi Road': 30,
            Other: 25,
          },
        );
      },
    },
    {
      id: 'impact-assessed',
      atMin: 6,
      run: (w) =>
        w.publishImpact(
          ['magadi_road', 'majestic', 'cubbon_park', 'mg_road', 'indiranagar'],
          'high',
        ),
    },
    {
      id: 'deploy-decision',
      atMin: 10,
      run: (w) =>
        w.publishDecision('deploy', [
          '✓ Est. duration 60–120 min (≥ 20 min)',
          `✓ Queues rising ~+${Math.round(Object.values(w.stations).reduce((a, s) => a + Math.max(0, s.growthPerMin), 0))}/min`,
          '✓ Evening peak hour',
        ]),
    },
    {
      id: 'plan-ready',
      atMin: 11.5,
      run: (w) => w.publishPlan(MAIN_DISRUPTION_PLAN),
    },
    {
      id: 'bus-delayed',
      atMin: 14,
      anchor: 'approval',
      run: (w) => w.delayBus('KA-01-F-3388', 6),
    },
    {
      id: 'metro-restored',
      atMin: 110,
      run: (w) => w.restoreMetro(),
    },
  ],
};
