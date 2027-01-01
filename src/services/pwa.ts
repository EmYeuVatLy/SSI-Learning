import { canReload } from './activity';

const build = () => document.querySelector<HTMLMetaElement>('meta[name="ssi-build"]')?.content;
const safe = () =>
  canReload() && !document.querySelector('dialog[open], .ssi-exam-room, input[type=file]:focus');

export async function setupPwa() {
  if (!import.meta.env.PROD || import.meta.env.MODE === 'native' || !('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  const pageVersion = build();
  const key = 'ssi:auto-update-target';
  try {
    if (sessionStorage.getItem(key) === pageVersion) sessionStorage.removeItem(key);
  } catch {}
  const config = await fetch('/pwa-config.json', { cache: 'no-store' })
    .then((r) =>
      r.ok ? (r.headers.get('content-type')?.includes('json') ? r.json() : { enabled: false }) : null,
    )
    .catch(() => null);
  if (config?.enabled === false) {
    await disablePwa();
    return;
  }

  let target: string | undefined;
  let reloading = false;
  let timer: number | undefined;
  let reg: ServiceWorkerRegistration | undefined;
  let checking = false;
  const report = () => sw.controller?.postMessage({ type: 'CLIENT_VERSION', version: pageVersion });
  function retry(delay = 3500) {
    if (timer !== undefined || reloading) return;
    timer = window.setTimeout(() => {
      timer = undefined;
      void reconcile();
    }, delay);
  }
  async function reconcile() {
    if (checking || reloading || !navigator.onLine) return;
    if (!safe()) {
      if (reg?.waiting || target) retry();
      return;
    }
    if (reg?.waiting) {
      reg.waiting.postMessage({ type: 'ACTIVATE_SAFELY' });
      retry(5500);
      return;
    }
    if (!target || !pageVersion || target === pageVersion) return;
    checking = true;
    try {
      // Never refresh a newer page back to the old controller or loop on a stale deployment.
      const r = await fetch('/pwa-build.json', { cache: 'no-store' });
      if (!r.ok || (await r.json()).version !== target) return;
      if (!safe()) {
        retry();
        return;
      }
      if (sessionStorage.getItem(key) === target) return;
      sessionStorage.setItem(key, target);
      reloading = true;
      location.reload();
    } catch {
      /* Offline pages stay usable until the next visit. */
    } finally {
      checking = false;
    }
  }

  sw.addEventListener('message', (event) => {
    const msg = event.data;
    if (msg?.type === 'CHECK_UPDATE_SAFETY') {
      event.source?.postMessage({ type: 'UPDATE_SAFETY', id: msg.id, safe: safe() });
    } else if (msg?.type === 'UPDATE_BLOCKED') retry();
    else if (msg?.type === 'REQUEST_CLIENT_VERSION' && event.source === sw.controller) {
      report();
      if (typeof msg.version === 'string' && msg.version !== pageVersion) {
        target = msg.version;
        void reconcile();
      }
    }
  });
  sw.addEventListener('controllerchange', report);
  reg = await sw.register('/sw.js', { scope: '/', updateViaCache: 'none' });
  report();
  const watch = () => {
    const worker = reg?.installing;
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed') retry(150);
    });
    void reconcile();
  };
  reg.addEventListener('updatefound', watch);
  watch();
  let updating = false;
  const refresh = async () => {
    if (!reg || !navigator.onLine || updating) return;
    updating = true;
    try {
      await reg.update();
      await reconcile();
    } catch {
      /* Retry on resume. */
    } finally {
      updating = false;
    }
  };
  window.addEventListener('focus', refresh);
  window.addEventListener('online', refresh);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) void refresh();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void refresh();
  });
  if (!reg.installing && !reg.waiting && reg.active) void refresh();
}

export async function disablePwa() {
  if (!canReload()) throw Error('Hãy lưu/đóng thao tác đang làm trước khi tắt bản cài.');
  for (const r of await navigator.serviceWorker.getRegistrations())
    if (new URL(r.active?.scriptURL || r.waiting?.scriptURL || '/sw.js').pathname === '/sw.js')
      await r.unregister();
  for (const key of await caches.keys()) if (key.startsWith('ssi-training-static-')) await caches.delete(key);
}
