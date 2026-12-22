const dayMs = 86_400_000;
export const datePresets = [7, 28, 90] as const;
export type DateRange = { from: string; to: string };

export function shiftUtcDay(day: string, offset: number) {
  return new Date(Date.parse(day) + offset * dayMs).toISOString().slice(0, 10);
}

export function latestCompletedDay(now = new Date()) {
  return shiftUtcDay(now.toISOString().slice(0, 10), -1);
}

export function trailingRange(days: number, to: string): DateRange {
  return { from: shiftUtcDay(to, 1 - days), to };
}

export function isUtcDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export function inclusiveDays({ from, to }: DateRange) {
  return (Date.parse(to) - Date.parse(from)) / dayMs + 1;
}

export function parseDateRange(from: unknown, to: unknown, latestDay: string): DateRange | null {
  if (!isUtcDay(from) || !isUtcDay(to) || from > to || to > latestDay) return null;
  const range = { from, to };
  return inclusiveDays(range) <= 90 ? range : null;
}

export function previousRange(range: DateRange): DateRange {
  return trailingRange(inclusiveDays(range), shiftUtcDay(range.from, -1));
}
