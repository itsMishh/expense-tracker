import type { Transaction, TransactionType } from '../../core/types/index.js';

function toLocalISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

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
  return byDate(txs, toLocalISO(new Date()));
}

export function thisWeek(txs: Transaction[]): Transaction[] {
  const now  = new Date();
  const day  = now.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const mon  = new Date(now);
  mon.setDate(now.getDate() + diff);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  return byDateRange(txs, toLocalISO(mon), toLocalISO(sun));
}

export function thisMonth(txs: Transaction[]): Transaction[] {
  const now = new Date();
  const prefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return txs.filter(t => t.date.startsWith(prefix));
}

export function sum(txs: Transaction[]): number {
  return txs.reduce((total, t) => total + t.amount, 0);
}
