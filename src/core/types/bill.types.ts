export interface Bill {
  id:         string;
  name:       string;
  amount:     number;
  /** Roughly when it's due, 1 to 31. Months with fewer days use their last day. */
  dayOfMonth: number;
  /** Months the user ticked as paid, as "2026-12". */
  paidMonths: string[];
  createdAt:  string;
}

export type NewBill = Pick<Bill, 'name' | 'amount' | 'dayOfMonth'>;
