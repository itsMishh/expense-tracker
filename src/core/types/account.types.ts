/** `asset`: something you have. `debt`: something you owe. */
export type AccountKind = 'asset' | 'debt';

export interface Account {
  id:        string;
  name:      string;
  kind:      AccountKind;
  /** Free text; ACCOUNT_TYPES in constants.ts only suggests common ones. */
  type:      string;
  /** What's in it, or what's owed. Negative if overdrawn or overpaid. */
  balance:   number;
  createdAt: string;
  /** When the balance was last entered or confirmed. */
  balanceAt: string;
}

export type NewAccount = Pick<Account, 'name' | 'kind' | 'type' | 'balance'>;
