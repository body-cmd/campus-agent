// Shared narrow-screen navigation: at <=820px every page that carries a .masthead folds its
// links into one menu button (same look as the home page's menu from Day 174).
// Loaded in <head> so the class lands before first paint; the button is built once the DOM is ready.
(function navMenu() {
  const root = document.documentElement;
  root.classList.add('has-nav-menu');
  const narrow = window.matchMedia('(max-width: 820px)');

  function label() {
    const lang = (root.lang || 'zh-CN').toLowerCase();
    if (lang.startsWith('zh-tw') || lang.startsWith('zh-hk')) return '選單 / Menu';
    if (lang.startsWith('zh')) return '菜单 / Menu';
    return 'Menu';
  }

  function init() {
    const header = document.querySelector('.masthead');
    const nav = header?.querySelector('nav');
    if (!nav || header.querySelector('.nav-menu-toggle') || document.getElementById('nav-toggle')) return;
    nav.id = nav.id || 'site-nav';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'nav-menu-toggle';
    button.setAttribute('aria-controls', nav.id);
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-label', label());
    button.textContent = '☰';
    nav.before(button);

    const set = open => {
      button.setAttribute('aria-expanded', String(open));
      nav.dataset.open = String(open);
    };
    button.addEventListener('click', () => set(button.getAttribute('aria-expanded') !== 'true'));
    nav.addEventListener('click', event => { if (event.target.closest('a')) set(false); });
    document.addEventListener('click', event => {
      if (!header.contains(event.target)) set(false);
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && button.getAttribute('aria-expanded') === 'true') {
        set(false);
        button.focus();
      }
    });
    narrow.addEventListener?.('change', () => set(false));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
