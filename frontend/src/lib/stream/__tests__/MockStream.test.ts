import { MockStream } from '@/lib/stream/MockStream';
import { envelopeSchema, type Envelope, type EnvelopeOf } from '@/types/contracts';

function collect(stream: MockStream) {
  const events: Envelope[] = [];
  stream.subscribe((m) => events.push(m));
  return events;
}

function ofType<T extends Envelope['type']>(events: Envelope[], type: T) {
  return events.filter((e): e is EnvelopeOf<T> => e.type === type);
}

/** Play until `done` or the step budget runs out, approving the plan and accepting rebalances. */
function play(stream: MockStream, done: () => boolean, maxTicks = 20000) {
  const world = stream.getWorld();
  for (let i = 0; i < maxTicks && !done(); i++) {
    stream.advance(250);
    if (world.awaitingApproval && world.plan && !world.planApproved) {
      stream.send({ action: 'plan.approve', payload: { plan_id: world.plan.planId } });
    }
    const pending = world.pendingRebalanceId;
    if (pending)
      stream.send({
        action: 'rebalance.respond',
        payload: { suggestion_id: pending, accept: true },
      });
  }
}

describe('MockStream: main disruption', () => {
  const stream = new MockStream({ useTimer: false, speed: 60, scenarioId: 'main_disruption' });
  const events = collect(stream);
  stream.connect();
  play(stream, () => stream.getWorld().summaryEmitted);

  it('emits only messages that satisfy the contracts', () => {
    const invalid = events.filter((e) => !envelopeSchema.safeParse(e).success);
    expect(invalid).toEqual([]);
  });

  it('decides to deploy and recommends 18 buses on 4 corridors', () => {
    expect(ofType(events, 'deploy-decision')[0].data.decision).toBe('deploy');
    const plan = ofType(events, 'deployment-plan')[0].data;
    expect(plan.assignments).toHaveLength(18);
    expect(new Set(plan.assignments.map((a) => a.corridor_id))).toEqual(
      new Set(['S1', 'S2', 'S3', 'S4']),
    );
    expect(plan.assignments.every((a) => a.reasons.length > 0)).toBe(true);
    expect(plan.rejected.every((r) => r.reasons.length > 0)).toBe(true);
  });

  it('never assigns a protected or stale bus', () => {
    const assigned = new Set(ofType(events, 'bus-assignments').map((e) => e.data.bus_id));
    for (const id of [
      'KA-01-F-0456',
      'KA-01-F-0472',
      'KA-01-F-0901',
      'KA-01-F-0915',
      'KA-01-F-0789',
    ]) {
      expect(assigned.has(id)).toBe(false);
    }
  });

  it('moves people, raises alerts, rebalances and ends with a summary', () => {
    expect(ofType(events, 'shuttle-boardings').length).toBeGreaterThan(20);
    expect(ofType(events, 'escalations').length).toBeGreaterThan(0);
    expect(ofType(events, 'rebalance-suggestions').length).toBeGreaterThan(0);
    const summary = ofType(events, 'incident-summary')[0].data;
    expect(summary.busy_routes_affected).toBe(0);
    expect(summary.peak_stranded).toBeGreaterThan(4000);
    expect(summary.peak_stranded).toBeLessThan(9000);
    expect(summary.moved).toBeGreaterThan(3000);
    expect(summary.rebalances).toBeGreaterThan(0);
  });

  it('reports stats for every pipeline stage', () => {
    const stages = new Set(ofType(events, 'pipeline-stats').map((e) => e.data.stage));
    expect(stages.size).toBe(11);
  });
});

describe('MockStream: short glitch', () => {
  it('decides not to deploy and resolves without a plan', () => {
    const stream = new MockStream({ useTimer: false, speed: 60, scenarioId: 'short_glitch' });
    const events = collect(stream);
    stream.connect();
    play(stream, () => stream.getWorld().summaryEmitted);
    expect(ofType(events, 'deploy-decision')[0].data.decision).toBe('none');
    expect(ofType(events, 'deployment-plan')).toHaveLength(0);
    expect(ofType(events, 'incident-summary')[0].data.moved).toBe(0);
  });
});

describe('MockStream: controller actions and demo controls', () => {
  it('flags a plan change when a chosen bus loses GPS before approval', () => {
    const stream = new MockStream({ useTimer: false, scenarioId: 'main_disruption' });
    const events = collect(stream);
    stream.connect();
    stream.send({
      action: 'demo.control',
      payload: { action: 'trigger', trigger: 'skip_to_plan' },
    });
    stream.send({
      action: 'demo.control',
      payload: { action: 'trigger', trigger: 'freeze_bus_gps' },
    });
    const plans = ofType(events, 'deployment-plan');
    expect(plans.length).toBeGreaterThanOrEqual(2);
    const latest = plans[plans.length - 1].data;
    expect(latest.assignments.some((a) => a.bus_id === 'KA-01-F-3501')).toBe(false);
    expect(latest.rejected.find((r) => r.bus_id === 'KA-01-F-3501')?.reasons[0]).toMatch(/^⚠/);
  });

  it('applies plan edits and ignores protected buses', () => {
    const stream = new MockStream({ useTimer: false, scenarioId: 'main_disruption' });
    const events = collect(stream);
    stream.connect();
    stream.send({
      action: 'demo.control',
      payload: { action: 'trigger', trigger: 'skip_to_plan' },
    });
    stream.send({
      action: 'plan.edit',
      payload: {
        plan_id: 'PLN-1',
        changes: [
          { bus_id: 'KA-01-F-2504', to_corridor: 'S1' },
          { bus_id: 'KA-01-F-0456', to_corridor: 'S1' },
        ],
      },
    });
    const plans = ofType(events, 'deployment-plan');
    const latest = plans[plans.length - 1].data;
    expect(latest.assignments.find((a) => a.bus_id === 'KA-01-F-2504')?.corridor_id).toBe('S1');
    expect(latest.assignments.some((a) => a.bus_id === 'KA-01-F-0456')).toBe(false);
  });

  it('re-plans after a rejection', () => {
    const stream = new MockStream({ useTimer: false, speed: 60, scenarioId: 'main_disruption' });
    const events = collect(stream);
    stream.connect();
    stream.send({
      action: 'demo.control',
      payload: { action: 'trigger', trigger: 'skip_to_plan' },
    });
    stream.send({ action: 'plan.reject', payload: { plan_id: 'PLN-1', reason: 'test' } });
    for (let i = 0; i < 40; i++) stream.advance(250);
    const decisions = ofType(events, 'deploy-decision').map((e) => e.data.decision);
    expect(decisions).toContain('standby');
    const plans = ofType(events, 'deployment-plan');
    expect(plans[plans.length - 1].data.plan_id).not.toBe('PLN-1');
  });

  it('skips straight to the summary', () => {
    const stream = new MockStream({ useTimer: false, scenarioId: 'main_disruption' });
    const events = collect(stream);
    stream.connect();
    stream.send({
      action: 'demo.control',
      payload: { action: 'trigger', trigger: 'skip_to_summary' },
    });
    expect(ofType(events, 'incident-summary')).toHaveLength(1);
  });

  it('pauses output during a simulated outage and resumes with a snapshot', () => {
    const stream = new MockStream({ useTimer: false, scenarioId: 'idle' });
    const events = collect(stream);
    stream.connect();
    stream.send({
      action: 'demo.control',
      payload: { action: 'trigger', trigger: 'toggle_disconnect' },
    });
    const before = events.length;
    for (let i = 0; i < 20; i++) stream.advance(250);
    expect(events.length).toBe(before);
    expect(stream.status()).toBe('reconnecting');
    stream.connect();
    expect(stream.status()).toBe('live');
    expect(events.length).toBeGreaterThan(before);
  });
});
