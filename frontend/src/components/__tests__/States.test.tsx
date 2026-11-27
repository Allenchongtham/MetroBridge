import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { DisconnectBanner, STALE_DATA_MS } from '@/components/layout/DisconnectBanner';
import { KpiStrip } from '@/components/layout/KpiStrip';
import { PipelineView } from '@/components/pipeline/PipelineView';
import { StationList } from '@/components/stations/StationList';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { createInitialState } from '@/store/initialState';

beforeEach(() => useControlRoomStore.setState(createInitialState()));
afterEach(() => vi.useRealTimers());

describe('states (brief 12-13)', () => {
  it('shows loading placeholders until the first message arrives', () => {
    const { container } = render(
      <>
        <KpiStrip />
        <StationList />
      </>,
    );
    expect(screen.getByLabelText('Key figures (loading)')).toBeInTheDocument();
    expect(container.querySelectorAll('[aria-busy="true"]').length).toBe(2);
    act(() => useControlRoomStore.getState().receive([]));
    expect(screen.getByLabelText('Key figures (loading)')).toBeInTheDocument();
    act(() =>
      useControlRoomStore.getState().receive([
        {
          type: 'metro-status',
          ts: '2026-06-12T18:20:00+05:30',
          data: { line: 'purple', status: 'normal' },
        },
      ]),
    );
    expect(screen.queryByLabelText('Key figures (loading)')).not.toBeInTheDocument();
    expect(screen.getByText('Magadi Road')).toBeInTheDocument();
  });

  it('warns when a connected stream goes quiet, but not while paused', () => {
    vi.useFakeTimers();
    useControlRoomStore.setState({ connection: 'live', lastMessageAt: Date.now() });
    render(<DisconnectBanner />);
    expect(screen.queryByText(/No updates for/)).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(STALE_DATA_MS + 2000));
    expect(screen.getByText(/No updates for 12 s/)).toBeInTheDocument();
    act(() => useControlRoomStore.setState((s) => ({ demo: { ...s.demo, playing: false } })));
    expect(screen.queryByText(/No updates for/)).not.toBeInTheDocument();
  });

  it('shows a reconnect banner when the stream drops', () => {
    useControlRoomStore.setState({
      connection: 'reconnecting',
      connectionMessage: 'Live data paused',
    });
    render(<DisconnectBanner />);
    expect(screen.getByText(/showing last known state/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reconnect' })).toBeInTheDocument();
  });

  it('counts invalid messages in the pipeline header', () => {
    useControlRoomStore.setState({ connection: 'live', lastMessageAt: Date.now() });
    render(<PipelineView />);
    expect(screen.queryByTestId('invalid-count')).not.toBeInTheDocument();
    act(() => useControlRoomStore.getState().receive([], 3));
    expect(screen.getByTestId('invalid-count')).toHaveTextContent('3 invalid messages dropped');
  });

  it('contains a render error to its region and can retry', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    let broken = true;
    function Flaky() {
      if (broken) throw new Error('boom');
      return <div>Map ready</div>;
    }
    render(
      <>
        <ErrorBoundary region="Map">
          <Flaky />
        </ErrorBoundary>
        <div>Other panel</div>
      </>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Map could not be shown');
    expect(screen.getByText('Other panel')).toBeInTheDocument();
    broken = false;
    await userEvent.click(screen.getByRole('button', { name: /Retry/ }));
    expect(screen.getByText('Map ready')).toBeInTheDocument();
    spy.mockRestore();
  });
});

describe('toasts', () => {
  it('withdraws a rebalance suggestion toast once it is answered', () => {
    const ts = '2026-06-12T19:20:00+05:30';
    act(() =>
      useControlRoomStore.getState().receive([
        {
          type: 'rebalance-suggestions',
          ts,
          data: {
            suggestion_id: 'RB-1',
            from: 'S3',
            to: 'S2',
            bus_ids: ['KA-01-F-1201', 'KA-01-F-2504'],
            reason: 'Majestic is clearing',
          },
        },
      ]),
    );
    expect(useControlRoomStore.getState().toasts.some((t) => t.ref === 'RB-1')).toBe(true);
    act(() => useControlRoomStore.getState().respondToRebalance('RB-1', true));
    const { toasts } = useControlRoomStore.getState();
    expect(toasts.some((t) => t.ref === 'RB-1')).toBe(false);
    expect(toasts[0].title).toBe('2 buses rebalanced');
  });
});
