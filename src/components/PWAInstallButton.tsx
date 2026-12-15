import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  HardDriveDownload,
  PackageCheck,
  RefreshCw,
  Smartphone,
  X,
} from 'lucide-react';
import { useOfflineReady } from '../hooks/useOfflineReady';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'toolbar' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'toolbar',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const {
    isReady: offlineReady,
    isCaching: offlineCaching,
    isSupported: offlineSupported,
    cachedEntries,
    ensureOfflineReady,
  } = useOfflineReady();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [manifestOk, setManifestOk] = useState<boolean | null>(null);
  const [swReady, setSwReady] = useState<boolean>(false);

  const isInsideIframe =
    typeof window !== 'undefined' && window.self !== window.top;
  const appOrigin =
    typeof window !== 'undefined' ? window.location.origin : '';
  const isDevPreviewUrl = appOrigin.includes('ais-dev-');
  const publishedUrl = isDevPreviewUrl
    ? appOrigin.replace('ais-dev-', 'ais-pre-')
    : appOrigin;
  const baseUrl = import.meta.env.BASE_URL || '/';

  useEffect(() => {
    if (!showGuide || typeof window === 'undefined') return;
    let active = true;

    async function checkPwaReadiness() {
      const manifestPath = `${baseUrl}manifest.webmanifest`;
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 2000);
      try {
        const res = await fetch(manifestPath, {
          cache: 'no-store',
          signal: controller.signal,
        });
        const contentType = res.headers.get('content-type') || '';
        const isJson =
          res.ok &&
          (contentType.includes('json') || contentType.includes('manifest'));
        if (active) setManifestOk(isJson);
      } catch {
        if ('caches' in window) {
          const cached = await caches.match(manifestPath).catch(() => undefined);
          if (active) setManifestOk(Boolean(cached));
        } else if (active) {
          setManifestOk(false);
        }
      } finally {
        window.clearTimeout(timeoutId);
      }

      if ('serviceWorker' in navigator) {
        try {
          const reg =
            (await navigator.serviceWorker.getRegistration(baseUrl)) ??
            (await navigator.serviceWorker.getRegistration());
          if (active) {
            setSwReady(
              Boolean(reg?.active || reg?.installing || reg?.waiting)
            );
          }
        } catch {
          if (active) setSwReady(false);
        }
      }
    }

    void checkPwaReadiness();
    return () => {
      active = false;
    };
  }, [showGuide, baseUrl, offlineReady]);

  const handleClickInstall = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuide(true);
  };

  const handleCopyAppUrl = async () => {
    try {
      await navigator.clipboard.writeText(publishedUrl || appOrigin);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Clipboard blocked fallback
    }
  };

  const handlePrepareOffline = async () => {
    const ok = await ensureOfflineReady();
    if (ok) {
      setSwReady(true);
    }
  };

  return (
    <>
      {variant === 'card' ? (
        <div className="space-y-3">
          {isDevPreviewUrl && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
              <div className="font-bold">
                Mode Pratinjau Editor (Mati Saat AI Studio Ditutup)
              </div>
              <p className="mt-1">
                Link <span className="font-mono">ais-dev</span> hanya berjalan
                saat editor terbuka dan tidak mengaktifkan cache offline. Klik{' '}
                <strong>Share / Deploy</strong> di AI Studio sekali, lalu buka
                link permanen 24 jam (<span className="font-mono">ais-pre</span>
                ) di Chrome agar selalu online &amp; bisa dibuka offline:
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <a
                  href={publishedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-amber-900 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-950 dark:bg-amber-700 dark:hover:bg-amber-600"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Buka Link Online 24 Jam
                </a>
                <button
                  type="button"
                  onClick={handleCopyAppUrl}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-amber-300 bg-white px-3 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Link Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Salin Link 24 Jam
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {offlineSupported && (
            <div
              className={`rounded-lg border p-3 text-xs leading-relaxed ${
                offlineReady
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200'
                  : 'border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold">
                  {offlineReady ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <RefreshCw
                      className={`h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400 ${
                        offlineCaching ? 'animate-spin' : ''
                      }`}
                    />
                  )}
                  <span>
                    {offlineReady
                      ? `Mode Offline Siap (${cachedEntries > 0 ? `${cachedEntries} aset tersimpan` : 'Cache aktif'})`
                      : offlineCaching
                      ? 'Menyimpan file aplikasi agar bisa dibuka offline...'
                      : 'Cache offline belum aktif — klik Siapkan Offline'}
                  </span>
                </div>
                {!offlineReady && (
                  <button
                    type="button"
                    disabled={offlineCaching}
                    onClick={() => void handlePrepareOffline()}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-amber-300 bg-white px-3 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200"
                  >
                    <HardDriveDownload className="h-3.5 w-3.5" />
                    {offlineCaching ? 'Menyiapkan...' : 'Siapkan Offline'}
                  </button>
                )}
              </div>
              <p className="mt-1 text-[11px] opacity-90">
                Setelah status siap, aplikasi tetap bisa dibuka normal dari
                layar utama HP atau tab Chrome meski mode pesawat aktif.
              </p>
            </div>
          )}

          {isInstalled ? (
            <>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300">
                Aplikasi sudah terpasang di perangkat ini (Mode Standalone).
                Anda bisa membukanya langsung dari layar utama meski tanpa
                internet.
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(true)}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <PackageCheck className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                Panduan Offline &amp; File .APK Android
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleClickInstall}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              {isIOS ? (
                <Smartphone className="h-4 w-4 text-current" />
              ) : (
                <Download className="h-4 w-4 text-current" />
              )}
              {isInstallable ? 'Pasang Aplikasi' : 'Pasang PWA / APK'}
            </button>
          )}
        </div>
      ) : isInstalled ? null : (
        <button
          type="button"
          onClick={handleClickInstall}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
        >
          {isIOS ? (
            <Smartphone className="h-4 w-4 text-current" />
          ) : (
            <Download className="h-4 w-4 text-current" />
          )}
          {isInstallable ? 'Pasang Aplikasi' : 'Pasang PWA / APK'}
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3
                  id="pwa-install-guide-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  Mode Offline, Pasang di HP &amp; File .APK Android
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Mendukung buka full offline sebagai aplikasi PWA maupun paket
                  APK Android.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                aria-label="Tutup panduan instalasi"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Readiness Check */}
            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium ${
                  manifestOk
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {manifestOk ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <AlertCircle className="h-3.5 w-3.5 text-slate-400" />
                )}
                Manifest{' '}
                {manifestOk === null
                  ? 'Dicek...'
                  : manifestOk
                  ? 'Siap'
                  : 'Tertahan'}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium ${
                  swReady || offlineReady
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {swReady || offlineReady ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <AlertCircle className="h-3.5 w-3.5 text-slate-400" />
                )}
                Cache Offline{' '}
                {offlineReady
                  ? 'Siap Tanpa Internet'
                  : swReady
                  ? 'Aktif'
                  : 'Belum Aktif'}
              </span>

              {offlineSupported && !offlineReady && (
                <button
                  type="button"
                  disabled={offlineCaching}
                  onClick={() => void handlePrepareOffline()}
                  className="inline-flex min-h-[30px] items-center gap-1.5 rounded-lg bg-blue-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${offlineCaching ? 'animate-spin' : ''}`}
                  />
                  {offlineCaching ? 'Menyimpan...' : 'Aktifkan Offline'}
                </button>
              )}
            </div>

            {(isInsideIframe || isDevPreviewUrl) && (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
                <strong>Agar Online 24 Jam &amp; Bisa Dibuka Offline:</strong>{' '}
                {isDevPreviewUrl
                  ? 'Link pratinjau editor (ais-dev) berhenti saat AI Studio ditutup dan cache offline-nya tidak aktif.'
                  : 'Anda sedang membuka aplikasi di dalam iframe pratinjau.'}{' '}
                Pastikan sudah klik <strong>Share / Deploy</strong> di AI Studio
                (atau gunakan <strong>GitHub Pages</strong> /{' '}
                <strong>APK Android</strong>), lalu buka link{' '}
                <strong>ais-pre</strong> berikut 1 kali di Chrome hingga
                status <strong>Cache Offline</strong> menyala hijau:
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <a
                    href={publishedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-amber-900 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-950 dark:bg-amber-700 dark:hover:bg-amber-600"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Buka Link Online 24 Jam
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyAppUrl}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-amber-300 bg-white px-3 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200"
                  >
                    {copiedUrl ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        Link Tersalin
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Salin Link 24 Jam
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            <div className="mt-4 space-y-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {/* Cara 1: Instal Langsung Chrome / Safari agar jalan offline */}
              <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-800/40">
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {isIOS
                    ? 'Cara 1: Pasang Offline di iPhone / iPad (Safari)'
                    : 'Cara 1: Buka Offline & Pasang di HP (Chrome)'}
                </h4>
                {isIOS ? (
                  <ol className="mt-2 space-y-1.5">
                    <li>
                      1. Buka link aplikasi di <strong>Safari</strong> saat
                      online hingga status <strong>Cache Offline</strong> siap.
                    </li>
                    <li>
                      2. Ketuk tombol <strong>Bagikan (Share)</strong> di bilah
                      bawah Safari lalu pilih{' '}
                      <strong>Tambahkan ke Layar Utama</strong>.
                    </li>
                    <li>
                      3. Ketuk <strong>Tambah</strong>. Aplikasi siap dibuka
                      layar penuh tanpa internet.
                    </li>
                  </ol>
                ) : (
                  <ol className="mt-2 space-y-1.5">
                    <li>
                      1. Buka link aplikasi di <strong>Google Chrome</strong>{' '}
                      saat online, lalu muat ulang 1 kali hingga badge{' '}
                      <strong>Cache Offline: Siap Tanpa Internet</strong>{' '}
                      menyala hijau.
                    </li>
                    <li>
                      2. Ketuk tombol <strong>Pasang Aplikasi</strong> atau menu{' '}
                      <strong>titik tiga (⋮)</strong> →{' '}
                      <strong>Instal aplikasi</strong> /{' '}
                      <strong>Tambahkan ke layar utama</strong>.
                    </li>
                    <li>
                      3. Saat internet mati / mode pesawat, buka langsung dari
                      ikon <strong>AturKas</strong> di layar utama HP Anda.
                    </li>
                  </ol>
                )}
              </div>

              {/* Cara 2: Paket Android Capacitor + GitHub Actions */}
              <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-4 dark:border-blue-900/60 dark:bg-blue-950/40">
                <div className="flex items-center gap-2">
                  <PackageCheck className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Cara 2: Kompilasi File AturKas-ServisNota.apk (Android)
                  </h4>
                </div>
                <p className="mt-1.5 text-slate-700 dark:text-slate-300">
                  Paket proyek Android beserta workflow{' '}
                  <strong>GitHub Actions</strong> siap dikompilasi menjadi
                  file <span className="font-mono">.apk</span> offline:
                </p>
                <ol className="mt-2 space-y-1.5 text-slate-700 dark:text-slate-300">
                  <li>
                    1. Unduh paket ZIP atau dorong kode ke{' '}
                    <strong>GitHub</strong>.
                  </li>
                  <li>
                    2. Buka tab <strong>Actions</strong> di GitHub → jalankan{' '}
                    <strong className="font-mono">
                      Build AturKas &amp; ServisNota APK
                    </strong>
                    .
                  </li>
                  <li>
                    3. Unduh file{' '}
                    <strong className="font-mono">
                      AturKas-ServisNota.apk
                    </strong>{' '}
                    pada bagian <em>Artifacts</em>.
                  </li>
                </ol>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <a
                    href={`${baseUrl}AturKas-Android-Workflow.zip`}
                    download="AturKas-Android-Workflow.zip"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Unduh Paket Android (.ZIP)
                  </a>
                  <a
                    href="https://www.pwabuilder.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-100 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-200"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    PWABuilder
                  </a>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-lg bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-blue-700 dark:hover:bg-blue-800"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
};
