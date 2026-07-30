/**
 * Hamburger menu utility to handle toggling the navigation drawer on mobile viewports.
 * Also injects a Logout link into the nav (auth is required on every protected page).
 */
import { logout } from '../../auth/auth.service.js';
import { PAGES } from '../../core/constants/constants.js';

export function initNavbar(): void {
  const toggle = document.getElementById('nav-toggle') as HTMLButtonElement | null;
  const links = document.querySelector('.nav__links') as HTMLElement | null;
  if (!toggle || !links) return;

  // Guard against duplicate global listeners if initNavbar() ever runs more than once.
  if (toggle.dataset['navInit'] === 'true') return;
  toggle.dataset['navInit'] = 'true';

  toggle.addEventListener('click', () => {
    const isExpanded = toggle.getAttribute('aria-expanded') === 'true';
    toggle.setAttribute('aria-expanded', String(!isExpanded));
    links.classList.toggle('nav__links--open', !isExpanded);
  });

  // Close the menu if the user clicks outside of the navbar area
  document.addEventListener('click', (e) => {
    const target = e.target as Node;
    if (!toggle.contains(target) && !links.contains(target)) {
      toggle.setAttribute('aria-expanded', 'false');
      links.classList.remove('nav__links--open');
    }
  });

  if (!document.getElementById('btn-logout')) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.id = 'btn-logout';
    btn.type = 'button';
    btn.className = 'nav__link nav__link--logout';
    btn.textContent = 'Log out';
    btn.addEventListener('click', () => {
      logout();
      window.location.href = PAGES.LOGIN;
    });
    li.appendChild(btn);
    links.appendChild(li);
  }
}
