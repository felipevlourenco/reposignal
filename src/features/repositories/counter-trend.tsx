"use client";

import { useState } from "react";
import { CounterLine, type CounterMetric, type CounterPoint } from "../../components/charts/counter-line";
import { alignDailySeries, comparisonDelta } from "../../lib/metrics/comparison";
import { formatCounterChange } from "../../lib/metrics/repository-counts";
import styles from "./counter-trends.module.css";

export type MetricPeriod = {
  points: CounterPoint[];
  value: string | null;
  emptyLabel: string;
};

type RepositoryMetric = Exclude<CounterMetric, "npm downloads">;
export type Trends = Record<RepositoryMetric, { current: MetricPeriod; previous?: MetricPeriod }>;

function signed(value: string) {
  return formatCounterChange(BigInt(value));
}

function periodLabel(period: MetricPeriod, metric: RepositoryMetric) {
  return period.value === null ? period.emptyLabel : `${signed(period.value)} net ${metric}`;
}

function pointLabel(point: CounterPoint) {
  return point.value === null ? point.reason ?? "No history" : signed(point.value);
}

export function CounterTrend({ trends }: { trends: Trends }) {
  const [metric, setMetric] = useState<RepositoryMetric>("stars");
  const { current, previous } = trends[metric];
  const count = (points: CounterPoint[]) => points.filter(({ value }) => value !== null).length;
  const observed = count(current.points);
  const priorObserved = previous ? count(previous.points) : 0;
  const summary = periodLabel(current, metric);
  const delta = comparisonDelta(
    current.value === null ? null : BigInt(current.value),
    previous?.value == null ? null : BigInt(previous.value),
  );

  return (
    <>
      <label className={styles.metric}>
        Metric
        <select value={metric} onChange={(event) => {
          const value = event.target.value;
          if (value === "stars" || value === "forks" || value === "release downloads") setMetric(value);
        }}>
          <option value="stars">Stars</option>
          <option value="forks">Forks</option>
          <option value="release downloads">Release downloads</option>
        </select>
      </label>
      <p>Current period · {summary}. Daily change recorded for {observed} of {current.points.length} days.</p>
      {previous && (
        <p>Previous period · {periodLabel(previous, metric)}. Daily change recorded for {priorObserved} of {previous.points.length} days.</p>
      )}
      {delta !== null && <p>Change versus previous period · {formatCounterChange(delta)}</p>}
      {metric === "release downloads" && <p className={styles.chartCopy}>
        Release growth is incomplete when uploaded files change or a file’s cumulative count drops.
      </p>}
      {observed + priorObserved > 0 && (
        <>
          {previous && <p className={styles.chartCopy}>Solid: current period · Dashed: previous period</p>}
          <CounterLine points={current.points} previous={previous?.points} metric={metric}
            summary={`Daily net ${metric}. Current period: ${summary}.${previous
              ? ` Previous period: ${periodLabel(previous, metric)}.` : ""}`} />
          <details className={styles.values}>
            <summary>Show daily values</summary>
            <table>
              <thead>
                <tr>
                  <th scope="col">Date (UTC)</th>
                  <th scope="col">Net {metric}</th>
                  {previous && <><th scope="col">Previous date (UTC)</th><th scope="col">Previous net {metric}</th></>}
                </tr>
              </thead>
              <tbody>
                {alignDailySeries(current.points, previous?.points).map(({ current, previous }) => (
                  <tr key={current.day}>
                    <th scope="row">{current.day}</th>
                    <td>{pointLabel(current)}</td>
                    {previous && <><td>{previous.day}</td><td>{pointLabel(previous)}</td></>}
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
