import { MockStream } from '@/lib/stream/MockStream';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { createInitialState } from '@/store/initialState';
import { selectKpis, selectRightPanelMode } from '@/store/selectors';
import { bindStream } from '@/store/streamBridge';

function setup(scenarioId: 'main_disruption' | 'short_glitch' = 'main_disruption') {
  useControlRoomStore.setState(createInitialState());
  const stream = new MockStream({ useTimer: false, speed: 60, scenarioId });
  const unbind = bindStream(
    stream,
    (batch, bad) => useControlRoomStore.getState().receive(batch, bad),
    {
      batchPerFrame: false,
    },
  );
  const store = () => useControlRoomStore.getState();
  const runUntil = (done: () => boolean, max = 20000) => {
    for (let i = 0; i < max && !done(); i++) stream.advance(250);
  };
  return { stream, unbind, store, runUntil };
}

describe('control room store driven by the mock stream', () => {
  it('walks the main disruption from calm to summary', () => {
    const { store, runUntil, unbind } = setup();
    expect(store().connection).toBe('live');
    expect(selectRightPanelMode(store())).toBe('idle');

    runUntil(() => store().incident.phase === 'assessing');
    expect(selectRightPanelMode(store())).toBe('incident');

    runUntil(() => store().plan?.status === 'proposed');
    expect(store().incident.phase).toBe('deploying');
    expect(selectRightPanelMode(store())).toBe('plan-review');
    expect(selectKpis(store()).stranded).toBeGreaterThan(3000);

    // Edit: move a bus S3 → S1, then approve.
    store().startEditingPlan();
    expect(selectRightPanelMode(store())).toBe('plan-edit');
    store().setPlanEdit('KA-01-F-2504', 'S1');
    store().finishEditingPlan();
    expect(store().plan?.assignments.find((a) => a.bus_id === 'KA-01-F-2504')?.corridor_id).toBe(
      'S1',
    );
    expect(store().plan?.conflict).toBeUndefined();

    store().approvePlan();
    expect(store().plan?.status).toBe('approved');
    expect(store().incident.phase).toBe('live');
    expect(selectKpis(store()).busesDeployed).toBe(18);
    expect(selectKpis(store()).protectedBusesTaken).toBe(0);

    runUntil(() => Object.values(store().suggestions).some((x) => x.status === 'pending'));
    const suggestion = Object.values(store().suggestions)[0];
    store().respondToRebalance(suggestion.suggestion_id, true);
    expect(store().suggestions[suggestion.suggestion_id].status).toBe('accepted');

    runUntil(() => store().incident.phase === 'recovery');
    runUntil(() => Boolean(store().summary));
    expect(store().incident.phase).toBe('resolved');
    expect(selectRightPanelMode(store())).toBe('summary');
    expect(store().summary?.busy_routes_affected).toBe(0);
    expect(store().movedTotal).toBe(store().summary?.moved);
    expect(store().escalations.length).toBeGreaterThan(0);
    expect(store().totalHistory.length).toBeGreaterThan(30);
    expect(store().invalidMessages).toBe(0);

    store().closeIncident();
    expect(store().incident.phase).toBe('normal');
    unbind();
  });

  it('shows the no-deploy decision for a short glitch', () => {
    const { store, runUntil, unbind } = setup('short_glitch');
    runUntil(() => Boolean(store().incident.decision));
    expect(store().incident.decision?.decision).toBe('none');
    expect(selectRightPanelMode(store())).toBe('incident');
    runUntil(() => Boolean(store().summary));
    expect(store().incident.phase).toBe('resolved');
    unbind();
  });

  it('flags a conflict when the plan changes under review', () => {
    const { store, unbind } = setup();
    store().triggerDemo('skip_to_plan');
    expect(store().plan?.status).toBe('proposed');
    store().triggerDemo('freeze_bus_gps');
    expect(store().plan?.conflict?.changedBusIds).toContain('KA-01-F-3501');
    store().dismissPlanConflict();
    expect(store().plan?.conflict).toBeUndefined();
    unbind();
  });

  it('drops invalid messages without crashing', () => {
    useControlRoomStore.setState(createInitialState());
    const { receive } = useControlRoomStore.getState();
    receive([], 2);
    expect(useControlRoomStore.getState().invalidMessages).toBe(2);
  });
});
