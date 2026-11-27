import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StationCard } from '@/components/stations/StationCard';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { createInitialState } from '@/store/initialState';

beforeEach(() => useControlRoomStore.setState(createInitialState()));

describe('StationCard', () => {
  it('shows a compact normal row when nothing is happening', () => {
    render(<StationCard stationId="whitefield" insideSuspended={false} />);
    expect(screen.getByText('Whitefield')).toBeInTheDocument();
    expect(screen.getByText(/Normal/)).toBeInTheDocument();
  });

  it('shows waiting, trend, status and destinations for a critical station', () => {
    useControlRoomStore.setState((s) => {
      s.stations.mg_road = {
        ...s.stations.mg_road,
        waiting: 2400,
        growthPerMin: 120,
        status: 'critical',
        destSplit: { Whitefield: 40, 'KR Puram': 25, Majestic: 20 },
      };
    });
    render(<StationCard stationId="mg_road" insideSuspended />);
    expect(screen.getByText('~2,400')).toBeInTheDocument();
    expect(screen.getByText('+120/min')).toBeInTheDocument();
    expect(screen.getByText('Critical')).toBeInTheDocument();
    expect(screen.getByText(/Suspended section/)).toBeInTheDocument();
    expect(screen.getByText('/ 2,800')).toBeInTheDocument();
    expect(screen.getByText('Whitefield 40% · KR Puram 25%')).toBeInTheDocument();
    expect(screen.getByText('No bus')).toBeInTheDocument();
  });

  it('selects the station on click', async () => {
    render(<StationCard stationId="majestic" insideSuspended={false} />);
    await userEvent.click(screen.getByRole('button'));
    expect(useControlRoomStore.getState().ui.selected).toEqual({ kind: 'station', id: 'majestic' });
  });
});
