"use client";

import { useState } from "react";
import { CounterLine } from "../../components/charts/counter-line";
import { formatCounterChange } from "../../lib/metrics/repository-counts";
import styles from "./counter-trends.module.css";

type Metric = "stars" | "forks";
type TrendDay = { day: string; stars: string | null; forks: string | null };
type Totals = Record<Metric, string>;

export function CounterTrend({ days, growth }: { days: TrendDay[]; growth: Totals | null }) {
  const [metric, setMetric] = useState<Metric>("stars");
  const points = days.map((day) => ({ day: day.day, value: day[metric] }));
  const observed = points.filter(({ value }) => value !== null).length;
  const total = growth ? formatCounterChange(BigInt(growth[metric])) : null;
  const summary = total === null ? "No history for the selected period." : `${total} net ${metric}.`;

  return (
    <>
      <label className={styles.metric}>
        Metric
        <select value={metric} onChange={(event) => setMetric(event.target.value === "forks" ? "forks" : "stars")}>
          <option value="stars">Stars</option>
          <option value="forks">Forks</option>
        </select>
      </label>
      <p>{summary} Daily change recorded for {observed} of {days.length} days.</p>
      {observed > 0 && (
        <>
          <CounterLine points={points} metric={metric} summary={`Daily net ${metric}. ${summary}`} />
          <details className={styles.values}>
            <summary>Show daily values</summary>
            <table>
              <thead><tr><th scope="col">Date (UTC)</th><th scope="col">Net {metric}</th></tr></thead>
              <tbody>
                {points.map(({ day, value }) => (
                  <tr key={day}>
                    <th scope="row">{day}</th>
                    <td>{value === null ? "No history" : formatCounterChange(BigInt(value))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </>
  );
}
