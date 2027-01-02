export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function toLocalISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * True when a yyyy-mm-dd string names a day that actually exists.
 *
 * `new Date('2026-02-30')` neither throws nor returns NaN — it rolls over to
 * March 2 — so an isNaN() check reads a nonexistent date as valid. Building the
 * date and reading the fields back is the only reliable test: if any component
 * changed, the input rolled over and was never a real date.
 */
export function isRealDate(isoDate: string): boolean {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!parts) return false;
  const d = new Date(`${isoDate}T00:00:00`);
  if (isNaN(d.getTime())) return false;
  return d.getFullYear() === Number(parts[1])
    && d.getMonth() + 1 === Number(parts[2])
    && d.getDate() === Number(parts[3]);
}

export function formatDateDisplay(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00`);
  return date.toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function formatDateShort(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00`);
  return date.toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });
}

/** First and last day, both included, as yyyy-mm-dd. */
export interface DateRange { from: string; to: string }

/** This week, Monday to Sunday, even when that runs into another month. */
export function weekRange(): DateRange {
  const now = new Date();
  const mon = new Date(now);
  mon.setDate(now.getDate() - (now.getDay() + 6) % 7);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  return { from: toLocalISO(mon), to: toLocalISO(sun) };
}

export function monthRange(): DateRange {
  const now = new Date();
  return {
    from: toLocalISO(new Date(now.getFullYear(), now.getMonth(), 1)),
    to:   toLocalISO(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
  };
}
