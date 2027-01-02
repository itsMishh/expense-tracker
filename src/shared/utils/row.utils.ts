// Pieces shared by the pages with editable rows: accounts, bills and budget.

/** Why a request failed, to follow "Could not save:". */
export function reason(err: unknown): string {
  // fetch() rejects with a TypeError when it can't reach the server at all.
  return err instanceof Error && !(err instanceof TypeError) ? err.message : 'check your connection and try again';
}

export function iconButton(cls: string, label: string, icon: string, onClick: () => void): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `btn ${cls}`;
  btn.setAttribute('aria-label', label);
  btn.innerHTML = icon;
  btn.addEventListener('click', onClick);
  return btn;
}

export function cell(cls: string, label: string, ...content: (string | HTMLElement)[]): HTMLTableCellElement {
  const td = document.createElement('td');
  td.className = cls;
  if (label) td.setAttribute('data-label', label);
  td.append(...content);
  return td;
}
