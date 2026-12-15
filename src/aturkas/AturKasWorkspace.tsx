import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { BookOpen, CalendarCheck2, LayoutDashboard, PieChart as PieChartIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { DriveAuthExpiredError } from '../lib/googleDrive';
import { generateId } from '../lib/id';
import { markModelsDirty, type DirtyModelKey } from '../lib/syncDirtyState';
import type { DriveBackupFile, ServiceReceipt } from '../types/receipt';
import { AturKasAllocationSimView } from './components/AturKasAllocationSimView';
import { AturKasBackupView } from './components/AturKasBackupView';
import { AturKasDailyView } from './components/AturKasDailyView';
import { AturKasLedgerView } from './components/AturKasLedgerView';
import { AturKasMonthlyCloseModal } from './components/AturKasMonthlyCloseModal';
import { AturKasMonthlyCloseView } from './components/AturKasMonthlyCloseView';
import { AturKasSummaryView } from './components/AturKasSummaryView';
import { AturKasTxModal } from './components/AturKasTxModal';
import {
  deleteAturKasBackupFromDrive,
  downloadAturKasBackupFromDrive,
  listAturKasDriveFiles,
  uploadAturKasBackupToDrive,
} from './driveSync';
import {
  buildMonthlyClosingRecord,
  computeMonthlyBookPreview,
  getCurrentMonthIso,
  getPreviousMonthIso,
  isMonthClosed,
  loadAturKasConfig,
  loadAturKasDriveSettings,
  loadAturKasTransactions,
  normalizeAturKasConfig,
  reconcileClosedBooksCascade,
  saveAturKasConfig,
  saveAturKasDriveSettings,
  saveAturKasTransactions,
} from './storage';
import type {
  AturKasBackupPayload,
  AturKasConfig,
  AturKasDriveSettings,
  KasTransaction,
  TransactionCategory,
  TransactionType,
} from './types';

export type AturKasTab =
  | 'ringkasan'
  | 'harian'
  | 'kas'
  | 'alokasi'
  | 'tutup-buku'
  | 'backup';

interface AturKasWorkspaceProps {
  activeTab: AturKasTab;
  onChangeTab: (tab: AturKasTab) => void;
  isOnline: boolean;
  user: User | null;
  hasToken: boolean;
  isLoggingIn: boolean;
  onGoogleLogin: () => Promise<void>;
  onGoogleLogout: () => Promise<void>;
  onEnsureValidToken: () => Promise<string | null>;
  onClearExpiredToken: () => void;
  serviceReceipts: ServiceReceipt[];
  externalAddSignal: number;
  unifiedAutoBackupEnabled?: boolean;
}

export const AturKasWorkspace: React.FC<AturKasWorkspaceProps> = ({
  activeTab,
  onChangeTab,
  isOnline,
  user,
  hasToken,
  isLoggingIn,
  onGoogleLogin,
  onGoogleLogout,
  onEnsureValidToken,
  onClearExpiredToken,
  serviceReceipts,
  externalAddSignal,
  unifiedAutoBackupEnabled = false,
}) => {
  const [transactions, setTransactions] = useState<KasTransaction[]>(() =>
    loadAturKasTransactions()
  );
  const [config, setConfig] = useState<AturKasConfig>(() =>
    loadAturKasConfig()
  );
  const [driveSettings, setDriveSettings] = useState<AturKasDriveSettings>(() =>
    loadAturKasDriveSettings()
  );
  const [selectedPeriod, setSelectedPeriod] = useState<string>(() =>
    getCurrentMonthIso()
  );
  const [closeModalMonth, setCloseModalMonth] = useState<string | null>(null);

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<KasTransaction | null>(null);
  const [presetType, setPresetType] = useState<TransactionType>('pengeluaran');
  const [presetCategory, setPresetCategory] =
    useState<TransactionCategory>('belanja');
  const [presetTitle, setPresetTitle] = useState('');

  const [driveFiles, setDriveFiles] = useState<DriveBackupFile[]>([]);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const lastAddSignalRef = useRef(externalAddSignal);
  const autoSyncAttemptedRef = useRef(false);
  const isInternalCommitRef = useRef(false);

  const TAB_ORDER: Record<AturKasTab, number> = {
    ringkasan: 0,
    harian: 1,
    kas: 2,
    alokasi: 3,
    'tutup-buku': 4,
    backup: 5,
  };
  const [prevTab, setPrevTab] = useState<AturKasTab>(activeTab);
  const [tabDirection, setTabDirection] = useState<number>(1);
  if (activeTab !== prevTab) {
    setPrevTab(activeTab);
    setTabDirection(TAB_ORDER[activeTab] >= TAB_ORDER[prevTab] ? 1 : -1);
  }

  // Buka modal tambah transaksi saat tombol "+ Catat Kas" di header diklik
  useEffect(() => {
    if (externalAddSignal !== lastAddSignalRef.current) {
      lastAddSignalRef.current = externalAddSignal;
      setEditingTx(null);
      setPresetType('pengeluaran');
      setPresetCategory('belanja');
      setPresetTitle('');
      setTxModalOpen(true);
    }
  }, [externalAddSignal]);

  // Sinkronkan transaksi, config, & status sync jika ada pembaruan eksternal (misal ServisNota atau Restore Backup)
  useEffect(() => {
    const handleExternalUpdate = () => {
      if (isInternalCommitRef.current) return;
      setTransactions(loadAturKasTransactions());
      setConfig(loadAturKasConfig());
      setDriveSettings(loadAturKasDriveSettings());
    };
    window.addEventListener('aturkas:external-update', handleExternalUpdate);
    return () =>
      window.removeEventListener('aturkas:external-update', handleExternalUpdate);
  }, []);

  const refreshAturKasFiles = useCallback(async () => {
    if (!navigator.onLine) return;
    const token = await onEnsureValidToken();
    if (!token) return;
    setIsLoadingFiles(true);
    try {
      const files = await listAturKasDriveFiles(token);
      setDriveFiles(files);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        onClearExpiredToken();
      }
      setSyncError(
        err instanceof Error
          ? err.message
          : 'Gagal memuat file aturkas-backup.json dari Google Drive.'
      );
    } finally {
      setIsLoadingFiles(false);
    }
  }, [onEnsureValidToken, onClearExpiredToken]);

  useEffect(() => {
    if (activeTab === 'backup' && hasToken && isOnline) {
      void refreshAturKasFiles();
    }
  }, [activeTab, hasToken, isOnline, refreshAturKasFiles]);

  const performDriveBackup = useCallback(
    async (
      nextTxs: KasTransaction[],
      nextConfig: AturKasConfig,
      currentDriveSettings: AturKasDriveSettings
    ) => {
      if (!navigator.onLine) return;
      const token = await onEnsureValidToken();
      if (!token) {
        const queued: AturKasDriveSettings = {
          ...currentDriveSettings,
          pendingSync: true,
        };
        saveAturKasDriveSettings(queued);
        setDriveSettings(queued);
        setSyncError(
          'Token Google Drive perlu disambungkan ulang agar sinkronisasi otomatis bisa berjalan.'
        );
        return;
      }

      setIsSyncing(true);
      setSyncError(null);
      try {
        const payload: AturKasBackupPayload = {
          app: 'AturKas',
          version: 1,
          exportedAt: new Date().toISOString(),
          config: nextConfig,
          transactions: nextTxs,
        };
        const fileId = await uploadAturKasBackupToDrive(
          token,
          payload,
          currentDriveSettings.driveFileId
        );
        const updatedSettings: AturKasDriveSettings = {
          ...currentDriveSettings,
          driveFileId: fileId,
          lastBackupAt: new Date().toISOString(),
          pendingSync: false,
        };
        saveAturKasDriveSettings(updatedSettings);
        setDriveSettings(updatedSettings);
        setSyncNotice(
          `File aturkas-backup.json berhasil disinkronkan (${nextTxs.length} transaksi).`
        );
        const files = await listAturKasDriveFiles(token);
        setDriveFiles(files);
      } catch (err) {
        if (err instanceof DriveAuthExpiredError) {
          onClearExpiredToken();
        }
        setSyncError(
          err instanceof Error
            ? err.message
            : 'Gagal menyinkronkan aturkas-backup.json ke Google Drive.'
        );
      } finally {
        setIsSyncing(false);
      }
    },
    [onEnsureValidToken, onClearExpiredToken]
  );

  // Perubahan kas dicatat ke dirty-state & antrean pendingSync agar ikut dalam 1 auto-backup terpadu di App.tsx
  const commitDataChange = (
    nextTxs: KasTransaction[],
    nextConfig: AturKasConfig
  ) => {
    const changedModels: DirtyModelKey[] = [];
    if (nextTxs !== transactions) changedModels.push('kasTransactions');
    if (nextConfig !== config) changedModels.push('kasConfig');
    if (changedModels.length === 0) {
      changedModels.push('kasTransactions', 'kasConfig');
    }
    markModelsDirty(changedModels);

    saveAturKasTransactions(nextTxs);
    saveAturKasConfig(nextConfig);
    setTransactions(nextTxs);
    setConfig(nextConfig);

    const autoSyncActive =
      unifiedAutoBackupEnabled || driveSettings.autoBackupConsent;
    if (autoSyncActive) {
      autoSyncAttemptedRef.current = false;
      const marked: AturKasDriveSettings = {
        ...driveSettings,
        autoBackupConsent: autoSyncActive,
        pendingSync: true,
      };
      saveAturKasDriveSettings(marked);
      setDriveSettings(marked);
    }

    if (typeof window !== 'undefined') {
      isInternalCommitRef.current = true;
      try {
        window.dispatchEvent(new CustomEvent('aturkas:external-update'));
      } finally {
        isInternalCommitRef.current = false;
      }
    }
  };

  const handleSaveTx = (tx: KasTransaction) => {
    const existingTx = transactions.find((item) => item.id === tx.id);
    if (
      isMonthClosed(config, tx.date) ||
      (existingTx && isMonthClosed(config, existingTx.date))
    ) {
      return;
    }
    const nextTxs = existingTx
      ? transactions.map((item) => (item.id === tx.id ? tx : item))
      : [tx, ...transactions];
    commitDataChange(nextTxs, config);
    setTxModalOpen(false);
    setEditingTx(null);
  };

  const handleDeleteTx = (id: string) => {
    const existingTx = transactions.find((t) => t.id === id);
    if (existingTx && isMonthClosed(config, existingTx.date)) {
      return;
    }
    const nextTxs = transactions.filter((t) => t.id !== id);
    commitDataChange(nextTxs, config);
  };

  const handleSaveConfig = (nextConfig: AturKasConfig) => {
    commitDataChange(transactions, nextConfig);
  };

  const handleConfirmCloseMonth = ({
    month,
    carryOverToNextMonth,
    notes,
  }: {
    month: string;
    carryOverToNextMonth: boolean;
    notes: string;
  }) => {
    const record = buildMonthlyClosingRecord(month, transactions, config, {
      carryOverToNextMonth,
      notes,
    });
    const existingClosings = config.monthlyClosings ?? [];
    const nextClosings = [
      record,
      ...existingClosings.filter((c) => c.month !== record.month),
    ].sort((a, b) => b.month.localeCompare(a.month));
    const nextConfig = reconcileClosedBooksCascade({
      ...config,
      monthlyClosings: nextClosings,
    });
    commitDataChange(transactions, nextConfig);
    setCloseModalMonth(null);
  };

  const handleReopenMonth = (month: string) => {
    const existingClosings = config.monthlyClosings ?? [];
    const nextClosings = existingClosings.filter((c) => c.month !== month);
    const nextConfig = reconcileClosedBooksCascade({
      ...config,
      monthlyClosings: nextClosings,
    });
    commitDataChange(transactions, nextConfig);
  };

  const handleCloseAllPastMonths = (months: string[]) => {
    const sorted = [...months].sort((a, b) => a.localeCompare(b));
    let workingConfig = config;
    for (const ym of sorted) {
      if (isMonthClosed(workingConfig, ym)) continue;
      const preview = computeMonthlyBookPreview(ym, transactions, workingConfig);
      const record = buildMonthlyClosingRecord(ym, transactions, workingConfig, {
        carryOverToNextMonth: preview.closingBalance > 0,
        notes: 'Tutup buku berurutan',
      });
      const existingClosings = workingConfig.monthlyClosings ?? [];
      workingConfig = reconcileClosedBooksCascade({
        ...workingConfig,
        monthlyClosings: [
          record,
          ...existingClosings.filter((c) => c.month !== record.month),
        ],
      });
    }
    commitDataChange(transactions, workingConfig);
  };

  const handleImportServisIncome = (newTxs: KasTransaction[]) => {
    if (newTxs.length === 0) return;
    const nextTxs = [...newTxs, ...transactions];
    commitDataChange(nextTxs, config);
  };

  const handleImportJsonBackup = (payload: AturKasBackupPayload) => {
    const nextTxs = Array.isArray(payload.transactions)
      ? payload.transactions
      : transactions;
    const nextConfig = payload.config
      ? normalizeAturKasConfig(payload.config)
      : config;
    commitDataChange(nextTxs, nextConfig);
    onChangeTab('ringkasan');
  };

  const handleToggleAutoBackup = (enable: boolean) => {
    autoSyncAttemptedRef.current = false;
    const nextDrive: AturKasDriveSettings = {
      ...driveSettings,
      autoBackupConsent: enable,
      pendingSync: enable ? true : driveSettings.pendingSync,
    };
    saveAturKasDriveSettings(nextDrive);
    setDriveSettings(nextDrive);
    if (enable && isOnline && user) {
      void performDriveBackup(transactions, config, nextDrive);
    }
  };

  const handleRestoreFromDrive = async (file: DriveBackupFile) => {
    const token = await onEnsureValidToken();
    if (!token) {
      setSyncError('Silakan sambungkan akses Google Drive terlebih dahulu.');
      return;
    }
    setSyncError(null);
    try {
      const payload = await downloadAturKasBackupFromDrive(token, file.id);
      const nextTxs = Array.isArray(payload.transactions)
        ? payload.transactions
        : [];
      const nextConfig = payload.config
        ? normalizeAturKasConfig(payload.config)
        : config;
      saveAturKasTransactions(nextTxs);
      saveAturKasConfig(nextConfig);
      setTransactions(nextTxs);
      setConfig(nextConfig);

      const updatedSettings: AturKasDriveSettings = {
        ...driveSettings,
        driveFileId: file.id,
        lastBackupAt: new Date().toISOString(),
        pendingSync: false,
      };
      saveAturKasDriveSettings(updatedSettings);
      setDriveSettings(updatedSettings);
      setSyncNotice(
        `Berhasil memulihkan ${nextTxs.length} transaksi AturKas dari Google Drive.`
      );
      onChangeTab('ringkasan');
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        onClearExpiredToken();
      }
      setSyncError(
        err instanceof Error
          ? err.message
          : 'Gagal memulihkan aturkas-backup.json dari Google Drive.'
      );
    }
  };

  const handleDeleteFromDrive = async (file: DriveBackupFile) => {
    const token = await onEnsureValidToken();
    if (!token) {
      setSyncError('Silakan sambungkan akses Google Drive terlebih dahulu.');
      return;
    }
    setSyncError(null);
    try {
      await deleteAturKasBackupFromDrive(token, file.id);
      setDriveFiles((prev) => prev.filter((f) => f.id !== file.id));
      if (driveSettings.driveFileId === file.id) {
        const cleared: AturKasDriveSettings = {
          ...driveSettings,
          driveFileId: null,
        };
        saveAturKasDriveSettings(cleared);
        setDriveSettings(cleared);
      }
      setSyncNotice(`File "${file.name}" dihapus dari Google Drive.`);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        onClearExpiredToken();
      }
      setSyncError(
        err instanceof Error
          ? err.message
          : 'Gagal menghapus aturkas-backup.json di Google Drive.'
      );
    }
  };

  const handleSeedSampleData = () => {
    const ymNow = getCurrentMonthIso();
    const ymPrev = getPreviousMonthIso(ymNow);
    const ymTwoPrev = getPreviousMonthIso(ymPrev);
    const nowIso = new Date().toISOString();

    const samples: KasTransaction[] = [
      {
        id: generateId(),
        date: `${ymNow}-01`,
        type: 'pemasukan',
        category: 'pemasukan_umum',
        title: 'Pendapatan Bulanan & Hasil Usaha',
        amount: 7500000,
        notes: 'Pemasukan utama keluarga bulan ini',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: generateId(),
        date: `${ymNow}-02`,
        type: 'pengeluaran',
        category: 'tabungan',
        title: 'Setoran Tabungan Keluarga',
        amount: 1500000,
        notes: 'Transfer ke rekening tabungan rencana',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: generateId(),
        date: `${ymNow}-03`,
        type: 'pengeluaran',
        category: 'istri',
        title: 'Penyaluran Jatah Istri',
        amount: 1500000,
        notes: 'Belanja & pegangan bulanan istri',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: generateId(),
        date: `${ymNow}-04`,
        type: 'pengeluaran',
        category: 'belanja',
        title: 'Belanja Sembako & Kebutuhan Dapur',
        amount: 1850000,
        notes: 'Beras, minyak, lauk, listrik & air',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: generateId(),
        date: `${ymNow}-05`,
        type: 'pengeluaran',
        category: 'uangJalan',
        dailyTag: 'Bensin',
        title: 'BBM & Uang Jalan Harian',
        amount: 650000,
        notes: 'Operasional transport minggu 1-2',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: generateId(),
        date: `${ymNow}-06`,
        type: 'pengeluaran',
        category: 'bank',
        dailyTag: 'Cicilan Bank',
        title: 'Cicilan Bank Bulan Ini',
        amount: 750000,
        notes: 'Angsuran bulanan bank',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: generateId(),
        date: `${ymNow}-07`,
        type: 'pengeluaran',
        category: 'mekar',
        dailyTag: 'Setoran Mekar',
        title: 'Setoran Mingguan Mekar (Minggu 1)',
        amount: 185000,
        notes: 'Angsuran mingguan Mekar',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: generateId(),
        date: `${ymNow}-08`,
        type: 'pengeluaran',
        category: 'zakat',
        title: 'Penyaluran Zakat & Infak',
        amount: 187500,
        notes: 'Zakat 2,5% disalurkan ke lembaga amil',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: generateId(),
        date: `${ymPrev}-01`,
        type: 'pemasukan',
        category: 'pemasukan_umum',
        title: 'Pendapatan Bulan Lalu',
        amount: 6800000,
        notes: 'Rekap bulan sebelumnya',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: generateId(),
        date: `${ymPrev}-08`,
        type: 'pengeluaran',
        category: 'belanja',
        title: 'Belanja Keluarga Bulan Lalu',
        amount: 2650000,
        notes: 'Kebutuhan rumah tangga lengkap',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: generateId(),
        date: `${ymPrev}-10`,
        type: 'pengeluaran',
        category: 'tabungan',
        title: 'Tabungan Bulan Lalu',
        amount: 1360000,
        notes: 'Dana darurat',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: generateId(),
        date: `${ymTwoPrev}-01`,
        type: 'pemasukan',
        category: 'pemasukan_umum',
        title: 'Pendapatan 2 Bulan Lalu',
        amount: 6200000,
        notes: 'Rekap pemasukan',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: generateId(),
        date: `${ymTwoPrev}-12`,
        type: 'pengeluaran',
        category: 'belanja',
        title: 'Belanja & Operasional',
        amount: 3100000,
        notes: 'Pengeluaran rutin keluarga',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ];

    commitDataChange(samples, config);
  };

  return (
    <>
      {activeTab !== 'harian' && (
        <div
          role="tablist"
          aria-label="Navigasi AturKas"
          className="mb-4 flex items-center gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900"
        >
          {(
            [
              {
                key: 'ringkasan' as const,
                label: 'Ringkasan',
                Icon: LayoutDashboard,
              },
              {
                key: 'kas' as const,
                label: `Buku Kas (${transactions.length})`,
                Icon: BookOpen,
              },
              {
                key: 'alokasi' as const,
                label: 'Alokasi & Persentase',
                Icon: PieChartIcon,
              },
              {
                key: 'tutup-buku' as const,
                label: 'Tutup Buku',
                Icon: CalendarCheck2,
              },
            ] as const
          ).map(({ key, label, Icon }) => {
            const selected = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onChangeTab(key)}
                className={`relative inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  selected
                    ? 'text-white'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                }`}
              >
                {selected && (
                  <motion.span
                    layoutId="aturkas-active-subtab"
                    transition={{
                      type: 'spring',
                      stiffness: 480,
                      damping: 36,
                    }}
                    className="absolute inset-0 rounded-lg bg-blue-700"
                  />
                )}
                <Icon className="relative z-10 h-3.5 w-3.5" />
                <span className="relative z-10">{label}</span>
              </button>
            );
          })}
        </div>
      )}

      <AnimatePresence mode="wait" initial={false} custom={tabDirection}>
        <motion.div
          key={activeTab}
          custom={tabDirection}
          initial={{ opacity: 0, x: tabDirection * 14 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: tabDirection * -10 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        >
          {activeTab === 'ringkasan' && (
            <AturKasSummaryView
              transactions={transactions}
              config={config}
              selectedPeriod={selectedPeriod}
              onChangePeriod={setSelectedPeriod}
              onQuickAction={(type, category, defaultTitle) => {
                setEditingTx(null);
                setPresetType(type);
                setPresetCategory(category);
                setPresetTitle(defaultTitle);
                setTxModalOpen(true);
              }}
              onEditTx={(tx) => {
                setEditingTx(tx);
                setTxModalOpen(true);
              }}
              onDeleteTx={handleDeleteTx}
              onOpenDaily={() => onChangeTab('harian')}
              onOpenLedger={() => onChangeTab('kas')}
              onOpenAllocation={() => onChangeTab('alokasi')}
              onOpenCloseBook={(month) => setCloseModalMonth(month)}
              onOpenMonthlyCloseTab={() => onChangeTab('tutup-buku')}
              onSeedSampleData={handleSeedSampleData}
            />
          )}

          {activeTab === 'harian' && (
            <AturKasDailyView
              transactions={transactions}
              config={config}
              onSaveTx={handleSaveTx}
              onEditTx={(tx) => {
                setEditingTx(tx);
                setTxModalOpen(true);
              }}
              onDeleteTx={handleDeleteTx}
            />
          )}

          {activeTab === 'kas' && (
            <AturKasLedgerView
              transactions={transactions}
              config={config}
              serviceReceipts={serviceReceipts}
              selectedPeriod={selectedPeriod}
              onChangePeriod={setSelectedPeriod}
              onAddTx={() => {
                setEditingTx(null);
                setPresetType('pengeluaran');
                setPresetCategory('belanja');
                setPresetTitle('');
                setTxModalOpen(true);
              }}
              onEditTx={(tx) => {
                setEditingTx(tx);
                setTxModalOpen(true);
              }}
              onDeleteTx={handleDeleteTx}
              onImportServisIncome={handleImportServisIncome}
              onImportJsonBackup={handleImportJsonBackup}
            />
          )}

          {activeTab === 'alokasi' && (
            <AturKasAllocationSimView
              config={config}
              onSaveConfig={handleSaveConfig}
            />
          )}

          {activeTab === 'tutup-buku' && (
            <AturKasMonthlyCloseView
              transactions={transactions}
              config={config}
              onOpenCloseModal={(month) => setCloseModalMonth(month)}
              onCloseAllPastMonths={handleCloseAllPastMonths}
              onReopenMonth={handleReopenMonth}
              onSelectMonthInSummary={(month) => {
                setSelectedPeriod(month);
                onChangeTab('ringkasan');
              }}
            />
          )}

          {activeTab === 'backup' && (
            <AturKasBackupView
              isOnline={isOnline}
              user={user}
              hasToken={hasToken}
              isLoggingIn={isLoggingIn}
              isSyncing={isSyncing}
              syncError={syncError}
              syncNotice={syncNotice}
              transactions={transactions}
              config={config}
              driveSettings={driveSettings}
              driveFiles={driveFiles}
              isLoadingFiles={isLoadingFiles}
              onGoogleLogin={onGoogleLogin}
              onGoogleLogout={onGoogleLogout}
              onToggleAutoBackup={handleToggleAutoBackup}
              onManualBackup={() =>
                performDriveBackup(transactions, config, driveSettings)
              }
              onRefreshFiles={refreshAturKasFiles}
              onRestoreFile={handleRestoreFromDrive}
              onDeleteFile={handleDeleteFromDrive}
            />
          )}
        </motion.div>
      </AnimatePresence>

      <AturKasTxModal
        open={txModalOpen}
        config={config}
        initialTx={editingTx}
        presetType={presetType}
        presetCategory={presetCategory}
        presetTitle={presetTitle}
        onSave={handleSaveTx}
        onClose={() => {
          setTxModalOpen(false);
          setEditingTx(null);
        }}
      />

      <AturKasMonthlyCloseModal
        open={closeModalMonth !== null}
        month={closeModalMonth}
        transactions={transactions}
        config={config}
        onConfirmClose={handleConfirmCloseMonth}
        onClose={() => setCloseModalMonth(null)}
      />
    </>
  );
};
