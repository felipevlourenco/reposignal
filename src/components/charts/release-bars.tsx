"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import styles from "./release-bars.module.css";

type VersionBar = { tag: string; downloads: string; publishedDay: string };
const number = new Intl.NumberFormat("en-US");
const compact = new Intl.NumberFormat("en-US", { notation: "compact" });

export function ReleaseBars({ versions }: { versions: VersionBar[] }) {
  const data = versions.map((version) => ({ ...version, count: Number(version.downloads) }));
  const height = 40 * versions.length + 36;
  return (
    <div className={styles.chart} style={{ height }} role="img"
      aria-label={`Uploaded asset downloads for the latest ${versions.length} versions. Exact counts are listed below.`}
    >
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height }}>
        <BarChart data={data} layout="vertical" margin={{ right: 24 }} accessibilityLayer={false}>
          <CartesianGrid horizontal={false} stroke="var(--chart-grid)" />
          <XAxis type="number" domain={[0, (max: number) => Math.max(1, max)]}
            allowDecimals={false} tickFormatter={(tick: number) => compact.format(tick)} />
          <YAxis type="category" dataKey="tag" width={96}
            tickFormatter={(tag: string) => tag.length > 14 ? `${tag.slice(0, 13)}…` : tag} />
          <Tooltip
            contentStyle={{ background: "var(--color-surface)", borderColor: "var(--color-border)" }}
            labelFormatter={(tag, rows) => `${tag} · ${rows[0]?.payload.publishedDay ?? ""} UTC`}
            formatter={(_value, _name, item) => [number.format(BigInt(item.payload.downloads)), "Downloads"]}
          />
          <Bar dataKey="count" fill="var(--chart-violet)" barSize={14} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
