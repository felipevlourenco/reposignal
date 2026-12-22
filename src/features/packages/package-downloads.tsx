import { CounterLine } from "../../components/charts/counter-line";
import { completeNpmTotal, type NpmBucket, type NpmCoverage } from "../../lib/metrics/npm";
import styles from "./packages.module.css";

const format = new Intl.NumberFormat("en-US");

export function NpmCoverageValue({ coverage, unit = "days" }: { coverage: NpmCoverage; unit?: string }) {
  if (coverage.downloads === null) return <>No history</>;
  return <>{format.format(coverage.downloads)}
    {completeNpmTotal(coverage) === null && (
      <span className={styles.status}> · Partial ({coverage.observedDays}/{coverage.expectedDays} {unit} reported)</span>
    )}
  </>;
}

function span({ from, to }: NpmBucket) {
  return from === to ? from : `${from} to ${to}`;
}

function point(bucket: NpmBucket) {
  return { day: bucket.from, label: span(bucket), value: completeNpmTotal(bucket)?.toString() ?? null };
}

function bucketValue(bucket: NpmBucket) {
  const total = completeNpmTotal(bucket);
  if (total !== null) return format.format(total);
  return bucket.downloads === null ? "No history" : `Incomplete (${bucket.observedDays}/${bucket.expectedDays} days)`;
}

export function PackageDownloads({ name, cadence, current, previous, rows }: {
  name: string;
  cadence: "daily" | "weekly";
  current: NpmCoverage;
  previous?: NpmCoverage;
  rows: { current: NpmBucket; previous?: NpmBucket }[];
}) {
  const points = rows.map((row) => point(row.current));
  const prior = previous ? rows.flatMap((row) => row.previous ? [point(row.previous)] : []) : undefined;
  const unit = cadence === "daily" ? "day" : "week";
  function label(bucket: NpmBucket) {
    return <>{span(bucket)}{cadence === "weekly" && bucket.expectedDays < 7 && " (partial week)"}</>;
  }

  return (
    <section className={styles.downloads} aria-label={`Downloads for ${name}`}>
      <h3>{name} downloads</h3>
      <p>Current period · <NpmCoverageValue coverage={current} /></p>
      {previous && <p>Previous period · <NpmCoverageValue coverage={previous} /></p>}
      {points.some(({ value }) => value !== null) || prior?.some(({ value }) => value !== null) ? (
        <>
          <p className={styles.status}>
            Downloads per {unit}{previous && " · Solid: current period · Dashed: previous period"}
          </p>
          <CounterLine points={points} previous={prior} summary={`npm downloads per ${unit} for ${name}`} metric="npm downloads" />
        </>
      ) : <p>No complete {unit} buckets for this view.</p>}
      <details className={styles.values}>
        <summary>Show {cadence} values</summary>
        <table>
          <thead><tr>
            <th scope="col">Date (UTC)</th><th scope="col">Downloads</th>
            {previous && <><th scope="col">Previous date (UTC)</th><th scope="col">Previous downloads</th></>}
          </tr></thead>
          <tbody>{rows.map(({ current, previous }) => (
            <tr key={current.from}>
              <th scope="row">{label(current)}</th><td>{bucketValue(current)}</td>
              {previous && <><td>{label(previous)}</td><td>{bucketValue(previous)}</td></>}
            </tr>
          ))}</tbody>
        </table>
      </details>
    </section>
  );
}
