// Light Image access code. This runs in the browser only: it keeps casual
// visitors out, but it is not real security (the site is static and public).
// To change the code, replace HASH with the SHA-256 of "lightimage:" + code.
(() => {
  const KEY = 'lightimage.access';
  const HASH = 'aa0b7659ec501ae360760acbd85284b18621779366f13a8de5c086b81de8ef5e';
  const TOOLS = ['compressor/', 'disktree/', 'color-palette/', 'mail/', 'framelines/'];

  const script = document.currentScript;
  const root = new URL(script.getAttribute('src'), location.href).href.replace(/access\.js$/, '');

  const granted = () => {
    try { return sessionStorage.getItem(KEY) === HASH; } catch { return false; }
  };

  async function check(code) {
    const bytes = new TextEncoder().encode(`lightimage:${code}`);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hex = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
    if (hex !== HASH) return false;
    try { sessionStorage.setItem(KEY, HASH); } catch {}
    return true;
  }

  // Only tool pages of this site are valid destinations after entering the code.
  function destination(next) {
    const fallback = new URL('color-palette/', root).href;
    if (!next) return fallback;
    const url = new URL(next, root);
    return url.origin === location.origin && TOOLS.some(tool => url.href === new URL(tool, root).href) ? url.href : fallback;
  }

  function signOut() {
    try { sessionStorage.removeItem(KEY); } catch {}
    location.replace(root);
  }

  window.LightImageAccess = { granted, check, destination, signOut };

  if (script.hasAttribute('data-guard') && !granted()) {
    location.replace(`${root}?next=${encodeURIComponent(location.pathname)}`);
  }

  document.addEventListener('click', e => {
    if (e.target.closest?.('[data-sign-out]')) signOut();
  });
})();
