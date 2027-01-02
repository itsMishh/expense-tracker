// Credit card statement (PDF) import, start to finish: read, parse, ask about anything
// unclear, let the person review, save. Shared by the dashboard and Expenses pages.
import * as repo from '../../data/repositories/transaction.repo.js';
import { rememberCategory } from '../utils/category.utils.js';
import { todayISO } from '../utils/date.utils.js';
import { promptDateOrderForAmbiguousDates, promptYearForAmbiguousDates } from '../utils/import.utils.js';
import { alertModal, promptModalInput } from '../utils/modal.utils.js';
import { showToast } from '../utils/toast.utils.js';
import { buildCategorizer } from './categorize.js';
import { findDuplicates } from './duplicates.js';
import { PdfCancelled, readPdfText } from './pdf-text.js';
import { reviewStatement } from './review-dialog.js';
import { linesFromItems, parseStatement } from './statement-parser.js';
import type { ParseOptions, TextItem } from './statement-parser.js';

export function isPdf(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

const askPassword = (wasWrong: boolean): Promise<string | null> => promptModalInput(
  wasWrong ? 'That password didn\'t work. Try again.' : 'This PDF is locked. Enter its password to open it.',
  '',
  'password',
);

/** Reloads the page's list. Called after saving, and again if the import is undone. */
export async function importStatement(file: File, refresh: () => Promise<void>): Promise<void> {
  let items: TextItem[];
  try {
    items = await readPdfText(file, askPassword);
  } catch (err) {
    if (err instanceof PdfCancelled) return;
    console.error('[statement] could not read PDF', err);
    await alertModal('That PDF could not be opened. It may be damaged. Try downloading the statement from your bank again.');
    return;
  }
  if (!items.length) {
    await alertModal('This PDF is a scan or photo, so there is no text in it to read. Download the statement from your bank\'s website and use that file instead.');
    return;
  }

  const lines = linesFromItems(items);
  const opts: ParseOptions = { today: todayISO() };
  let result = parseStatement(lines, opts);
  // At most one question of each kind; each answer rules that question out next time.
  while (result.kind === 'needsYear' || result.kind === 'needsDateOrder') {
    if (result.kind === 'needsYear') {
      const year = await promptYearForAmbiguousDates(result.count);
      if (year === null) return;
      opts.year = year;
    } else {
      const order = await promptDateOrderForAmbiguousDates(result.count, result.sample);
      if (order === null) return;
      opts.dateOrder = order;
    }
    result = parseStatement(lines, opts);
  }
  if (result.kind === 'bankAccount') {
    await alertModal('This looks like a bank account statement. Only credit card statements can be read so far.');
    return;
  }
  if (result.kind === 'empty') {
    await alertModal('No transactions were found in this PDF. If it is a credit card statement, its layout isn\'t supported yet. You can still import an Excel file or type them in.');
    return;
  }

  // Without the saved transactions, duplicates can't be spotted, so stop rather than risk them.
  let existing;
  try {
    existing = await repo.getAll();
  } catch (err) {
    console.error('[statement] could not load transactions', err);
    showToast('Could not check for duplicates. Check your connection and try again.', { variant: 'error' });
    return;
  }

  const { rows, printedTotals, unread } = result;
  const categorize = buildCategorizer(existing);
  const matches = findDuplicates(rows, existing);
  const saved = await reviewStatement({
    fileName: file.name,
    rows: rows.map((row, i) => ({ ...row, category: categorize(row.description, row.printedCategory), match: matches[i] })),
    printedTotals,
    unread,
    save: async (tx) => {
      const { id } = await repo.add(tx);
      rememberCategory(tx.category);
      return id;
    },
  });
  if (!saved.length) return;

  await refresh();
  // A statement mostly covers last month, which the default "Monthly" tab would hide.
  document.getElementById('filter-all')?.click();
  showToast(`Added ${saved.length} transaction${saved.length === 1 ? '' : 's'}.`, {
    variant: 'success',
    durationMs: 10_000,
    action: { label: 'Undo', onClick: () => void undo(saved, refresh) },
  });
}

async function undo(ids: string[], refresh: () => Promise<void>): Promise<void> {
  let failed = 0;
  for (const id of ids) if (!await repo.remove(id)) failed++;
  await refresh();
  if (failed) showToast(`${failed} could not be removed. Check your connection and delete them from the list.`, { variant: 'error' });
}
