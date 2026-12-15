import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import type { User } from 'firebase/auth';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  CloudOff,
  FileSpreadsheet,
  FileText,
  FolderSync,
  HandCoins,
  HardDrive,
  Menu,
  MessageCircle,
  Moon,
  Package,
  PieChart as PieChartIcon,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Sun,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { AturKasTab, AturKasWorkspace } from './aturkas/AturKasWorkspace';
import {
  deleteAturKasBackupFromDrive,
  downloadAturKasBackupFromDrive,
  listAturKasDriveFiles,
} from './aturkas/driveSync';
import {
  appendAturKasTransaction,
  formatMonthLabel,
  getCurrentMonthIso,
  getLocalDateIso,
  getNextMonthIso,
  getPreviousMonthIso,
  loadAturKasConfig,
  loadAturKasDriveSettings,
  loadAturKasTransactions,
  normalizeAturKasConfig,
  removeReceiptIncomeFromAturKas,
  resolveOpenTransactionDate,
  saveAturKasConfig,
  saveAturKasDriveSettings,
  saveAturKasTransactions,
  syncAllReceiptsIncomeToAturKas,
  syncReceiptIncomeToAturKas,
} from './aturkas/storage';
import type {
  AturKasBackupPayload,
  AturKasConfig,
  AturKasDriveSettings,
  KasTransaction,
} from './aturkas/types';
import { BackupView } from './components/BackupView';
import { AIAssistant } from './components/AIAssistant';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ContactsSyncModal } from './components/ContactsSyncModal';
import { DebtView } from './components/DebtView';
import { InventarisView } from './components/InventarisView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ReceiptDetailDrawer } from './components/ReceiptDetailDrawer';
import { ReceiptFormModal, type ReceiptPrefill } from './components/ReceiptFormModal';
import { RevenueChartCard } from './components/RevenueChartCard';
import { ScheduleView } from './components/ScheduleView';
import { SettingsView } from './components/SettingsView';
import {
  isEffectiveOnline,
  reportNetworkReachability,
  useOnlineStatus,
} from './hooks/useOnlineStatus';
import {
  applySparepartStockDeltas,
  bulkReplaceDebts,
  bulkReplaceReceipts,
  bulkReplaceSchedules,
  bulkReplaceSpareparts,
  bulkUpsertContacts,
  DEFAULT_SETTINGS,
  deleteContactsByIds,
  deleteDebtById,
  deleteReceiptById,
  deleteScheduleById,
  deleteSparepartById,
  getAllContacts,
  getAllDebts,
  getAllReceipts,
  getAllSchedules,
  getAllSpareparts,
  getSettings,
  markAllReceiptsSynced,
  saveDebt,
  saveReceipt,
  saveSchedule,
  saveSettings,
  saveSparepart,
  upsertContact,
} from './lib/db';
import {
  getDeviceCategoryColor,
  getPaymentStatusColor,
  getServiceStatusColor,
} from './lib/categoryColors';
import {
  buildWhatsAppMessage,
  buildWhatsAppUrl,
  calculateReceiptTotals,
  exportReceiptsMonthlyCsv,
  formatRupiah,
  formatTanggalSingkat,
  formatWaktuLengkap,
  getLocalDateKey,
  getLocalMonthKey,
  getReceiptWarrantyStatus,
} from './lib/format';
import {
  clearCachedToken,
  ensureValidDriveToken,
  extendDriveSession,
  getAccessToken,
  getTokenRemainingMs,
  googleSignIn,
  initAuth,
  logoutGoogle,
} from './lib/googleAuth';
import {
  createDriveSnapshot,
  deleteDriveBackup,
  downloadDriveBackup,
  DriveAuthExpiredError,
  flushAutoBackupKeepalive,
  listDriveBackups,
  uploadAutoBackupToDrive,
  uploadReceiptPdfToDrive,
} from './lib/googleDrive';
import { generateReceiptPdfBlob } from './lib/pdfReceipt';
import { generateId } from './lib/id';
import {
  clearReceiptDraft,
  loadReceiptDraft,
  type ReceiptDraftData,
} from './lib/receiptDraft';
import {
  checkAndTriggerScheduledReminder,
  getDueActiveSchedules,
  loadReminderSettings,
} from './lib/scheduleNotifications';
import {
  clearAllDirtyModels,
  getDirtyModelLabels,
  hasAnyDirtyModel,
  loadDirtySyncState,
  markModelsDirty,
  markQueuedFlushPending,
  type DirtyModelKey,
  type DirtySyncState,
} from './lib/syncDirtyState';
import {
  BackupPayload,
  CustomerContact,
  DebtPaymentEntry,
  DebtRecord,
  DEVICE_CATEGORIES,
  DeviceCategory,
  DriveBackupFile,
  ServiceReceipt,
  ServiceSchedule,
  ServiceStatus,
  ShopSettings,
  SparepartItem,
  StatusLogEntry,
  ToolShoppingItem,
} from './types/receipt';

type WorkspaceMode =
  | 'servisnota'
  | 'jadwal'
  | 'harian'
  | 'hutang'
  | 'aturkas'
  | 'backup';
type ThemeMode = 'light' | 'dark';
type AppTab = 'nota' | 'jadwal' | 'stok' | 'pengaturan';
type FilterStatus = 'Semua' | ServiceStatus;
type WarrantyFilter = 'Semua' | 'Aktif' | 'Habis' | 'Tanpa';

const LS_WORKSPACE = 'aturkas_workspace_v2';
const LS_THEME = 'aturkas_theme';

const FILTER_TABS: FilterStatus[] = [
  'Semua',
  'Masuk',
  'Dicek',
  'Proses',
  'Selesai',
  'Diambil',
];

function getStatusTextClass(status: ServiceStatus): string {
  return getServiceStatusColor(status).textClass;
}

function getPaymentTextClass(payment: ServiceReceipt['paymentStatus']): string {
  return getPaymentStatusColor(payment).textClass;
}

export default function App() {
  const isOnline = useOnlineStatus();
  const [workspace, setWorkspace] = useState<WorkspaceMode>(() => {
    try {
      const saved = localStorage.getItem(LS_WORKSPACE);
      if (
        saved === 'servisnota' ||
        saved === 'harian' ||
        saved === 'hutang' ||
        saved === 'jadwal' ||
        saved === 'aturkas' ||
        saved === 'backup'
      ) {
        return saved;
      }
      return 'servisnota';
    } catch {
      return 'servisnota';
    }
  });
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return localStorage.getItem(LS_THEME) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [aturKasTab, setAturKasTab] = useState<AturKasTab>('ringkasan');
  const [aturKasAddSignal, setAturKasAddSignal] = useState(0);
  const [jadwalAddSignal, setJadwalAddSignal] = useState(0);
  const [hutangAddSignal, setHutangAddSignal] = useState(0);
  const [activeTab, setActiveTab] = useState<AppTab>('nota');
  const [isLoading, setIsLoading] = useState(true);
  const [receipts, setReceipts] = useState<ServiceReceipt[]>([]);
  const [contacts, setContacts] = useState<CustomerContact[]>([]);
  const [spareparts, setSpareparts] = useState<SparepartItem[]>([]);
  const [schedules, setSchedules] = useState<ServiceSchedule[]>([]);
  const [debts, setDebts] = useState<DebtRecord[]>([]);
  const [lowStockNotice, setLowStockNotice] = useState<string | null>(null);
  const [settings, setSettings] = useState<ShopSettings>(DEFAULT_SETTINGS);

  const [notaPeriod, setNotaPeriod] = useState<string>(() =>
    getCurrentMonthIso()
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('Semua');
  const [warrantyFilter, setWarrantyFilter] = useState<WarrantyFilter>('Semua');
  const [categoryFilter, setCategoryFilter] = useState<'Semua' | DeviceCategory>(
    'Semua'
  );

  const [formOpen, setFormOpen] = useState(false);
  const [editingReceipt, setEditingReceipt] = useState<ServiceReceipt | null>(
    null
  );
  const [receiptPrefill, setReceiptPrefill] = useState<ReceiptPrefill | null>(
    null
  );
  const [savedDraft, setSavedDraft] = useState<ReceiptDraftData | null>(() =>
    loadReceiptDraft()
  );
  const [contactsModalOpen, setContactsModalOpen] = useState(false);
  const [schedulePrefillContact, setSchedulePrefillContact] = useState<{
    name: string;
    phone: string;
  } | null>(null);
  const [selectedReceiptId, setSelectedReceiptId] = useState<string | null>(
    null
  );
  const [autoSendPromptReceiptId, setAutoSendPromptReceiptId] = useState<
    string | null
  >(null);
  const [receiptToDelete, setReceiptToDelete] = useState<ServiceReceipt | null>(
    null
  );

  // Google Drive Auth, Session & Dirty-State Sync State
  const [user, setUser] = useState<User | null>(null);
  const [hasToken, setHasToken] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [driveFiles, setDriveFiles] = useState<DriveBackupFile[]>([]);
  const [aturKasDriveFiles, setAturKasDriveFiles] = useState<DriveBackupFile[]>(
    []
  );
  const [dirtyState, setDirtyState] = useState<DirtySyncState>(() =>
    loadDirtySyncState()
  );
  const [sessionExpiryDialogOpen, setSessionExpiryDialogOpen] = useState(false);
  const [sessionRemainingSec, setSessionRemainingSec] = useState<number | null>(
    null
  );
  const [isExtendingSession, setIsExtendingSession] = useState(false);
  const [sessionExtendError, setSessionExtendError] = useState<string | null>(
    null
  );
  const dismissedSessionWarningRef = useRef(false);
  const [aturKasDriveSettings, setAturKasDriveSettings] =
    useState<AturKasDriveSettings>(() => loadAturKasDriveSettings());
  const [aturKasSnapshot, setAturKasSnapshot] = useState<{
    config: AturKasConfig;
    transactions: KasTransaction[];
  }>(() => ({
    config: loadAturKasConfig(),
    transactions: loadAturKasTransactions(),
  }));
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [reminderBannerDismissed, setReminderBannerDismissed] = useState(false);

  // Sinkronkan tema terang/gelap ke class html & localStorage
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(LS_THEME, theme);
    } catch {
      // Abaikan
    }
  }, [theme]);

  // Tutup drawer menu dengan tombol Escape
  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const handleSwitchWorkspace = (next: WorkspaceMode) => {
    setWorkspace(next);
    if (next === 'harian') {
      setAturKasTab('harian');
    } else if (next === 'aturkas' && aturKasTab === 'harian') {
      setAturKasTab('ringkasan');
    } else if (next === 'jadwal') {
      setActiveTab('jadwal');
    } else if (next === 'servisnota' && activeTab === 'jadwal') {
      setActiveTab('nota');
    }
    try {
      localStorage.setItem(LS_WORKSPACE, next);
    } catch {
      // Abaikan
    }
  };

  // Handle Android / PWA Launcher Shortcuts (?mode=..., ?action=new-receipt, ?tab=...)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const modeParam = params.get('mode');
    const tabParam = params.get('tab');
    const actionParam = params.get('action');

    if (tabParam === 'backup' || modeParam === 'backup') {
      setWorkspace('backup');
      return;
    }

    if (modeParam === 'harian' || (modeParam === 'aturkas' && tabParam === 'harian')) {
      setWorkspace('harian');
      setAturKasTab('harian');
      return;
    }

    if (modeParam === 'hutang' || tabParam === 'hutang') {
      setWorkspace('hutang');
      return;
    }

    if (modeParam === 'jadwal' || (modeParam === 'servisnota' && tabParam === 'jadwal')) {
      setWorkspace('jadwal');
      setActiveTab('jadwal');
      return;
    }

    if (modeParam === 'aturkas') {
      setWorkspace('aturkas');
      if (
        tabParam === 'ringkasan' ||
        tabParam === 'kas' ||
        tabParam === 'alokasi' ||
        tabParam === 'tutup-buku'
      ) {
        setAturKasTab(tabParam);
      }
      return;
    }

    if (
      modeParam === 'servisnota' ||
      actionParam === 'new-receipt' ||
      tabParam === 'nota' ||
      tabParam === 'stok' ||
      tabParam === 'pengaturan'
    ) {
      setWorkspace('servisnota');
      if (
        tabParam === 'nota' ||
        tabParam === 'stok' ||
        tabParam === 'pengaturan'
      ) {
        setActiveTab(tabParam);
      }
      if (actionParam === 'new-receipt') {
        setActiveTab('nota');
        setEditingReceipt(null);
        setReceiptPrefill(null);
        setFormOpen(true);
      }
    }
  }, []);

  // Load offline IndexedDB data immediately on mount
  useEffect(() => {
    let mounted = true;
    async function loadLocal() {
      try {
        const [
          loadedReceipts,
          loadedSettings,
          loadedContacts,
          loadedSpareparts,
          loadedSchedules,
          loadedDebts,
        ] = await Promise.all([
          getAllReceipts(),
          getSettings(),
          getAllContacts(),
          getAllSpareparts(),
          getAllSchedules(),
          getAllDebts(),
        ]);
        if (!mounted) return;
        setReceipts(loadedReceipts);
        setSettings(loadedSettings);
        setSpareparts(loadedSpareparts);
        setSchedules(loadedSchedules);
        setDebts(loadedDebts);

        if (
          loadedContacts.length === 0 &&
          loadedReceipts.length > 0 &&
          localStorage.getItem('servisnota_contacts_seeded_v1') !== '1'
        ) {
          const seeded = await bulkUpsertContacts(
            loadedReceipts.map((r) => ({
              name: r.customerName,
              phone: r.customerPhone,
            }))
          );
          localStorage.setItem('servisnota_contacts_seeded_v1', '1');
          if (mounted) setContacts(seeded);
        } else {
          if (loadedContacts.length > 0) {
            localStorage.setItem('servisnota_contacts_seeded_v1', '1');
          }
          setContacts(loadedContacts);
        }

        if (localStorage.getItem('aturkas_servis_income_synced_v1') !== '1') {
          if (loadedReceipts.length > 0) {
            syncAllReceiptsIncomeToAturKas(loadedReceipts);
          }
          localStorage.setItem('aturkas_servis_income_synced_v1', '1');
        }
      } finally {
        if (mounted) setIsLoading(false);
      }
    }
    loadLocal();
    return () => {
      mounted = false;
    };
  }, []);

  // Initialize Firebase Google Auth listener
  useEffect(() => {
    const unsub = initAuth(
      (authedUser) => {
        setUser(authedUser);
        setHasToken(Boolean(getAccessToken()));
      },
      (maybeUser) => {
        setUser(maybeUser);
        setHasToken(false);
      }
    );
    return () => unsub();
  }, []);

  const handleEnsureValidToken = useCallback(async (): Promise<string | null> => {
    const token = await ensureValidDriveToken();
    setHasToken(Boolean(token));
    return token;
  }, []);

  const handleClearExpiredToken = useCallback(() => {
    clearCachedToken();
    setHasToken(false);
  }, []);

  // Sinkronkan snapshot AturKas & dirty-state dari event lokal/eksternal
  useEffect(() => {
    const syncSnapshot = () => {
      setAturKasSnapshot({
        config: loadAturKasConfig(),
        transactions: loadAturKasTransactions(),
      });
      setAturKasDriveSettings(loadAturKasDriveSettings());
    };
    const syncDirty = () => {
      setDirtyState(loadDirtySyncState());
    };
    const syncDraft = () => {
      setSavedDraft(loadReceiptDraft());
    };
    if (workspace === 'backup') {
      syncSnapshot();
    }
    window.addEventListener('aturkas:external-update', syncSnapshot);
    window.addEventListener('aturkas:dirty-change', syncDirty);
    window.addEventListener('servisnota:draft-change', syncDraft);
    return () => {
      window.removeEventListener('aturkas:external-update', syncSnapshot);
      window.removeEventListener('aturkas:dirty-change', syncDirty);
      window.removeEventListener('servisnota:draft-change', syncDraft);
    };
  }, [workspace]);

  // Pantau masa berlaku token Google Drive & tampilkan peringatan <= 5 menit sebelum kedaluwarsa
  useEffect(() => {
    const checkTokenExpiry = () => {
      const token = getAccessToken();
      if (!token) {
        setHasToken(false);
        setSessionExpiryDialogOpen(false);
        setSessionRemainingSec(null);
        dismissedSessionWarningRef.current = false;
        return;
      }
      setHasToken(true);
      const remainingMs = getTokenRemainingMs();
      if (remainingMs === null) return;
      const fiveMinutesMs = 5 * 60 * 1000;
      if (remainingMs <= fiveMinutesMs) {
        setSessionRemainingSec(Math.ceil(remainingMs / 1000));
        if (!dismissedSessionWarningRef.current) {
          setSessionExpiryDialogOpen(true);
        }
      } else {
        dismissedSessionWarningRef.current = false;
        setSessionRemainingSec(null);
        setSessionExpiryDialogOpen(false);
        setSessionExtendError(null);
      }
    };

    checkTokenExpiry();
    const interval = window.setInterval(
      checkTokenExpiry,
      sessionExpiryDialogOpen ? 1000 : 10000
    );
    window.addEventListener('aturkas:drive-token-update', checkTokenExpiry);
    document.addEventListener('visibilitychange', checkTokenExpiry);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('aturkas:drive-token-update', checkTokenExpiry);
      document.removeEventListener('visibilitychange', checkTokenExpiry);
    };
  }, [hasToken, sessionExpiryDialogOpen]);

  // Cek pengingat notifikasi PWA harian / mingguan untuk jadwal servis aktif & mendekati kunjungan
  useEffect(() => {
    if (isLoading || schedules.length === 0) return;
    void checkAndTriggerScheduledReminder(schedules);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkAndTriggerScheduledReminder(schedules);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    const interval = window.setInterval(() => {
      void checkAndTriggerScheduledReminder(schedules);
    }, 30 * 60 * 1000);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(interval);
    };
  }, [isLoading, schedules]);

  const refreshDriveFiles = useCallback(async () => {
    if (!navigator.onLine) return;
    const token = await handleEnsureValidToken();
    if (!token) return;
    setIsLoadingFiles(true);
    try {
      const [notaFiles, kasFiles] = await Promise.all([
        listDriveBackups(token),
        listAturKasDriveFiles(token),
      ]);
      setDriveFiles(notaFiles);
      setAturKasDriveFiles(kasFiles);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        clearCachedToken();
        setHasToken(false);
      }
      setSyncError(
        err instanceof Error ? err.message : 'Gagal memuat daftar file Drive.'
      );
    } finally {
      setIsLoadingFiles(false);
    }
  }, [handleEnsureValidToken]);

  useEffect(() => {
    if (workspace === 'backup' && hasToken && isOnline) {
      void refreshDriveFiles();
    }
  }, [workspace, hasToken, isOnline, refreshDriveFiles]);

  const isSyncingRef = useRef(false);

  const performAutoBackup = useCallback(
    async (
      currentReceipts: ServiceReceipt[],
      currentSettings: ShopSettings,
      overrideSpareparts?: SparepartItem[],
      overrideSchedules?: ServiceSchedule[],
      overrideContacts?: CustomerContact[],
      overrideDebts?: DebtRecord[],
      options?: { manual?: boolean }
    ) => {
      const isManual = Boolean(options?.manual);
      if (
        !navigator.onLine ||
        (!isManual && !isEffectiveOnline()) ||
        isSyncingRef.current
      ) {
        return;
      }
      isSyncingRef.current = true;
      setIsSyncing(true);
      setSyncError(null);
      try {
        const token = await handleEnsureValidToken();
        if (!token) return;

        const latestKasConfig = loadAturKasConfig();
        const latestKasTxs = loadAturKasTransactions();
        const nowIso = new Date().toISOString();
        const payload: BackupPayload = {
          app: 'AturKasServisNota',
          version: 2,
          exportedAt: nowIso,
          settings: currentSettings,
          contacts: overrideContacts ?? contacts,
          spareparts: overrideSpareparts ?? spareparts,
          schedules: overrideSchedules ?? schedules,
          debts: overrideDebts ?? debts,
          receipts: currentReceipts.map((r) => ({
            ...r,
            syncStatus: 'synced' as const,
          })),
          aturkas: {
            config: latestKasConfig,
            transactions: latestKasTxs,
          },
        };

        const file = await uploadAutoBackupToDrive(
          token,
          payload,
          currentSettings.driveFileId
        );
        const syncedReceipts = await markAllReceiptsSynced();
        const updatedSettings: ShopSettings = {
          ...currentSettings,
          driveFileId: file.id,
          lastBackupAt: nowIso,
          lastBackupCount: syncedReceipts.length,
        };
        await saveSettings(updatedSettings);
        setReceipts(syncedReceipts);
        setSettings(updatedSettings);

        const currentKasDrive = loadAturKasDriveSettings();
        const syncedKasDrive: AturKasDriveSettings = {
          ...currentKasDrive,
          autoBackupConsent: currentSettings.autoBackupEnabled,
          lastBackupAt: nowIso,
          pendingSync: false,
        };
        saveAturKasDriveSettings(syncedKasDrive);
        setAturKasDriveSettings(syncedKasDrive);

        const cleanDirty = clearAllDirtyModels(nowIso);
        setDirtyState(cleanDirty);

        setSyncNotice(
          `Tersinkron ke Google Drive (${syncedReceipts.length} nota & ${latestKasTxs.length} transaksi kas).`
        );
        await refreshDriveFiles();
      } catch (err) {
        if (err instanceof DriveAuthExpiredError) {
          clearCachedToken();
          setHasToken(false);
        }
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal melakukan backup ke Google Drive.';
        const isNetworkIssue =
          !navigator.onLine ||
          !isEffectiveOnline() ||
          /tidak ada koneksi internet|koneksi ke google drive/i.test(msg);
        if (isNetworkIssue) {
          markQueuedFlushPending();
        }
        if (isManual || !isNetworkIssue) {
          setSyncError(msg);
        }
      } finally {
        isSyncingRef.current = false;
        setIsSyncing(false);
      }
    },
    [
      contacts,
      spareparts,
      schedules,
      debts,
      handleEnsureValidToken,
      refreshDriveFiles,
    ]
  );

  // Pulihkan token Drive secara senyap saat koneksi internet kembali tersambung
  useEffect(() => {
    if (!isOnline) return;
    setSyncError((prev) =>
      prev && /tidak ada koneksi internet|offline|koneksi ke google drive/i.test(prev)
        ? null
        : prev
    );
    if (user && !hasToken) {
      void handleEnsureValidToken();
    }
  }, [isOnline, user, hasToken, handleEnsureValidToken]);

  // Auto-sync & dirty-state detection across ALL 7 data models
  const pendingSyncCount = useMemo(
    () => receipts.filter((r) => r.syncStatus === 'pending').length,
    [receipts]
  );
  const dirtyModelLabels = useMemo(
    () => getDirtyModelLabels(dirtyState),
    [dirtyState]
  );
  const isDirty = useMemo(
    () =>
      hasAnyDirtyModel(dirtyState) ||
      pendingSyncCount > 0 ||
      Boolean(aturKasDriveSettings.pendingSync),
    [dirtyState, pendingSyncCount, aturKasDriveSettings.pendingSync]
  );
  const effectivePendingCount = Math.max(
    pendingSyncCount,
    dirtyModelLabels.length,
    isDirty ? 1 : 0
  );
  const servisAutoSyncAttemptedRef = useRef(false);

  useEffect(() => {
    const shouldAutoRun =
      settings.autoBackupEnabled || dirtyState.queuedFlushPending;
    if (!isOnline || !isDirty || !shouldAutoRun) {
      servisAutoSyncAttemptedRef.current = false;
      return;
    }
    if ((hasToken || user) && !isSyncing && !servisAutoSyncAttemptedRef.current) {
      servisAutoSyncAttemptedRef.current = true;
      void performAutoBackup(receipts, settings);
    }
  }, [
    isOnline,
    settings,
    hasToken,
    user,
    isDirty,
    dirtyState.queuedFlushPending,
    isSyncing,
    receipts,
    performAutoBackup,
  ]);

  // Paksa antrean backup saat pengguna menutup/menyembunyikan aplikasi ketika masih ada dirty state
  const latestUnloadDataRef = useRef({
    isDirty,
    isOnline,
    receipts,
    settings,
    contacts,
    spareparts,
    schedules,
    debts,
  });
  useEffect(() => {
    latestUnloadDataRef.current = {
      isDirty,
      isOnline,
      receipts,
      settings,
      contacts,
      spareparts,
      schedules,
      debts,
    };
  }, [isDirty, isOnline, receipts, settings, contacts, spareparts, schedules, debts]);

  useEffect(() => {
    const buildUnloadPayload = (): BackupPayload => {
      const snap = latestUnloadDataRef.current;
      return {
        app: 'AturKasServisNota',
        version: 2,
        exportedAt: new Date().toISOString(),
        settings: snap.settings,
        contacts: snap.contacts,
        spareparts: snap.spareparts,
        schedules: snap.schedules,
        debts: snap.debts,
        receipts: snap.receipts.map((r) => ({
          ...r,
          syncStatus: 'synced' as const,
        })),
        aturkas: {
          config: loadAturKasConfig(),
          transactions: loadAturKasTransactions(),
        },
      };
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const snap = latestUnloadDataRef.current;
      if (!snap.isDirty) return;
      markQueuedFlushPending();
      const token = getAccessToken();
      if (navigator.onLine && token) {
        flushAutoBackupKeepalive(
          token,
          buildUnloadPayload(),
          snap.settings.driveFileId
        );
        e.preventDefault();
        e.returnValue = '';
      }
    };

    const handlePageHide = () => {
      const snap = latestUnloadDataRef.current;
      if (!snap.isDirty) return;
      markQueuedFlushPending();
      const token = getAccessToken();
      if (navigator.onLine && token) {
        flushAutoBackupKeepalive(
          token,
          buildUnloadPayload(),
          snap.settings.driveFileId
        );
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'hidden') return;
      const snap = latestUnloadDataRef.current;
      if (!snap.isDirty) return;
      markQueuedFlushPending();
      const token = getAccessToken();
      if (navigator.onLine && token && !isSyncingRef.current) {
        void performAutoBackup(snap.receipts, snap.settings);
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handlePageHide);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [performAutoBackup]);

  const handleGoogleLogin = async () => {
    setIsLoggingIn(true);
    setSyncError(null);
    setSyncNotice(null);
    try {
      const res = await googleSignIn();
      if (res) {
        setUser(res.user);
        setHasToken(true);
        setSyncNotice(`Terhubung ke Google Drive (${res.user.email}).`);
        const [files, kasFiles] = await Promise.all([
          listDriveBackups(res.accessToken),
          listAturKasDriveFiles(res.accessToken),
        ]);
        setDriveFiles(files);
        setAturKasDriveFiles(kasFiles);
        if (
          (settings.autoBackupEnabled || dirtyState.queuedFlushPending) &&
          isDirty
        ) {
          await performAutoBackup(receipts, settings);
        }
      }
    } catch (err) {
      setSyncError(
        err instanceof Error
          ? err.message
          : 'Gagal masuk dengan akun Google.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleExtendDriveSession = async () => {
    setIsExtendingSession(true);
    setSessionExtendError(null);
    try {
      const res = await extendDriveSession();
      if (res.ok) {
        setHasToken(true);
        dismissedSessionWarningRef.current = false;
        setSessionExpiryDialogOpen(false);
        setSyncNotice(
          'Sesi Google Drive berhasil diperpanjang secara senyap tanpa perlu login ulang.'
        );
        if (isDirty && navigator.onLine) {
          void performAutoBackup(receipts, settings);
        }
      } else {
        setSessionExtendError(
          res.error ||
            'Tidak dapat memperpanjang sesi secara otomatis. Silakan Masuk Ulang.'
        );
      }
    } finally {
      setIsExtendingSession(false);
    }
  };

  const handleSyncNow = async () => {
    if (navigator.onLine) {
      reportNetworkReachability(true);
    }
    if (!navigator.onLine) {
      markQueuedFlushPending();
      setSyncError(
        'Perangkat sedang offline. Antrean backup sudah ditandai dan akan otomatis diunggah saat online.'
      );
      handleSwitchWorkspace('backup');
      return;
    }

    const token = await handleEnsureValidToken();
    if (token) {
      await performAutoBackup(
        receipts,
        settings,
        undefined,
        undefined,
        undefined,
        undefined,
        { manual: true }
      );
      return;
    }

    if (Capacitor.isNativePlatform()) {
      markQueuedFlushPending();
      handleSwitchWorkspace('backup');
      return;
    }

    markQueuedFlushPending();
    await handleGoogleLogin();
  };

  const handleGoogleLogout = async () => {
    await logoutGoogle();
    setUser(null);
    setHasToken(false);
    setSessionExpiryDialogOpen(false);
    setDriveFiles([]);
    setAturKasDriveFiles([]);
    setSyncNotice(null);
  };

  const handleToggleAutoBackup = async (enable: boolean) => {
    const updated: ShopSettings = { ...settings, autoBackupEnabled: enable };
    await saveSettings(updated);
    setSettings(updated);

    const currentDrive = loadAturKasDriveSettings();
    const syncedKasDrive: AturKasDriveSettings = {
      ...currentDrive,
      autoBackupConsent: enable,
      pendingSync: enable ? false : currentDrive.pendingSync,
    };
    saveAturKasDriveSettings(syncedKasDrive);
    setAturKasDriveSettings(syncedKasDrive);

    if (enable && isOnline) {
      const token = await handleEnsureValidToken();
      if (token) {
        void performAutoBackup(receipts, updated);
      }
    }
  };

  const handleBackupAllToDrive = async () => {
    if (!navigator.onLine) return;
    reportNetworkReachability(true);
    await performAutoBackup(
      receipts,
      settings,
      undefined,
      undefined,
      undefined,
      undefined,
      { manual: true }
    );
  };

  const handleRestoreAturKasFromDrive = async (file: DriveBackupFile) => {
    const token = await handleEnsureValidToken();
    if (!token) return;
    setSyncError(null);
    try {
      const payload = await downloadAturKasBackupFromDrive(token, file.id);
      const nextTxs = Array.isArray(payload.transactions)
        ? payload.transactions
        : [];
      const nextConfig = payload.config
        ? normalizeAturKasConfig(payload.config)
        : loadAturKasConfig();
      saveAturKasTransactions(nextTxs);
      saveAturKasConfig(nextConfig);
      const currentDrive = loadAturKasDriveSettings();
      const updatedDrive: AturKasDriveSettings = {
        ...currentDrive,
        driveFileId: file.id,
        lastBackupAt: new Date().toISOString(),
        pendingSync: false,
      };
      saveAturKasDriveSettings(updatedDrive);
      setAturKasDriveSettings(updatedDrive);
      setAturKasSnapshot({ config: nextConfig, transactions: nextTxs });
      window.dispatchEvent(new Event('aturkas:external-update'));
      setSyncNotice(
        `Berhasil memulihkan ${nextTxs.length} transaksi keuangan AturKas dari "${file.name}".`
      );
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        clearCachedToken();
        setHasToken(false);
      }
      setSyncError(
        err instanceof Error
          ? err.message
          : 'Gagal memulihkan data AturKas dari Drive.'
      );
    }
  };

  const handleDeleteAturKasDriveFile = async (file: DriveBackupFile) => {
    const token = await handleEnsureValidToken();
    if (!token) return;
    setSyncError(null);
    try {
      await deleteAturKasBackupFromDrive(token, file.id);
      setAturKasDriveFiles((prev) => prev.filter((f) => f.id !== file.id));
      const currentDrive = loadAturKasDriveSettings();
      if (currentDrive.driveFileId === file.id) {
        const updated = { ...currentDrive, driveFileId: null };
        saveAturKasDriveSettings(updated);
        setAturKasDriveSettings(updated);
      }
      setSyncNotice(`File "${file.name}" dihapus dari Google Drive.`);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        clearCachedToken();
        setHasToken(false);
      }
      setSyncError(
        err instanceof Error ? err.message : 'Gagal menghapus file di Drive.'
      );
    }
  };

  const handleCreateSnapshot = async () => {
    if (!isOnline) return;
    const token = await handleEnsureValidToken();
    if (!token) return;
    setIsSyncing(true);
    setSyncError(null);
    try {
      const payload: BackupPayload = {
        app: 'AturKasServisNota',
        version: 2,
        exportedAt: new Date().toISOString(),
        settings,
        contacts,
        spareparts,
        schedules,
        debts,
        receipts,
        aturkas: {
          config: loadAturKasConfig(),
          transactions: loadAturKasTransactions(),
        },
      };
      const created = await createDriveSnapshot(token, payload);
      setSyncNotice(`Snapshot terpadu "${created.name}" berhasil disimpan ke Drive.`);
      await refreshDriveFiles();
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        clearCachedToken();
        setHasToken(false);
      }
      setSyncError(
        err instanceof Error ? err.message : 'Gagal membuat snapshot di Drive.'
      );
    } finally {
      setIsSyncing(false);
    }
  };

  const handleRestoreFromDrive = async (file: DriveBackupFile) => {
    const token = await handleEnsureValidToken();
    if (!token) return;
    setSyncError(null);
    try {
      const payload = await downloadDriveBackup(token, file.id);
      const normalized = payload.receipts.map((r) => ({
        ...r,
        syncStatus: 'synced' as const,
      }));
      await bulkReplaceReceipts(normalized);
      setReceipts(normalized);
      if (Array.isArray(payload.spareparts)) {
        await bulkReplaceSpareparts(payload.spareparts);
        setSpareparts(payload.spareparts);
      }
      if (Array.isArray(payload.schedules)) {
        await bulkReplaceSchedules(payload.schedules);
        setSchedules(payload.schedules);
      }
      if (Array.isArray(payload.debts)) {
        await bulkReplaceDebts(payload.debts);
        setDebts(payload.debts);
      }
      if (payload.settings) {
        const mergedSettings: ShopSettings = {
          ...settings,
          ...payload.settings,
          id: 'default',
          driveFileId: settings.driveFileId,
        };
        await saveSettings(mergedSettings);
        setSettings(mergedSettings);
      }
      let restoredKasCount = 0;
      if (payload.aturkas && Array.isArray(payload.aturkas.transactions)) {
        const nextKasTxs = payload.aturkas.transactions as KasTransaction[];
        saveAturKasTransactions(nextKasTxs);
        if (payload.aturkas.config) {
          saveAturKasConfig(
            normalizeAturKasConfig(payload.aturkas.config as AturKasConfig)
          );
        }
        restoredKasCount = nextKasTxs.length;
        setAturKasSnapshot({
          config: loadAturKasConfig(),
          transactions: nextKasTxs,
        });
        window.dispatchEvent(new Event('aturkas:external-update'));
      } else {
        syncAllReceiptsIncomeToAturKas(normalized);
      }
      const mergedContacts = await bulkUpsertContacts([
        ...(payload.contacts ?? []),
        ...normalized.map((r) => ({
          name: r.customerName,
          phone: r.customerPhone,
        })),
      ]);
      setContacts(mergedContacts);
      setDirtyState(clearAllDirtyModels(new Date().toISOString()));
      setSyncNotice(
        `Berhasil memulihkan ${normalized.length} nota${
          restoredKasCount > 0 ? ` dan ${restoredKasCount} transaksi kas` : ''
        } dari "${file.name}".`
      );
      setActiveTab('nota');
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        clearCachedToken();
        setHasToken(false);
      }
      setSyncError(
        err instanceof Error ? err.message : 'Gagal memulihkan file dari Drive.'
      );
    }
  };

  const handleDeleteDriveFile = async (file: DriveBackupFile) => {
    const token = await handleEnsureValidToken();
    if (!token) return;
    setSyncError(null);
    try {
      await deleteDriveBackup(token, file.id);
      if (settings.driveFileId === file.id) {
        const updated = { ...settings, driveFileId: null };
        await saveSettings(updated);
        setSettings(updated);
      }
      setDriveFiles((prev) => prev.filter((f) => f.id !== file.id));
      setSyncNotice(`File "${file.name}" dihapus dari Google Drive.`);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        clearCachedToken();
        setHasToken(false);
      }
      setSyncError(
        err instanceof Error ? err.message : 'Gagal menghapus file di Drive.'
      );
    }
  };

  const handleImportLocalBackup = async (payload: BackupPayload) => {
    const normalized = payload.receipts.map((r) => ({
      ...r,
      syncStatus: 'pending' as const,
    }));
    await bulkReplaceReceipts(normalized);
    setReceipts(normalized);
    let nextSpareparts = spareparts;
    if (Array.isArray(payload.spareparts)) {
      await bulkReplaceSpareparts(payload.spareparts);
      setSpareparts(payload.spareparts);
      nextSpareparts = payload.spareparts;
    }
    let nextSchedules = schedules;
    if (Array.isArray(payload.schedules)) {
      await bulkReplaceSchedules(payload.schedules);
      setSchedules(payload.schedules);
      nextSchedules = payload.schedules;
    }
    let nextDebts = debts;
    if (Array.isArray(payload.debts)) {
      await bulkReplaceDebts(payload.debts);
      setDebts(payload.debts);
      nextDebts = payload.debts;
    }
    let importedKasCount = 0;
    if (payload.aturkas && Array.isArray(payload.aturkas.transactions)) {
      const nextKasTxs = payload.aturkas.transactions as KasTransaction[];
      saveAturKasTransactions(nextKasTxs);
      if (payload.aturkas.config) {
        saveAturKasConfig(
          normalizeAturKasConfig(payload.aturkas.config as AturKasConfig)
        );
      }
      importedKasCount = nextKasTxs.length;
      setAturKasSnapshot({
        config: loadAturKasConfig(),
        transactions: nextKasTxs,
      });
      window.dispatchEvent(new Event('aturkas:external-update'));
    } else {
      syncAllReceiptsIncomeToAturKas(normalized);
    }
    const mergedContacts = await bulkUpsertContacts([
      ...(payload.contacts ?? []),
      ...normalized.map((r) => ({
        name: r.customerName,
        phone: r.customerPhone,
      })),
    ]);
    setContacts(mergedContacts);
    markModelsDirty([
      'receipts',
      'schedules',
      'spareparts',
      'contacts',
      'debts',
      'kasTransactions',
      'kasConfig',
    ]);
    setSyncNotice(
      `Berhasil mengimpor ${normalized.length} nota${
        importedKasCount > 0 ? ` dan ${importedKasCount} transaksi kas` : ''
      } dari file lokal.`
    );
    handleSwitchWorkspace('servisnota');
    setActiveTab('nota');
    if (settings.autoBackupEnabled && isOnline && getAccessToken()) {
      void performAutoBackup(
        normalized,
        settings,
        nextSpareparts,
        nextSchedules,
        mergedContacts,
        nextDebts
      );
    }
  };

  const handleImportAturKasLocalBackup = async (
    payload: AturKasBackupPayload
  ) => {
    const nextTxs = Array.isArray(payload.transactions)
      ? payload.transactions
      : [];
    saveAturKasTransactions(nextTxs);
    if (payload.config) {
      saveAturKasConfig(normalizeAturKasConfig(payload.config));
    }
    setAturKasSnapshot({
      config: loadAturKasConfig(),
      transactions: nextTxs,
    });
    markModelsDirty(['kasTransactions', 'kasConfig']);
    window.dispatchEvent(new Event('aturkas:external-update'));
    setSyncNotice(
      `Berhasil mengimpor ${nextTxs.length} transaksi keuangan AturKas dari file lokal.`
    );
  };

  const handleImportContacts = async (
    items: Array<{ name: string; phone: string }>
  ) => {
    const updatedContacts = await bulkUpsertContacts(items);
    localStorage.setItem('servisnota_contacts_seeded_v1', '1');
    setContacts(updatedContacts);
    markModelsDirty(['contacts']);
  };

  const handleDeleteContacts = async (ids: string[]) => {
    const updatedContacts = await deleteContactsByIds(ids);
    localStorage.setItem('servisnota_contacts_seeded_v1', '1');
    setContacts(updatedContacts);
    markModelsDirty(['contacts']);
    if (settings.autoBackupEnabled && isOnline && getAccessToken()) {
      void performAutoBackup(
        receipts,
        settings,
        undefined,
        undefined,
        updatedContacts
      );
    }
  };

  const handleSaveSchedule = async (schedule: ServiceSchedule) => {
    await saveSchedule(schedule);
    const updated = await getAllSchedules();
    setSchedules(updated);
    markModelsDirty(['schedules']);
    if (settings.autoBackupEnabled && isOnline && getAccessToken()) {
      void performAutoBackup(receipts, settings, undefined, updated);
    }
  };

  const handleDeleteSchedule = async (id: string) => {
    await deleteScheduleById(id);
    const updated = await getAllSchedules();
    setSchedules(updated);
    markModelsDirty(['schedules']);
    if (settings.autoBackupEnabled && isOnline && getAccessToken()) {
      void performAutoBackup(receipts, settings, undefined, updated);
    }
  };

  const handlePushToolsExpenseToAturKas = async (
    schedule: ServiceSchedule,
    items: ToolShoppingItem[]
  ) => {
    const total = items.reduce(
      (sum, it) => sum + Math.max(1, it.qty) * Math.max(0, it.estimatedCost),
      0
    );
    if (total <= 0) return;
    const nowIso = new Date().toISOString();
    const rawDate = getLocalDateIso();
    const targetDate = resolveOpenTransactionDate(loadAturKasConfig(), rawDate);
    const itemsNote = items.map((i) => `${i.name} ${i.qty}x`).join(', ');
    appendAturKasTransaction({
      id: generateId(),
      date: targetDate,
      type: 'pengeluaran',
      category: 'belanja',
      dailyTag: 'Belanja Alat Servis',
      title: `Belanja Alat Servis (${schedule.customerName})`,
      amount: Math.round(total),
      notes:
        targetDate !== rawDate
          ? `${itemsNote} · Dialihkan dari ${rawDate} (bulan tutup buku)`
          : itemsNote,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  };

  const handleSaveDebt = async (debt: DebtRecord) => {
    await saveDebt(debt);
    const updated = await getAllDebts();
    setDebts(updated);
    markModelsDirty(['debts']);
    if (settings.autoBackupEnabled && isOnline && getAccessToken()) {
      void performAutoBackup(
        receipts,
        settings,
        undefined,
        undefined,
        undefined,
        updated
      );
    }
  };

  const handleDeleteDebt = async (id: string) => {
    await deleteDebtById(id);
    const updated = await getAllDebts();
    setDebts(updated);
    markModelsDirty(['debts']);
    if (settings.autoBackupEnabled && isOnline && getAccessToken()) {
      void performAutoBackup(
        receipts,
        settings,
        undefined,
        undefined,
        undefined,
        updated
      );
    }
  };

  const handleRecordDebtPayment = async (
    debtId: string,
    payment: DebtPaymentEntry,
    options: { recordToKas: boolean; kasCategory?: string }
  ) => {
    const target = debts.find((d) => d.id === debtId);
    if (!target) return;

    const nextPaid = Math.min(
      target.totalAmount,
      Math.max(0, Math.round(target.paidAmount + payment.amount))
    );
    const nextStatus =
      nextPaid >= target.totalAmount
        ? ('Lunas' as const)
        : nextPaid > 0
        ? ('Dicicil' as const)
        : ('Belum Lunas' as const);

    const updatedDebt: DebtRecord = {
      ...target,
      paidAmount: nextPaid,
      status: nextStatus,
      payments: [payment, ...target.payments],
      updatedAt: new Date().toISOString(),
    };

    await saveDebt(updatedDebt);
    const updatedList = await getAllDebts();
    setDebts(updatedList);
    markModelsDirty(['debts']);

    if (options.recordToKas) {
      const nowIso = new Date().toISOString();
      const isHutang = target.type === 'hutang';
      const rawDate = payment.date || getLocalDateIso();
      const targetDate = resolveOpenTransactionDate(loadAturKasConfig(), rawDate);
      const baseNote = [target.description, payment.note]
        .filter(Boolean)
        .join(' · ');
      const finalNote =
        targetDate !== rawDate
          ? [baseNote, `Dialihkan dari ${rawDate} (bulan tutup buku)`]
              .filter(Boolean)
              .join(' · ')
          : baseNote;

      appendAturKasTransaction({
        id: generateId(),
        date: targetDate,
        type: isHutang ? 'pengeluaran' : 'pemasukan',
        category: isHutang
          ? options.kasCategory || 'belanja'
          : 'pemasukan_umum',
        dailyTag: isHutang ? 'Bayar Hutang' : 'Terima Piutang',
        title: `${isHutang ? 'Bayar Hutang' : 'Terima Piutang'}: ${
          target.personName
        }`,
        amount: Math.round(payment.amount),
        notes: finalNote,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      setAturKasSnapshot({
        config: loadAturKasConfig(),
        transactions: loadAturKasTransactions(),
      });
    }

    if (settings.autoBackupEnabled && isOnline && getAccessToken()) {
      void performAutoBackup(
        receipts,
        settings,
        undefined,
        undefined,
        undefined,
        updatedList
      );
    }
  };

  const computeReceiptStockDeltas = (
    prevReceipt: ServiceReceipt | null,
    nextReceipt: ServiceReceipt | null
  ): Record<string, number> => {
    const deltas: Record<string, number> = {};
    if (prevReceipt && prevReceipt.status !== 'Dibatalkan') {
      for (const item of prevReceipt.items) {
        if (item.sparepartId && item.qty > 0) {
          deltas[item.sparepartId] = (deltas[item.sparepartId] || 0) + item.qty;
        }
      }
    }
    if (nextReceipt && nextReceipt.status !== 'Dibatalkan') {
      for (const item of nextReceipt.items) {
        if (item.sparepartId && item.qty > 0) {
          deltas[item.sparepartId] = (deltas[item.sparepartId] || 0) - item.qty;
        }
      }
    }
    return deltas;
  };

  const handleSaveReceipt = async (
    receipt: ServiceReceipt,
    options?: { sendWhatsApp: boolean }
  ) => {
    const existingReceipt =
      receipts.find((r) => r.id === receipt.id) ?? null;
    const deltas = computeReceiptStockDeltas(existingReceipt, receipt);

    await saveReceipt(receipt);
    await upsertContact(receipt.customerName, receipt.customerPhone);
    const [updatedList, updatedContacts, stockResult] = await Promise.all([
      getAllReceipts(),
      getAllContacts(),
      applySparepartStockDeltas(deltas),
    ]);
    setReceipts(updatedList);
    setContacts(updatedContacts);
    setSpareparts(stockResult.spareparts);
    syncReceiptIncomeToAturKas(receipt);
    const dirtyOnSave: DirtyModelKey[] = ['receipts', 'contacts'];
    if (Object.keys(deltas).length > 0) dirtyOnSave.push('spareparts');
    markModelsDirty(dirtyOnSave);

    if (stockResult.touchedLowStock.length > 0) {
      setLowStockNotice(
        `Stok menipis: ${stockResult.touchedLowStock
          .map((s) => `${s.name} (${s.stock} ${s.unit})`)
          .join(', ')}`
      );
    }

    setFormOpen(false);
    setEditingReceipt(null);
    setSelectedReceiptId(receipt.id);
    if (notaPeriod !== 'semua') {
      const savedMonth = getLocalMonthKey(receipt.createdAt);
      if (savedMonth && savedMonth !== notaPeriod) {
        setNotaPeriod(savedMonth);
      }
    }
    if (options?.sendWhatsApp && receipt.customerPhone.trim()) {
      setAutoSendPromptReceiptId(receipt.id);
    } else {
      setAutoSendPromptReceiptId(null);
    }

    if (settings.autoBackupEnabled && isOnline && getAccessToken()) {
      void performAutoBackup(updatedList, settings, stockResult.spareparts);
    }
  };

  const handleAttachPdfLink = useCallback(
    async (receipt: ServiceReceipt): Promise<string | null> => {
      if (!navigator.onLine || !isEffectiveOnline()) {
        throw new Error(
          'Hubungkan Google Drive dan pastikan perangkat online untuk membuat link PDF.'
        );
      }
      const token = await handleEnsureValidToken();
      if (!token) {
        throw new Error(
          'Hubungkan Google Drive dan pastikan perangkat online untuk membuat link PDF.'
        );
      }

      const { blob, filename } = generateReceiptPdfBlob(receipt, settings);
      try {
        const { fileId, webViewLink } = await uploadReceiptPdfToDrive(
          token,
          filename,
          blob,
          receipt.pdfDriveFileId
        );
        const updated: ServiceReceipt = {
          ...receipt,
          pdfDriveFileId: fileId,
          pdfDriveUrl: webViewLink,
          syncStatus: 'pending',
        };
        await saveReceipt(updated);
        const updatedList = await getAllReceipts();
        setReceipts(updatedList);
        markModelsDirty(['receipts']);
        return webViewLink;
      } catch (err) {
        if (err instanceof DriveAuthExpiredError) {
          clearCachedToken();
          setHasToken(false);
        }
        throw err;
      }
    },
    [settings, handleEnsureValidToken]
  );

  const handleQuickUpdate = async (
    receipt: ServiceReceipt,
    patch: Partial<
      Pick<ServiceReceipt, 'status' | 'paymentStatus' | 'customerPhone'>
    >
  ) => {
    const nowIso = new Date().toISOString();
    const existingLogs: StatusLogEntry[] = receipt.statusLogs?.length
      ? receipt.statusLogs
      : [
          {
            id: `${receipt.id}-init`,
            status: 'Masuk',
            timestamp: receipt.createdAt,
          },
        ];

    const nextLogs =
      patch.status && patch.status !== receipt.status
        ? [
            ...existingLogs,
            {
              id: generateId(),
              status: patch.status,
              timestamp: nowIso,
            },
          ]
        : existingLogs;

    const updated: ServiceReceipt = {
      ...receipt,
      ...patch,
      updatedAt: nowIso,
      statusLogs: nextLogs,
      syncStatus: 'pending',
    };

    const deltas = computeReceiptStockDeltas(receipt, updated);
    await saveReceipt(updated);
    const phoneChanged =
      patch.customerPhone !== undefined && updated.customerName.trim() !== '';
    if (phoneChanged) {
      await upsertContact(updated.customerName, updated.customerPhone);
    }
    const [updatedList, stockResult, refreshedContacts] = await Promise.all([
      getAllReceipts(),
      applySparepartStockDeltas(deltas),
      phoneChanged ? getAllContacts() : Promise.resolve(null),
    ]);
    setReceipts(updatedList);
    setSpareparts(stockResult.spareparts);
    if (refreshedContacts) {
      setContacts(refreshedContacts);
    }
    syncReceiptIncomeToAturKas(updated);
    const dirtyOnQuick: DirtyModelKey[] = ['receipts'];
    if (Object.keys(deltas).length > 0) dirtyOnQuick.push('spareparts');
    if (phoneChanged) dirtyOnQuick.push('contacts');
    markModelsDirty(dirtyOnQuick);

    if (stockResult.touchedLowStock.length > 0) {
      setLowStockNotice(
        `Stok menipis: ${stockResult.touchedLowStock
          .map((s) => `${s.name} (${s.stock} ${s.unit})`)
          .join(', ')}`
      );
    }

    if (
      (settings.autoSendWhatsApp ?? true) &&
      patch.status &&
      (patch.status === 'Selesai' || patch.status === 'Diambil') &&
      receipt.customerPhone.trim()
    ) {
      setSelectedReceiptId(receipt.id);
      setAutoSendPromptReceiptId(receipt.id);
    }

    if (settings.autoBackupEnabled && isOnline && getAccessToken()) {
      void performAutoBackup(updatedList, settings, stockResult.spareparts);
    }
  };

  const handleConfirmDeleteReceipt = async () => {
    if (!receiptToDelete) return;
    const deltas = computeReceiptStockDeltas(receiptToDelete, null);
    const deletedId = receiptToDelete.id;
    await deleteReceiptById(deletedId);
    removeReceiptIncomeFromAturKas(deletedId);
    const [updatedList, stockResult] = await Promise.all([
      getAllReceipts(),
      applySparepartStockDeltas(deltas),
    ]);
    setReceipts(updatedList);
    setSpareparts(stockResult.spareparts);
    const dirtyOnDelete: DirtyModelKey[] = ['receipts'];
    if (Object.keys(deltas).length > 0) dirtyOnDelete.push('spareparts');
    markModelsDirty(dirtyOnDelete);
    if (selectedReceiptId === deletedId) {
      setSelectedReceiptId(null);
    }
    setReceiptToDelete(null);

    if (settings.autoBackupEnabled && isOnline && getAccessToken()) {
      void performAutoBackup(updatedList, settings, stockResult.spareparts);
    }
  };

  const handleSaveSparepart = async (item: SparepartItem) => {
    await saveSparepart(item);
    const updated = await getAllSpareparts();
    setSpareparts(updated);
    markModelsDirty(['spareparts']);
    if (settings.autoBackupEnabled && isOnline && getAccessToken()) {
      void performAutoBackup(receipts, settings, updated);
    }
  };

  const handleDeleteSparepart = async (id: string) => {
    await deleteSparepartById(id);
    const updated = await getAllSpareparts();
    setSpareparts(updated);
    markModelsDirty(['spareparts']);
    if (settings.autoBackupEnabled && isOnline && getAccessToken()) {
      void performAutoBackup(receipts, settings, updated);
    }
  };

  const handleAdjustSparepartStock = async (id: string, delta: number) => {
    const res = await applySparepartStockDeltas({ [id]: delta });
    setSpareparts(res.spareparts);
    markModelsDirty(['spareparts']);
    if (settings.autoBackupEnabled && isOnline && getAccessToken()) {
      void performAutoBackup(receipts, settings, res.spareparts);
    }
  };

  const handleSeedSpareparts = async () => {
    const nowIso = new Date().toISOString();
    const examples: SparepartItem[] = [
      {
        id: generateId(),
        code: 'SPR-001',
        name: 'Kapasitor Kipas Angin 1.5uF',
        category: 'Kipas / Setrika / Blender',
        stock: 8,
        minStock: 3,
        unit: 'pcs',
        buyPrice: 6000,
        sellPrice: 18000,
        updatedAt: nowIso,
      },
      {
        id: generateId(),
        code: 'SPR-002',
        name: 'Thermostat Magic Com 1.8L',
        category: 'Magic Com / Kompor Listrik',
        stock: 2,
        minStock: 3,
        unit: 'pcs',
        buyPrice: 12000,
        sellPrice: 35000,
        updatedAt: nowIso,
      },
      {
        id: generateId(),
        code: 'SPR-003',
        name: 'Heater Defrost & Bimetal Kulkas',
        category: 'Kulkas / Freezer',
        stock: 5,
        minStock: 2,
        unit: 'set',
        buyPrice: 75000,
        sellPrice: 150000,
        updatedAt: nowIso,
      },
      {
        id: generateId(),
        code: 'SPR-004',
        name: 'Drain Motor Mesin Cuci Top Load',
        category: 'Mesin Cuci',
        stock: 3,
        minStock: 2,
        unit: 'pcs',
        buyPrice: 110000,
        sellPrice: 185000,
        updatedAt: nowIso,
      },
      {
        id: generateId(),
        code: 'SPR-005',
        name: 'Kabel Power & Sekring Thermal',
        category: 'Umum',
        stock: 10,
        minStock: 4,
        unit: 'pcs',
        buyPrice: 5000,
        sellPrice: 15000,
        updatedAt: nowIso,
      },
    ];
    await bulkReplaceSpareparts(examples);
    setSpareparts(examples);
    markModelsDirty(['spareparts']);
  };

  const handleSaveSettings = async (updated: ShopSettings) => {
    await saveSettings(updated);
    setSettings(updated);
    markModelsDirty(['settings']);
    if (updated.autoBackupEnabled && isOnline && getAccessToken()) {
      void performAutoBackup(receipts, updated);
    }
  };

  const handleSeedExamples = async () => {
    const now = Date.now();
    const ym = getLocalMonthKey(new Date(now)).replace('-', '');
    const examples: ServiceReceipt[] = [
      {
        id: generateId(),
        receiptNo: `SN-${ym}-001`,
        createdAt: new Date(now - 3600 * 1000 * 5).toISOString(),
        updatedAt: new Date(now - 3600 * 1000 * 1).toISOString(),
        customerName: 'Pak Hendro',
        customerPhone: '081234567891',
        deviceCategory: 'Magic Com / Kompor Listrik',
        deviceBrandModel: 'Magic Com Miyako 1.8L MCM-508',
        serialOrImei: 'MYK508-88122',
        completeness: [],
        complaint: 'Nasi cepat basi dan lampu penghangat (warm) tidak menyala.',
        diagnosis:
          'Elemen penghangat tutup putus & thermostat diganti baru.',
        technicianName: 'Rizky',
        status: 'Selesai',
        statusLogs: [
          {
            id: generateId(),
            status: 'Masuk',
            timestamp: new Date(now - 3600 * 1000 * 5).toISOString(),
          },
          {
            id: generateId(),
            status: 'Dicek',
            timestamp: new Date(now - 3600 * 1000 * 4).toISOString(),
          },
          {
            id: generateId(),
            status: 'Proses',
            timestamp: new Date(now - 3600 * 1000 * 3).toISOString(),
          },
          {
            id: generateId(),
            status: 'Selesai',
            timestamp: new Date(now - 3600 * 1000 * 1).toISOString(),
          },
        ],
        items: [
          {
            id: generateId(),
            description: 'Elemen Tutup & Thermostat Magic Com',
            type: 'sparepart',
            qty: 1,
            price: 65000,
          },
          {
            id: generateId(),
            description: 'Jasa Perbaikan & Pengetesan',
            type: 'jasa',
            qty: 1,
            price: 60000,
          },
        ],
        discount: 0,
        dpAmount: 50000,
        paymentStatus: 'DP',
        warrantyDays: 30,
        warrantyValue: 1,
        warrantyUnit: 'bulan',
        estimatedDoneDate: getLocalDateKey(new Date(now)),
        notes: 'Unit sudah dites normal, siap diambil.',
        syncStatus: 'pending',
      },
      {
        id: generateId(),
        receiptNo: `SN-${ym}-002`,
        createdAt: new Date(now - 3600 * 1000 * 24).toISOString(),
        updatedAt: new Date(now - 3600 * 1000 * 12).toISOString(),
        customerName: 'Ibu Siti Rahmawati',
        customerPhone: '085678901234',
        deviceCategory: 'Kulkas / Freezer',
        deviceBrandModel: 'Kulkas Sharp 2 Pintu SJ-236MG',
        serialOrImei: 'SHP236MG-9910',
        completeness: [],
        complaint: 'Freezer dingin tapi bagian bawah tidak dingin sama sekali.',
        diagnosis:
          'Heater defrost putus dan saluran es tersumbat, ganti bimetal & heater.',
        technicianName: 'Hendra',
        status: 'Proses',
        statusLogs: [
          {
            id: generateId(),
            status: 'Masuk',
            timestamp: new Date(now - 3600 * 1000 * 24).toISOString(),
          },
          {
            id: generateId(),
            status: 'Dicek',
            timestamp: new Date(now - 3600 * 1000 * 20).toISOString(),
          },
          {
            id: generateId(),
            status: 'Proses',
            timestamp: new Date(now - 3600 * 1000 * 12).toISOString(),
          },
        ],
        items: [
          {
            id: generateId(),
            description: 'Heater Defrost & Bimetal Kulkas Sharp',
            type: 'sparepart',
            qty: 1,
            price: 165000,
          },
          {
            id: generateId(),
            description: 'Jasa Perbaikan & Cek Sirkulasi',
            type: 'jasa',
            qty: 1,
            price: 150000,
          },
        ],
        discount: 0,
        dpAmount: 0,
        paymentStatus: 'Belum Bayar',
        warrantyDays: 30,
        warrantyValue: 1,
        warrantyUnit: 'bulan',
        estimatedDoneDate: getLocalDateKey(new Date(now + 86400000)),
        notes: '',
        syncStatus: 'pending',
      },
      {
        id: generateId(),
        receiptNo: `SN-${ym}-003`,
        createdAt: new Date(now - 3600 * 1000 * 48).toISOString(),
        updatedAt: new Date(now - 3600 * 1000 * 26).toISOString(),
        customerName: 'Andi Wijaya',
        customerPhone: '081399887766',
        deviceCategory: 'Mesin Cuci',
        deviceBrandModel: 'Mesin Cuci Samsung Top Load 8 Kg',
        serialOrImei: 'WA80H4000SG',
        completeness: [],
        complaint: 'Tidak bisa membuang air dan muncul kode error 5E.',
        diagnosis: 'Motor pembuangan (drain motor) macet, ganti drain motor baru.',
        technicianName: 'Rizky',
        status: 'Diambil',
        statusLogs: [
          {
            id: generateId(),
            status: 'Masuk',
            timestamp: new Date(now - 3600 * 1000 * 48).toISOString(),
          },
          {
            id: generateId(),
            status: 'Proses',
            timestamp: new Date(now - 3600 * 1000 * 38).toISOString(),
          },
          {
            id: generateId(),
            status: 'Selesai',
            timestamp: new Date(now - 3600 * 1000 * 30).toISOString(),
          },
          {
            id: generateId(),
            status: 'Diambil',
            timestamp: new Date(now - 3600 * 1000 * 26).toISOString(),
          },
        ],
        items: [
          {
            id: generateId(),
            description: 'Drain Motor Mesin Cuci Samsung',
            type: 'sparepart',
            qty: 1,
            price: 185000,
          },
          {
            id: generateId(),
            description: 'Jasa Servis & Pembersihan Selang',
            type: 'jasa',
            qty: 1,
            price: 140000,
          },
        ],
        discount: 0,
        dpAmount: 325000,
        paymentStatus: 'Lunas',
        warrantyDays: 30,
        warrantyValue: 1,
        warrantyUnit: 'bulan',
        estimatedDoneDate: '',
        notes: '',
        syncStatus: 'pending',
      },
    ];

    await bulkReplaceReceipts(examples);
    const updatedContacts = await bulkUpsertContacts(
      examples.map((r) => ({ name: r.customerName, phone: r.customerPhone }))
    );
    setReceipts(examples);
    setContacts(updatedContacts);
    syncAllReceiptsIncomeToAturKas(examples);
    if (notaPeriod !== 'semua') {
      setNotaPeriod(getLocalMonthKey(examples[0].createdAt));
    }
    markModelsDirty(['receipts', 'contacts']);
    if (settings.autoBackupEnabled && isOnline && getAccessToken()) {
      void performAutoBackup(examples, settings);
    }
  };

  const selectedReceipt = useMemo(
    () => receipts.find((r) => r.id === selectedReceiptId) ?? null,
    [receipts, selectedReceiptId]
  );

  const notaMonthStats = useMemo(() => {
    const countsByMonth: Record<string, number> = {};
    const monthSet = new Set<string>([getCurrentMonthIso()]);
    if (notaPeriod !== 'semua') {
      monthSet.add(notaPeriod);
    }
    for (const r of receipts) {
      const ym = getLocalMonthKey(r.createdAt);
      if (ym) {
        monthSet.add(ym);
        countsByMonth[ym] = (countsByMonth[ym] || 0) + 1;
      }
    }
    const availableMonths = Array.from(monthSet).sort((a, b) =>
      b.localeCompare(a)
    );
    return { availableMonths, countsByMonth };
  }, [receipts, notaPeriod]);

  const periodReceipts = useMemo(() => {
    if (notaPeriod === 'semua') return receipts;
    return receipts.filter((r) => getLocalMonthKey(r.createdAt) === notaPeriod);
  }, [receipts, notaPeriod]);

  const otherMonthsInfo = useMemo(() => {
    if (notaPeriod === 'semua') {
      return {
        otherCount: 0,
        otherActiveCount: 0,
        latestOtherMonth: null as string | null,
      };
    }
    let otherCount = 0;
    let otherActiveCount = 0;
    let latestOtherMonth: string | null = null;
    for (const r of receipts) {
      const ym = getLocalMonthKey(r.createdAt);
      if (ym !== notaPeriod) {
        otherCount += 1;
        if (
          r.status === 'Masuk' ||
          r.status === 'Dicek' ||
          r.status === 'Proses' ||
          r.status === 'Selesai'
        ) {
          otherActiveCount += 1;
        }
        if (!latestOtherMonth || ym > latestOtherMonth) {
          latestOtherMonth = ym;
        }
      }
    }
    return { otherCount, otherActiveCount, latestOtherMonth };
  }, [receipts, notaPeriod]);

  const warrantyCounts = useMemo(() => {
    let aktif = 0;
    let habis = 0;
    let tanpa = 0;
    for (const r of periodReceipts) {
      const state = getReceiptWarrantyStatus(r).state;
      if (state === 'aktif') aktif += 1;
      else if (state === 'habis') habis += 1;
      else tanpa += 1;
    }
    return { aktif, habis, tanpa };
  }, [periodReceipts]);

  const filteredReceipts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return periodReceipts.filter((r) => {
      if (statusFilter !== 'Semua' && r.status !== statusFilter) return false;
      if (categoryFilter !== 'Semua' && r.deviceCategory !== categoryFilter) {
        return false;
      }
      if (warrantyFilter !== 'Semua') {
        const wState = getReceiptWarrantyStatus(r).state;
        if (warrantyFilter === 'Aktif' && wState !== 'aktif') return false;
        if (warrantyFilter === 'Habis' && wState !== 'habis') return false;
        if (warrantyFilter === 'Tanpa' && wState !== 'tanpa') return false;
      }
      if (!q) return true;
      return (
        r.receiptNo.toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q) ||
        r.customerPhone.toLowerCase().includes(q) ||
        r.deviceBrandModel.toLowerCase().includes(q) ||
        r.complaint.toLowerCase().includes(q)
      );
    });
  }, [
    periodReceipts,
    searchQuery,
    statusFilter,
    categoryFilter,
    warrantyFilter,
  ]);

  const metrics = useMemo(() => {
    let activeCount = 0;
    let readyCount = 0;
    let paidRevenue = 0;
    let pendingRevenue = 0;

    for (const r of periodReceipts) {
      if (r.status === 'Masuk' || r.status === 'Dicek' || r.status === 'Proses') {
        activeCount += 1;
      }
      if (r.status === 'Selesai') {
        readyCount += 1;
      }
      if (r.status === 'Dibatalkan') continue;
      const { grandTotal, remaining } = calculateReceiptTotals(r);
      if (r.paymentStatus === 'Lunas') {
        paidRevenue += grandTotal;
      } else if (r.paymentStatus === 'DP') {
        paidRevenue += Math.min(r.dpAmount || 0, grandTotal);
        pendingRevenue += remaining;
      } else {
        pendingRevenue += grandTotal;
      }
    }

    return {
      total: periodReceipts.length,
      activeCount,
      readyCount,
      paidRevenue,
      pendingRevenue,
    };
  }, [periodReceipts]);

  const lowStockSpareparts = useMemo(
    () => spareparts.filter((s) => s.stock <= s.minStock),
    [spareparts]
  );

  const pendingSchedulesCount = useMemo(
    () =>
      schedules.filter(
        (s) => s.status === 'Terjadwal' || s.status === 'Proses'
      ).length,
    [schedules]
  );

  const activeDebtsCount = useMemo(
    () => debts.filter((d) => d.status !== 'Lunas').length,
    [debts]
  );

  const openNewReceiptForm = () => {
    setEditingReceipt(null);
    setReceiptPrefill(null);
    setFormOpen(true);
  };

  const dueScheduleBannerSummary = useMemo(() => {
    const reminderCfg = loadReminderSettings();
    if (reminderCfg.frequency === 'off') {
      return { overdue: [], today: [], upcoming: [], allDue: [] };
    }
    return getDueActiveSchedules(
      schedules,
      reminderCfg.frequency === 'weekly' ? 7 : reminderCfg.daysBeforeVisit
    );
  }, [schedules]);

  const activeMenuTitle =
    workspace === 'backup'
      ? 'Backup & Sinkronisasi'
      : workspace === 'servisnota'
      ? activeTab === 'stok'
        ? 'Stok Sparepart'
        : activeTab === 'pengaturan'
        ? 'Pengaturan Toko'
        : 'ServisNota'
      : workspace === 'jadwal'
      ? 'Jadwal Servis'
      : workspace === 'harian'
      ? 'Pengeluaran Harian'
      : workspace === 'hutang'
      ? 'Catatan Hutang'
      : aturKasTab === 'kas'
      ? 'Buku Kas'
      : aturKasTab === 'alokasi'
      ? 'Alokasi & Simulasi'
      : aturKasTab === 'tutup-buku'
      ? 'Tutup Buku Bulanan'
      : 'AturKas';

  const isSubMenuActive =
    workspace === 'backup' ||
    workspace === 'hutang' ||
    (workspace === 'servisnota' && activeTab !== 'nota') ||
    (workspace === 'aturkas' && aturKasTab !== 'ringkasan');

  const viewTransitionKey =
    workspace === 'backup'
      ? 'backup'
      : workspace === 'jadwal'
      ? 'jadwal'
      : workspace === 'harian'
      ? 'harian'
      : workspace === 'hutang'
      ? 'hutang'
      : workspace === 'aturkas'
      ? 'aturkas'
      : `servisnota:${activeTab}`;

  const VIEW_ORDER: Record<string, number> = {
    'servisnota:nota': 0,
    jadwal: 1,
    'servisnota:jadwal': 1,
    harian: 2,
    hutang: 3,
    aturkas: 4,
    'servisnota:stok': 5,
    'servisnota:pengaturan': 6,
    backup: 7,
  };
  const [prevViewKey, setPrevViewKey] = useState(viewTransitionKey);
  const [viewDirection, setViewDirection] = useState(1);
  if (viewTransitionKey !== prevViewKey) {
    setPrevViewKey(viewTransitionKey);
    const nextOrder = VIEW_ORDER[viewTransitionKey] ?? 0;
    const prevOrder = VIEW_ORDER[prevViewKey] ?? 0;
    setViewDirection(nextOrder >= prevOrder ? 1 : -1);
  }

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen bg-slate-50 pb-20 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100 md:pb-10">
      {/* Top Header Bar (3-Zone Compact Bar dengan Tombol Menu Tersembunyi) */}
      <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6">
          {/* Zone 1: Tombol Buka Menu Tersembunyi + Judul Halaman Aktif */}
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Buka menu navigasi"
              aria-expanded={menuOpen}
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <Menu className="h-4 w-4" />
              <span className="hidden sm:inline">Menu</span>
            </button>
            <button
              type="button"
              onClick={() => {
                handleSwitchWorkspace('servisnota');
                setActiveTab('nota');
              }}
              className="truncate text-left text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-lg"
            >
              {activeMenuTitle}
            </button>
          </div>

          {/* Zone 2: Ringkasan Status Koneksi & Dirty-State Sync (Desktop/Tablet) */}
          <div className="hidden items-center gap-2 text-xs text-slate-500 dark:text-slate-400 md:flex">
            <span className="inline-flex items-center gap-1.5 font-medium whitespace-nowrap">
              {isOnline ? (
                <Cloud className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <CloudOff className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
              )}
              {isOnline ? 'Online' : 'Offline'}
            </span>
            <span aria-hidden="true">·</span>
            {isSyncing ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-blue-700 dark:text-blue-400 whitespace-nowrap">
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                Menyinkronkan...
              </span>
            ) : isDirty ? (
              <div className="flex items-center gap-2">
                <span
                  title={
                    dirtyModelLabels.length > 0
                      ? `Perubahan belum di-backup: ${dirtyModelLabels.join(', ')}`
                      : 'Ada data yang belum di-backup ke Google Drive'
                  }
                  className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-300 whitespace-nowrap"
                >
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  Menunggu Sinkronisasi
                  {dirtyModelLabels.length > 0
                    ? ` (${dirtyModelLabels.length})`
                    : ''}
                </span>
                <button
                  type="button"
                  onClick={() => void handleSyncNow()}
                  className="inline-flex min-h-[28px] items-center gap-1 rounded-md bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-amber-700 whitespace-nowrap shrink-0"
                >
                  <FolderSync className="h-3 w-3" />
                  Sinkron Sekarang
                </button>
              </div>
            ) : (
              <span className="whitespace-nowrap">Simpan lokal aman</span>
            )}
          </div>

          {/* Zone 3: 1 Primary CTA */}
          <div className="flex items-center shrink-0">
            {workspace === 'aturkas' || workspace === 'harian' ? (
              <button
                type="button"
                onClick={() => setAturKasAddSignal((s) => s + 1)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 sm:px-4 sm:text-sm whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                Catat Kas
              </button>
            ) : workspace === 'hutang' ? (
              <button
                type="button"
                onClick={() => setHutangAddSignal((s) => s + 1)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 sm:px-4 sm:text-sm whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                Catat Hutang
              </button>
            ) : workspace === 'jadwal' ? (
              <button
                type="button"
                onClick={() => setJadwalAddSignal((s) => s + 1)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 sm:px-4 sm:text-sm whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                Tambah Jadwal
              </button>
            ) : (
              <button
                type="button"
                onClick={openNewReceiptForm}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 sm:px-4 sm:text-sm whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                Nota Baru
              </button>
            )}
          </div>
        </div>

        {/* Mobile Header Dirty-State Sync Bar */}
        {(isDirty || isSyncing) && (
          <div className="flex items-center justify-between gap-2 border-t border-amber-200 bg-amber-50/95 px-4 py-1.5 text-[11px] text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/70 dark:text-amber-100 md:hidden">
            <div className="flex min-w-0 items-center gap-1.5 font-semibold">
              {isSyncing ? (
                <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin text-blue-700 dark:text-blue-400" />
              ) : (
                <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
              )}
              <span className="truncate">
                {isSyncing
                  ? 'Menyinkronkan data...'
                  : `Menunggu Sinkronisasi${
                      dirtyModelLabels.length > 0
                        ? ` (${dirtyModelLabels.slice(0, 2).join(', ')}${
                            dirtyModelLabels.length > 2 ? ', …' : ''
                          })`
                        : ''
                    }`}
              </span>
            </div>
            {!isSyncing && (
              <button
                type="button"
                onClick={() => void handleSyncNow()}
                className="inline-flex min-h-[26px] shrink-0 items-center gap-1 rounded-md bg-amber-600 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-amber-700 whitespace-nowrap"
              >
                <FolderSync className="h-3 w-3" />
                Sinkron Sekarang
              </button>
            )}
          </div>
        )}
      </header>

      {/* Slide-Over Navigation Drawer (Sistem Menu Tersembunyi — Nota di Barisan Pertama) */}
      <AnimatePresence>
        {menuOpen && (
          <div
            className="no-print fixed inset-0 z-50 flex"
            role="dialog"
            aria-modal="true"
            aria-label="Menu utama aplikasi"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              className="fixed inset-0 bg-slate-950/45 backdrop-blur-[2px]"
              onClick={() => setMenuOpen(false)}
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900"
            >
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Menu Aplikasi
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {isOnline ? (
                    <Cloud className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <CloudOff className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                  )}
                  <span>{isOnline ? 'Online · Siap Sinkron' : 'Mode Offline Aktif'}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Tutup menu"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
              {/* Menu Utama: Nota di Barisan Pertama */}
              <div>
                <div className="px-2.5 pb-1.5 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                  Menu Utama
                </div>
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      handleSwitchWorkspace('servisnota');
                      setActiveTab('nota');
                      setMenuOpen(false);
                    }}
                    className={`flex w-full min-h-[44px] items-center justify-between rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors ${
                      workspace === 'servisnota' && activeTab === 'nota'
                        ? 'bg-blue-700 text-white'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <FileText className="h-4 w-4 shrink-0" />
                      <span>Nota Servis</span>
                    </span>
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        workspace === 'servisnota' && activeTab === 'nota'
                          ? 'text-blue-100'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {receipts.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      handleSwitchWorkspace('jadwal');
                      setMenuOpen(false);
                    }}
                    className={`flex w-full min-h-[44px] items-center justify-between rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors ${
                      workspace === 'jadwal'
                        ? 'bg-blue-700 text-white'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <CalendarClock className="h-4 w-4 shrink-0" />
                      <span>Jadwal Servis &amp; Alat</span>
                    </span>
                    {pendingSchedulesCount > 0 && (
                      <span
                        className={`font-mono text-xs tabular-nums ${
                          workspace === 'jadwal'
                            ? 'text-blue-100'
                            : 'text-blue-700 dark:text-blue-400'
                        }`}
                      >
                        {pendingSchedulesCount}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      handleSwitchWorkspace('harian');
                      setMenuOpen(false);
                    }}
                    className={`flex w-full min-h-[44px] items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors ${
                      workspace === 'harian'
                        ? 'bg-blue-700 text-white'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Receipt className="h-4 w-4 shrink-0" />
                    <span>Pengeluaran Harian</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      handleSwitchWorkspace('hutang');
                      setMenuOpen(false);
                    }}
                    className={`flex w-full min-h-[44px] items-center justify-between rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors ${
                      workspace === 'hutang'
                        ? 'bg-blue-700 text-white'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <HandCoins className="h-4 w-4 shrink-0" />
                      <span>Catatan Hutang &amp; Piutang</span>
                    </span>
                    {activeDebtsCount > 0 && (
                      <span
                        className={`font-mono text-xs tabular-nums ${
                          workspace === 'hutang'
                            ? 'text-blue-100'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {activeDebtsCount}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      handleSwitchWorkspace('aturkas');
                      setAturKasTab('ringkasan');
                      setMenuOpen(false);
                    }}
                    className={`flex w-full min-h-[44px] items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors ${
                      workspace === 'aturkas' && aturKasTab === 'ringkasan'
                        ? 'bg-blue-700 text-white'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Wallet className="h-4 w-4 shrink-0" />
                    <span>Keuangan (Ringkasan)</span>
                  </button>
                </div>
              </div>

              {/* Sub-Menu Bengkel & Pelanggan */}
              <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                <div className="px-2.5 pb-1.5 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                  Bengkel &amp; Pelanggan
                </div>
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      handleSwitchWorkspace('servisnota');
                      setActiveTab('stok');
                      setMenuOpen(false);
                    }}
                    className={`flex w-full min-h-[42px] items-center justify-between rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                      workspace === 'servisnota' && activeTab === 'stok'
                        ? 'bg-blue-50 font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Package className="h-4 w-4 shrink-0" />
                      <span>Stok Sparepart</span>
                    </span>
                    {lowStockSpareparts.length > 0 && (
                      <span className="font-mono text-xs font-bold text-amber-600 tabular-nums dark:text-amber-400">
                        {lowStockSpareparts.length}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setContactsModalOpen(true);
                    }}
                    className="flex w-full min-h-[42px] items-center justify-between rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <span className="flex items-center gap-2.5">
                      <Smartphone className="h-4 w-4 shrink-0" />
                      <span>Kontak HP Pelanggan</span>
                    </span>
                    <span className="font-mono text-xs text-slate-400 tabular-nums dark:text-slate-500">
                      {contacts.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      handleSwitchWorkspace('servisnota');
                      setActiveTab('pengaturan');
                      setMenuOpen(false);
                    }}
                    className={`flex w-full min-h-[42px] items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                      workspace === 'servisnota' && activeTab === 'pengaturan'
                        ? 'bg-blue-50 font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Settings className="h-4 w-4 shrink-0" />
                    <span>Pengaturan Toko</span>
                  </button>
                </div>
              </div>

              {/* Sub-Menu Keuangan AturKas */}
              <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                <div className="px-2.5 pb-1.5 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                  Kelola Keuangan (AturKas)
                </div>
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      handleSwitchWorkspace('aturkas');
                      setAturKasTab('kas');
                      setMenuOpen(false);
                    }}
                    className={`flex w-full min-h-[42px] items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                      workspace === 'aturkas' && aturKasTab === 'kas'
                        ? 'bg-blue-50 font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <BookOpen className="h-4 w-4 shrink-0" />
                    <span>Buku Kas &amp; Ekspor</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      handleSwitchWorkspace('aturkas');
                      setAturKasTab('alokasi');
                      setMenuOpen(false);
                    }}
                    className={`flex w-full min-h-[42px] items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                      workspace === 'aturkas' && aturKasTab === 'alokasi'
                        ? 'bg-blue-50 font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <PieChartIcon className="h-4 w-4 shrink-0" />
                    <span>Alokasi &amp; Simulasi</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      handleSwitchWorkspace('aturkas');
                      setAturKasTab('tutup-buku');
                      setMenuOpen(false);
                    }}
                    className={`flex w-full min-h-[42px] items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors ${
                      workspace === 'aturkas' && aturKasTab === 'tutup-buku'
                        ? 'bg-blue-50 font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <CalendarCheck2 className="h-4 w-4 shrink-0" />
                    <span>Tutup Buku Bulanan</span>
                  </button>
                </div>
              </div>

              {/* 1 Backup Terpadu */}
              <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    handleSwitchWorkspace('backup');
                    setMenuOpen(false);
                  }}
                  className={`flex w-full min-h-[44px] items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors ${
                    workspace === 'backup'
                      ? 'bg-blue-700 text-white'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <HardDrive className="h-4 w-4 shrink-0" />
                  <span>Backup &amp; Sinkronisasi</span>
                </button>
              </div>
            </div>

            {/* Footer Drawer: Tema & Install PWA */}
            <div className="space-y-2 border-t border-slate-200 p-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
                  }
                  className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  {theme === 'dark' ? (
                    <>
                      <Sun className="h-4 w-4 text-amber-400" />
                      <span>Mode Terang</span>
                    </>
                  ) : (
                    <>
                      <Moon className="h-4 w-4 text-slate-600" />
                      <span>Mode Gelap</span>
                    </>
                  )}
                </button>
                <PWAInstallButton variant="toolbar" />
              </div>
            </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <OfflineIndicator
        pendingCount={effectivePendingCount}
        isDirty={isDirty}
        dirtyLabels={dirtyModelLabels}
      />

      {!reminderBannerDismissed &&
        dueScheduleBannerSummary.allDue.length > 0 &&
        workspace !== 'jadwal' && (
          <div className="no-print border-b border-blue-200 bg-blue-50/90 px-4 py-2 text-xs text-blue-950 dark:border-blue-900/60 dark:bg-blue-950/60 dark:text-blue-100 sm:px-6">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
                <span>
                  <strong className="font-mono tabular-nums">
                    {dueScheduleBannerSummary.allDue.length}
                  </strong>{' '}
                  jadwal servis aktif mendekati tanggal kunjungan (
                  {dueScheduleBannerSummary.allDue[0].customerName} —{' '}
                  {dueScheduleBannerSummary.allDue[0].deviceBrandModel})
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleSwitchWorkspace('jadwal')}
                  className="rounded-md bg-blue-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
                >
                  Lihat Jadwal
                </button>
                <button
                  type="button"
                  onClick={() => setReminderBannerDismissed(true)}
                  className="text-[11px] font-semibold text-blue-700 hover:underline dark:text-blue-300"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        )}

      <main className="no-print mx-auto max-w-6xl overflow-x-clip px-4 py-4 sm:px-6 sm:py-5">
        <AnimatePresence mode="wait" initial={false} custom={viewDirection}>
          <motion.div
            key={viewTransitionKey}
            custom={viewDirection}
            initial={{ opacity: 0, x: viewDirection * 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: viewDirection * -12 }}
            transition={{ duration: 0.17, ease: [0.16, 1, 0.3, 1] }}
          >
        {workspace === 'backup' ? (
          <BackupView
            isOnline={isOnline}
            user={user}
            hasToken={hasToken}
            isLoggingIn={isLoggingIn}
            isSyncing={isSyncing}
            syncError={syncError}
            syncNotice={syncNotice}
            receipts={receipts}
            spareparts={spareparts}
            schedules={schedules}
            debts={debts}
            pendingSyncCount={effectivePendingCount}
            settings={settings}
            driveFiles={driveFiles}
            isLoadingFiles={isLoadingFiles}
            aturKasTransactions={aturKasSnapshot.transactions}
            aturKasConfig={aturKasSnapshot.config}
            aturKasDriveSettings={aturKasDriveSettings}
            aturKasDriveFiles={aturKasDriveFiles}
            onGoogleLogin={handleGoogleLogin}
            onGoogleLogout={handleGoogleLogout}
            onToggleAutoBackup={handleToggleAutoBackup}
            onManualDriveBackup={handleBackupAllToDrive}
            onCreateSnapshot={handleCreateSnapshot}
            onRefreshDriveFiles={refreshDriveFiles}
            onRestoreFromDrive={handleRestoreFromDrive}
            onDeleteDriveFile={handleDeleteDriveFile}
            onRestoreAturKasFromDrive={handleRestoreAturKasFromDrive}
            onDeleteAturKasDriveFile={handleDeleteAturKasDriveFile}
            onImportLocalBackup={handleImportLocalBackup}
            onImportAturKasLocalBackup={handleImportAturKasLocalBackup}
          />
        ) : workspace === 'hutang' ? (
          <DebtView
            debts={debts}
            contacts={contacts}
            aturKasConfig={aturKasSnapshot.config}
            externalAddSignal={hutangAddSignal}
            onSaveDebt={handleSaveDebt}
            onDeleteDebt={handleDeleteDebt}
            onRecordDebtPayment={handleRecordDebtPayment}
            onImportContacts={handleImportContacts}
            onOpenContactsSync={() => setContactsModalOpen(true)}
          />
        ) : workspace === 'aturkas' || workspace === 'harian' ? (
          <AturKasWorkspace
            activeTab={workspace === 'harian' ? 'harian' : aturKasTab}
            onChangeTab={(nextTab) => {
              if (nextTab === 'backup') {
                handleSwitchWorkspace('backup');
              } else if (nextTab === 'harian') {
                handleSwitchWorkspace('harian');
              } else {
                handleSwitchWorkspace('aturkas');
                setAturKasTab(nextTab);
              }
            }}
            isOnline={isOnline}
            user={user}
            hasToken={hasToken}
            isLoggingIn={isLoggingIn}
            onGoogleLogin={handleGoogleLogin}
            onGoogleLogout={handleGoogleLogout}
            onEnsureValidToken={handleEnsureValidToken}
            onClearExpiredToken={handleClearExpiredToken}
            serviceReceipts={receipts}
            externalAddSignal={aturKasAddSignal}
            unifiedAutoBackupEnabled={settings.autoBackupEnabled}
          />
        ) : workspace === 'jadwal' ? (
          <ScheduleView
            schedules={schedules}
            contacts={contacts}
            prefillContact={schedulePrefillContact}
            externalAddSignal={jadwalAddSignal}
            onClearPrefillContact={() => setSchedulePrefillContact(null)}
            onOpenContactsSync={() => setContactsModalOpen(true)}
            onSaveSchedule={handleSaveSchedule}
            onDeleteSchedule={handleDeleteSchedule}
            onImportContacts={handleImportContacts}
            onCreateReceiptFromSchedule={(schedule) => {
              setEditingReceipt(null);
              setReceiptPrefill({
                name: schedule.customerName,
                phone: schedule.customerPhone,
                deviceBrandModel: schedule.deviceBrandModel,
                complaint: schedule.jobDescription,
                notes: schedule.address
                  ? `Lokasi: ${schedule.visitType} (${schedule.address})`
                  : '',
              });
              setFormOpen(true);
            }}
            onPushToolsExpenseToAturKas={handlePushToolsExpenseToAturKas}
          />
        ) : (
          <>
        {activeTab === 'nota' && (
          <div className="space-y-4">
            {/* Workspace Utility Strip */}
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-2xl">
                  {settings.shopName}
                </h1>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    {isOnline ? (
                      <Cloud className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <CloudOff className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                    )}
                    {isOnline ? 'Online' : 'Offline'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {hasToken
                      ? settings.autoBackupEnabled
                        ? isSyncing
                          ? 'Menyinkronkan...'
                          : pendingSyncCount > 0
                          ? `${pendingSyncCount} nota tunggu sync`
                          : 'Auto-backup Drive aktif'
                        : 'Drive terhubung'
                      : user
                      ? `Akun: ${user.email}`
                      : 'Simpan lokal'}
                  </span>
                  {settings.lastBackupAt && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        Sync {formatWaktuLengkap(settings.lastBackupAt)}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setContactsModalOpen(true)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  <Smartphone className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" />
                  Kontak HP ({contacts.length})
                </button>
                <PWAInstallButton variant="toolbar" />
                {!hasToken && (
                  <button
                    type="button"
                    disabled={user ? !isOnline || isLoggingIn : false}
                    onClick={
                      user
                        ? handleGoogleLogin
                        : () => handleSwitchWorkspace('backup')
                    }
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-50 dark:border-blue-900/60 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60 whitespace-nowrap shrink-0"
                  >
                    <HardDrive className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" />
                    {user
                      ? isLoggingIn
                        ? 'Menyambungkan...'
                        : 'Lanjutkan Drive'
                      : 'Hubungkan Drive'}
                  </button>
                )}
              </div>
            </div>

            {isOnline &&
              !hasToken &&
              (pendingSyncCount > 0 ||
                (Boolean(user) && settings.autoBackupEnabled)) && (
                <div className="flex flex-col justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200 sm:flex-row sm:items-center">
                  <span className="text-xs sm:text-sm">
                    {user ? (
                      <>
                        Akun Google <strong>{user.email}</strong> tersimpan.
                        Ketuk sekali untuk melanjutkan sinkronisasi otomatis
                        {pendingSyncCount > 0
                          ? ` (${pendingSyncCount} perubahan menunggu)`
                          : ''}
                        .
                      </>
                    ) : (
                      <>
                        <strong className="font-mono tabular-nums">
                          {pendingSyncCount}
                        </strong>{' '}
                        nota belum dibackup ke Google Drive.
                      </>
                    )}
                  </span>
                  <button
                    type="button"
                    disabled={user ? isLoggingIn : false}
                    onClick={
                      user
                        ? handleGoogleLogin
                        : () => handleSwitchWorkspace('backup')
                    }
                    className="min-h-[38px] rounded-lg bg-amber-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {user
                      ? isLoggingIn
                        ? 'Menyambungkan...'
                        : 'Lanjutkan & Sinkronkan'
                      : 'Backup Sekarang'}
                  </button>
                </div>
              )}

            {savedDraft && !formOpen && (
              <div className="flex flex-col justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-950 dark:border-blue-900/60 dark:bg-blue-950/50 dark:text-blue-200 sm:flex-row sm:items-center">
                <div className="min-w-0">
                  <div className="text-xs font-bold sm:text-sm">
                    Ada draf nota belum selesai tersimpan otomatis
                  </div>
                  <p className="mt-0.5 truncate text-xs text-blue-800 dark:text-blue-300">
                    {[
                      savedDraft.customerName || 'Pelanggan belum diisi',
                      savedDraft.deviceBrandModel,
                      savedDraft.complaint,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={openNewReceiptForm}
                    className="min-h-[36px] rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
                  >
                    Lanjutkan Draf
                  </button>
                  <button
                    type="button"
                    onClick={() => clearReceiptDraft()}
                    className="min-h-[36px] rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-200 whitespace-nowrap shrink-0"
                  >
                    Buang Draf
                  </button>
                </div>
              </div>
            )}

            {(lowStockNotice || lowStockSpareparts.length > 0) && (
              <div className="flex flex-col justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200 sm:flex-row sm:items-center">
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0" />
                  <span className="text-xs sm:text-sm">
                    {lowStockNotice || (
                      <>
                        <strong className="font-mono tabular-nums">
                          {lowStockSpareparts.length}
                        </strong>{' '}
                        sparepart stoknya menipis atau habis (
                        {lowStockSpareparts
                          .slice(0, 3)
                          .map((s) => `${s.name}: ${s.stock} ${s.unit}`)
                          .join(', ')}
                        ).
                      </>
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setLowStockNotice(null);
                      setActiveTab('stok');
                    }}
                    className="min-h-[36px] rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 whitespace-nowrap shrink-0"
                  >
                    Kelola Stok
                  </button>
                </div>
              </div>
            )}

            {/* Monthly Period Toolbar for Nota Servis */}
            <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Rekap Nota Bulanan
                  </h2>
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    ·{' '}
                    {notaPeriod === 'semua'
                      ? 'Semua Bulan'
                      : formatMonthLabel(notaPeriod)}
                    {' · '}
                    <span className="font-mono tabular-nums">
                      {periodReceipts.length}
                    </span>{' '}
                    nota
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Pilih bulan untuk melihat pemasukan, garansi, dan status pengerjaan per periode.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() =>
                      setNotaPeriod((prev) =>
                        prev === 'semua'
                          ? getPreviousMonthIso(getCurrentMonthIso())
                          : getPreviousMonthIso(prev)
                      )
                    }
                    title="Bulan sebelumnya"
                    aria-label="Bulan sebelumnya"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-slate-100"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>

                  <select
                    value={notaPeriod}
                    onChange={(e) => setNotaPeriod(e.target.value)}
                    aria-label="Pilih periode bulan nota"
                    className="h-8 bg-transparent px-2 text-xs font-semibold text-slate-800 focus:outline-none dark:text-slate-100"
                  >
                    {notaMonthStats.availableMonths.map((ym) => (
                      <option
                        key={ym}
                        value={ym}
                        className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100"
                      >
                        {formatMonthLabel(ym)} (
                        {notaMonthStats.countsByMonth[ym] || 0})
                      </option>
                    ))}
                    <option
                      value="semua"
                      className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100"
                    >
                      Semua Bulan ({receipts.length})
                    </option>
                  </select>

                  <button
                    type="button"
                    onClick={() =>
                      setNotaPeriod((prev) =>
                        prev === 'semua'
                          ? getCurrentMonthIso()
                          : getNextMonthIso(prev)
                      )
                    }
                    title="Bulan berikutnya"
                    aria-label="Bulan berikutnya"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-slate-100"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                {notaPeriod !== getCurrentMonthIso() && (
                  <button
                    type="button"
                    onClick={() => setNotaPeriod(getCurrentMonthIso())}
                    className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                  >
                    Bulan Ini
                  </button>
                )}

                <button
                  type="button"
                  disabled={periodReceipts.length === 0}
                  onClick={() =>
                    exportReceiptsMonthlyCsv(
                      notaPeriod,
                      periodReceipts,
                      notaPeriod === 'semua'
                        ? 'Semua Bulan'
                        : formatMonthLabel(notaPeriod)
                    )
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                  Ekspor CSV
                </button>
              </div>
            </div>

            {/* Banner info jika ada nota aktif / data di bulan lain */}
            {notaPeriod !== 'semua' &&
              receipts.length > 0 &&
              (periodReceipts.length === 0 ||
                otherMonthsInfo.otherActiveCount > 0) && (
                <div className="flex flex-col gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    {periodReceipts.length === 0 ? (
                      <span>
                        Belum ada nota pada{' '}
                        <strong>{formatMonthLabel(notaPeriod)}</strong>. Ada{' '}
                        <strong className="font-mono tabular-nums">
                          {otherMonthsInfo.otherCount}
                        </strong>{' '}
                        nota tersimpan di bulan lainnya.
                      </span>
                    ) : (
                      <span>
                        Ada{' '}
                        <strong className="font-mono tabular-nums">
                          {otherMonthsInfo.otherActiveCount}
                        </strong>{' '}
                        servis dari bulan sebelumnya yang masih aktif (belum
                        diambil).
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {otherMonthsInfo.latestOtherMonth && (
                      <button
                        type="button"
                        onClick={() =>
                          setNotaPeriod(otherMonthsInfo.latestOtherMonth!)
                        }
                        className="inline-flex min-h-[32px] items-center rounded-lg border border-blue-300 bg-white px-2.5 py-1 text-xs font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-200 dark:hover:bg-blue-950/60 whitespace-nowrap"
                      >
                        Buka {formatMonthLabel(otherMonthsInfo.latestOtherMonth)}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setNotaPeriod('semua')}
                      className="inline-flex min-h-[32px] items-center rounded-lg bg-blue-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
                    >
                      Lihat Semua Bulan
                    </button>
                  </div>
                </div>
              )}

            {/* 4-Column KPI Summary Strip */}
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <span>Total Nota</span>
                  <FileText className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                </div>
                <div className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
                  {metrics.total}
                </div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900/60 dark:bg-amber-950/40">
                <div className="flex items-center justify-between text-xs font-semibold text-amber-800 dark:text-amber-300">
                  <span>Diproses</span>
                  <Wrench className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                </div>
                <div className="mt-2 font-mono text-2xl font-bold text-amber-800 tabular-nums dark:text-amber-300">
                  {metrics.activeCount}
                </div>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/40">
                <div className="flex items-center justify-between text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                  <span>Siap Diambil</span>
                  <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                </div>
                <div className="mt-2 font-mono text-2xl font-bold text-emerald-800 tabular-nums dark:text-emerald-300">
                  {metrics.readyCount}
                </div>
              </div>
              <div className="rounded-xl border border-blue-700 bg-blue-700 p-4 text-white">
                <div className="flex items-center justify-between text-xs font-semibold text-blue-100">
                  <span>Uang Masuk</span>
                  <Wallet className="h-4 w-4 text-blue-100" />
                </div>
                <div className="mt-2 font-mono text-xl font-bold text-white tabular-nums sm:text-2xl">
                  {formatRupiah(metrics.paidRevenue)}
                </div>
                {metrics.pendingRevenue > 0 && (
                  <div className="mt-1 text-[11px] font-medium text-blue-100 tabular-nums">
                    Sisa tagihan: {formatRupiah(metrics.pendingRevenue)}
                  </div>
                )}
              </div>
            </div>

            {/* Monthly / Daily / Weekly Revenue Visualization */}
            <RevenueChartCard
              receipts={receipts}
              selectedPeriod={notaPeriod}
              onSelectMonth={(ym) => setNotaPeriod(ym)}
            />

            {/* Search, Category Dropdown & Interactive Segmented Filter */}
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:items-center">
                <div className="relative flex-1 lg:max-w-sm">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nota, nama, WA, atau unit..."
                    className="h-11 w-full rounded-lg border border-slate-200 bg-white pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>

                <select
                  value={categoryFilter}
                  onChange={(e) =>
                    setCategoryFilter(
                      e.target.value as 'Semua' | DeviceCategory
                    )
                  }
                  aria-label="Filter kategori perangkat"
                  className="h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:w-52"
                >
                  <option value="Semua">Semua Kategori</option>
                  {DEVICE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900">
                {FILTER_TABS.map((tab) => {
                  const active = statusFilter === tab;
                  const tabColor =
                    tab !== 'Semua' ? getServiceStatusColor(tab) : null;
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setStatusFilter(tab)}
                      className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? tabColor
                            ? tabColor.activeBgClass
                            : 'bg-blue-700 text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                      }`}
                    >
                      {!active && tabColor && (
                        <span
                          className="h-2 w-2 rounded-sm shrink-0"
                          style={{ backgroundColor: tabColor.hex }}
                          aria-hidden="true"
                        />
                      )}
                      {tab}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Filter Status Garansi untuk Pengecekan Klaim Pelanggan */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <ShieldCheck className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                <span>Status Garansi:</span>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setWarrantyFilter('Semua')}
                  className={`min-h-[32px] rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    warrantyFilter === 'Semua'
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  Semua ({periodReceipts.length})
                </button>
                <button
                  type="button"
                  onClick={() => setWarrantyFilter('Aktif')}
                  className={`min-h-[32px] rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    warrantyFilter === 'Aktif'
                      ? 'bg-emerald-700 text-white'
                      : 'text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/50'
                  }`}
                >
                  Masih Aktif ({warrantyCounts.aktif})
                </button>
                <button
                  type="button"
                  onClick={() => setWarrantyFilter('Habis')}
                  className={`min-h-[32px] rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    warrantyFilter === 'Habis'
                      ? 'bg-red-600 text-white'
                      : 'text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50'
                  }`}
                >
                  Habis ({warrantyCounts.habis})
                </button>
                {warrantyCounts.tanpa > 0 && (
                  <button
                    type="button"
                    onClick={() => setWarrantyFilter('Tanpa')}
                    className={`min-h-[32px] rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                      warrantyFilter === 'Tanpa'
                        ? 'bg-slate-700 text-white dark:bg-slate-600'
                        : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                  >
                    Tanpa Garansi ({warrantyCounts.tanpa})
                  </button>
                )}
              </div>
            </div>

            {/* Receipt Data Table / Empty / Loading State */}
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              {isLoading ? (
                <div className="divide-y divide-slate-100 p-4 dark:divide-slate-800">
                  {[1, 2, 3].map((row) => (
                    <div
                      key={row}
                      className="flex items-center justify-between py-4"
                    >
                      <div className="space-y-2">
                        <div className="h-4 w-40 rounded bg-slate-100 dark:bg-slate-800" />
                        <div className="h-3 w-64 rounded bg-slate-100 dark:bg-slate-800" />
                      </div>
                      <div className="h-4 w-24 rounded bg-slate-100 dark:bg-slate-800" />
                    </div>
                  ))}
                </div>
              ) : filteredReceipts.length === 0 ? (
                <div className="px-6 py-14 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                    <Wrench className="h-6 w-6" />
                  </div>
                  <h2 className="mt-4 text-base font-bold text-slate-900 dark:text-slate-100">
                    {receipts.length === 0
                      ? 'Belum Ada Nota Servis'
                      : periodReceipts.length === 0 && notaPeriod !== 'semua'
                      ? `Belum Ada Nota di ${formatMonthLabel(notaPeriod)}`
                      : 'Nota Tidak Ditemukan'}
                  </h2>
                  <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600 dark:text-slate-400">
                    {receipts.length === 0
                      ? 'Catat servis elektronik pertama Anda. Nota otomatis tersimpan offline di perangkat, bisa langsung dikirim ke WhatsApp, dan dicadangkan ke Google Drive.'
                      : periodReceipts.length === 0 && notaPeriod !== 'semua'
                      ? 'Buat nota baru untuk bulan ini atau tampilkan semua bulan untuk melihat riwayat nota sebelumnya.'
                      : 'Coba ubah kata kunci pencarian atau pilih filter status lainnya.'}
                  </p>
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={openNewReceiptForm}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
                    >
                      <Plus className="h-4 w-4" />
                      {receipts.length === 0
                        ? 'Buat Nota Pertama'
                        : 'Buat Nota Baru'}
                    </button>
                    {receipts.length > 0 &&
                      periodReceipts.length === 0 &&
                      notaPeriod !== 'semua' && (
                        <button
                          type="button"
                          onClick={() => setNotaPeriod('semua')}
                          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                        >
                          Tampilkan Semua Bulan ({receipts.length})
                        </button>
                      )}
                    {receipts.length === 0 && (
                      <button
                        type="button"
                        onClick={handleSeedExamples}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                      >
                        Muat 3 Contoh Nota
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {/* Desktop High-Density Table */}
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                          <th className="px-5 py-3">No. Nota &amp; Tanggal</th>
                          <th className="px-4 py-3">Pelanggan</th>
                          <th className="px-4 py-3">Perangkat &amp; Keluhan</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3 text-right">Total Biaya</th>
                          <th className="px-5 py-3 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {filteredReceipts.map((r) => {
                          const { grandTotal } = calculateReceiptTotals(r);
                          const warrantyInfo = getReceiptWarrantyStatus(r);
                          const waPreset =
                            r.status === 'Selesai' || r.status === 'Diambil'
                              ? 'selesai'
                              : r.status === 'Dicek' || r.status === 'Proses'
                              ? 'estimasi'
                              : 'masuk';
                          const quickWaUrl = buildWhatsAppUrl(
                            r.customerPhone,
                            buildWhatsAppMessage(r, settings, waPreset)
                          );

                          return (
                            <tr
                              key={r.id}
                              onClick={() => setSelectedReceiptId(r.id)}
                              className="cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                            >
                              <td className="px-5 py-3.5 align-top">
                                <div className="font-mono text-xs font-bold text-slate-900 tabular-nums dark:text-slate-100">
                                  {r.receiptNo}
                                </div>
                                <div className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                                  {formatTanggalSingkat(r.createdAt)}
                                  {' · '}
                                  {r.syncStatus === 'synced'
                                    ? 'Drive OK'
                                    : 'Lokal'}
                                </div>
                              </td>
                              <td className="px-4 py-3.5 align-top">
                                <div className="font-semibold text-slate-900 dark:text-slate-100">
                                  {r.customerName}
                                </div>
                                <div className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                                  {r.customerPhone || '-'}
                                </div>
                              </td>
                              <td className="max-w-xs px-4 py-3.5 align-top">
                                <div className="truncate font-medium text-slate-900 dark:text-slate-100">
                                  {r.deviceBrandModel}
                                </div>
                                <div className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-slate-500 dark:text-slate-400">
                                  <span
                                    className="h-2 w-2 rounded-sm shrink-0"
                                    style={{
                                      backgroundColor: getDeviceCategoryColor(
                                        r.deviceCategory
                                      ).hex,
                                    }}
                                    aria-hidden="true"
                                  />
                                  <span
                                    className={`font-semibold shrink-0 ${
                                      getDeviceCategoryColor(r.deviceCategory)
                                        .textClass
                                    }`}
                                  >
                                    {r.deviceCategory}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="truncate">{r.complaint}</span>
                                </div>
                              </td>
                              <td className="px-4 py-3.5 align-top">
                                <div
                                  className={`inline-flex items-center gap-1.5 text-xs font-bold ${getStatusTextClass(
                                    r.status
                                  )}`}
                                >
                                  <span
                                    className="h-2 w-2 rounded-sm shrink-0"
                                    style={{
                                      backgroundColor: getServiceStatusColor(
                                        r.status
                                      ).hex,
                                    }}
                                    aria-hidden="true"
                                  />
                                  {r.status}
                                </div>
                                <div
                                  className={`mt-0.5 text-xs font-medium ${getPaymentTextClass(
                                    r.paymentStatus
                                  )}`}
                                >
                                  {r.paymentStatus}
                                </div>
                                <div
                                  className={`mt-0.5 text-[11px] font-semibold tabular-nums ${
                                    warrantyInfo.state === 'aktif'
                                      ? 'text-blue-700 dark:text-blue-400'
                                      : warrantyInfo.state === 'habis'
                                      ? 'text-red-600 dark:text-red-400'
                                      : 'text-slate-400 dark:text-slate-500'
                                  }`}
                                >
                                  {warrantyInfo.shortLabel}
                                </div>
                              </td>
                              <td className="px-4 py-3.5 text-right align-top">
                                <div className="font-mono font-bold text-slate-900 tabular-nums dark:text-slate-100">
                                  {formatRupiah(grandTotal)}
                                </div>
                                {r.dpAmount > 0 && r.paymentStatus !== 'Lunas' && (
                                  <div className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                                    DP {formatRupiah(r.dpAmount)}
                                  </div>
                                )}
                              </td>
                              <td
                                className="px-5 py-3.5 text-right align-top"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="inline-flex items-center gap-2">
                                  <a
                                    href={quickWaUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60 whitespace-nowrap shrink-0"
                                    title="Kirim Nota ke WhatsApp"
                                  >
                                    <MessageCircle className="h-3.5 w-3.5" />
                                    WA
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedReceiptId(r.id)}
                                    className="inline-flex min-h-[34px] items-center rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                                  >
                                    Buka
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Touch-Friendly Tap List */}
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 md:hidden">
                    {filteredReceipts.map((r) => {
                      const { grandTotal } = calculateReceiptTotals(r);
                      const warrantyInfo = getReceiptWarrantyStatus(r);
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setSelectedReceiptId(r.id)}
                          className="flex w-full items-start justify-between gap-3 px-4 py-3.5 text-left active:bg-slate-50 dark:active:bg-slate-800/50"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                              <span className="font-mono font-bold text-slate-800 tabular-nums dark:text-slate-200">
                                {r.receiptNo}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                {formatTanggalSingkat(r.createdAt)}
                              </span>
                            </div>
                            <div className="mt-1 truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                              {r.customerName} — {r.deviceBrandModel}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-slate-600 dark:text-slate-400">
                              <span
                                className="h-2 w-2 rounded-sm shrink-0"
                                style={{
                                  backgroundColor: getDeviceCategoryColor(
                                    r.deviceCategory
                                  ).hex,
                                }}
                                aria-hidden="true"
                              />
                              <span
                                className={`font-semibold shrink-0 ${
                                  getDeviceCategoryColor(r.deviceCategory)
                                    .textClass
                                }`}
                              >
                                {r.deviceCategory}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{r.complaint}</span>
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                              <span
                                className={`inline-flex items-center gap-1.5 font-bold ${getStatusTextClass(
                                  r.status
                                )}`}
                              >
                                <span
                                  className="h-2 w-2 rounded-sm shrink-0"
                                  style={{
                                    backgroundColor: getServiceStatusColor(
                                      r.status
                                    ).hex,
                                  }}
                                  aria-hidden="true"
                                />
                                {r.status}
                              </span>
                              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                                ·
                              </span>
                              <span
                                className={`font-medium ${getPaymentTextClass(
                                  r.paymentStatus
                                )}`}
                              >
                                {r.paymentStatus}
                              </span>
                              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                                ·
                              </span>
                              <span
                                className={`text-[11px] font-semibold tabular-nums ${
                                  warrantyInfo.state === 'aktif'
                                    ? 'text-blue-700 dark:text-blue-400'
                                    : warrantyInfo.state === 'habis'
                                    ? 'text-red-600 dark:text-red-400'
                                    : 'text-slate-400 dark:text-slate-500'
                                }`}
                              >
                                {warrantyInfo.shortLabel}
                              </span>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100">
                              {formatRupiah(grandTotal)}
                            </div>
                            <div className="mt-1 text-[11px] text-slate-400">
                              {r.syncStatus === 'synced' ? 'Drive OK' : 'Lokal'}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {activeTab === 'jadwal' && (
          <ScheduleView
            schedules={schedules}
            contacts={contacts}
            prefillContact={schedulePrefillContact}
            externalAddSignal={jadwalAddSignal}
            onClearPrefillContact={() => setSchedulePrefillContact(null)}
            onOpenContactsSync={() => setContactsModalOpen(true)}
            onSaveSchedule={handleSaveSchedule}
            onDeleteSchedule={handleDeleteSchedule}
            onImportContacts={handleImportContacts}
            onCreateReceiptFromSchedule={(schedule) => {
              setEditingReceipt(null);
              setReceiptPrefill({
                name: schedule.customerName,
                phone: schedule.customerPhone,
                deviceBrandModel: schedule.deviceBrandModel,
                complaint: schedule.jobDescription,
                notes: schedule.address
                  ? `Lokasi: ${schedule.visitType} (${schedule.address})`
                  : '',
              });
              setFormOpen(true);
            }}
            onPushToolsExpenseToAturKas={handlePushToolsExpenseToAturKas}
          />
        )}

        {activeTab === 'stok' && (
          <InventarisView
            spareparts={spareparts}
            onSaveSparepart={handleSaveSparepart}
            onDeleteSparepart={handleDeleteSparepart}
            onAdjustStock={handleAdjustSparepartStock}
            onSeedExamples={handleSeedSpareparts}
          />
        )}

        {activeTab === 'pengaturan' && (
          <SettingsView
            settings={settings}
            onSaveSettings={handleSaveSettings}
          />
        )}
          </>
        )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Mobile Bottom Tab Bar (Thumb Zone: Nota di Barisan Pertama) */}
      <nav
        aria-label="Navigasi utama"
        className="no-print fixed right-0 bottom-0 left-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 md:hidden"
      >
        <div className="grid h-14 grid-cols-5 items-center">
          <button
            type="button"
            onClick={() => {
              handleSwitchWorkspace('servisnota');
              setActiveTab('nota');
            }}
            className={`relative flex h-full flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors ${
              workspace === 'servisnota' && activeTab === 'nota'
                ? 'text-blue-700 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {workspace === 'servisnota' && activeTab === 'nota' && (
              <motion.span
                layoutId="mobile-tab-bar-indicator"
                transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                className="absolute top-0 right-3 left-3 h-0.5 rounded-full bg-blue-700 dark:bg-blue-400"
              />
            )}
            <FileText className="h-4 w-4" />
            <span>Nota</span>
          </button>
          <button
            type="button"
            onClick={() => handleSwitchWorkspace('jadwal')}
            className={`relative flex h-full flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors ${
              workspace === 'jadwal'
                ? 'text-blue-700 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {workspace === 'jadwal' && (
              <motion.span
                layoutId="mobile-tab-bar-indicator"
                transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                className="absolute top-0 right-3 left-3 h-0.5 rounded-full bg-blue-700 dark:bg-blue-400"
              />
            )}
            <CalendarClock className="h-4 w-4" />
            <span>
              Jadwal
              {pendingSchedulesCount > 0 ? ` (${pendingSchedulesCount})` : ''}
            </span>
          </button>
          <button
            type="button"
            onClick={() => handleSwitchWorkspace('harian')}
            className={`relative flex h-full flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors ${
              workspace === 'harian'
                ? 'text-blue-700 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {workspace === 'harian' && (
              <motion.span
                layoutId="mobile-tab-bar-indicator"
                transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                className="absolute top-0 right-3 left-3 h-0.5 rounded-full bg-blue-700 dark:bg-blue-400"
              />
            )}
            <Receipt className="h-4 w-4" />
            <span>Harian</span>
          </button>
          <button
            type="button"
            onClick={() => {
              handleSwitchWorkspace('aturkas');
              setAturKasTab('ringkasan');
            }}
            className={`relative flex h-full flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors ${
              workspace === 'aturkas' && aturKasTab === 'ringkasan'
                ? 'text-blue-700 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {workspace === 'aturkas' && aturKasTab === 'ringkasan' && (
              <motion.span
                layoutId="mobile-tab-bar-indicator"
                transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                className="absolute top-0 right-3 left-3 h-0.5 rounded-full bg-blue-700 dark:bg-blue-400"
              />
            )}
            <Wallet className="h-4 w-4" />
            <span>Keuangan</span>
          </button>
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            className={`relative flex h-full flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors ${
              menuOpen || isSubMenuActive
                ? 'text-blue-700 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {(menuOpen || isSubMenuActive) && (
              <motion.span
                layoutId="mobile-tab-bar-indicator"
                transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                className="absolute top-0 right-3 left-3 h-0.5 rounded-full bg-blue-700 dark:bg-blue-400"
              />
            )}
            <Menu className="h-4 w-4" />
            <span>Menu</span>
          </button>
        </div>
      </nav>

      {/* Contacts Sync & Directory Modal */}
      <ContactsSyncModal
        open={contactsModalOpen}
        contacts={contacts}
        receipts={receipts}
        schedules={schedules}
        onImportContacts={handleImportContacts}
        onDeleteContacts={handleDeleteContacts}
        onCreateReceiptForContact={(contact) => {
          setEditingReceipt(null);
          setReceiptPrefill({
            name: contact.name,
            phone: contact.phone,
          });
          setFormOpen(true);
        }}
        onCreateScheduleForContact={(contact) => {
          setSchedulePrefillContact(contact);
          handleSwitchWorkspace('jadwal');
        }}
        onClose={() => setContactsModalOpen(false)}
      />

      {/* Create / Edit Receipt Modal */}
      <ReceiptFormModal
        open={formOpen}
        initialReceipt={editingReceipt}
        prefillCustomer={receiptPrefill}
        existingReceipts={receipts}
        contacts={contacts}
        spareparts={spareparts}
        defaultWarrantyDays={settings.defaultWarrantyDays}
        defaultWarrantyValue={settings.defaultWarrantyValue}
        defaultWarrantyUnit={settings.defaultWarrantyUnit}
        defaultAutoSendWhatsApp={settings.autoSendWhatsApp ?? true}
        onImportContacts={handleImportContacts}
        onSave={handleSaveReceipt}
        onClose={() => {
          setFormOpen(false);
          setEditingReceipt(null);
          setReceiptPrefill(null);
        }}
      />

      {/* Receipt Preview, Print & WhatsApp Drawer */}
      <ReceiptDetailDrawer
        receipt={selectedReceipt}
        settings={settings}
        isOnline={isOnline}
        hasDriveToken={hasToken}
        autoSendPrompt={
          selectedReceipt !== null &&
          autoSendPromptReceiptId === selectedReceipt.id
        }
        onDismissAutoSendPrompt={() => setAutoSendPromptReceiptId(null)}
        onAttachPdfLink={handleAttachPdfLink}
        onClose={() => {
          setSelectedReceiptId(null);
          setAutoSendPromptReceiptId(null);
        }}
        onEdit={(receipt) => {
          setEditingReceipt(receipt);
          setFormOpen(true);
        }}
        onDelete={(receipt) => setReceiptToDelete(receipt)}
        onQuickUpdate={handleQuickUpdate}
      />

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={receiptToDelete !== null}
        title="Hapus Nota Servis?"
        description={
          receiptToDelete
            ? `Nota ${receiptToDelete.receiptNo} (${receiptToDelete.customerName} - ${receiptToDelete.deviceBrandModel}) akan dihapus dari perangkat ini.`
            : ''
        }
        confirmLabel="Hapus Nota"
        destructive
        onConfirm={handleConfirmDeleteReceipt}
        onCancel={() => setReceiptToDelete(null)}
      />

      {/* Dialog Peringatan Sesi Google Drive Kedaluwarsa <= 5 Menit */}
      {sessionExpiryDialogOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="drive-session-expiry-title"
        >
          <div className="w-full max-w-md rounded-xl border border-amber-200 bg-white p-6 shadow-xl dark:border-amber-900/60 dark:bg-slate-900">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300">
                <Clock className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3
                  id="drive-session-expiry-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  Sesi Google Drive Akan Kedaluwarsa
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  Izin akses Google Drive untuk akun{' '}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {user?.email || 'Google Anda'}
                  </strong>{' '}
                  akan berakhir dalam{' '}
                  <span className="font-mono font-bold text-amber-700 tabular-nums dark:text-amber-300">
                    {sessionRemainingSec !== null
                      ? `${Math.floor(sessionRemainingSec / 60)}:${String(
                          sessionRemainingSec % 60
                        ).padStart(2, '0')}`
                      : '< 5 menit'}
                  </span>
                  . Perpanjang sesi sekarang agar sinkronisasi otomatis tetap
                  berjalan tanpa perlu login ulang.
                </p>
              </div>
            </div>

            {sessionExtendError && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
                {sessionExtendError}
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  dismissedSessionWarningRef.current = true;
                  setSessionExpiryDialogOpen(false);
                }}
                className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Nanti
              </button>
              {sessionExtendError && (
                <button
                  type="button"
                  disabled={isLoggingIn}
                  onClick={async () => {
                    await handleGoogleLogin();
                    setSessionExpiryDialogOpen(false);
                    setSessionExtendError(null);
                  }}
                  className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-60 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200"
                >
                  Masuk Ulang
                </button>
              )}
              <button
                type="button"
                disabled={isExtendingSession || !isOnline}
                onClick={() => void handleExtendDriveSession()}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${
                    isExtendingSession ? 'animate-spin' : ''
                  }`}
                />
                {isExtendingSession ? 'Memperpanjang...' : 'Perpanjang Sesi'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
      <AIAssistant settings={settings} onApply={handleSaveSettings} />
    </MotionConfig>
  );
}
