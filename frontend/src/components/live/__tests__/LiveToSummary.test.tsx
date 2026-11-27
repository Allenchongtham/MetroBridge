import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RightPanel } from '@/components/layout/RightPanel';
import { buildIncidentReport } from '@/lib/incidentReport';
import { MockStream } from '@/lib/stream/MockStream';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { createInitialState } from '@/store/initialState';
import { bindStream } from '@/store/streamBridge';

// Recharts' ResponsiveContainer needs ResizeObserver, which jsdom lacks.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

let unbind: () => void = () => {};
afterEach(() => unbind());

function setup() {
  useControlRoomStore.setState(createInitialState());
  const stream = new MockStream({ useTimer: false, speed: 60, scenarioId: 'main_disruption' });
  unbind = bindStream(stream, (batch, bad) => useControlRoomStore.getState().receive(batch, bad), {
    batchPerFrame: false,
  });
  const store = () => useControlRoomStore.getState();
  const runUntil = (done: () => boolean, max = 40000) =>
    act(() => {
      for (let i = 0; i < max && !done(); i++) stream.advance(250);
    });
  runUntil(() => store().plan?.status === 'proposed');
  act(() => store().approvePlan());
  render(<RightPanel />);
  return { store, runUntil };
}

describe('live operation → recovery → summary', () => {
  it('shows corridor progress with buses and arrivals once the plan is live', () => {
    const { runUntil, store } = setup();
    runUntil(() => Object.values(store().buses).some((b) => b.assignmentStatus === 'serving'));
    expect(screen.getByText('Active shuttle corridors (4)')).toBeInTheDocument();
    const s1 = screen.getByTestId('corridor-S1');
    expect(within(s1).getByText('MG Road → KR Puram → Whitefield')).toBeInTheDocument();
    expect(within(s1).getByRole('progressbar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Simulate metro restored/ })).toBeInTheDocument();
  });

  it('shows the delayed bus and lets the controller accept a rebalance', async () => {
    const { runUntil, store } = setup();
    runUntil(() => (store().buses['KA-01-F-3388']?.delayMin ?? 0) > 0);
    expect(
      screen.getByRole('button', { name: /KA-01-F-3388 delayed \+\d+ min/ }),
    ).toBeInTheDocument();
    runUntil(() => Object.values(store().suggestions).some((s) => s.status === 'pending'));
    const card = screen.getByRole('region', { name: 'Rebalancing suggestion' });
    await userEvent.click(within(card).getByRole('button', { name: /Accept \(move 2 buses\)/ }));
    expect(Object.values(store().suggestions)[0].status).toBe('accepted');
    expect(
      screen.queryByRole('region', { name: 'Rebalancing suggestion' }),
    ).not.toBeInTheDocument();
  });

  it('acknowledges an escalation', async () => {
    const { runUntil, store } = setup();
    runUntil(() => store().escalations.length > 0);
    const before = screen.getAllByRole('button', { name: 'Acknowledge' }).length;
    await userEvent.click(screen.getAllByRole('button', { name: 'Acknowledge' })[0]);
    expect(store().escalations.filter((e) => e.acknowledged)).toHaveLength(1);
    expect(screen.queryAllByRole('button', { name: 'Acknowledge' })).toHaveLength(before - 1);
  });

  it('runs through recovery to the summary, exports and closes the incident', async () => {
    const { runUntil, store } = setup();
    runUntil(() => store().incident.phase === 'recovery');
    expect(screen.getByText(/restored at/)).toBeInTheDocument();
    expect(screen.getByText('Back at depot')).toBeInTheDocument();

    runUntil(() => Boolean(store().summary));
    const stats = screen.getByTestId('summary-stats');
    expect(within(stats).getByText('Busy routes affected').nextSibling).toHaveTextContent('0');
    expect(screen.getByText(/Incident INC-1128-01 resolved/)).toBeInTheDocument();
    expect(screen.getByText('Total stranded over the incident')).toBeInTheDocument();

    const report = buildIncidentReport(store());
    expect(report.data_source).toBe('simulation');
    expect(report.summary?.moved).toBe(store().summary?.moved);
    expect(report.timeline.length).toBeGreaterThan(5);

    await userEvent.click(screen.getByRole('button', { name: 'Close incident' }));
    expect(store().incident.phase).toBe('normal');
    expect(screen.getByText('All lines normal')).toBeInTheDocument();
  });

  it('keeps a minute-by-minute history when the demo skips straight to the summary', () => {
    useControlRoomStore.setState(createInitialState());
    const stream = new MockStream({ useTimer: false, speed: 60, scenarioId: 'main_disruption' });
    unbind = bindStream(
      stream,
      (batch, bad) => useControlRoomStore.getState().receive(batch, bad),
      {
        batchPerFrame: false,
      },
    );
    act(() => useControlRoomStore.getState().triggerDemo('skip_to_summary'));
    const s = useControlRoomStore.getState();
    expect(s.summary).toBeDefined();
    expect(s.totalHistory.length).toBeGreaterThan(60);
    expect(Math.max(...s.totalHistory.map((p) => p.waiting))).toBeGreaterThan(3000);
  });

  it('"Live" quick button lands with a rebalance suggestion waiting', () => {
    useControlRoomStore.setState(createInitialState());
    const stream = new MockStream({ useTimer: false, speed: 60, scenarioId: 'main_disruption' });
    unbind = bindStream(
      stream,
      (batch, bad) => useControlRoomStore.getState().receive(batch, bad),
      {
        batchPerFrame: false,
      },
    );
    act(() => useControlRoomStore.getState().triggerDemo('skip_to_live'));
    const s = useControlRoomStore.getState();
    expect(s.incident.phase).toBe('live');
    expect(Object.values(s.suggestions).some((x) => x.status === 'pending')).toBe(true);
  });
});
