import React, { useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import type { User } from 'firebase/auth';
import {
  Check,
  Cloud,
  CloudOff,
  Copy,
  Download,
  FileSpreadsheet,
  FolderSync,
  LogOut,
  Package,
  RefreshCw,
  RotateCcw,
  Share2,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AturKasBackupPayload,
  AturKasConfig,
  AturKasDriveSettings,
  KasTransaction,
} from '../aturkas/types';
import { formatWaktuLengkap } from '../lib/format';
import type {
  BackupPayload,
  DebtRecord,
  DriveBackupFile,
  ServiceReceipt,
  ServiceSchedule,
  ShopSettings,
  SparepartItem,
} from '../types/receipt';
import { ConfirmDialog } from './ConfirmDialog';
import { PWAInstallButton } from './PWAInstallButton';

interface BackupViewProps {
  isOnline: boolean;
  user: User | null;
  hasToken: boolean;
  isLoggingIn: boolean;
  isSyncing: boolean;
  syncError: string | null;
  syncNotice: string | null;
  receipts: ServiceReceipt[];
  spareparts: SparepartItem[];
  schedules?: ServiceSchedule[];
  debts?: DebtRecord[];
  pendingSyncCount: number;
  settings: ShopSettings;
  driveFiles: DriveBackupFile[];
  isLoadingFiles: boolean;
  aturKasTransactions?: KasTransaction[];
  aturKasConfig?: AturKasConfig;
  aturKasDriveSettings?: AturKasDriveSettings;
  aturKasDriveFiles?: DriveBackupFile[];
  onGoogleLogin: () => void;
  onGoogleLogout: () => void;
  onToggleAutoBackup: (enable: boolean) => void;
  onManualDriveBackup: () => Promise<void> | void;
  onCreateSnapshot: () => void;
  onRefreshDriveFiles: () => void;
  onRestoreFromDrive: (file: DriveBackupFile) => Promise<void>;
  onDeleteDriveFile: (file: DriveBackupFile) => Promise<void>;
  onRestoreAturKasFromDrive?: (file: DriveBackupFile) => Promise<void>;
  onDeleteAturKasDriveFile?: (file: DriveBackupFile) => Promise<void>;
  onImportLocalBackup: (payload: BackupPayload) => Promise<void>;
  onImportAturKasLocalBackup?: (payload: AturKasBackupPayload) => Promise<void>;
}

type ConfirmAction =
  | { type: 'enable_auto_unified' }
  | { type: 'overwrite_auto' }
  | { type: 'restore_drive'; file: DriveBackupFile; kind: 'nota' | 'kas' }
  | { type: 'delete_drive'; file: DriveBackupFile; kind: 'nota' | 'kas' }
  | { type: 'import_local'; payload: BackupPayload }
  | { type: 'import_local_kas'; payload: AturKasBackupPayload }
  | null;

export const BackupView: React.FC<BackupViewProps> = ({
  isOnline,
  user,
  hasToken,
  isLoggingIn,
  isSyncing,
  syncError,
  syncNotice,
  receipts,
  spareparts,
  schedules = [],
  debts = [],
  pendingSyncCount,
  settings,
  driveFiles,
  isLoadingFiles,
  aturKasTransactions = [],
  aturKasConfig,
  aturKasDriveSettings,
  aturKasDriveFiles = [],
  onGoogleLogin,
  onGoogleLogout,
  onToggleAutoBackup,
  onManualDriveBackup,
  onCreateSnapshot,
  onRefreshDriveFiles,
  onRestoreFromDrive,
  onDeleteDriveFile,
  onRestoreAturKasFromDrive,
  onDeleteAturKasDriveFile,
  onImportLocalBackup,
  onImportAturKasLocalBackup,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [isDialogBusy, setIsDialogBusy] = useState(false);
  const [domainCopied, setDomainCopied] = useState(false);

  const isNativeApk = Capacitor.isNativePlatform();

  const buildBackupJsonString = () => {
    const payload: BackupPayload = {
      app: 'AturKasServisNota',
      version: 2,
      exportedAt: new Date().toISOString(),
      settings,
      receipts,
      spareparts,
      schedules,
      debts,
      ...(aturKasConfig
        ? {
            aturkas: {
              config: aturKasConfig,
              transactions: aturKasTransactions,
            },
          }
        : {}),
    };
    return JSON.stringify(payload, null, 2);
  };

  const handleExportJson = () => {
    const jsonText = buildBackupJsonString();
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `AturKas-ServisNota-Backup-${dateStamp}.json`;
    const blob = new Blob([jsonText], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleShareBackupJson = async () => {
    setLocalError(null);
    const jsonText = buildBackupJsonString();
    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `AturKas-ServisNota-Backup-${dateStamp}.json`;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        const file = new File([jsonText], filename, {
          type: 'application/json',
        });
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: 'Backup AturKas & ServisNota',
            text: `Cadangan data ServisNota (${receipts.length} nota, ${debts.length} hutang) & AturKas (${aturKasTransactions.length} kas).`,
            files: [file],
          });
          return;
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
      }
    }
    handleExportJson();
  };

  const handleExportCsv = () => {
    const headers = [
      'No Nota',
      'Tanggal Masuk',
      'Pelanggan',
      'WhatsApp',
      'Kategori',
      'Perangkat',
      'No. Seri / Model',
      'Keluhan',
      'Diagnosa',
      'Status Servis',
      'Status Bayar',
      'Total Biaya',
      'DP',
      'Teknisi',
    ];

    const escapeCsv = (val: string | number) => {
      const s = String(val ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };

    const rows = receipts.map((r) => {
      const subtotal = r.items.reduce((s, it) => s + it.qty * it.price, 0);
      const total = Math.max(0, subtotal - (r.discount || 0));
      return [
        r.receiptNo,
        formatWaktuLengkap(r.createdAt),
        r.customerName,
        r.customerPhone,
        r.deviceCategory,
        r.deviceBrandModel,
        r.serialOrImei,
        r.complaint,
        r.diagnosis,
        r.status,
        r.paymentStatus,
        total,
        r.dpAmount,
        r.technicianName,
      ]
        .map(escapeCsv)
        .join(',');
    });

    const csvContent = [headers.map(escapeCsv).join(','), ...rows].join('\n');
    const blob = new Blob(['\uFEFF' + csvContent], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Laporan-ServisNota-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setLocalError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (parsed && Array.isArray(parsed.receipts)) {
        setConfirmAction({
          type: 'import_local',
          payload: parsed as unknown as BackupPayload,
        });
      } else if (parsed && Array.isArray(parsed.transactions)) {
        setConfirmAction({
          type: 'import_local_kas',
          payload: parsed as unknown as AturKasBackupPayload,
        });
      } else {
        throw new Error(
          'File JSON bukan format cadangan AturKas atau ServisNota.'
        );
      }
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Gagal membaca file backup.'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirm = async () => {
    if (!confirmAction) return;
    setIsDialogBusy(true);
    try {
      if (confirmAction.type === 'enable_auto_unified') {
        onToggleAutoBackup(true);
      } else if (confirmAction.type === 'overwrite_auto') {
        await onManualDriveBackup();
      } else if (confirmAction.type === 'restore_drive') {
        if (confirmAction.kind === 'kas') {
          await onRestoreAturKasFromDrive?.(confirmAction.file);
        } else {
          await onRestoreFromDrive(confirmAction.file);
        }
      } else if (confirmAction.type === 'delete_drive') {
        if (confirmAction.kind === 'kas') {
          await onDeleteAturKasDriveFile?.(confirmAction.file);
        } else {
          await onDeleteDriveFile(confirmAction.file);
        }
      } else if (confirmAction.type === 'import_local') {
        await onImportLocalBackup(confirmAction.payload);
      } else if (confirmAction.type === 'import_local_kas') {
        await onImportAturKasLocalBackup?.(confirmAction.payload);
      }
      setConfirmAction(null);
    } finally {
      setIsDialogBusy(false);
    }
  };

  const renderDialogCopy = () => {
    if (!confirmAction) {
      return {
        title: '',
        description: '',
        confirmLabel: 'Konfirmasi',
        destructive: false,
      };
    }
    switch (confirmAction.type) {
      case 'enable_auto_unified':
        return {
          title: 'Aktifkan Auto-Backup Terpadu (Nota & Keuangan)?',
          description:
            'Saat online, aplikasi otomatis mencadangkan Nota Servis, Jadwal, Stok, Kontak, Catatan Hutang, serta seluruh transaksi & rasio Keuangan AturKas dalam 1 sinkronisasi ke Google Drive Anda.',
          confirmLabel: 'Ya, Aktifkan',
          destructive: false,
        };
      case 'overwrite_auto':
        return {
          title: 'Perbarui Backup Terpadu di Google Drive?',
          description: `Operasi ini akan memperbarui 1 cadangan terpadu berisi Nota (${receipts.length} nota, ${schedules.length} jadwal, ${debts.length} hutang) dan Keuangan AturKas (${aturKasTransactions.length} transaksi kas) ke Google Drive Anda.`,
          confirmLabel: 'Perbarui Sekarang',
          destructive: false,
        };
      case 'restore_drive':
        return {
          title:
            confirmAction.kind === 'kas'
              ? 'Pulihkan Arsip Keuangan dari Google Drive?'
              : 'Pulihkan Cadangan Terpadu (Nota & Keuangan)?',
          description:
            confirmAction.kind === 'kas'
              ? `Data keuangan lokal AturKas saat ini (${aturKasTransactions.length} transaksi) akan diganti dengan isi file "${confirmAction.file.name}".`
              : `Data nota, jadwal, serta keuangan terpadu lokal saat ini (${receipts.length} nota & ${aturKasTransactions.length} kas) akan diperbarui dari file "${confirmAction.file.name}".`,
          confirmLabel: 'Pulihkan Data',
          destructive: true,
        };
      case 'delete_drive':
        return {
          title: 'Hapus File Backup di Google Drive?',
          description: `File "${confirmAction.file.name}" akan dihapus permanen dari Google Drive Anda. Data lokal di perangkat ini tetap aman.`,
          confirmLabel: 'Hapus dari Drive',
          destructive: true,
        };
      case 'import_local':
        return {
          title: 'Impor Cadangan JSON Lengkap?',
          description: `Data lokal saat ini akan diganti dengan ${confirmAction.payload.receipts.length} nota${
            confirmAction.payload.aturkas
              ? ` dan ${(confirmAction.payload.aturkas.transactions || []).length} transaksi kas`
              : ''
          } dari file yang Anda pilih.`,
          confirmLabel: 'Impor & Ganti Data',
          destructive: true,
        };
      case 'import_local_kas':
        return {
          title: 'Impor Cadangan JSON Keuangan (AturKas)?',
          description: `Data keuangan AturKas saat ini (${aturKasTransactions.length} transaksi) akan diganti dengan ${confirmAction.payload.transactions.length} transaksi dari file JSON.`,
          confirmLabel: 'Impor Keuangan',
          destructive: true,
        };
    }
  };

  const dialogCopy = renderDialogCopy();

  const combinedDriveFiles: Array<{
    file: DriveBackupFile;
    kind: 'nota' | 'kas';
    label: string;
  }> = [
    ...driveFiles.map((file) => ({
      file,
      kind: 'nota' as const,
      label: 'Nota & Keuangan (Terpadu)',
    })),
    ...aturKasDriveFiles
      .filter((kf) => !driveFiles.some((nf) => nf.id === kf.id))
      .map((file) => ({
        file,
        kind: 'kas' as const,
        label: 'Arsip Keuangan Lama',
      })),
  ].sort((a, b) =>
    (b.file.modifiedTime || '').localeCompare(a.file.modifiedTime || '')
  );

  const hasExistingDriveBackup =
    Boolean(settings.driveFileId) || combinedDriveFiles.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Backup &amp; Sinkronisasi
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Satu pusat cadangan untuk seluruh Nota, Jadwal Servis, Pengeluaran
            Harian, Keuangan AturKas, serta paket APK Android.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400">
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
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            {pendingSyncCount + (aturKasDriveSettings?.pendingSync ? 1 : 0)}{' '}
            tunggu sync
          </span>
        </div>
      </div>

      {(syncError || localError) && (
        <div className="space-y-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
          <div>{syncError || localError}</div>
          {!isNativeApk &&
            syncError &&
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
                    await navigator.clipboard.writeText(window.location.hostname);
                    setDomainCopied(true);
                    window.setTimeout(() => setDomainCopied(false), 2000);
                  } catch {
                    // Abaikan jika clipboard ditolak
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

      {/* Google Drive Unified Backup & Local Export/APK Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Google Drive Terpadu (Nota &amp; Keuangan)
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Menyimpan Nota Servis, Jadwal, Stok, dan seluruh Keuangan
                AturKas menjadi 1 file auto-backup di akun Google Drive Anda.
              </p>
            </div>
            {user && (
              <button
                type="button"
                onClick={onGoogleLogout}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <LogOut className="h-4 w-4" />
                Keluar Akun
              </button>
            )}
          </div>

          <div className="mt-5 border-t border-slate-100 pt-5 dark:border-slate-800">
            {!hasToken ? (
              <div className="space-y-4">
                {user && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 dark:border-amber-900/60 dark:bg-amber-950/50">
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {user.displayName || 'Akun Google Tersimpan'}
                    </div>
                    <div className="text-xs text-slate-700 dark:text-slate-300">
                      {user.email}
                    </div>
                    <p className="mt-1 text-xs text-amber-900 dark:text-amber-200">
                      Akun tersimpan. Ketuk tombol di bawah sekali untuk
                      melanjutkan izin auto-backup Google Drive.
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
                        ? 'Menghubungkan...'
                        : user
                        ? 'Lanjutkan Sinkronisasi Drive'
                        : 'Masuk dengan Google Drive'}
                    </span>
                  </div>
                </button>
                {!isOnline && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Anda sedang offline. Sambungkan internet untuk melanjutkan
                    sinkronisasi Google Drive.
                  </p>
                )}
                {isNativeApk && (
                  <div className="rounded-lg border border-blue-200 bg-blue-50/80 p-3.5 text-xs leading-relaxed text-blue-950 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-100">
                    <div className="font-bold">
                      Catatan Login Google Drive di Aplikasi .APK Android
                    </div>
                    <p className="mt-1">
                      Aplikasi <span className="font-mono">.APK</span> berjalan
                      offline di WebView Android (<span className="font-mono">localhost</span>),
                      sehingga Google memblokir jendela login OAuth langsung di
                      dalam APK.
                    </p>
                    <ul className="mt-2 space-y-1">
                      <li>
                        • <strong>Simpan ke Drive dari APK:</strong> gunakan
                        tombol <strong>Bagikan / Simpan ke Drive HP (.JSON)</strong>{' '}
                        di sebelah kanan untuk menyimpan file cadangan langsung
                        ke aplikasi Google Drive atau WhatsApp.
                      </li>
                      <li>
                        • <strong>Sync Google Drive Otomatis:</strong> buka
                        versi Web PWA di <strong>Google Chrome</strong> (link
                        Publish / GitHub Pages) lalu pilih <strong>Instal Aplikasi</strong>.
                      </li>
                    </ul>
                  </div>
                )}
                {!isNativeApk &&
                  typeof window !== 'undefined' &&
                  window.location.hostname !== 'localhost' &&
                  !window.location.hostname.includes('ais-') && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        Login Google di Domain Hosting Eksternal
                      </div>
                      <p className="mt-1">
                        Agar popup login Google tidak ditolak atau menampilkan{' '}
                        <span className="font-mono">invalid action</span>,
                        pastikan domain berikut sudah didaftarkan di{' '}
                        <strong>Firebase Console → Authentication → Settings → Authorized domains</strong>:
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <code className="rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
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
                              window.setTimeout(
                                () => setDomainCopied(false),
                                2000
                              );
                            } catch {
                              // Abaikan
                            }
                          }}
                          className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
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
                    </div>
                  )}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {user?.displayName || 'Akun Google Terhubung'}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-400">
                      {user?.email}
                    </div>
                  </div>
                  <div className="text-right text-xs text-slate-500 dark:text-slate-400">
                    <div>Backup Terakhir</div>
                    <div className="font-mono font-semibold text-slate-800 tabular-nums dark:text-slate-200">
                      {settings.lastBackupAt
                        ? formatWaktuLengkap(settings.lastBackupAt)
                        : aturKasDriveSettings?.lastBackupAt
                        ? formatWaktuLengkap(aturKasDriveSettings.lastBackupAt)
                        : 'Belum pernah'}
                    </div>
                  </div>
                </div>

                {/* Toggle Auto-Backup Terpadu (Nota & Keuangan) */}
                <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 p-3.5 dark:border-slate-800">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Auto-Backup Terpadu (Nota &amp; Keuangan)
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                      Otomatis sinkronkan Nota Servis, Jadwal, Stok, dan Buku
                      Kas Keuangan dalam 1 file saat online.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.autoBackupEnabled}
                    onClick={() => {
                      if (settings.autoBackupEnabled) {
                        onToggleAutoBackup(false);
                      } else {
                        setConfirmAction({ type: 'enable_auto_unified' });
                      }
                    }}
                    className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                      settings.autoBackupEnabled
                        ? 'bg-blue-700'
                        : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                        settings.autoBackupEnabled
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
                      if (hasExistingDriveBackup) {
                        setConfirmAction({ type: 'overwrite_auto' });
                      } else {
                        void onManualDriveBackup();
                      }
                    }}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <FolderSync
                      className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`}
                    />
                    {isSyncing ? 'Menyinkronkan...' : 'Backup Terpadu Sekarang'}
                  </button>

                  <button
                    type="button"
                    disabled={!isOnline || isSyncing}
                    onClick={onCreateSnapshot}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    <Upload className="h-4 w-4" />
                    Buat Snapshot Terpadu
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Offline Local Export / Import + Android ZIP + PWA */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Cadangan Lokal &amp; Aplikasi Android
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Ekspor satu file lengkap untuk seluruh data (offline) atau unduh
              proyek APK Android.
            </p>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => void handleShareBackupJson()}
              className="flex min-h-[44px] w-full items-center justify-between rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800"
            >
              <span className="flex items-center gap-2.5">
                <Share2 className="h-4 w-4 shrink-0" />
                Bagikan / Simpan ke Drive HP (.JSON)
              </span>
              <span className="font-mono text-xs text-blue-100 tabular-nums">
                {receipts.length} nota · {debts.length} hutang · {aturKasTransactions.length} kas
              </span>
            </button>

            <button
              type="button"
              onClick={handleExportJson}
              className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <span className="flex items-center gap-2.5">
                <Download className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                Unduh Backup Lengkap (.JSON)
              </span>
              <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                File lokal
              </span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <span className="flex items-center gap-2.5">
                <FileSpreadsheet className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                Unduh Rekap Nota Excel (.CSV)
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Spreadsheet
              </span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <span className="flex items-center gap-2.5">
                <Upload className="h-4 w-4 text-slate-700 dark:text-slate-300" />
                Impor File Backup (.JSON)
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Pulihkan lokal
              </span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>

          <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <a
              href={`${import.meta.env.BASE_URL || '/'}AturKas-ServisNota-Full.zip`}
              download="AturKas-ServisNota-Full.zip"
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <Download className="h-4 w-4" />
              Unduh Kode Aplikasi Lengkap + HTML (.ZIP)
            </a>
            <a
              href={`${import.meta.env.BASE_URL || '/'}AturKas-Android-Workflow.zip`}
              download="AturKas-Android-Workflow.zip"
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700"
            >
              <Package className="h-4 w-4" />
              Unduh Paket Proyek Android + Workflow (.ZIP)
            </a>
            <PWAInstallButton variant="card" />
          </div>
        </div>
      </div>

      {/* Unified Drive File History */}
      {hasToken && (
        <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Riwayat File Cadangan di Google Drive
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Menampilkan cadangan Nota &amp; Jadwal serta Keuangan AturKas di
                Google Drive Anda.
              </p>
            </div>
            <button
              type="button"
              disabled={!isOnline || isLoadingFiles}
              onClick={onRefreshDriveFiles}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoadingFiles ? 'animate-spin' : ''}`}
              />
              Muat Ulang
            </button>
          </div>

          {combinedDriveFiles.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              {isLoadingFiles
                ? 'Memuat daftar file dari Google Drive...'
                : 'Belum ada file cadangan di Google Drive Anda.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {combinedDriveFiles.map(({ file, kind, label }) => (
                <div
                  key={file.id}
                  className="flex flex-col justify-between gap-3 px-6 py-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="truncate font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {file.name}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      {label}
                      {' · '}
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
                        setConfirmAction({
                          type: 'restore_drive',
                          file,
                          kind,
                        })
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
                        setConfirmAction({
                          type: 'delete_drive',
                          file,
                          kind,
                        })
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
        title={dialogCopy.title}
        description={dialogCopy.description}
        confirmLabel={dialogCopy.confirmLabel}
        destructive={dialogCopy.destructive}
        isBusy={isDialogBusy}
        onConfirm={handleConfirm}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
};
