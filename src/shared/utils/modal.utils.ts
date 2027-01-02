// A tiny promise-based modal, used in place of window.prompt()/confirm(), which throw
// "prompt() is not supported" when the page runs inside a sandboxed iframe (no
// allow-modals). Pure DOM so it works everywhere; styled with the app's CSS tokens.
// Only one modal is shown at a time (import flows ask sequentially), so a single
// shared overlay is fine.

let stylesInjected = false;

function injectStylesOnce(): void {
  if (stylesInjected) return;
  stylesInjected = true;
  const style = document.createElement('style');
  style.textContent = `
    .app-modal__overlay {
      position: fixed; inset: 0; z-index: 1000;
      display: flex; align-items: center; justify-content: center;
      background: rgba(15, 23, 42, 0.45); padding: var(--space-md, 1rem);
    }
    .app-modal {
      background: var(--bg-card, #fff); color: var(--text-primary, #0f172a);
      border: 1px solid var(--border-card, #e7e5e4);
      border-radius: var(--radius-lg, 3px); box-shadow: var(--shadow-hover, 0 2px 8px rgba(0,0,0,.1));
      width: 100%; max-width: 26rem; padding: var(--space-lg, 1.5rem);
      font-family: var(--font-body, sans-serif);
    }
    .app-modal__message { margin: 0 0 var(--space-md, 1rem); font-size: 0.95rem; line-height: 1.45; }
    .app-modal__input {
      width: 100%; box-sizing: border-box; padding: var(--space-sm, 0.5rem);
      font: inherit; color: var(--text-primary, #0f172a);
      background: var(--bg-input, #fff); border: 1px solid var(--border-strong, #a8a29e);
      border-radius: var(--radius-md, 2px); margin-bottom: var(--space-md, 1rem);
    }
    .app-modal__input:focus { outline: none; background: var(--bg-input-focus, #fffff8); border-color: var(--color-accent, #334155); }
    .app-modal__actions { display: flex; gap: var(--space-sm, 0.5rem); justify-content: flex-end; flex-wrap: wrap; }
    .app-modal__btn {
      font: inherit; cursor: pointer; padding: var(--space-sm, 0.5rem) var(--space-md, 1rem);
      border-radius: var(--radius-md, 2px); border: 1px solid var(--border-strong, #a8a29e);
      background: var(--bg-card, #fff); color: var(--text-primary, #0f172a);
      transition: background var(--transition-fast, 0.12s ease);
    }
    .app-modal__btn:hover { background: var(--bg-row-hover, #f1f5f9); }
    .app-modal__btn--primary { background: var(--color-accent, #334155); color: #fff; border-color: var(--color-accent, #334155); }
    .app-modal__btn--primary:hover { filter: brightness(1.1); }
    .app-modal__btn--danger { background: var(--color-danger, #b91c1c); border-color: var(--color-danger, #b91c1c); }
  `;
  document.head.appendChild(style);
}

interface ModalController {
  overlay: HTMLDivElement;
  close: (settle: () => void) => void;
}

/** Builds the overlay/card shell and wires up Escape-to-cancel and click-outside-to-cancel.
 *  `onCancel` is called with the settled value used when the user dismisses the modal. */
function buildModal(message: string, onCancel: () => void): ModalController {
  injectStylesOnce();
  const previouslyFocused = document.activeElement as HTMLElement | null;

  const overlay = document.createElement('div');
  overlay.className = 'app-modal__overlay';

  const card = document.createElement('div');
  card.className = 'app-modal';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');

  const msg = document.createElement('p');
  msg.className = 'app-modal__message';
  msg.textContent = message;
  card.appendChild(msg);

  overlay.appendChild(card);

  // Keeps Tab inside the dialog — `aria-modal` alone doesn't stop focus reaching the
  // page behind the overlay, which is still fully interactive to a keyboard user.
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]),'
    + ' select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function trapTab(e: KeyboardEvent): void {
    const items = Array.from(card.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement as HTMLElement | null;
    const outside = !active || !card.contains(active);
    if (e.shiftKey && (outside || active === first)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (outside || active === last)) { e.preventDefault(); first.focus(); }
  }

  const close = (settle: () => void): void => {
    document.removeEventListener('keydown', onKeydown, true);
    overlay.remove();
    previouslyFocused?.focus?.();
    settle();
  };

  function onKeydown(e: KeyboardEvent): void {
    if (e.key === 'Escape') { e.preventDefault(); close(onCancel); }
    else if (e.key === 'Tab') trapTab(e);
  }
  document.addEventListener('keydown', onKeydown, true);

  overlay.addEventListener('mousedown', (e) => {
    if (e.target === overlay) close(onCancel);
  });

  return { overlay, close };
}

/**
 * Modal replacement for window.prompt(): shows `message` with a text input pre-filled
 * with `defaultValue`. Resolves to the entered string, or null if the user cancels
 * (Cancel button, Escape, or click outside) — matching prompt()'s null-on-cancel contract.
 */
export function promptModalInput(message: string, defaultValue = '', type: 'text' | 'password' = 'text'): Promise<string | null> {
  return new Promise((resolve) => {
    const { overlay, close } = buildModal(message, () => resolve(null));
    const card = overlay.firstElementChild as HTMLElement;

    const input = document.createElement('input');
    input.type = type;
    input.className = 'app-modal__input';
    input.setAttribute('aria-label', message);
    input.value = defaultValue;

    const actions = document.createElement('div');
    actions.className = 'app-modal__actions';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'app-modal__btn';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', () => close(() => resolve(null)));

    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'app-modal__btn app-modal__btn--primary';
    okBtn.textContent = 'OK';
    const confirm = (): void => { const v = input.value; close(() => resolve(v)); };
    okBtn.addEventListener('click', confirm);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); confirm(); }
    });

    actions.append(cancelBtn, okBtn);
    card.append(input, actions);
    document.body.appendChild(overlay);
    input.focus();
    input.select();
  });
}

/**
 * Modal replacement for window.alert(): shows `message` with a single dismiss button.
 * Resolves once the user acknowledges (button, Escape, or click outside).
 */
export function alertModal(message: string, okLabel = 'OK'): Promise<void> {
  return new Promise((resolve) => {
    const { overlay, close } = buildModal(message, () => resolve());
    const card = overlay.firstElementChild as HTMLElement;

    const actions = document.createElement('div');
    actions.className = 'app-modal__actions';

    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'app-modal__btn app-modal__btn--primary';
    okBtn.textContent = okLabel;
    okBtn.addEventListener('click', () => close(() => resolve()));

    actions.appendChild(okBtn);
    card.appendChild(actions);
    document.body.appendChild(overlay);
    okBtn.focus();
  });
}

/**
 * Modal replacement for window.confirm(): shows `message` with confirm/cancel buttons.
 * Resolves true if confirmed, false if the user cancels (Cancel button, Escape, or click
 * outside) — so a dismissed confirm is treated as "no", matching confirm()'s contract.
 */
export function confirmModal(
  message: string,
  opts: { confirmLabel?: string; cancelLabel?: string; danger?: boolean } = {}
): Promise<boolean> {
  const { confirmLabel = 'OK', cancelLabel = 'Cancel', danger = false } = opts;
  return new Promise((resolve) => {
    const { overlay, close } = buildModal(message, () => resolve(false));
    const card = overlay.firstElementChild as HTMLElement;

    const actions = document.createElement('div');
    actions.className = 'app-modal__actions';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'app-modal__btn';
    cancelBtn.textContent = cancelLabel;
    cancelBtn.addEventListener('click', () => close(() => resolve(false)));

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.className = 'app-modal__btn app-modal__btn--primary'
      + (danger ? ' app-modal__btn--danger' : '');
    confirmBtn.textContent = confirmLabel;
    confirmBtn.addEventListener('click', () => close(() => resolve(true)));

    actions.append(cancelBtn, confirmBtn);
    card.appendChild(actions);
    document.body.appendChild(overlay);
    confirmBtn.focus();
  });
}

export interface ModalChoice<T> {
  label: string;
  value: T;
  primary?: boolean;
}

/**
 * Modal that offers a fixed set of choices as buttons. Resolves to the chosen value,
 * or null if the user cancels (Escape / click outside). Used where the answer is a
 * small enum (e.g. date order MDY vs DMY) rather than free text.
 */
export function promptModalChoice<T>(message: string, choices: ModalChoice<T>[]): Promise<T | null> {
  return new Promise((resolve) => {
    const { overlay, close } = buildModal(message, () => resolve(null));
    const card = overlay.firstElementChild as HTMLElement;

    const actions = document.createElement('div');
    actions.className = 'app-modal__actions';

    for (const choice of choices) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'app-modal__btn' + (choice.primary ? ' app-modal__btn--primary' : '');
      btn.textContent = choice.label;
      btn.addEventListener('click', () => close(() => resolve(choice.value)));
      actions.appendChild(btn);
    }

    card.appendChild(actions);
    document.body.appendChild(overlay);
    (actions.querySelector('.app-modal__btn--primary') as HTMLElement ?? actions.firstElementChild as HTMLElement)?.focus();
  });
}
