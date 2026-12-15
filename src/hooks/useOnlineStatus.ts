import { useEffect, useState } from 'react';

const UNREACHABLE_COOLDOWN_MS = 30000;
let networkUnreachableUntil = 0;

export function isEffectiveOnline(): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }
  if (networkUnreachableUntil > Date.now()) {
    return false;
  }
  return true;
}

export function reportNetworkReachability(reachable: boolean): void {
  const prev = isEffectiveOnline();
  networkUnreachableUntil = reachable ? 0 : Date.now() + UNREACHABLE_COOLDOWN_MS;
  const next = isEffectiveOnline();
  if (typeof window !== 'undefined' && prev !== next) {
    window.dispatchEvent(
      new CustomEvent<boolean>('aturkas:network-status', { detail: next })
    );
  }
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(() => isEffectiveOnline());

  useEffect(() => {
    const syncOnline = () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        networkUnreachableUntil = 0;
      }
      setIsOnline(isEffectiveOnline());
    };
    const handleOnline = () => {
      networkUnreachableUntil = 0;
      setIsOnline(true);
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    const handleCustomNetworkStatus = () => {
      setIsOnline(isEffectiveOnline());
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', syncOnline);
    window.addEventListener('aturkas:network-status', handleCustomNetworkStatus);
    document.addEventListener('visibilitychange', syncOnline);

    const navConn = (
      navigator as Navigator & {
        connection?: {
          addEventListener?: (type: string, listener: () => void) => void;
          removeEventListener?: (type: string, listener: () => void) => void;
        };
      }
    ).connection;
    navConn?.addEventListener?.('change', syncOnline);

    const cooldownTimer = window.setInterval(() => {
      if (networkUnreachableUntil > 0 && Date.now() >= networkUnreachableUntil) {
        networkUnreachableUntil = 0;
        setIsOnline(isEffectiveOnline());
      }
    }, 5000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', syncOnline);
      window.removeEventListener(
        'aturkas:network-status',
        handleCustomNetworkStatus
      );
      document.removeEventListener('visibilitychange', syncOnline);
      navConn?.removeEventListener?.('change', syncOnline);
      window.clearInterval(cooldownTimer);
    };
  }, []);

  return isOnline;
}
