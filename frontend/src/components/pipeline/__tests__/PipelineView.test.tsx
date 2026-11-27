import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PipelineEventDrawer } from '@/components/pipeline/PipelineEventDrawer';
import { PipelineView } from '@/components/pipeline/PipelineView';
import { PIPELINE_STAGES } from '@/lib/pipelineStages';
import { MockStream } from '@/lib/stream/MockStream';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { createInitialState } from '@/store/initialState';
import { bindStream } from '@/store/streamBridge';

let unbind: () => void = () => {};
afterEach(() => unbind());

function setup() {
  useControlRoomStore.setState(createInitialState());
  const stream = new MockStream({ useTimer: false, speed: 60, scenarioId: 'main_disruption' });
  unbind = bindStream(stream, (batch, bad) => useControlRoomStore.getState().receive(batch, bad), {
    batchPerFrame: false,
  });
  const store = () => useControlRoomStore.getState();
  render(
    <>
      <PipelineView />
      <PipelineEventDrawer />
    </>,
  );
  const runUntil = (done: () => boolean, max = 20000) =>
    act(() => {
      for (let i = 0; i < max && !done(); i++) stream.advance(250);
    });
  return { store, runUntil, stream };
}

describe('pipeline view', () => {
  it('shows all 11 stages between sources and UI outputs', () => {
    setup();
    for (const stage of PIPELINE_STAGES)
      expect(screen.getByTestId(`stage-${stage.id}`)).toBeInTheDocument();
    expect(screen.getByText('Sources (Kafka / MQTT)')).toBeInTheDocument();
    expect(screen.getByText('UI WebSocket outputs')).toBeInTheDocument();
  });

  it('reports measured rates once events flow, and decision stages light up during an incident', () => {
    const { runUntil, store } = setup();
    runUntil(() => Boolean(store().pipeline.validate_trust));
    expect(store().pipeline.validate_trust.in_per_s).toBeGreaterThan(0);
    expect(
      within(screen.getByTestId('stage-validate_trust')).getByText(/in\/s →/),
    ).not.toHaveTextContent(/^0 in\/s/);
    runUntil(() => (store().pipeline.deploy_decision?.sample_out?.length ?? 0) > 0);
    expect(store().pipeline.deploy_decision.sample_out?.[0]).toMatchObject({
      type: 'deploy-decision',
    });
  });

  it('opens a stage and shows its last raw events as JSON; pause freezes them', async () => {
    const { runUntil, store } = setup();
    runUntil(() => (store().pipeline.demand_windows?.sample_out?.length ?? 0) >= 5);
    await userEvent.click(screen.getByTestId('stage-demand_windows'));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/Condense stage · Demand windows/)).toBeInTheDocument();
    expect(within(dialog).getByText('Last events out (5, newest first)')).toBeInTheDocument();
    expect(within(dialog).getAllByText('station-demand').length).toBeGreaterThan(0);
    const json = () => [...dialog.querySelectorAll('pre')].map((p) => p.textContent).join('\n');
    expect(json()).toContain('"type": "station-gate-counts"');
    expect(json()).toContain('"waiting_est"');

    await userEvent.click(within(dialog).getByRole('button', { name: /Pause updates/ }));
    const before = json();
    runUntil(() => false, 40);
    expect(json()).toBe(before);
    expect(within(dialog).getByText(/Updates paused/)).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(store().ui.pipelineStageOpen).toBeUndefined();
  });
});
