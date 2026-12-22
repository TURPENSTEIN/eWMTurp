/* attential-shield-theme-controller */
/* ================================================================
   ATTENTIONAL SHIELD // THEME CONTROLLER
   Additive-only UI feature.
   ================================================================ */
(function initThemeToggle() {
  const STORAGE_KEY = 'attentional-shield-theme';

  const getPreferredTheme = () => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;

    return window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: light)').matches
      ? 'light'
      : 'dark';
  };

  const applyTheme = theme => {
    const safeTheme = theme === 'light' ? 'light' : 'dark';
    document.body.setAttribute('data-theme', safeTheme);

    const button = document.getElementById('theme-toggle');
    if (!button) return;

    const isLight = safeTheme === 'light';
    button.setAttribute('aria-label', isLight ? 'Switch to dark mode' : 'Switch to light mode');
    button.setAttribute('title', isLight ? 'Switch to dark mode' : 'Switch to light mode');
    button.setAttribute('aria-pressed', String(isLight));

    const icon = button.querySelector('.theme-icon');
    const label = button.querySelector('.theme-label');
    if (icon) icon.textContent = isLight ? '☀' : '☾';
    if (label) label.textContent = isLight ? 'LIGHT' : 'DARK';
  };

  const createToggle = () => {
    if (!document.body || document.getElementById('theme-toggle')) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.id = 'theme-toggle';
    button.innerHTML = '<span class="theme-icon" aria-hidden="true"></span><span class="theme-label"></span>';
    button.addEventListener('click', () => {
      const next = document.body.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
      localStorage.setItem(STORAGE_KEY, next);
      applyTheme(next);
    });
    document.body.appendChild(button);
    applyTheme(getPreferredTheme());
    const activeScreen = document.querySelector('.screen.active');
    button.style.display = activeScreen && activeScreen.id === 'screen-setup' ? 'inline-flex' : 'none';
<<<<<<< HEAD:public/js/09-theme.js
=======
  };

  const loadSessionAudioFix = () => {
    if (document.querySelector('script[data-session-audio-fix]')) return;
    const script = document.createElement('script');
    script.src = './js/12-custom-audio-fix.js';
    script.dataset.sessionAudioFix = 'true';
    script.onerror = () => console.error('[ATTENTIONAL SHIELD] Could not load custom audio fix.');
    document.body.appendChild(script);
>>>>>>> 9fb957db323baa4ecc304e24f2c9eff49c6ae8c9:js/09-theme.js
  };

  const bootTheme = () => {
    applyTheme(getPreferredTheme());
    createToggle();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootTheme, { once:true });
    // Inject after the rest of the page's scripts have parsed. App and the
    // custom-word module are then available when the enhancement initializes.
    document.addEventListener('DOMContentLoaded', loadSessionAudioFix, { once:true });
  } else {
    bootTheme();
    loadSessionAudioFix();
  }
})();
