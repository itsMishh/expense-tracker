/**
 * Hamburger menu utility to handle toggling the navigation drawer on mobile viewports.
 */
export function initNavbar(): void {
  const toggle = document.getElementById('nav-toggle') as HTMLButtonElement | null;
  const links = document.querySelector('.nav__links') as HTMLElement | null;
  if (!toggle || !links) return;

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
}
