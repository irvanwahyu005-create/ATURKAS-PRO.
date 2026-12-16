import { Capacitor } from '@capacitor/core';
import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  isEffectiveOnline,
  reportNetworkReachability,
} from '../hooks/useOnlineStatus';

const firebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
  !firebaseConfig.apiKey.startsWith('ISI_') &&
  firebaseConfig.projectId &&
  !firebaseConfig.projectId.startsWith('ISI_')
);
const app = firebaseConfigured ? initializeApp(firebaseConfig) : null;
const auth = app ? getAuth(app) : null;

// Firebase bersifat opsional agar aplikasi kas/nota tetap berjalan secara lokal
// sampai pemilik memasukkan konfigurasi Firebase yang valid.
if (auth) {
  setPersistence(auth, browserLocalPersistence).catch(() => undefined);
}

export const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file'];

function createDriveProvider(loginHint?: string | null): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of DRIVE_SCOPES) {
    provider.addScope(scope);
  }
  if (loginHint) {
    provider.setCustomParameters({ login_hint: loginHint });
  }
  return provider;
}

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: {
    prompt?: string;
    hint?: string;
  }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            hint?: string;
            prompt?: string;
            callback: (response: GisTokenResponse) => void;
            error_callback?: (error: { type: string; message?: string }) => void;
          }) => GisTokenClient;
        };
      };
    };
  }
}

let isSigningIn = false;
// Token akses disimpan strictly in-memory sesuai standar keamanan OAuth
let cachedAccessToken: string | null = null;
let cachedTokenExpiresAt = 0;
let cachedTokenRawExpiresAt = 0;
let ongoingSilentRefresh: Promise<string | null> | null = null;

function emitDriveTokenUpdate() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('aturkas:drive-token-update'));
  }
}

function setInMemoryToken(token: string, expiresInSec = 3500) {
  const now = Date.now();
  cachedAccessToken = token;
  cachedTokenRawExpiresAt = now + Math.max(60, expiresInSec) * 1000;
  // Sisakan buffer 60 detik sebelum masa berlaku benar-benar habis
  cachedTokenExpiresAt = now + Math.max(45, expiresInSec - 60) * 1000;
  emitDriveTokenUpdate();
}

export const clearCachedToken = () => {
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
  cachedTokenRawExpiresAt = 0;
  emitDriveTokenUpdate();
};

export const getAccessToken = (): string | null => {
  if (!cachedAccessToken) return null;
  if (cachedTokenExpiresAt > 0 && Date.now() >= cachedTokenExpiresAt) {
    return null;
  }
  return cachedAccessToken;
};

export const getTokenRemainingMs = (): number | null => {
  if (!cachedAccessToken || cachedTokenRawExpiresAt <= 0) return null;
  return Math.max(0, cachedTokenRawExpiresAt - Date.now());
};

async function verifyTokenWithGoogle(token: string): Promise<boolean> {
  if (!isEffectiveOnline()) {
    return Date.now() < cachedTokenExpiresAt;
  }
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(
      `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(
        token
      )}`,
      { signal: controller.signal }
    );
    reportNetworkReachability(true);
    if (!res.ok) return false;
    const data = (await res.json()) as { expires_in?: string; scope?: string };
    const expSec = Number(data.expires_in || '0');
    if (expSec > 60) {
      setInMemoryToken(token, expSec);
      return true;
    }
    return false;
  } catch {
    reportNetworkReachability(false);
    // Jika offline/timeout, tetap anggap token lokal valid selama belum lewat expiresAt
    return Date.now() < cachedTokenExpiresAt;
  } finally {
    window.clearTimeout(timeout);
  }
}

function waitForGisReady(timeoutMs = 2500): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.google?.accounts?.oauth2?.initTokenClient) {
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    const started = Date.now();
    const timer = window.setInterval(() => {
      if (window.google?.accounts?.oauth2?.initTokenClient) {
        window.clearInterval(timer);
        resolve(true);
      } else if (Date.now() - started >= timeoutMs) {
        window.clearInterval(timer);
        resolve(false);
      }
    }, 120);
  });
}

/**
 * Mencoba memperbarui token akses Drive secara diam-diam lewat Google Identity Services (GIS)
 * tanpa memaksa pengguna login ulang saat sesi Firebase Auth masih tersimpan.
 */
export const trySilentRefreshAccessToken = async (
  loginHint?: string | null
): Promise<string | null> => {
  if (!auth) return null;
  const hint = loginHint || auth.currentUser?.email;
  if (!hint || !firebaseConfig.oAuthClientId) return null;
  if (!isEffectiveOnline()) return null;

  if (ongoingSilentRefresh) {
    return ongoingSilentRefresh;
  }

  ongoingSilentRefresh = (async () => {
    const ready = await waitForGisReady();
    if (!ready || !window.google?.accounts?.oauth2?.initTokenClient) {
      return null;
    }

    return new Promise<string | null>((resolve) => {
      let settled = false;
      const done = (tok: string | null) => {
        if (settled) return;
        settled = true;
        resolve(tok);
      };

      const timeout = window.setTimeout(() => done(null), 4500);

      try {
        const client = window.google!.accounts!.oauth2!.initTokenClient({
          client_id: firebaseConfig.oAuthClientId,
          scope: DRIVE_SCOPES.join(' '),
          hint,
          prompt: '',
          callback: (resp) => {
            window.clearTimeout(timeout);
            if (resp.access_token && !resp.error) {
              setInMemoryToken(resp.access_token, resp.expires_in || 3500);
              done(resp.access_token);
            } else {
              done(null);
            }
          },
          error_callback: () => {
            window.clearTimeout(timeout);
            done(null);
          },
        });
        client.requestAccessToken({ prompt: '', hint });
      } catch {
        window.clearTimeout(timeout);
        done(null);
      }
    });
  })();

  try {
    return await ongoingSilentRefresh;
  } finally {
    ongoingSilentRefresh = null;
  }
};

/**
 * Memvalidasi token saat ini; jika kosong/kedaluwarsa, otomatis melakukan silent refresh via GIS.
 */
export const ensureValidDriveToken = async (): Promise<string | null> => {
  const current = getAccessToken();
  if (current) {
    if (!isEffectiveOnline()) {
      return current;
    }
    const stillValid = await verifyTokenWithGoogle(current);
    if (stillValid) return current;
    clearCachedToken();
  }

  if (!auth || !auth.currentUser || !isEffectiveOnline()) return null;
  return trySilentRefreshAccessToken(auth.currentUser.email);
};

export const extendDriveSession = async (): Promise<{
  ok: boolean;
  error?: string;
}> => {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      error: 'Perangkat sedang offline. Sambungkan internet untuk memperpanjang sesi.',
    };
  }
  if (!auth || !auth.currentUser) {
    return {
      ok: false,
      error: 'Belum ada akun Google tersimpan. Silakan masuk dengan Google Drive.',
    };
  }
  const refreshed = await trySilentRefreshAccessToken(auth.currentUser.email);
  if (refreshed) {
    return { ok: true };
  }
  return {
    ok: false,
    error:
      'Browser membatasi perpanjangan otomatis di latar belakang. Klik "Masuk Ulang" untuk menyegarkan izin tanpa kehilangan data lokal.',
  };
};

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthNeedLogin?: (user: User | null) => void
) => {
  let active = true;

  if (!auth) {
    onAuthNeedLogin?.(null);
    return () => { active = false; };
  }

  getRedirectResult(auth)
    .then((redirectResult) => {
      if (!active || !redirectResult) return;
      const credential = GoogleAuthProvider.credentialFromResult(redirectResult);
      if (credential?.accessToken) {
        setInMemoryToken(credential.accessToken, 3500);
        onAuthSuccess?.(redirectResult.user, credential.accessToken);
      }
    })
    .catch(() => undefined);

  const unsub = onAuthStateChanged(auth, async (user: User | null) => {
    if (!active) return;
    if (user) {
      const activeToken = getAccessToken();
      if (activeToken) {
        onAuthSuccess?.(user, activeToken);
        return;
      }

      if (!isSigningIn) {
        // Coba silent refresh otomatis lewat GIS saat aplikasi baru dibuka
        const refreshed = await trySilentRefreshAccessToken(user.email);
        if (!active) return;
        if (refreshed) {
          onAuthSuccess?.(user, refreshed);
        } else {
          clearCachedToken();
          onAuthNeedLogin?.(user);
        }
      }
    } else {
      clearCachedToken();
      onAuthNeedLogin?.(null);
    }
  });

  return () => {
    active = false;
    unsub();
  };
};

function getAuthErrorCode(err: unknown): string {
  return typeof err === 'object' && err !== null && 'code' in err
    ? String((err as { code?: unknown }).code ?? '')
    : '';
}

function translateFirebaseAuthError(err: unknown): Error {
  const code = getAuthErrorCode(err);
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const host =
    typeof window !== 'undefined'
      ? window.location.hostname || window.location.origin
      : '';

  if (code === 'auth/unauthorized-domain' || /unauthorized-domain/i.test(msg)) {
    return new Error(
      `Domain "${host}" belum diizinkan untuk login Google (auth/unauthorized-domain). Daftarkan domain ini di Firebase Console → Authentication → Settings → Authorized domains, atau gunakan Ekspor/Impor JSON lokal di bawah.`
    );
  }
  if (code === 'auth/popup-blocked' || /popup-blocked/i.test(msg)) {
    return new Error(
      'Jendela login Google diblokir oleh browser. Izinkan pop-up untuk situs ini atau buka melalui tab Chrome utama lalu coba lagi.'
    );
  }
  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request'
  ) {
    return new Error('Proses masuk dengan Google dibatalkan.');
  }
  if (code === 'auth/network-request-failed') {
    return new Error(
      'Koneksi internet bermasalah saat menghubungi Google. Periksa jaringan lalu coba lagi.'
    );
  }
  if (
    code === 'auth/operation-not-supported-in-this-environment' ||
    /requested action is invalid/i.test(msg)
  ) {
    return new Error(
      'Login Google pop-up tidak didukung di mode/jendela ini. Buka aplikasi langsung di Google Chrome dan pastikan domain sudah terdaftar di Firebase Console, atau gunakan Ekspor/Impor JSON lokal.'
    );
  }
  if (err instanceof Error) return err;
  return new Error('Gagal masuk dengan akun Google.');
}

export const googleSignIn = async (): Promise<{
  user: User;
  accessToken: string;
} | null> => {
  if (!auth) {
    throw new Error('Login Google Drive belum diaktifkan. Aplikasi tetap dapat digunakan secara offline dan data tersimpan di perangkat.');
  }

  if (Capacitor.isNativePlatform()) {
    throw new Error(
      'Login Google Drive langsung di dalam aplikasi .APK dibatasi oleh keamanan WebView Android (origin localhost). Untuk Auto-Backup Google Drive, buka versi Web PWA di Google Chrome; dari APK ini gunakan tombol "Bagikan / Simpan Backup (.JSON)" untuk menyimpan cadangan ke Google Drive HP atau WhatsApp.'
    );
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error(
      'Perangkat sedang offline. Semua nota dan catatan kas tetap bisa digunakan secara lokal; login Google Drive dapat dilakukan saat internet tersambung kembali.'
    );
  }

  try {
    isSigningIn = true;
    const currentUser = auth.currentUser;

    // Jika user Firebase masih login, coba silent refresh dulu sebelum membuka popup
    if (currentUser) {
      const silentToken = await trySilentRefreshAccessToken(currentUser.email);
      if (silentToken) {
        return { user: currentUser, accessToken: silentToken };
      }
    }

    const provider = createDriveProvider(currentUser?.email);
    let result;
    try {
      if (currentUser) {
        try {
          result = await reauthenticateWithPopup(currentUser, provider);
        } catch (reauthErr) {
          const reauthCode = getAuthErrorCode(reauthErr);
          if (reauthCode === 'auth/unauthorized-domain') {
            throw reauthErr;
          }
          result = await signInWithPopup(auth, createDriveProvider());
        }
      } else {
        result = await signInWithPopup(auth, provider);
      }
    } catch (authErr) {
      const errCode = getAuthErrorCode(authErr);
      const isStandalone =
        typeof window !== 'undefined' &&
        (window.matchMedia('(display-mode: standalone)').matches ||
          (window.navigator as unknown as { standalone?: boolean })
            .standalone === true);

      if (
        isStandalone &&
        (errCode === 'auth/popup-blocked' ||
          errCode === 'auth/operation-not-supported-in-this-environment')
      ) {
        await signInWithRedirect(auth, provider);
        return null;
      }
      throw translateFirebaseAuthError(authErr);
    }

    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Gagal mendapatkan token akses Google Drive.');
    }
    setInMemoryToken(credential.accessToken, 3500);
    return { user: result.user, accessToken: credential.accessToken };
  } finally {
    isSigningIn = false;
  }
};

export const logoutGoogle = async () => {
  if (auth) await auth.signOut();
  clearCachedToken();
};


/** Token Firebase untuk autentikasi aman ke layanan AI pemilik. */
export const getFirebaseIdToken = async (): Promise<string | null> => {
  if (!auth?.currentUser) return null;
  try {
    return await auth.currentUser.getIdToken();
  } catch {
    return null;
  }
};
