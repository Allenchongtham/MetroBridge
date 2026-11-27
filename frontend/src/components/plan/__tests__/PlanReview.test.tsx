import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RightPanel } from '@/components/layout/RightPanel';
import { RejectPlanDialog } from '@/components/plan/RejectPlanDialog';
import { MockStream } from '@/lib/stream/MockStream';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { createInitialState } from '@/store/initialState';
import { bindStream } from '@/store/streamBridge';

let unbind: () => void = () => {};

/** Drive the mock stream until a plan is proposed, then render the context panel. */
function renderAtPlanReview() {
  useControlRoomStore.setState(createInitialState());
  const stream = new MockStream({ useTimer: false, speed: 60, scenarioId: 'main_disruption' });
  unbind = bindStream(stream, (batch, bad) => useControlRoomStore.getState().receive(batch, bad), {
    batchPerFrame: false,
  });
  const store = () => useControlRoomStore.getState();
  for (let i = 0; i < 20000 && store().plan?.status !== 'proposed'; i++) stream.advance(250);
  render(
    <>
      <RightPanel />
      <RejectPlanDialog />
    </>,
  );
  return { stream, store };
}

afterEach(() => unbind());

describe('plan review panel', () => {
  it('shows the deploy decision, corridors, chosen and rejected buses with reasons', () => {
    renderAtPlanReview();
    expect(screen.getByText('A. Shuttle corridors (4)')).toBeInTheDocument();
    expect(screen.getByText('B. Buses chosen (18)')).toBeInTheDocument();
    expect(screen.getByText('C. Buses not chosen (6)')).toBeInTheDocument();
    expect(screen.getAllByText('Protected').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Approve plan \(18 buses\)/ })).toBeEnabled();
  });

  it('approves the plan and moves to live operation', async () => {
    const { store } = renderAtPlanReview();
    await userEvent.click(screen.getByRole('button', { name: /Approve plan/ }));
    expect(store().plan?.status).toBe('approved');
    expect(store().incident.phase).toBe('live');
  });

  it('edits a bus onto another corridor, removes one, and approves', async () => {
    const { store } = renderAtPlanReview();
    await userEvent.click(screen.getByRole('button', { name: /Edit plan/ }));
    expect(store().plan?.status).toBe('editing');

    await userEvent.selectOptions(screen.getByLabelText('Corridor for KA-01-F-2504'), 'S1');
    await userEvent.selectOptions(screen.getByLabelText('Corridor for KA-01-F-2210'), 'Remove');
    expect(screen.getByRole('button', { name: /Done editing \(2\)/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Approve plan \(17 buses\)/ })).toBeInTheDocument();

    // Busy (protected) buses cannot be added.
    expect(screen.queryByLabelText('Add KA-01-F-0456 to a corridor')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Done editing/ }));
    const plan = store().plan!;
    expect(plan.assignments.find((a) => a.bus_id === 'KA-01-F-2504')?.corridor_id).toBe('S1');
    expect(plan.assignments.some((a) => a.bus_id === 'KA-01-F-2210')).toBe(false);

    await userEvent.click(screen.getByRole('button', { name: /Approve plan/ }));
    expect(store().incident.phase).toBe('live');
  });

  it('cancels edits with no changes sent', async () => {
    const { store } = renderAtPlanReview();
    const before = store().plan!.assignments;
    await userEvent.click(screen.getByRole('button', { name: /Edit plan/ }));
    await userEvent.selectOptions(screen.getByLabelText('Corridor for KA-01-F-2504'), 'S1');
    await userEvent.click(screen.getByRole('button', { name: /Cancel edits/ }));
    expect(store().plan?.status).toBe('proposed');
    expect(store().plan?.assignments).toEqual(before);
  });

  it('rejects with a reason and shows that a revised plan is coming', async () => {
    const { store, stream } = renderAtPlanReview();
    await userEvent.click(screen.getByRole('button', { name: /Reject plan/ }));
    const dialog = screen.getByRole('dialog');
    await userEvent.type(within(dialog).getByPlaceholderText(/Reason/), 'Waiting for metro update');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirm reject' }));
    expect(store().plan?.status).toBe('rejected');
    expect(screen.getByText(/preparing a revised plan/)).toBeInTheDocument();

    act(() => {
      for (let i = 0; i < 20000 && store().plan?.status !== 'proposed'; i++) stream.advance(250);
    });
    expect(store().plan?.plan_id).toMatch(/^PLN-1\.R\d+$/);
    expect(screen.getByRole('button', { name: /Approve plan/ })).toBeInTheDocument();
  });

  it('flags a plan that changed before approval', () => {
    const { store, stream } = renderAtPlanReview();
    act(() => {
      store().triggerDemo('freeze_bus_gps');
      for (let i = 0; i < 400 && !store().plan?.conflict; i++) stream.advance(250);
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Plan changed before approval');
  });
});
