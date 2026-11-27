import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipProps,
} from 'recharts';
import { formatClock, formatEstimate } from '@/lib/format';
import { useControlRoomStore } from '@/store/controlRoomStore';
import type { HistoryPoint } from '@/store/storeTypes';

/**
 * Chart colours per theme. SVG presentation attributes can't read CSS variables reliably, so the
 * values mirror tokens.css (--chart-series, --text-*, --border-default). The series colour passes
 * the dataviz validator on each theme's surface.
 */
const CHART_THEME = {
  dark: {
    series: '#0fa0bf',
    text: '#9aa6b2',
    muted: '#8592a0',
    grid: '#2a3441',
    marker: '#9aa6b2',
  },
  light: {
    series: '#0891b2',
    text: '#4b5563',
    muted: '#687280',
    grid: '#e3e7ed',
    marker: '#4b5563',
  },
};

interface StrandedChartProps {
  points: HistoryPoint[];
  approvedAt?: string;
  restoredAt?: string;
  /** Noun in the tooltip ("~4,936 stranded"). */
  noun?: string;
  heightClass?: string;
}

/** Single series: total people stranded across stations over the incident (no legend needed). */
export function StrandedChart({
  points,
  approvedAt,
  restoredAt,
  noun = 'stranded',
  heightClass = 'h-44',
}: StrandedChartProps) {
  const theme = useControlRoomStore((s) => s.ui.theme);
  const c = CHART_THEME[theme];
  const data = points.map((p) => ({ t: Date.parse(p.ts), waiting: p.waiting }));
  if (data.length < 2) {
    return (
      <div className={`flex ${heightClass} items-center justify-center text-xs text-mut`}>
        Not enough data to chart yet.
      </div>
    );
  }
  const markers = [
    approvedAt && { t: Date.parse(approvedAt), label: 'Plan approved', side: 'insideTopLeft' },
    restoredAt && { t: Date.parse(restoredAt), label: 'Metro restored', side: 'insideTopRight' },
  ].filter(Boolean) as { t: number; label: string; side: 'insideTopLeft' | 'insideTopRight' }[];

  return (
    <div className={heightClass} aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 16, right: 12, bottom: 0, left: -8 }}>
          <CartesianGrid vertical={false} stroke={c.grid} strokeWidth={1} />
          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={['dataMin', 'dataMax']}
            tickFormatter={(t: number) => formatClock(t, false)}
            tick={{ fill: c.muted, fontSize: 10 }}
            axisLine={{ stroke: c.grid }}
            tickLine={false}
            minTickGap={32}
          />
          <YAxis
            tickFormatter={(v: number) =>
              v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k` : `${v}`
            }
            tick={{ fill: c.muted, fontSize: 10 }}
            axisLine={false}
            tickLine={false}
            width={40}
          />
          {markers.map((m) => (
            <ReferenceLine
              key={m.label}
              x={m.t}
              stroke={c.marker}
              strokeDasharray="3 3"
              label={{
                value: m.label,
                position: m.side,
                fill: c.text,
                fontSize: 10,
                dy: -14,
              }}
            />
          ))}
          <Tooltip
            content={<ChartTooltip noun={noun} />}
            cursor={{ stroke: c.text, strokeWidth: 1 }}
            isAnimationActive={false}
          />
          <Area
            type="monotone"
            dataKey="waiting"
            stroke={c.series}
            strokeWidth={2}
            fill={c.series}
            fillOpacity={0.15}
            activeDot={{ r: 4, stroke: theme === 'dark' ? '#0f1419' : '#f7f8fa', strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function ChartTooltip({
  active,
  payload,
  label,
  noun,
}: TooltipProps<number, string> & { noun?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="card-elevated rounded-md border border-line px-2.5 py-1.5 text-xs">
      <div className="text-sec">{formatClock(Number(label), false)}</div>
      <div className="font-semibold text-pri">
        {formatEstimate(Number(payload[0].value))} {noun}
      </div>
    </div>
  );
}
