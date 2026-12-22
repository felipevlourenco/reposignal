"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { alignDailySeries } from "../../lib/metrics/comparison";
import styles from "./counter-line.module.css";

export type CounterPoint = { day: string; value: string | null; reason?: string };
export type CounterMetric = "stars" | "forks" | "release downloads";

const strokes: Record<CounterMetric, string> = {
  stars: "var(--chart-blue)",
  forks: "var(--chart-teal)",
  "release downloads": "var(--chart-violet)",
};

const signed = new Intl.NumberFormat("en-US", { signDisplay: "exceptZero" });
const domain = [(value: number) => Math.min(0, value), (value: number) => Math.max(1, value)] as const;

export function CounterLine({ points, previous, metric, summary, compact = false }: {
  points: CounterPoint[];
  previous?: CounterPoint[];
  metric: CounterMetric;
  summary: string;
  compact?: boolean;
}) {
  const data = alignDailySeries(points, previous).map(({ current, previous }) => ({
    day: current.day,
    change: current.value === null ? null : Number(current.value),
    priorDay: previous?.day,
    priorChange: previous?.value == null ? null : Number(previous.value),
  }));
  const stroke = strokes[metric];

  return (
    <div className={compact ? styles.sparkline : styles.chart} role="img" aria-label={summary}>
      <ResponsiveContainer width="100%" height="100%"
        initialDimension={compact ? { width: 88, height: 28 } : { width: 320, height: 224 }}>
        <LineChart data={data} margin={compact ? { left: 3, right: 3, top: 3, bottom: 3 } : { top: 8, right: 16 }}
          accessibilityLayer={false}
        >
          {!compact && <CartesianGrid vertical={false} stroke="var(--chart-grid)" />}
          <XAxis dataKey="day" hide={compact} minTickGap={20} tickFormatter={(day: string) => day.slice(5)} />
          <YAxis hide={compact} domain={[...domain]} width={46} allowDecimals={false}
            tickFormatter={(value: number) => signed.format(value)} />
          <ReferenceLine y={0} stroke="var(--color-control-outline)" />
          {!compact && <Tooltip
            labelFormatter={(label) => `${label} UTC`}
            formatter={(value, _name, item) => [
              typeof value === "number" ? signed.format(value) : "No history",
              item.dataKey === "priorChange" ? `Previous ${metric} (${item.payload.priorDay} UTC)` : `Current ${metric}`,
            ]}
            contentStyle={{ background: "var(--color-surface)", borderColor: "var(--color-border)" }}
          />}
          {previous && <Line dataKey="priorChange" type="linear" stroke="var(--chart-comparison)"
            strokeWidth={2} strokeDasharray="4 3"
            dot={{ r: compact ? 2 : 3, strokeWidth: 0, fill: "var(--chart-comparison)" }}
            connectNulls={false} isAnimationActive={false}
          />}
          <Line dataKey="change" type="linear" stroke={stroke} strokeWidth={2}
            dot={{ r: compact ? 2 : 3, strokeWidth: 0, fill: stroke }}
            connectNulls={false} isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
