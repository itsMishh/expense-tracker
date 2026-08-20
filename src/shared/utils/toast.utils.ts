// A tiny centralized toast: a transient message pinned bottom-right, optionally with one
// action button (e.g. "Undo"). Self-contained and self-styling like modal.utils.ts, so any
// page can call showToast() with no per-page markup — it replaces the hand-rolled
// showToast/hideToast that used to be copy-pasted into every module against a #undo-toast
// element. A single shared live region hosts the toasts and announces them to screen
// readers once (role="status" / aria-live="polite"), so accessibility is handled in one place.

let stylesInjected = false;
let region: HTMLDivElement | null = null;

function injectStylesOnce(): void {
  if (stylesInjected) return;
  stylesInjected = true;
  const style = document.createElement('style');
  style.textContent = `
    .app-toast__region {
      position: fixed; z-index: 1100;
      bottom: var(--space-xl, 2rem); right: var(--space-xl, 2rem);
      display: flex; flex-direction: column-reverse; gap: var(--space-sm, 0.5rem);
      pointer-events: none;
    }
    .app-toast {
      pointer-events: auto;
      display: flex; align-items: center; gap: var(--space-md, 1rem);
      background-color: var(--text-primary, #0f172a); color: var(--bg-card, #fff);
      padding: 0.65rem var(--space-lg, 1.5rem);
      border-radius: var(--radius-sm, 2px); box-shadow: 0 4px 16px rgba(0, 0, 0, 0.15);
      font-family: var(--font-body, sans-serif);
      transform: translateY(12px); opacity: 0;
      transition: transform var(--transition-normal, 0.2s ease), opacity var(--transition-normal, 0.2s ease);
    }
    .app-toast--visible { transform: translateY(0); opacity: 1; }
    .app-toast--success { background-color: var(--color-success, #15803d); }
    .app-toast--error { background-color: var(--color-danger, #b91c1c); }
    .app-toast__message { font-size: 0.85rem; font-weight: 500; }
    .app-toast__action {
      font: inherit; font-weight: 600; cursor: pointer;
      color: var(--bg-card, #fff); background: transparent;
      border: 1px solid rgba(255, 255, 255, 0.25); border-radius: var(--radius-sm, 2px);
      padding: 0.2rem 0.6rem; transition: background var(--transition-fast, 0.12s ease);
    }
    .app-toast__action:hover { background-color: rgba(255, 255, 255, 0.12); }
    @media (prefers-reduced-motion: reduce) { .app-toast { transition: opacity 0.12s ease; transform: none; } }
  `;
  document.head.appendChild(style);
}

function getRegion(): HTMLDivElement {
  injectStylesOnce();
  if (region && document.body.contains(region)) return region;
  region = document.createElement('div');
  region.className = 'app-toast__region';
  region.setAttribute('role', 'status');
  region.setAttribute('aria-live', 'polite');
  // Not atomic: the region is a container, and atomic=true would make screen readers
  // re-announce every visible toast each time one is added or removed.
  region.setAttribute('aria-atomic', 'false');
  document.body.appendChild(region);
  return region;
}

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  /** Milliseconds before auto-dismiss. Default 5000. Pass 0 to keep it until dismissed. */
  durationMs?: number;
  /** A single action button, e.g. { label: 'Undo', onClick: doUndo }. */
  action?: ToastAction;
  /** Visual tone. Default 'info' (matches the app's dark toast). */
  variant?: 'info' | 'success' | 'error';
}

/**
 * Shows a toast and returns a function that dismisses it early. The action button (if any)
 * runs its onClick and then dismisses the toast. Toasts stack bottom-right and auto-dismiss
 * after `durationMs` (default 5s); hovering pauses nothing — keep messages short.
 */
export function showToast(message: string, opts: ToastOptions = {}): () => void {
  const { durationMs = 5000, action, variant = 'info' } = opts;
  const host = getRegion();

  const toast = document.createElement('div');
  toast.className = 'app-toast' + (variant !== 'info' ? ` app-toast--${variant}` : '');

  const msg = document.createElement('span');
  msg.className = 'app-toast__message';
  msg.textContent = message;
  toast.appendChild(msg);

  let timer: ReturnType<typeof setTimeout> | null = null;
  let dismissed = false;

  const dismiss = (): void => {
    if (dismissed) return;
    dismissed = true;
    if (timer) clearTimeout(timer);
    toast.classList.remove('app-toast--visible');
    const remove = (): void => toast.remove();
    toast.addEventListener('transitionend', remove, { once: true });
    // Fallback in case the element never transitions (e.g. reduced motion / detached).
    setTimeout(remove, 300);
  };

  if (action) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'app-toast__action';
    btn.textContent = action.label;
    btn.addEventListener('click', () => {
      // The toast lingers ~300ms while it animates out, and auto-dismiss can land between
      // press and handler — without this guard a double-click runs the action twice (two
      // "Undo" presses on one deleted row restore it twice).
      if (dismissed) return;
      action.onClick();
      dismiss();
    });
    toast.appendChild(btn);
  }

  host.appendChild(toast);
  // Next frame so the transition from the hidden initial state actually runs.
  requestAnimationFrame(() => toast.classList.add('app-toast--visible'));

  if (durationMs > 0) timer = setTimeout(dismiss, durationMs);

  return dismiss;
}
