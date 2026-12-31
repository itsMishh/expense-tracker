// Guesses a category for a statement row. What this person chose for the same merchant
// before always wins; the keyword list is only a starting point for merchants seen for
// the first time.
import type { Transaction } from '../../core/types/index.js';

const KEYWORDS: [RegExp, string][] = [
  [/\b(interest|annual fee|cash advance|overlimit|late fee)\b/, 'Debt'],
  [/\buber ?\*? ?eats\b|doordash|skip ?the ?dishes|instacart/, 'Food'],
  [/loblaw|no ?frills|\bmetro\b|sobeys|freshco|food basics|farm boy|longo|safeway|save.?on.?foods|real cdn|superstore|voila|t ?& ?t|whole foods|trader joe|kroger|aldi|costco(?! gas)|\biga\b|maxi\b|provigo|grocer|supermarket/, 'Food'],
  [/tim hortons|starbucks|mcdonald|subway \d|\ba ?& ?w\b|wendy|burger|pizza|sushi|shawarma|restaurant|\bcafe\b|coffee|bakery|\bgrill\b|\bpub\b|\bdeli\b|chipotle|popeyes|\bkfc\b|harvey/, 'Food'],
  [/\buber\b|\blyft\b|presto|\bttc\b|\bstm\b|translink|go transit|via rail|\bparking\b|impark|green ?p\b|petro|\besso\b|\bshell\b|chevron|ultramar|costco gas|canadian tire gas|\b407\b|air canada|westjet|porter air/, 'Transport'],
  [/netflix|spotify|disney|prime video|crave|youtube|cineplex|steam ?games|steampowered|playstation|nintendo|xbox|ticketmaster|\bhulu\b|audible/, 'Entertainment'],
  [/\brogers\b|\bbell\b|\btelus\b|\bfido\b|\bkoodo\b|freedom mobile|virgin plus|videotron|\bshaw\b|hydro|enbridge|fortis|toronto hydro|verizon|t-mobile|comcast/, 'Utilities'],
  [/shoppers drug|pharm|rexall|jean coutu|\bdental\b|dentist|clinic|optical|physio|hospital|goodlife|fitness|\bgym\b|\bcvs\b|walgreens/, 'Health'],
  [/\brent\b|mortgage|home depot|\blowe'?s\b|\brona\b|\bikea\b|structube|wayfair/, 'Housing'],
  [/h ?& ?m\b|\bzara\b|uniqlo|old navy|\bgap\b|winners|\bnike\b|adidas|lululemon|aritzia|simons|sport ?chek|mark'?s\b/, 'Clothing'],
  [/universit|college|tuition|udemy|coursera|\bindigo\b|chapters|textbook/, 'Education'],
];

/** "TIM HORTONS #1234 TORONTO ON" and "TIM HORTONS #0077 OTTAWA ON" are one merchant. */
export function merchantKey(description: string): string {
  const words = description.toLowerCase().replace(/[^\p{L}\s&]/gu, ' ').split(/\s+/).filter(w => w.length > 1 || w === '&');
  return words.slice(0, 2).join(' ');
}

export function buildCategorizer(history: Transaction[]): (description: string, printed?: string) => string {
  const learned = new Map<string, string>();
  // Newest first from the API, so the first one seen is the latest choice.
  for (const tx of history) {
    if (tx.type !== 'expense' || !tx.category || tx.category === 'Other') continue;
    const key = merchantKey(tx.description);
    if (key && !learned.has(key)) learned.set(key, tx.category);
  }
  return (description, printed) => {
    const words = description.toLowerCase();
    return learned.get(merchantKey(description))
      ?? KEYWORDS.find(([pattern]) => pattern.test(words))?.[1]
      ?? printed
      ?? 'Other';
  };
}
