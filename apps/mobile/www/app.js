(function () {
  const STORAGE_KEY = 'signaleo_server_url';
  const DEFAULT_URL =
    (typeof window.SERVER_DEFAULT_URL === 'string' && window.SERVER_DEFAULT_URL) || '';

  const loading = document.getElementById('loading');
  const setup = document.getElementById('setup');
  const input = document.getElementById('url');
  const status = document.getElementById('status');
  const saveBtn = document.getElementById('save');
  const retryBtn = document.getElementById('retry');

  function normalizeUrl(raw) {
    const value = String(raw || '').trim();
    if (!value) return '';
    try {
      const withProto = /^https?:\/\//i.test(value) ? value : `https://${value}`;
      const u = new URL(withProto);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
      return u.toString().replace(/\/$/, '') || u.origin;
    } catch {
      return '';
    }
  }

  function savedUrl() {
    return normalizeUrl(localStorage.getItem(STORAGE_KEY) || DEFAULT_URL);
  }

  function showSetup(message) {
    loading.classList.remove('show');
    setup.classList.add('show');
    input.value = savedUrl();
    status.textContent = message || '';
  }

  function showLoading() {
    setup.classList.remove('show');
    loading.classList.add('show');
  }

  async function probe(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      // no-cors : on vérifie juste que quelque chose répond (tunnel / serveur)
      await fetch(url, {
        method: 'GET',
        mode: 'no-cors',
        cache: 'no-store',
        signal: controller.signal,
      });
      return true;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  async function openServer(url, { forceSetupOnFail = true } = {}) {
    const target = normalizeUrl(url);
    if (!target) {
      showSetup('URL invalide. Exemple : https://xxx.trycloudflare.com');
      return;
    }
    showLoading();
    const ok = await probe(target);
    if (!ok && forceSetupOnFail) {
      showSetup(
        "Impossible de joindre le serveur. Vérifie que l'API/web + le tunnel tournent, puis colle la bonne URL.",
      );
      input.value = target;
      return;
    }
    localStorage.setItem(STORAGE_KEY, target);
    window.location.replace(target);
  }

  saveBtn.addEventListener('click', () => {
    void openServer(input.value, { forceSetupOnFail: true });
  });
  retryBtn.addEventListener('click', () => {
    void openServer(savedUrl(), { forceSetupOnFail: true });
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveBtn.click();
    }
  });

  // Appui long sur l'écran de chargement → config
  let pressTimer = null;
  loading.addEventListener('pointerdown', () => {
    pressTimer = window.setTimeout(() => showSetup('Configuration du serveur'), 3000);
  });
  loading.addEventListener('pointerup', () => clearTimeout(pressTimer));
  loading.addEventListener('pointerleave', () => clearTimeout(pressTimer));
  loading.addEventListener('pointercancel', () => clearTimeout(pressTimer));

  const boot = savedUrl();
  if (!boot) {
    showSetup('Configure l’URL HTTPS de Signal’eo.');
  } else {
    void openServer(boot, { forceSetupOnFail: true });
  }
})();
