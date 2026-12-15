import React, { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import type { User } from 'firebase/auth';
import {
  Check,
  Cloud,
  CloudOff,
  Copy,
  Download,
  FolderSync,
  LogOut,
  Package,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { PWAInstallButton } from '../../components/PWAInstallButton';
import { formatWaktuLengkap } from '../../lib/format';
import type { DriveBackupFile } from '../../types/receipt';
import type {
  AturKasConfig,
  AturKasDriveSettings,
  KasTransaction,
} from '../types';

interface AturKasBackupViewProps {
  isOnline: boolean;
  user: User | null;
  hasToken: boolean;
  isLoggingIn: boolean;
  isSyncing: boolean;
  syncError: string | null;
  syncNotice: string | null;
  transactions: KasTransaction[];
  config: AturKasConfig;
  driveSettings: AturKasDriveSettings;
  driveFiles: DriveBackupFile[];
  isLoadingFiles: boolean;
  onGoogleLogin: () => void;
  onGoogleLogout: () => void;
  onToggleAutoBackup: (enable: boolean) => void;
  onManualBackup: () => Promise<void>;
  onRefreshFiles: () => Promise<void>;
  onRestoreFile: (file: DriveBackupFile) => Promise<void>;
  onDeleteFile: (file: DriveBackupFile) => Promise<void>;
}

type ConfirmAction =
  | { type: 'enable_auto' }
  | { type: 'overwrite_drive' }
  | { type: 'restore_drive'; file: DriveBackupFile }
  | { type: 'delete_drive'; file: DriveBackupFile }
  | null;

export const AturKasBackupView: React.FC<AturKasBackupViewProps> = ({
  isOnline,
  user,
  hasToken,
  isLoggingIn,
  isSyncing,
  syncError,
  syncNotice,
  transactions,
  driveSettings,
  driveFiles,
  isLoadingFiles,
  onGoogleLogin,
  onGoogleLogout,
  onToggleAutoBackup,
  onManualBackup,
  onRefreshFiles,
  onRestoreFile,
  onDeleteFile,
}) => {
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [domainCopied, setDomainCopied] = useState(false);
  const isNativeApk = Capacitor.isNativePlatform();

  const handleConfirm = async () => {
    if (!confirmAction) return;
    setIsBusy(true);
    try {
      if (confirmAction.type === 'enable_auto') {
        onToggleAutoBackup(true);
      } else if (confirmAction.type === 'overwrite_drive') {
        await onManualBackup();
      } else if (confirmAction.type === 'restore_drive') {
        await onRestoreFile(confirmAction.file);
      } else if (confirmAction.type === 'delete_drive') {
        await onDeleteFile(confirmAction.file);
      }
      setConfirmAction(null);
    } finally {
      setIsBusy(false);
    }
  };

  const getDialogText = () => {
    if (!confirmAction) {
      return {
        title: '',
        description: '',
        confirmLabel: 'Konfirmasi',
        destructive: false,
      };
    }
    switch (confirmAction.type) {
      case 'enable_auto':
        return {
          title: 'Simpan Persetujuan Auto-Backup Google Drive?',
          description:
            'Jika diaktifkan, AturKas akan menyinkronkan file aturkas-backup.json secara otomatis ke Google Drive saat online dan setelah validasi token akses.',
          confirmLabel: 'Setujui & Aktifkan',
          destructive: false,
        };
      case 'overwrite_drive':
        return {
          title: 'Timpa File aturkas-backup.json di Google Drive?',
          description: `Operasi ini akan memperbarui atau menimpa isi file aturkas-backup.json di Google Drive Anda dengan ${transactions.length} transaksi terbaru dari perangkat ini.`,
          confirmLabel: 'Ya, Perbarui Drive',
          destructive: false,
        };
      case 'restore_drive':
        return {
          title: 'Pulihkan Data AturKas dari Google Drive?',
          description: `Data lokal AturKas saat ini (${transactions.length} transaksi) akan diganti dengan isi file "${confirmAction.file.name}" dari Google Drive Anda.`,
          confirmLabel: 'Ya, Pulihkan Data',
          destructive: true,
        };
      case 'delete_drive':
        return {
          title: 'Hapus File aturkas-backup.json dari Google Drive?',
          description: `File "${confirmAction.file.name}" akan dihapus permanen dari Google Drive Anda. Data lokal di HP/browser tidak akan terhapus.`,
          confirmLabel: 'Hapus dari Drive',
          destructive: true,
        };
    }
  };

  const dialog = getDialogText();
  const hasExistingDriveFile =
    Boolean(driveSettings.driveFileId) ||
    driveFiles.some((f) => f.name === 'aturkas-backup.json');

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Backup Google Drive &amp; Paket APK Android
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Sinkronkan file <span className="font-mono">aturkas-backup.json</span>{' '}
            dengan penyegaran token otomatis, serta unduh proyek Android Kotlin
            Compose.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400">
          {isOnline ? (
            <>
              <Cloud className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>Online</span>
            </>
          ) : (
            <>
              <CloudOff className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              <span>Offline</span>
            </>
          )}
          {driveSettings.pendingSync && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-amber-700 dark:text-amber-400">
                Perubahan menunggu sinkronisasi
              </span>
            </>
          )}
        </div>
      </div>

      {syncError && (
        <div className="space-y-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
          <div>{syncError}</div>
          {!isNativeApk &&
            /unauthorized-domain|belum diizinkan/i.test(syncError) &&
            typeof window !== 'undefined' && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <code className="rounded bg-white/80 px-2 py-1 font-mono text-xs text-red-900 dark:bg-slate-900/80 dark:text-red-200">
                  {window.location.hostname}
                </code>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(
                        window.location.hostname
                      );
                      setDomainCopied(true);
                      window.setTimeout(() => setDomainCopied(false), 2000);
                    } catch {
                      // Abaikan
                    }
                  }}
                  className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-red-300 bg-white px-2.5 py-1 text-xs font-semibold text-red-800 hover:bg-red-100 dark:border-red-800 dark:bg-slate-900 dark:text-red-200"
                >
                  {domainCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Salin Domain
                    </>
                  )}
                </button>
              </div>
            )}
        </div>
      )}

      {syncNotice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300">
          {syncNotice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Google Drive Backup Card */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Google Drive (<span className="font-mono">aturkas-backup.json</span>)
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Sesi akun disimpan di perangkat (<span className="font-mono">browserLocalPersistence</span>)
                dengan validasi dan penyegaran token otomatis.
              </p>
            </div>
            {user && (
              <button
                type="button"
                onClick={onGoogleLogout}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <LogOut className="h-3.5 w-3.5" />
                Keluar Akun
              </button>
            )}
          </div>

          <div className="mt-5 border-t border-slate-100 pt-5 dark:border-slate-800">
            {!hasToken ? (
              <div className="space-y-4">
                {user && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
                    <div className="font-bold">
                      {user.displayName || 'Akun Google Tersimpan'} ({user.email})
                    </div>
                    <p className="mt-1">
                      Akun Google tetap tersimpan. Jika browser membatasi
                      penyegaran token senyap di latar belakang, ketuk tombol di
                      bawah sekali untuk menyambungkan kembali akses Drive.
                    </p>
                  </div>
                )}

                <button
                  type="button"
                  disabled={!isOnline || isLoggingIn}
                  onClick={onGoogleLogin}
                  className="gsi-material-button"
                >
                  <div className="gsi-material-button-state" />
                  <div className="gsi-material-button-content-wrapper">
                    <div className="gsi-material-button-icon">
                      <svg
                        version="1.1"
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 48 48"
                        style={{ display: 'block' }}
                      >
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                        <path fill="none" d="M0 0h48v48H0z" />
                      </svg>
                    </div>
                    <span className="gsi-material-button-contents">
                      {isLoggingIn
                        ? 'Menyambungkan...'
                        : user
                        ? 'Lanjutkan Akses Google Drive'
                        : 'Masuk dengan Google Drive'}
                    </span>
                  </div>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {user?.displayName || 'Google Drive Terhubung'}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-400">
                      {user?.email}
                    </div>
                  </div>
                  <div className="text-right text-xs text-slate-500 dark:text-slate-400">
                    <div>Terakhir Sinkron</div>
                    <div className="font-mono font-semibold text-slate-800 tabular-nums dark:text-slate-200">
                      {driveSettings.lastBackupAt
                        ? formatWaktuLengkap(driveSettings.lastBackupAt)
                        : 'Belum pernah'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Persetujuan Auto-Backup Otomatis
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                      Simpan &amp; sinkronkan perubahan AturKas otomatis saat
                      online.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={driveSettings.autoBackupConsent}
                    onClick={() => {
                      if (driveSettings.autoBackupConsent) {
                        onToggleAutoBackup(false);
                      } else {
                        setConfirmAction({ type: 'enable_auto' });
                      }
                    }}
                    className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                      driveSettings.autoBackupConsent
                        ? 'bg-blue-700'
                        : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                        driveSettings.autoBackupConsent
                          ? 'translate-x-6'
                          : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={!isOnline || isSyncing}
                    onClick={() => {
                      if (hasExistingDriveFile) {
                        setConfirmAction({ type: 'overwrite_drive' });
                      } else {
                        void onManualBackup();
                      }
                    }}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <FolderSync
                      className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`}
                    />
                    {isSyncing ? 'Menyinkronkan...' : 'Backup Sekarang'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Unduh Paket Android Kotlin & GitHub Actions ZIP + PWA */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <div className="flex items-center gap-2">
            <Package className="h-5 w-5 text-blue-700 dark:text-blue-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Unduh Proyek Android &amp; Workflow (.ZIP)
            </h2>
          </div>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Paket ini berisi source code lengkap proyek{' '}
            <strong>Android Kotlin &amp; Jetpack Compose Material 3</strong>{' '}
            (folder <span className="font-mono">android/</span>) beserta workflow{' '}
            <span className="font-mono">build-android-apk.yml</span> dan{' '}
            <span className="font-mono">deploy-web-pwa.yml</span> untuk GitHub
            Actions.
          </p>

          <a
            href={`${import.meta.env.BASE_URL || '/'}AturKas-Android-Workflow.zip`}
            download="AturKas-Android-Workflow.zip"
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-blue-700 dark:hover:bg-blue-800"
          >
            <Download className="h-4 w-4" />
            Unduh Paket Android + Workflow (.ZIP)
          </a>

          <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
              Instal Langsung Sebagai Aplikasi PWA di HP:
            </div>
            <PWAInstallButton variant="card" />
          </div>
        </div>
      </div>

      {/* Drive File History */}
      {hasToken && (
        <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                File Cadangan AturKas di Google Drive
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Menampilkan file <span className="font-mono">aturkas-backup.json</span>{' '}
                yang dibuat oleh aplikasi ini.
              </p>
            </div>
            <button
              type="button"
              disabled={!isOnline || isLoadingFiles}
              onClick={() => void onRefreshFiles()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoadingFiles ? 'animate-spin' : ''}`}
              />
              Muat Ulang
            </button>
          </div>

          {driveFiles.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              {isLoadingFiles
                ? 'Memuat daftar file aturkas-backup.json...'
                : 'Belum ada file aturkas-backup.json di Google Drive Anda.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {driveFiles.map((file) => (
                <div
                  key={file.id}
                  className="flex flex-col justify-between gap-3 px-6 py-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="truncate font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {file.name}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      Diperbarui {formatWaktuLengkap(file.modifiedTime)}
                      {file.size
                        ? ` · ${(Number(file.size) / 1024).toFixed(1)} KB`
                        : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={!isOnline}
                      onClick={() =>
                        setConfirmAction({ type: 'restore_drive', file })
                      }
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" />
                      Pulihkan
                    </button>
                    <button
                      type="button"
                      disabled={!isOnline}
                      onClick={() =>
                        setConfirmAction({ type: 'delete_drive', file })
                      }
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-red-400 dark:hover:bg-red-950/50 whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Hapus
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmAction !== null}
        title={dialog.title}
        description={dialog.description}
        confirmLabel={dialog.confirmLabel}
        destructive={dialog.destructive}
        isBusy={isBusy}
        onConfirm={handleConfirm}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
};
