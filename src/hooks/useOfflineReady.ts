import { useCallback, useEffect, useState } from 'react';

export type OfflineEngineStatus =
  | 'unsupported'
  | 'checking'
  | 'caching'
  | 'ready'
  | 'error';

declare global {
  interface Window {
    __ATURKAS_PWA_STATUS__?: OfflineEngineStatus;
  }
}

export function setGlobalOfflineEngineStatus(status: OfflineEngineStatus) {
  if (typeof window === 'undefined') return;
  window.__ATURKAS_PWA_STATUS__ = status;
  window.dispatchEvent(
    new CustomEvent<OfflineEngineStatus>('aturkas:pwa-status', {
      detail: status,
    })
  );
}

async function inspectOfflineReadiness(): Promise<{
  status: OfflineEngineStatus;
  cachedEntries: number;
}> {
  if (
    typeof navigator === 'undefined' ||
    !('serviceWorker' in navigator) ||
    typeof window === 'undefined'
  ) {
    return { status: 'unsupported', cachedEntries: 0 };
  }

  let cachedEntries = 0;
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      for (const key of keys) {
        if (
          key.includes('workbox-precache') ||
          key.includes('precache') ||
          key.includes('app-same-origin')
        ) {
          const cache = await caches.open(key);
          const matched = await cache.keys();
          cachedEntries += matched.length;
        }
      }
    }
  } catch {
    // Abaikan error membaca Cache Storage
  }

  try {
    const baseUrl = import.meta.env.BASE_URL || '/';
    const reg =
      (await navigator.serviceWorker.getRegistration(baseUrl)) ??
      (await navigator.serviceWorker.getRegistration());

    if (reg?.active && (cachedEntries > 0 || navigator.serviceWorker.controller)) {
      return { status: 'ready', cachedEntries };
    }
    if (reg?.installing || reg?.waiting) {
      return { status: 'caching', cachedEntries };
    }
    if (window.__ATURKAS_PWA_STATUS__ === 'ready' && cachedEntries > 0) {
      return { status: 'ready', cachedEntries };
    }
    return {
      status: import.meta.env.PROD ? 'checking' : 'unsupported',
      cachedEntries,
    };
  } catch {
    return { status: 'error', cachedEntries };
  }
}

export function useOfflineReady() {
  const [status, setStatus] = useState<OfflineEngineStatus>(() => {
    if (typeof window !== 'undefined' && window.__ATURKAS_PWA_STATUS__) {
      return window.__ATURKAS_PWA_STATUS__;
    }
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return 'unsupported';
    }
    return import.meta.env.PROD ? 'checking' : 'unsupported';
  });
  const [cachedEntries, setCachedEntries] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const refreshStatus = useCallback(async () => {
    const result = await inspectOfflineReadiness();
    setStatus(result.status);
    setCachedEntries(result.cachedEntries);
    return result;
  }, []);

  useEffect(() => {
    let active = true;

    const sync = async () => {
      const result = await inspectOfflineReadiness();
      if (!active) return;
      setStatus(result.status);
      setCachedEntries(result.cachedEntries);
    };

    void sync();

    const handleCustomStatus = (ev: Event) => {
      const custom = ev as CustomEvent<OfflineEngineStatus>;
      if (custom.detail && active) {
        setStatus(custom.detail);
      }
      void sync();
    };

    const handleControllerChange = () => {
      void sync();
    };

    window.addEventListener('aturkas:pwa-status', handleCustomStatus);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener(
        'controllerchange',
        handleControllerChange
      );
    }

    return () => {
      active = false;
      window.removeEventListener('aturkas:pwa-status', handleCustomStatus);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener(
          'controllerchange',
          handleControllerChange
        );
      }
    };
  }, []);

  const ensureOfflineReady = useCallback(async () => {
    if (
      typeof navigator === 'undefined' ||
      !('serviceWorker' in navigator) ||
      !import.meta.env.PROD
    ) {
      return false;
    }

    setIsRefreshing(true);
    setStatus('caching');
    try {
      const baseUrl = import.meta.env.BASE_URL || '/';
      const swUrl = `${baseUrl}sw.js`;
      let reg =
        (await navigator.serviceWorker.getRegistration(baseUrl)) ??
        (await navigator.serviceWorker.register(swUrl, { scope: baseUrl }));

      const pendingWorker = reg.installing || reg.waiting;
      if (pendingWorker) {
        await new Promise<void>((resolve) => {
          const onStateChange = () => {
            if (
              pendingWorker.state === 'activated' ||
              pendingWorker.state === 'redundant'
            ) {
              pendingWorker.removeEventListener('statechange', onStateChange);
              resolve();
            }
          };
          pendingWorker.addEventListener('statechange', onStateChange);
          window.setTimeout(resolve, 10000);
        });
      }

      if (navigator.onLine) {
        await reg.update().catch(() => undefined);
        if ('caches' in window) {
          try {
            const cache = await caches.open('app-same-origin-cache');
            const urlsToWarm = [
              baseUrl,
              `${baseUrl}index.html`,
              `${baseUrl}manifest.webmanifest`,
              `${baseUrl}pwa-192x192.png`,
              `${baseUrl}pwa-512x512.png`,
              `${baseUrl}icon.svg`,
            ];
            await Promise.allSettled(
              urlsToWarm.map(async (u) => {
                const res = await fetch(u, { cache: 'reload' });
                if (res.ok) {
                  await cache.put(u, res.clone());
                }
              })
            );
          } catch {
            // Abaikan error cache warming
          }
        }
      }

      await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((resolve) => window.setTimeout(resolve, 5000)),
      ]);

      const result = await refreshStatus();
      if (result.status === 'ready') {
        setGlobalOfflineEngineStatus('ready');
        return true;
      }
      return false;
    } catch {
      setStatus('error');
      return false;
    } finally {
      setIsRefreshing(false);
    }
  }, [refreshStatus]);

  return {
    status,
    isReady: status === 'ready',
    isCaching: status === 'caching' || status === 'checking' || isRefreshing,
    isSupported: status !== 'unsupported',
    cachedEntries,
    refreshStatus,
    ensureOfflineReady,
  };
}
