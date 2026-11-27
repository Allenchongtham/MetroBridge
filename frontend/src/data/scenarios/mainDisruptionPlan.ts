/**
 * The recommended plan for the main disruption (brief 9.3): 4 corridors, 18 buses.
 * In live mode this comes from the Condense `deployment_plan` transform.
 */
import type { PlanSpec } from './scenarioTypes';

export const MAIN_DISRUPTION_PLAN: PlanSpec = {
  planId: 'PLN-1',
  corridors: [
    {
      id: 'S1',
      stops: ['mg_road', 'kr_puram', 'whitefield'],
      gate: 'Gate B',
      demandShare: { mg_road: 0.55, kr_puram: 1, whitefield: 1 },
    },
    {
      id: 'S2',
      stops: ['indiranagar', 'mg_road', 'majestic'],
      gate: 'Gate A',
      demandShare: { indiranagar: 0.65, mg_road: 0.1, majestic: 0.15 },
    },
    {
      id: 'S3',
      stops: ['majestic', 'magadi_road'],
      gate: 'Gate C',
      demandShare: { majestic: 0.6, magadi_road: 0.8 },
    },
    {
      id: 'S4',
      stops: ['mg_road', 'kr_puram'],
      gate: 'Gate D',
      demandShare: { mg_road: 0.3 },
    },
  ],
  allocation: {
    S1: [
      'KA-01-F-2210',
      'KA-01-F-2315',
      'KA-01-F-3388',
      'KA-01-F-2290',
      'KA-01-F-3412',
      'KA-01-F-1023',
      'KA-01-F-1051',
      'KA-01-F-1044',
    ],
    S2: ['KA-01-F-1102', 'KA-01-F-1109', 'KA-01-F-2408', 'KA-01-F-3501', 'KA-01-F-2422'],
    S3: ['KA-01-F-2504', 'KA-01-F-1201', 'KA-01-F-3602'],
    S4: ['KA-01-F-3701', 'KA-01-F-2611'],
  },
  rejected: {
    'KA-01-F-0456': ['✗ Route 201 is 95% full: protected', '✗ Diverting strands ~60 riders'],
    'KA-01-F-0472': ['✗ Route 201 is 93% full: protected'],
    'KA-01-F-0901': ['✗ Route 500-D is 88% full: protected'],
    'KA-01-F-0915': ['✗ Route 500-D is 90% full: protected'],
    'KA-01-F-0789': ['⚠ GPS stale (3 min): excluded'],
    'KA-01-F-2730': ['✗ Mid-trip, 55% full: ends in 25 min'],
  },
};
