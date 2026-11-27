import { applyEnvelopes } from '@/store/applyEnvelope';
import { createInitialState } from '@/store/initialState';
import { parseEnvelope, type Envelope } from '@/types/contracts';

const ts = (min: number) => `2026-11-28T18:${String(min).padStart(2, '0')}:00+05:30`;

describe('applyEnvelope', () => {
  it('rejects malformed envelopes at the contract layer', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(
      parseEnvelope({ type: 'station-demand', ts: ts(1), data: { station_id: 'nowhere' } }),
    ).toBeNull();
    expect(parseEnvelope({ type: 'unknown-topic', ts: ts(1), data: {} })).toBeNull();
    expect(parseEnvelope('not json')).toBeNull();
  });

  it('moves into assessing on a suspension and records a timeline event', () => {
    const s = createInitialState();
    applyEnvelopes(s, [
      {
        type: 'metro-status',
        ts: ts(30),
        data: { status: 'suspended', line: 'Purple Line', from: 'magadi_road', to: 'mg_road' },
      },
    ]);
    expect(s.incident.phase).toBe('assessing');
    expect(s.timeline[0].kind).toBe('metro');
    expect(s.toasts[0].tone).toBe('critical');
  });

  it('keeps a downsampled waiting history per station', () => {
    const s = createInitialState();
    const demand = (min: number, waiting: number): Envelope => ({
      type: 'station-demand',
      ts: ts(min),
      data: {
        station_id: 'mg_road',
        waiting_est: waiting,
        growth_per_min: 10,
        dest_split: {},
        status: 'building',
      },
    });
    applyEnvelopes(s, [demand(30, 100), demand(30, 120), demand(31, 200)]);
    expect(s.stations.mg_road.history.map((p) => p.waiting)).toEqual([120, 200]);
    expect(s.stations.mg_road.waiting).toBe(200);
  });
});
