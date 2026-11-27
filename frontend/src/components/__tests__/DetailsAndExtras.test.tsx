import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BusPoolTable } from '@/components/bus/BusPoolTable';
import { ScenarioControls } from '@/components/demo/ScenarioControls';
import { RightPanel } from '@/components/layout/RightPanel';
import { PassengerPreview } from '@/components/passenger/PassengerPreview';
import { Timeline } from '@/components/timeline/Timeline';
import type { ScenarioId } from '@/data/scenarios/scenarioTypes';
import { PROTECTED_BUS_ID, STALE_BUS_ID } from '@/data/scenarios/focusedScenarios';
import { MockStream } from '@/lib/stream/MockStream';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { createInitialState } from '@/store/initialState';
import { bindStream } from '@/store/streamBridge';

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

let unbind: () => void = () => {};
afterEach(() => unbind());

/** Bind a mock stream to the store (as the app does) and load a scenario through the store. */
function start(scenario: ScenarioId = 'main_disruption') {
  useControlRoomStore.setState(createInitialState());
  const stream = new MockStream({ useTimer: false, speed: 60, scenarioId: 'idle' });
  unbind = bindStream(stream, (batch, bad) => useControlRoomStore.getState().receive(batch, bad), {
    batchPerFrame: false,
  });
  act(() => useControlRoomStore.getState().loadScenario(scenario));
  const store = () => useControlRoomStore.getState();
  const runUntil = (done: () => boolean, max = 20000) =>
    act(() => {
      for (let i = 0; i < max && !done(); i++) stream.advance(250);
    });
  return { store, runUntil };
}

describe('focused scenarios', () => {
  it('busy_route_protection opens the protected bus and explains why it was not chosen', () => {
    const { store } = start('busy_route_protection');
    expect(store().plan?.status).toBe('proposed');
    expect(store().ui.selected).toEqual({ kind: 'bus', id: PROTECTED_BUS_ID });
    render(<RightPanel />);
    expect(screen.getByText('Why it was not chosen')).toBeInTheDocument();
    expect(screen.getByText('✗ Route 201 is 95% full: protected')).toBeInTheDocument();
  });

  it('stale_bus freezes a planned bus: excluded, flagged as changed, shown as stale', () => {
    const { store, runUntil } = start('stale_bus');
    expect(store().plan?.assignments.some((a) => a.bus_id === STALE_BUS_ID)).toBe(true);
    runUntil(() => Boolean(store().plan?.conflict));
    expect(store().plan?.assignments.some((a) => a.bus_id === STALE_BUS_ID)).toBe(false);
    expect(store().plan?.conflict?.changedBusIds).toContain(STALE_BUS_ID);
    render(<RightPanel />);
    expect(screen.getByRole('alert')).toHaveTextContent(/GPS is stale/);
  });

  it('rebalance lands with a suggestion waiting; recovery lands after the metro is restored', () => {
    const { store } = start('rebalance');
    expect(Object.values(store().suggestions).some((s) => s.status === 'pending')).toBe(true);
    act(() => store().loadScenario('recovery'));
    expect(store().incident.phase).toBe('recovery');
  });
});

describe('station detail', () => {
  it('shows waiting, destinations, arriving shuttles and the passenger message', () => {
    const { store, runUntil } = start();
    runUntil(() => store().plan?.status === 'proposed');
    act(() => store().approvePlan());
    runUntil(
      () =>
        Object.keys(store().passengerInfo).length > 0 &&
        Object.values(store().buses).some(
          (b) => b.nextStation === 'mg_road' && b.assignmentStatus === 'serving',
        ),
    );
    act(() => store().selectStation('mg_road'));
    render(<RightPanel />);
    expect(screen.getByRole('heading', { name: 'MG Road' })).toBeInTheDocument();
    expect(screen.getByText('Where people are going')).toBeInTheDocument();
    expect(screen.getByText('Whitefield')).toBeInTheDocument();
    expect(screen.getByText(/Shuttles arriving \([1-9]/)).toBeInTheDocument();
    expect(screen.getAllByText(/every \d+ min/).length).toBeGreaterThan(0);
  });
});

describe('bus pool', () => {
  it('filters, searches and sorts', async () => {
    start();
    render(<BusPoolTable />);
    expect(screen.getByText('24 of 24 buses')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Protected' }));
    expect(screen.getByText('4 of 24 buses')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'All' }));
    await userEvent.type(screen.getByLabelText('Search buses'), '0789');
    expect(screen.getByText('1 of 24 buses')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('row', { name: /KA-01-F-0789/ }));
    expect(useControlRoomStore.getState().ui.selected).toEqual({ kind: 'bus', id: 'KA-01-F-0789' });
  });

  it('focuses the search box on "/"', () => {
    start();
    render(<BusPoolTable />);
    act(() => useControlRoomStore.getState().focusBusSearch());
    expect(screen.getByLabelText('Search buses')).toHaveFocus();
  });
});

describe('timeline', () => {
  it('lists events newest first and filters by type', async () => {
    const { store, runUntil } = start();
    runUntil(() => store().plan?.status === 'proposed');
    render(<Timeline />);
    const items = within(screen.getByRole('list', { name: 'Timeline events' })).getAllByRole(
      'listitem',
    );
    expect(items.length).toBe(store().timeline.length);
    await userEvent.click(screen.getByRole('button', { name: /^Metro/ }));
    const metro = within(screen.getByRole('list', { name: 'Timeline events' })).getAllByRole(
      'listitem',
    );
    expect(metro.length).toBe(store().timeline.filter((e) => e.kind === 'metro').length);
    expect(metro[0]).toHaveTextContent(/Purple Line suspended/);
  });
});

describe('passenger preview', () => {
  it('shows the display board and switches to Kannada', async () => {
    const { store, runUntil } = start();
    runUntil(() => store().plan?.status === 'proposed');
    act(() => store().approvePlan());
    runUntil(() => Boolean(store().passengerInfo.mg_road));
    act(() => store().setPassengerPreviewOpen(true, 'mg_road'));
    render(<PassengerPreview />);
    expect(screen.getByText('MG ROAD')).toBeInTheDocument();
    expect(
      screen.getByText(/Purple Line suspended between Magadi Road & MG Road/),
    ).toBeInTheDocument();
    expect(screen.getByText('FREE SHUTTLE BUSES')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'ಕನ್ನಡ' }));
    expect(screen.getByText('ಎಂ.ಜಿ. ರಸ್ತೆ')).toBeInTheDocument();
    expect(screen.getByText('ಉಚಿತ ಶಟಲ್ ಬಸ್‌ಗಳು')).toBeInTheDocument();
    expect(screen.getByText(/ಸ್ಥಗಿತಗೊಂಡಿದೆ/)).toBeInTheDocument();
  });
});

describe('scenario controls', () => {
  it('loads a scenario, changes speed and applies a seed', async () => {
    const { store } = start('idle');
    act(() => store().setDemoControlsOpen(true));
    render(<ScenarioControls />);
    await userEvent.click(screen.getByRole('button', { name: /Short glitch/ }));
    expect(store().demo.scenarioId).toBe('short_glitch');
    await userEvent.click(screen.getByRole('button', { name: '30×' }));
    expect(store().demo.speed).toBe(30);
    const seed = screen.getByLabelText('Seed');
    await userEvent.clear(seed);
    await userEvent.type(seed, '7');
    await userEvent.click(screen.getByRole('button', { name: 'Apply & restart' }));
    expect(store().demo.seed).toBe(7);
  });
});
