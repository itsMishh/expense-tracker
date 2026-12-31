import type { Account } from '../../core/types/index.js';

export interface NetWorth {
  have: number;
  owe: number;
  net: number;
}

/** Adds up in whole cents, so many balances can't drift by a floating-point fraction. */
export function netWorth(accounts: Account[]): NetWorth {
  const sum = (kind: Account['kind']): number => accounts
    .filter(a => a.kind === kind)
    .reduce((cents, a) => cents + Math.round(a.balance * 100), 0);
  const have = sum('asset');
  const owe = sum('debt');
  return { have: have / 100, owe: owe / 100, net: (have - owe) / 100 };
}
