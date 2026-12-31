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

export function getWeekStart(): string {
  const now = new Date();
  const day = now.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const mon = new Date(now);
  mon.setDate(now.getDate() + diff);
  return toLocalISO(mon);
}

export function getMonthStart(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
}
