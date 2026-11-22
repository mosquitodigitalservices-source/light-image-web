(() => {
  const STRINGS = {
    es: {
      label: 'Introduce el código de acceso',
      digit: (i, n) => `Dígito ${i} de ${n}`,
      wrong: 'Código incorrecto.',
      wait: s => `Demasiados intentos. Espera ${s} s.`
    },
    en: {
      label: 'Enter the access code',
      digit: (i, n) => `Digit ${i} of ${n}`,
      wrong: 'Wrong code.',
      wait: s => `Too many attempts. Wait ${s} s.`
    }
  };
  const LANG_KEY = 'lightimage.lang';
  const MAX_TRIES = 5, LOCK_SECONDS = 30;

  const next = new URLSearchParams(location.search).get('next');
  if (LightImageAccess.granted()) {
    location.replace(LightImageAccess.destination(next));
    return;
  }

  const inputs = [...document.querySelectorAll('#code input')];
  const error = document.getElementById('gateError');
  let lang = 'es', tries = 0, lockedUntil = 0, timer = null;
  try {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved in STRINGS) lang = saved;
  } catch {}
  const t = (key, ...args) => {
    const v = STRINGS[lang][key];
    return typeof v === 'function' ? v(...args) : v;
  };

  function applyLang() {
    document.documentElement.lang = lang;
    document.getElementById('gateLabel').textContent = t('label');
    inputs.forEach((input, i) => input.setAttribute('aria-label', t('digit', i + 1, inputs.length)));
    document.querySelectorAll('.lang button').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === lang));
    if (error.dataset.key) showError(error.dataset.key);
  }

  function showError(key) {
    error.dataset.key = key;
    const left = Math.ceil((lockedUntil - Date.now()) / 1000);
    error.textContent = key === 'wait' ? t('wait', left) : t(key);
  }

  function clear() {
    inputs.forEach(input => { input.value = ''; });
    inputs[0].focus();
  }

  function fill(from, digits) {
    [...digits].forEach((d, k) => { if (inputs[from + k]) inputs[from + k].value = d; });
    const last = Math.min(from + digits.length, inputs.length - 1);
    inputs[last].focus();
    if (inputs.every(input => input.value)) submit();
  }

  function lock() {
    lockedUntil = Date.now() + LOCK_SECONDS * 1000;
    inputs.forEach(input => { input.disabled = true; });
    showError('wait');
    timer = setInterval(() => {
      if (Date.now() < lockedUntil) return showError('wait');
      clearInterval(timer);
      tries = 0;
      inputs.forEach(input => { input.disabled = false; });
      error.textContent = '';
      delete error.dataset.key;
      clear();
    }, 1000);
  }

  async function submit() {
    if (Date.now() < lockedUntil) return;
    const code = inputs.map(input => input.value).join('');
    if (await LightImageAccess.check(code)) {
      location.replace(LightImageAccess.destination(next));
      return;
    }
    tries++;
    document.getElementById('code').classList.remove('shake');
    void document.getElementById('code').offsetWidth;
    document.getElementById('code').classList.add('shake');
    if (tries >= MAX_TRIES) {
      inputs.forEach(input => { input.value = ''; });
      return lock();
    }
    showError('wrong');
    clear();
  }

  inputs.forEach((input, i) => {
    input.addEventListener('input', () => {
      const digits = input.value.replace(/\D/g, '');
      input.value = '';
      if (digits) fill(i, digits);
    });
    input.addEventListener('keydown', e => {
      if (e.key === 'Backspace' && !input.value && i > 0) {
        inputs[i - 1].value = '';
        inputs[i - 1].focus();
        e.preventDefault();
      } else if (e.key === 'ArrowLeft' && i > 0) {
        inputs[i - 1].focus();
      } else if (e.key === 'ArrowRight' && i < inputs.length - 1) {
        inputs[i + 1].focus();
      }
    });
    input.addEventListener('paste', e => {
      const digits = (e.clipboardData?.getData('text') || '').replace(/\D/g, '');
      if (!digits) return;
      e.preventDefault();
      fill(i, digits);
    });
    input.addEventListener('focus', () => input.select());
  });

  document.querySelectorAll('.lang button').forEach(b => b.addEventListener('click', () => {
    lang = b.dataset.lang;
    try { localStorage.setItem(LANG_KEY, lang); } catch {}
    applyLang();
  }));

  applyLang();
  inputs[0].focus();
})();
