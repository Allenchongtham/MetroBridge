import { render, screen } from '@testing-library/react';
import { KpiStrip } from '@/components/layout/KpiStrip';
import { useControlRoomStore } from '@/store/controlRoomStore';
import { createInitialState } from '@/store/initialState';

beforeEach(() =>
  useControlRoomStore.setState({ ...createInitialState(), lastMessageAt: Date.now() }),
);

describe('KpiStrip', () => {
  it('reads calm when the line is normal', () => {
    render(<KpiStrip />);
    expect(screen.getByText('0 of 8')).toBeInTheDocument();
    expect(screen.getByText('All lines normal')).toBeInTheDocument();
    expect(screen.getByText('0 buses taken (201, 500-D)')).toBeInTheDocument();
  });

  it('derives stranded and affected counts from stations', async () => {
    useControlRoomStore.setState((s) => {
      s.incident.phase = 'assessing';
      s.incident.metro = {
        status: 'suspended',
        line: 'Purple Line',
        from: 'magadi_road',
        to: 'mg_road',
      };
      s.stations.mg_road = {
        ...s.stations.mg_road,
        waiting: 2400,
        growthPerMin: 120,
        status: 'critical',
      };
      s.stations.majestic = {
        ...s.stations.majestic,
        waiting: 1100,
        growthPerMin: 60,
        status: 'critical',
      };
    });
    render(<KpiStrip />);
    expect(screen.getByText('2 of 8')).toBeInTheDocument();
    expect(screen.getByText('Magadi Road ↔ MG Road suspended')).toBeInTheDocument();
    expect(await screen.findByText('~3,500')).toBeInTheDocument();
  });
});
