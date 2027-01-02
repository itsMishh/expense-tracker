import type { Transaction, TransactionType } from '../../core/types/index.js';
import { todayISO, weekRange } from '../../shared/utils/date.utils.js';

export function byDate(txs: Transaction[], date: string): Transaction[] {
  return txs.filter(t => t.date === date);
}

export function byType(txs: Transaction[], type: TransactionType): Transaction[] {
  return txs.filter(t => t.type === type);
}

export function byCategory(txs: Transaction[], category: string): Transaction[] {
  return txs.filter(t => t.category === category);
}

export function byDateRange(txs: Transaction[], from: string, to: string): Transaction[] {
  return txs.filter(t => t.date >= from && t.date <= to);
}

export function today(txs: Transaction[]): Transaction[] {
  return byDate(txs, todayISO());
}

export function thisWeek(txs: Transaction[]): Transaction[] {
  const { from, to } = weekRange();
  return byDateRange(txs, from, to);
}

export function thisMonth(txs: Transaction[]): Transaction[] {
  const now = new Date();
  const prefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return txs.filter(t => t.date.startsWith(prefix));
}

export function sum(txs: Transaction[]): number {
  return txs.reduce((total, t) => total + t.amount, 0);
}
