/**
 * Parser-blocking theme initializer.
 * Runs immediately in `<head>` to prevent Flash of Unstyled Content (FOUC).
 */
(function() {
  try {
    const raw = localStorage.getItem('ec_theme');
    let theme = raw ? JSON.parse(raw) : null;
    if (!theme) {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      theme = prefersDark ? 'dark' : 'light';
    }
    if (theme === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
  } catch (_) {
    // Ignore storage availability errors
  }
})();
