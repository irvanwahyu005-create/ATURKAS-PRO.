import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { setGlobalOfflineEngineStatus } from './hooks/useOfflineReady.ts';
import './index.css';

if (import.meta.env.PROD) {
  setGlobalOfflineEngineStatus('caching');
  try {
    const swSupported =
      typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
    let hasActiveController =
      swSupported && Boolean(navigator.serviceWorker.controller);
    let isAutoReloading = false;

    if (swSupported) {
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hasActiveController) {
          hasActiveController = true;
          return;
        }
        if (isAutoReloading) return;
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;
        const reloadTsKey = 'aturkas_sw_reloaded_at';
        try {
          const lastReload = Number(sessionStorage.getItem(reloadTsKey) || '0');
          if (Date.now() - lastReload < 5000) return;
          sessionStorage.setItem(reloadTsKey, String(Date.now()));
        } catch {
          // Abaikan error sessionStorage di mode privat
        }
        isAutoReloading = true;
        window.location.reload();
      });
    }

    registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, registration) {
        if (registration?.active) {
          setGlobalOfflineEngineStatus('ready');
        }
        const trackWorker = (worker: ServiceWorker | null | undefined) => {
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'activated') {
              setGlobalOfflineEngineStatus('ready');
            }
          });
        };
        trackWorker(registration?.installing || registration?.waiting);
        registration?.addEventListener('updatefound', () => {
          trackWorker(registration.installing);
        });

        if (registration && typeof window !== 'undefined') {
          if (registration.waiting) {
            registration.waiting.postMessage({ type: 'SKIP_WAITING' });
          }

          const checkForUpdates = () => {
            if (typeof navigator !== 'undefined' && !navigator.onLine) return;
            void registration
              .update()
              .then(() => {
                if (registration.waiting) {
                  registration.waiting.postMessage({ type: 'SKIP_WAITING' });
                }
              })
              .catch(() => undefined);
          };

          const handleVisibilityChange = () => {
            if (document.visibilityState === 'visible') {
              checkForUpdates();
            }
          };

          window.addEventListener('focus', checkForUpdates);
          window.addEventListener('online', checkForUpdates);
          document.addEventListener('visibilitychange', handleVisibilityChange);
          window.setInterval(checkForUpdates, 5 * 60 * 1000);
        }
      },
      onOfflineReady() {
        setGlobalOfflineEngineStatus('ready');
      },
      onRegisterError() {
        if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
          if (navigator.serviceWorker.controller) {
            setGlobalOfflineEngineStatus('ready');
            return;
          }
          void navigator.serviceWorker
            .getRegistration()
            .then((reg) => {
              setGlobalOfflineEngineStatus(reg?.active ? 'ready' : 'error');
            })
            .catch(() => setGlobalOfflineEngineStatus('error'));
          return;
        }
        setGlobalOfflineEngineStatus('error');
      },
    });
  } catch {
    setGlobalOfflineEngineStatus('error');
  }
} else if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  setGlobalOfflineEngineStatus('unsupported');
  // Hapus service worker lama di mode dev agar tidak menyebabkan layar putih / hang
  navigator.serviceWorker
    .getRegistrations()
    .then((regs) => {
      for (const reg of regs) {
        void reg.unregister();
      }
    })
    .catch(() => undefined);
}

// Pulihkan otomatis sekali jika gagal memuat chunk JS lama setelah pembaruan
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const key = 'aturkas_chunk_reloaded';
    try {
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1');
        window.location.reload();
      }
    } catch {
      window.location.reload();
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
