// Works out where each bill stands on a given day. Months are "2026-12", days "2026-12-05".
import type { Bill } from '../../core/types/index.js';
import * as currency from './currency.utils.js';
import { formatDateShort, toLocalISO } from './date.utils.js';

export interface BillStatus {
  bill:   Bill;
  /** Ticked for the current month. */
  paid:   boolean;
  /** This month's date. */
  due:    string;
  /** Days from today to `due`; negative once it has passed. */
  days:   number;
  /** The first date from today on that isn't already paid: this month's, or next month's. */
  next:   string;
  /** Last month went by without a tick, for a bill that existed by then. */
  missed: boolean;
}

export interface BillsMonth {
  month:     string;
  lastMonth: string;
  /** What needs paying first, then what's paid. */
  statuses:  BillStatus[];
  total:     number;
  unpaid:    number;
}

function addMonths(month: string, count: number): string {
  const [year, m] = month.split('-').map(Number);
  return toLocalISO(new Date(year, m - 1 + count, 1)).slice(0, 7);
}

function dueDate(month: string, dayOfMonth: number): string {
  const [year, m] = month.split('-').map(Number);
  const lastDay = new Date(year, m, 0).getDate();
  return `${month}-${String(Math.min(dayOfMonth, lastDay)).padStart(2, '0')}`;
}

/** Date-only strings parse as UTC, where every day has 24 hours. */
function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / 86_400_000;
}

/** Adds up in whole cents, like netWorth(). */
function sum(bills: Bill[]): number {
  return bills.reduce((cents, b) => cents + Math.round(b.amount * 100), 0) / 100;
}

export function monthName(month: string): string {
  return new Date(`${month}-01T00:00:00`).toLocaleDateString('en-CA', { month: 'long' });
}

export function billsMonth(bills: Bill[], today: string): BillsMonth {
  const month = today.slice(0, 7);
  const lastMonth = addMonths(month, -1);

  const statuses = bills.map((bill): BillStatus => {
    const paid = bill.paidMonths.includes(month);
    const due = dueDate(month, bill.dayOfMonth);
    const days = daysBetween(today, due);
    return {
      bill, paid, due, days,
      next: !paid && days >= 0 ? due : dueDate(addMonths(month, 1), bill.dayOfMonth),
      missed: !bill.paidMonths.includes(lastMonth)
        && toLocalISO(new Date(bill.createdAt)) <= dueDate(lastMonth, bill.dayOfMonth),
    };
  }).sort((a, b) => Number(a.paid) - Number(b.paid) || a.days - b.days);

  return {
    month, lastMonth, statuses,
    total: sum(bills),
    unpaid: sum(statuses.filter(s => !s.paid).map(s => s.bill)),
  };
}

function dueIn(days: number): string {
  if (days === 0) return 'due today';
  if (days === 1) return 'due tomorrow';
  return `due in ${days} days`;
}

export function statusText({ paid, due, days, next }: BillStatus): string {
  if (paid) return `Paid. Next one is ${formatDateShort(next)}`;
  if (days < 0) return `${formatDateShort(due)} has passed, not ticked as paid`;
  const text = dueIn(days);
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}, ${formatDateShort(due)}`;
}

/** The dashboard's line, in parts: what's still to pay, what may have been missed, what's next. */
export function billsSummaryLine(bills: Bill[], today: string): string[] {
  if (bills.length === 0) return ['Bills', 'Add your monthly bills to see what\'s still to pay'];

  const { month, lastMonth, statuses, unpaid } = billsMonth(bills, today);
  const parts = [unpaid > 0
    ? `Bills ${currency.format(unpaid)} still to pay in ${monthName(month)}`
    : `Bills all paid for ${monthName(month)}`];

  const late = statuses.filter(s => !s.paid && s.days < 0);
  if (late.length === 1) parts.push(`${late[0].bill.name}: ${formatDateShort(late[0].due)} has passed, not ticked`);
  if (late.length > 1) parts.push(`${late.length} bills past their date, not ticked`);

  const missed = statuses.filter(s => s.missed).length;
  if (missed > 0) parts.push(`${missed} not ticked for ${monthName(lastMonth)}`);

  const next = statuses.reduce((a, b) => (b.next < a.next ? b : a));
  parts.push(`Next: ${next.bill.name} ${currency.format(next.bill.amount)}, ${dueIn(daysBetween(today, next.next))}`);
  return parts;
}
