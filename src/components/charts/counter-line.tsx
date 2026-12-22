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
import styles from "./counter-line.module.css";

export type CounterPoint = { day: string; value: string | null };

const signed = new Intl.NumberFormat("en-US", { signDisplay: "exceptZero" });
const domain = [(value: number) => Math.min(0, value), (value: number) => Math.max(1, value)] as const;

export function CounterLine({ points, metric, summary, compact = false }: {
  points: CounterPoint[];
  metric: "stars" | "forks";
  summary: string;
  compact?: boolean;
}) {
  const data = points.map(({ day, value }) => ({ day, change: value === null ? null : Number(value) }));
  const stroke = metric === "stars" ? "var(--chart-blue)" : "var(--chart-teal)";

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
            formatter={(value) => [typeof value === "number" ? signed.format(value) : "No history", metric]}
            contentStyle={{ background: "var(--color-surface)", borderColor: "var(--color-border)" }}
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
