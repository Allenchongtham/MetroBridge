/** Short glitch (brief 9.2): a 10-minute signal hold; Condense decides no buses are needed. */
import { METRO_LINE_NAME } from '@/data/network/networkData';
import type { ScenarioDefinition } from './scenarioTypes';

export const shortGlitchScenario: ScenarioDefinition = {
  id: 'short_glitch',
  title: 'Short glitch',
  description: '10-minute signal hold; DON’T DEPLOY with reasons; restored',
  date: '2026-11-28',
  startTime: '18:25:00',
  steps: [
    {
      id: 'metro-partial',
      atMin: 5,
      run: (w) => {
        w.startIncident('INC-1128-G1');
        w.setMetroStatus({
          status: 'partial',
          line: METRO_LINE_NAME,
          from: 'cubbon_park',
          to: 'mg_road',
          est_duration_min: [8, 12],
          cause: 'Signal hold near Cubbon Park',
        });
        w.setStationInflow(
          'cubbon_park',
          { surgePerMin: 30, basePerMin: 4, decayPerMin: 0.15 },
          { 'MG Road side': 60, Majestic: 40 },
        );
        w.setStationInflow(
          'mg_road',
          { surgePerMin: 45, basePerMin: 6, decayPerMin: 0.15 },
          { Whitefield: 40, Majestic: 35, Other: 25 },
        );
      },
    },
    {
      id: 'impact-assessed',
      atMin: 6,
      run: (w) => w.publishImpact(['cubbon_park', 'mg_road'], 'low'),
    },
    {
      id: 'no-deploy-decision',
      atMin: 7.5,
      run: (w) =>
        w.publishDecision('none', [
          '✓ Est. duration ~10 min (< 20 min)',
          '✓ Queues stable',
          '✓ Trains will clear the backlog',
        ]),
    },
    {
      id: 'metro-restored',
      atMin: 15,
      run: (w) => w.restoreMetro(),
    },
  ],
};
