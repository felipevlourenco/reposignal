import type { DateRange } from "../../lib/metrics/dates";
import { Input } from "./input";
import styles from "./date-range-fields.module.css";

export function DateRangeFields({ range, latestDay }: { range: DateRange; latestDay: string }) {
  return (
    <fieldset className={styles.range}>
      <legend>Date range (UTC)</legend>
      <div className={styles.fields}>
        <Input id="overview-from" name="from" label="From" type="date" defaultValue={range.from} max={latestDay} required />
        <Input id="overview-to" name="to" label="To" type="date" defaultValue={range.to} max={latestDay} required />
      </div>
    </fieldset>
  );
}
