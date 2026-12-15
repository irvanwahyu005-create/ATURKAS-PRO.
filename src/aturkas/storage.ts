import { calculateReceiptTotals } from '../lib/format';
import { generateId } from '../lib/id';
import { markModelsDirty } from '../lib/syncDirtyState';
import type { ServiceReceipt } from '../types/receipt';
import type {
  AllocationCadence,
  AllocationItem,
  AllocationKey,
  AllocationPercentages,
  AllocationPreset,
  AturKasConfig,
  AturKasDriveSettings,
  BudgetStatus,
  KasTransaction,
  MonthlyAllocationSnapshot,
  MonthlyClosingRecord,
  ZakatMode,
} from './types';

export function getLocalDateIso(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthIso(date: Date = new Date()): string {
  return getLocalDateIso(date).slice(0, 7);
}

export function getPreviousMonthIso(ym: string): string {
  const [yStr, mStr] = ym.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return ym;
  const prev = new Date(y, m - 2, 1);
  return `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
}

export function getNextMonthIso(ym: string): string {
  const [yStr, mStr] = ym.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return ym;
  const next = new Date(y, m, 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
}

export const ALLOCATION_COLOR_PALETTE: string[] = [
  '#1d4ed8', // Biru
  '#0f766e', // Teal
  '#d97706', // Amber
  '#7c3aed', // Ungu
  '#0284c7', // Biru Langit
  '#e11d48', // Rose
  '#15803d', // Hijau
  '#dc2626', // Merah
  '#4f46e5', // Indigo
  '#475569', // Slate
];

export const DEFAULT_ALLOCATIONS: AllocationItem[] = [
  {
    key: 'tabungan',
    label: 'Tabungan',
    shortLabel: 'Tabungan',
    color: '#1d4ed8',
    quickActionLabel: 'Catat Setoran Tabungan',
    cadence: 'fleksibel',
  },
  {
    key: 'belanja',
    label: 'Belanja',
    shortLabel: 'Belanja',
    color: '#0f766e',
    quickActionLabel: 'Catat Belanja',
    cadence: 'fleksibel',
  },
  {
    key: 'uangJalan',
    label: 'Uang Jalan',
    shortLabel: 'Uang Jalan',
    color: '#d97706',
    quickActionLabel: 'Catat Uang Jalan',
    cadence: 'fleksibel',
  },
  {
    key: 'istri',
    label: 'Istri',
    shortLabel: 'Jatah Istri',
    color: '#7c3aed',
    quickActionLabel: 'Salurkan Jatah Istri',
    cadence: 'fleksibel',
  },
  {
    key: 'bank',
    label: 'Bank (Bulanan)',
    shortLabel: 'Bank',
    color: '#0284c7',
    quickActionLabel: 'Bayar Cicilan Bank',
    cadence: 'bulanan',
  },
  {
    key: 'mekar',
    label: 'Mekar (Mingguan)',
    shortLabel: 'Mekar',
    color: '#e11d48',
    quickActionLabel: 'Bayar Mingguan Mekar',
    cadence: 'mingguan',
  },
  {
    key: 'zakat',
    label: 'Zakat',
    shortLabel: 'Zakat',
    color: '#15803d',
    quickActionLabel: 'Salurkan Zakat',
    cadence: 'fleksibel',
  },
];

export const ALLOCATION_META = DEFAULT_ALLOCATIONS;

export const DEFAULT_PERCENTAGES: AllocationPercentages = {
  tabungan: 15,
  belanja: 35,
  uangJalan: 15,
  istri: 12.5,
  bank: 10,
  mekar: 10,
  zakat: 2.5,
};

export const DEFAULT_CONFIG: AturKasConfig = {
  percentages: { ...DEFAULT_PERCENTAGES },
  zakatMode: 'bruto',
  allocations: DEFAULT_ALLOCATIONS.map((a) => ({ ...a })),
  archivedLabels: {},
  monthlyClosings: [],
};

export const DEFAULT_DRIVE_SETTINGS: AturKasDriveSettings = {
  autoBackupConsent: false,
  driveFileId: null,
  lastBackupAt: null,
  pendingSync: false,
};

export const ALLOCATION_PRESETS: AllocationPreset[] = [
  {
    id: 'standar-keluarga',
    name: 'Standar Keluarga + Bank & Mekar',
    description:
      'Seimbang antara belanja, jatah istri, cicilan Bank bulanan, setoran Mekar mingguan, tabungan, dan zakat.',
    percentages: {
      tabungan: 15,
      belanja: 35,
      uangJalan: 15,
      istri: 12.5,
      bank: 10,
      mekar: 10,
      zakat: 2.5,
    },
  },
  {
    id: 'prioritas-angsuran',
    name: 'Prioritas Bank & Mekar',
    description:
      'Memperbesar porsi angsuran bulanan Bank dan setoran mingguan Mekar agar cicilan selalu aman.',
    percentages: {
      tabungan: 10,
      belanja: 30,
      uangJalan: 12.5,
      istri: 12.5,
      bank: 17.5,
      mekar: 15,
      zakat: 2.5,
    },
  },
  {
    id: 'fokus-tabungan',
    name: 'Fokus Tabungan',
    description:
      'Menekan pos konsumtif untuk memperbesar dana darurat & tabungan sambil tetap menjaga pos Bank dan Mekar.',
    percentages: {
      tabungan: 30,
      belanja: 30,
      uangJalan: 12.5,
      istri: 12.5,
      bank: 7.5,
      mekar: 5,
      zakat: 2.5,
    },
  },
  {
    id: 'prioritas-belanja',
    name: 'Prioritas Belanja Pokok',
    description:
      'Mengutamakan kebutuhan pokok harian keluarga saat pengeluaran rumah tangga meningkat.',
    percentages: {
      tabungan: 12.5,
      belanja: 47.5,
      uangJalan: 15,
      istri: 15,
      bank: 5,
      mekar: 2.5,
      zakat: 2.5,
    },
  },
];

export const DAILY_EXPENSE_PRESETS: Array<{
  tag: string;
  label: string;
  defaultCategory: AllocationKey;
  placeholder: string;
}> = [
  {
    tag: 'Cicilan Bank',
    label: 'Bank (Bulanan)',
    defaultCategory: 'bank',
    placeholder: 'Bayar angsuran bank bulan ini',
  },
  {
    tag: 'Setoran Mekar',
    label: 'Mekar (Mingguan)',
    defaultCategory: 'mekar',
    placeholder: 'Setoran mingguan Mekar',
  },
  {
    tag: 'Rokok',
    label: 'Rokok',
    defaultCategory: 'uangJalan',
    placeholder: 'Beli rokok',
  },
  {
    tag: 'Bensin',
    label: 'Bensin',
    defaultCategory: 'uangJalan',
    placeholder: 'Isi BBM motor/mobil',
  },
  {
    tag: 'Jajan',
    label: 'Jajan',
    defaultCategory: 'uangJalan',
    placeholder: 'Jajan / kopi / camilan',
  },
  {
    tag: 'Belanja Alat Servis',
    label: 'Alat Servis',
    defaultCategory: 'belanja',
    placeholder: 'Beli timah, kapasitor, obeng, dll',
  },
  {
    tag: 'Makan & Minum',
    label: 'Makan',
    defaultCategory: 'belanja',
    placeholder: 'Makan siang / air galon',
  },
  {
    tag: 'Pulsa / Paket',
    label: 'Pulsa/Data',
    defaultCategory: 'uangJalan',
    placeholder: 'Isi kuota atau token listrik',
  },
  {
    tag: 'Lainnya',
    label: 'Lainnya',
    defaultCategory: 'uangJalan',
    placeholder: 'Pengeluaran harian lainnya',
  },
];

const LS_TRANSACTIONS = 'aturkas_transactions_v1';
const LS_CONFIG = 'aturkas_config_v1';
const LS_DRIVE = 'aturkas_drive_v1';

export function getAllocations(
  config?: Partial<AturKasConfig> | null
): AllocationItem[] {
  if (config?.allocations && Array.isArray(config.allocations) && config.allocations.length > 0) {
    return config.allocations;
  }
  return DEFAULT_ALLOCATIONS;
}

export function createAllocationKey(
  label: string,
  existingKeys: Iterable<string>
): string {
  const existingSet = new Set(existingKeys);
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
  const base = slug ? `pos_${slug}` : 'pos_baru';
  if (!existingSet.has(base)) return base;
  let suffix = 2;
  while (existingSet.has(`${base}_${suffix}`)) {
    suffix += 1;
  }
  return `${base}_${suffix}`;
}

export function loadAturKasTransactions(): KasTransaction[] {
  try {
    const raw = localStorage.getItem(LS_TRANSACTIONS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAturKasTransactions(list: KasTransaction[]) {
  try {
    localStorage.setItem(LS_TRANSACTIONS, JSON.stringify(list));
  } catch {
    // Abaikan jika penyimpanan penuh
  }
}

export function appendAturKasTransaction(tx: KasTransaction): KasTransaction[] {
  const existing = loadAturKasTransactions();
  const next = [tx, ...existing];
  saveAturKasTransactions(next);
  notifyAturKasExternalUpdate();
  return next;
}

function notifyAturKasExternalUpdate() {
  markModelsDirty(['kasTransactions']);
  const drive = loadAturKasDriveSettings();
  if (drive.autoBackupConsent && !drive.pendingSync) {
    saveAturKasDriveSettings({ ...drive, pendingSync: true });
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('aturkas:external-update'));
  }
}

export function getReceiptPaidAmount(receipt: ServiceReceipt): number {
  if (receipt.status === 'Dibatalkan') return 0;
  if (receipt.paymentStatus === 'Lunas') {
    return Math.max(0, Math.round(calculateReceiptTotals(receipt).grandTotal));
  }
  if (receipt.paymentStatus === 'DP') {
    return Math.max(0, Math.round(receipt.dpAmount || 0));
  }
  return 0;
}

function toLocalIsoDateFromTimestamp(ts?: string): string {
  if (!ts) return getLocalDateIso();
  if (/^\d{4}-\d{2}-\d{2}$/.test(ts)) return ts;
  const parsed = new Date(ts);
  if (Number.isNaN(parsed.getTime())) {
    return ts.slice(0, 10) || getLocalDateIso();
  }
  return getLocalDateIso(parsed);
}

function buildServisIncomeFields(receipt: ServiceReceipt, paidAmount: number) {
  return {
    date: toLocalIsoDateFromTimestamp(receipt.updatedAt || receipt.createdAt),
    type: 'pemasukan' as const,
    category: 'pemasukan_umum' as const,
    title: `Hasil Servis ${receipt.receiptNo} (${receipt.customerName})`,
    amount: paidAmount,
    notes: `${receipt.deviceBrandModel} · Status ${receipt.paymentStatus}`,
    sourceReceiptId: receipt.id,
  };
}

export function resolveOpenTransactionDate(
  config: Partial<AturKasConfig> | null | undefined,
  preferredDate: string
): string {
  const fallbackToday = getLocalDateIso();
  const base = /^\d{4}-\d{2}-\d{2}$/.test(preferredDate)
    ? preferredDate
    : fallbackToday;
  if (!isMonthClosed(config, base)) return base;
  if (!isMonthClosed(config, fallbackToday)) return fallbackToday;

  let ym =
    base.slice(0, 7) > fallbackToday.slice(0, 7)
      ? base.slice(0, 7)
      : fallbackToday.slice(0, 7);
  for (let i = 0; i < 24; i += 1) {
    ym = getNextMonthIso(ym);
    if (!isMonthClosed(config, ym)) {
      return `${ym}-01`;
    }
  }
  return base;
}

export function syncReceiptIncomeToAturKas(receipt: ServiceReceipt): boolean {
  const existing = loadAturKasTransactions();
  const config = loadAturKasConfig();
  const paidAmount = getReceiptPaidAmount(receipt);
  const nowIso = new Date().toISOString();

  const matching = existing.filter((tx) => tx.sourceReceiptId === receipt.id);
  const lockedEntries = matching.filter((tx) => isMonthClosed(config, tx.date));
  const openEntries = matching.filter((tx) => !isMonthClosed(config, tx.date));
  const lockedTotal = lockedEntries.reduce((sum, tx) => sum + tx.amount, 0);
  const openTarget = Math.max(0, paidAmount - lockedTotal);

  if (openTarget <= 0) {
    if (openEntries.length === 0) return false;
    const openIds = new Set(openEntries.map((tx) => tx.id));
    const next = existing.filter((tx) => !openIds.has(tx.id));
    saveAturKasTransactions(next);
    notifyAturKasExternalUpdate();
    return true;
  }

  const baseFields = buildServisIncomeFields(receipt, openTarget);
  const openDate = resolveOpenTransactionDate(config, baseFields.date);
  const fields = {
    ...baseFields,
    date: openDate,
    notes:
      lockedEntries.length > 0
        ? `${baseFields.notes} · Pelunasan lanjutan`
        : baseFields.notes,
  };

  if (openEntries.length === 1) {
    const cur = openEntries[0];
    if (
      cur.date === fields.date &&
      cur.type === fields.type &&
      cur.category === fields.category &&
      cur.title === fields.title &&
      cur.amount === fields.amount &&
      cur.notes === fields.notes
    ) {
      return false;
    }
  }

  let next: KasTransaction[];
  if (openEntries.length >= 1) {
    const primaryOpenId = openEntries[0].id;
    const openIds = new Set(openEntries.map((tx) => tx.id));
    next = existing.reduce<KasTransaction[]>((acc, tx) => {
      if (!openIds.has(tx.id)) {
        acc.push(tx);
        return acc;
      }
      if (tx.id === primaryOpenId) {
        acc.push({ ...tx, ...fields, updatedAt: nowIso });
      }
      return acc;
    }, []);
  } else {
    next = [
      {
        id: generateId(),
        ...fields,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      ...existing,
    ];
  }

  saveAturKasTransactions(next);
  notifyAturKasExternalUpdate();
  return true;
}

export function removeReceiptIncomeFromAturKas(receiptId: string): boolean {
  const existing = loadAturKasTransactions();
  const config = loadAturKasConfig();
  const next = existing.filter(
    (tx) =>
      tx.sourceReceiptId !== receiptId || isMonthClosed(config, tx.date)
  );
  if (next.length === existing.length) return false;
  saveAturKasTransactions(next);
  notifyAturKasExternalUpdate();
  return true;
}

export function syncAllReceiptsIncomeToAturKas(
  receipts: ServiceReceipt[]
): number {
  const existing = loadAturKasTransactions();
  const config = loadAturKasConfig();
  const receiptsById = new Map(receipts.map((r) => [r.id, r]));
  const nowIso = new Date().toISOString();
  let changedCount = 0;

  const lockedTotalByReceipt = new Map<string, number>();
  for (const tx of existing) {
    if (tx.sourceReceiptId && isMonthClosed(config, tx.date)) {
      lockedTotalByReceipt.set(
        tx.sourceReceiptId,
        (lockedTotalByReceipt.get(tx.sourceReceiptId) || 0) + tx.amount
      );
    }
  }

  const handledOpenReceiptIds = new Set<string>();
  const updatedExisting: KasTransaction[] = [];

  for (const tx of existing) {
    if (!tx.sourceReceiptId) {
      updatedExisting.push(tx);
      continue;
    }
    if (isMonthClosed(config, tx.date)) {
      // Jangan pernah ubah atau hapus transaksi yang sudah masuk bulan Tutup Buku
      updatedExisting.push(tx);
      continue;
    }
    const r = receiptsById.get(tx.sourceReceiptId);
    if (!r || handledOpenReceiptIds.has(tx.sourceReceiptId)) {
      changedCount++;
      continue;
    }
    handledOpenReceiptIds.add(tx.sourceReceiptId);

    const paidAmount = getReceiptPaidAmount(r);
    const lockedTotal = lockedTotalByReceipt.get(r.id) || 0;
    const openTarget = Math.max(0, paidAmount - lockedTotal);
    if (openTarget <= 0) {
      changedCount++;
      continue;
    }

    const baseFields = buildServisIncomeFields(r, openTarget);
    const openDate = resolveOpenTransactionDate(config, baseFields.date);
    const fields = {
      ...baseFields,
      date: openDate,
      notes:
        lockedTotal > 0
          ? `${baseFields.notes} · Pelunasan lanjutan`
          : baseFields.notes,
    };

    if (
      tx.date !== fields.date ||
      tx.type !== fields.type ||
      tx.category !== fields.category ||
      tx.title !== fields.title ||
      tx.amount !== fields.amount ||
      tx.notes !== fields.notes
    ) {
      updatedExisting.push({ ...tx, ...fields, updatedAt: nowIso });
      changedCount++;
    } else {
      updatedExisting.push(tx);
    }
  }

  const newEntries: KasTransaction[] = [];
  for (const r of receipts) {
    if (handledOpenReceiptIds.has(r.id)) continue;
    handledOpenReceiptIds.add(r.id);
    const paidAmount = getReceiptPaidAmount(r);
    const lockedTotal = lockedTotalByReceipt.get(r.id) || 0;
    const openTarget = Math.max(0, paidAmount - lockedTotal);
    if (openTarget > 0) {
      const baseFields = buildServisIncomeFields(r, openTarget);
      const openDate = resolveOpenTransactionDate(config, baseFields.date);
      newEntries.push({
        id: generateId(),
        ...baseFields,
        date: openDate,
        notes:
          lockedTotal > 0
            ? `${baseFields.notes} · Pelunasan lanjutan`
            : baseFields.notes,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      changedCount++;
    }
  }

  if (changedCount > 0) {
    saveAturKasTransactions([...newEntries, ...updatedExisting]);
    notifyAturKasExternalUpdate();
  }
  return changedCount;
}

function sanitizeCadence(raw?: string): AllocationCadence {
  if (raw === 'bulanan' || raw === 'mingguan') return raw;
  return 'fleksibel';
}

export function normalizeAturKasConfig(
  rawConfig?: Partial<AturKasConfig> | null
): AturKasConfig {
  if (!rawConfig || !rawConfig.percentages) {
    return {
      percentages: { ...DEFAULT_PERCENTAGES },
      zakatMode: 'bruto',
      allocations: DEFAULT_ALLOCATIONS.map((a) => ({ ...a })),
      archivedLabels: {},
      monthlyClosings: [],
    };
  }

  const rawPct = rawConfig.percentages as Record<string, unknown>;
  const hasCustomList =
    Array.isArray(rawConfig.allocations) && rawConfig.allocations.length > 0;

  const seenKeys = new Set<string>();
  const allocations: AllocationItem[] = hasCustomList
    ? rawConfig
        .allocations!.filter(
          (item): item is AllocationItem =>
            Boolean(item && typeof item.key === 'string' && item.key.trim())
        )
        .reduce<AllocationItem[]>((acc, item, idx) => {
          const key = item.key.trim();
          if (seenKeys.has(key)) return acc;
          seenKeys.add(key);
          const label = (item.label || key).trim();
          const shortLabel = (item.shortLabel || label).trim();
          acc.push({
            key,
            label,
            shortLabel,
            color:
              item.color ||
              ALLOCATION_COLOR_PALETTE[idx % ALLOCATION_COLOR_PALETTE.length],
            quickActionLabel:
              (item.quickActionLabel || `Catat ${shortLabel}`).trim(),
            cadence: sanitizeCadence(item.cadence),
          });
          return acc;
        }, [])
    : DEFAULT_ALLOCATIONS.map((a) => ({ ...a }));

  if (allocations.length === 0) {
    allocations.push(...DEFAULT_ALLOCATIONS.map((a) => ({ ...a })));
  }

  // Pertahankan total 100% bagi pengguna lama yang belum memiliki pos bank/mekar
  const percentages: AllocationPercentages = {};
  for (const item of allocations) {
    const val = Number(rawPct[item.key] ?? 0);
    percentages[item.key] =
      Number.isFinite(val) && val >= 0 ? Math.round(val * 100) / 100 : 0;
  }

  const rawClosings = Array.isArray(rawConfig.monthlyClosings)
    ? rawConfig.monthlyClosings
    : [];
  const seenMonths = new Set<string>();
  const monthlyClosings: MonthlyClosingRecord[] = [];
  for (const rec of rawClosings) {
    if (!rec || typeof rec.month !== 'string' || !/^\d{4}-\d{2}$/.test(rec.month)) {
      continue;
    }
    if (seenMonths.has(rec.month)) continue;
    seenMonths.add(rec.month);
    monthlyClosings.push({
      month: rec.month,
      closedAt: typeof rec.closedAt === 'string' ? rec.closedAt : new Date().toISOString(),
      openingBalance: Number(rec.openingBalance) || 0,
      openingFromMonth:
        typeof rec.openingFromMonth === 'string' ? rec.openingFromMonth : null,
      totalIncome: Math.max(0, Math.round(Number(rec.totalIncome) || 0)),
      totalExpense: Math.max(0, Math.round(Number(rec.totalExpense) || 0)),
      netSurplus: Math.round(Number(rec.netSurplus) || 0),
      closingBalance: Math.round(Number(rec.closingBalance) || 0),
      carryOverToNextMonth: Boolean(rec.carryOverToNextMonth),
      carryOverAmount: Math.max(0, Math.round(Number(rec.carryOverAmount) || 0)),
      txCount: Math.max(0, Math.round(Number(rec.txCount) || 0)),
      incomeCount: Math.max(0, Math.round(Number(rec.incomeCount) || 0)),
      expenseCount: Math.max(0, Math.round(Number(rec.expenseCount) || 0)),
      allocationSnapshots: Array.isArray(rec.allocationSnapshots)
        ? rec.allocationSnapshots.map((snap) => ({
            key: String(snap.key || ''),
            label: String(snap.label || snap.key || ''),
            color: String(snap.color || '#1d4ed8'),
            percentage: Number(snap.percentage) || 0,
            target: Math.round(Number(snap.target) || 0),
            used: Math.round(Number(snap.used) || 0),
            remaining: Math.round(Number(snap.remaining) || 0),
          }))
        : [],
      notes: typeof rec.notes === 'string' ? rec.notes : '',
    });
  }
  monthlyClosings.sort((a, b) => b.month.localeCompare(a.month));

  return {
    percentages,
    zakatMode: rawConfig.zakatMode === 'neto' ? 'neto' : 'bruto',
    allocations,
    archivedLabels:
      rawConfig.archivedLabels && typeof rawConfig.archivedLabels === 'object'
        ? { ...rawConfig.archivedLabels }
        : {},
    monthlyClosings,
  };
}

export function loadAturKasConfig(): AturKasConfig {
  try {
    const raw = localStorage.getItem(LS_CONFIG);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<AturKasConfig>;
    return normalizeAturKasConfig(parsed);
  } catch {
    return DEFAULT_CONFIG;
  }
}

export function saveAturKasConfig(config: AturKasConfig) {
  try {
    localStorage.setItem(LS_CONFIG, JSON.stringify(config));
  } catch {
    // Abaikan jika penyimpanan penuh
  }
}

export function loadAturKasDriveSettings(): AturKasDriveSettings {
  try {
    const raw = localStorage.getItem(LS_DRIVE);
    if (!raw) return DEFAULT_DRIVE_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AturKasDriveSettings>;
    return {
      ...DEFAULT_DRIVE_SETTINGS,
      ...parsed,
    };
  } catch {
    return DEFAULT_DRIVE_SETTINGS;
  }
}

export function saveAturKasDriveSettings(settings: AturKasDriveSettings) {
  try {
    localStorage.setItem(LS_DRIVE, JSON.stringify(settings));
  } catch {
    // Abaikan jika penyimpanan penuh
  }
}

export function sumPercentages(
  p: AllocationPercentages,
  allocations?: AllocationItem[]
): number {
  const keys = allocations ? allocations.map((a) => a.key) : Object.keys(p);
  const total = keys.reduce((sum, key) => sum + (Number(p[key]) || 0), 0);
  return Math.round(total * 100) / 100;
}

export function computeAllocations(
  income: number,
  percentages: AllocationPercentages,
  zakatMode: ZakatMode,
  allocations?: AllocationItem[]
): Record<string, number> & { netoZakatSaving: number } {
  const cleanIncome = Math.max(0, income);
  const list = allocations ?? DEFAULT_ALLOCATIONS;
  const belanjaPct = Number(percentages.belanja || 0);
  const belanjaAmt = Math.round((cleanIncome * belanjaPct) / 100);

  const result: Record<string, number> = {};
  let netoZakatSaving = 0;

  for (const item of list) {
    const pct = Number(percentages[item.key] || 0);
    if (item.key === 'zakat') {
      const zakatBruto = Math.round((cleanIncome * pct) / 100);
      const zakatBase =
        zakatMode === 'neto' ? Math.max(0, cleanIncome - belanjaAmt) : cleanIncome;
      const zakatVal = Math.round((zakatBase * pct) / 100);
      netoZakatSaving = Math.max(0, zakatBruto - zakatVal);
      result[item.key] = zakatVal;
    } else {
      result[item.key] = Math.round((cleanIncome * pct) / 100);
    }
  }

  for (const key of Object.keys(percentages)) {
    if (result[key] === undefined) {
      result[key] = Math.round((cleanIncome * Number(percentages[key] || 0)) / 100);
    }
  }

  return Object.assign(result, { netoZakatSaving });
}

export function getBudgetStatus(target: number, used: number): BudgetStatus {
  if (target <= 0) {
    return used > 0 ? 'Melebihi' : 'Aman';
  }
  const ratio = used / target;
  if (ratio > 1) return 'Melebihi';
  if (ratio >= 0.8) return 'Mendekati Batas';
  return 'Aman';
}

export function formatPercent(val: number): string {
  return Number.isInteger(val)
    ? `${val}%`
    : `${val.toLocaleString('id-ID', {
        minimumFractionDigits: 1,
        maximumFractionDigits: 2,
      })}%`;
}

export function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-');
  const monthIdx = Number(m) - 1;
  const months = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
  ];
  if (!y || monthIdx < 0 || monthIdx > 11) return ym;
  return `${months[monthIdx]} ${y}`;
}

export function formatDateId(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const [y, m, d] = parts;
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'Mei',
    'Jun',
    'Jul',
    'Agu',
    'Sep',
    'Okt',
    'Nov',
    'Des',
  ];
  const idx = Number(m) - 1;
  return `${d} ${months[idx] ?? m} ${y}`;
}

export function getCategoryLabel(
  cat: string,
  config?: Partial<AturKasConfig> | null
): string {
  if (cat === 'pemasukan_umum') return 'Pemasukan';
  const fromConfig = config?.allocations?.find((m) => m.key === cat);
  if (fromConfig) return fromConfig.label;
  const fromArchived = config?.archivedLabels?.[cat];
  if (fromArchived) return fromArchived;
  const fromDefault = DEFAULT_ALLOCATIONS.find((m) => m.key === cat);
  if (fromDefault) return fromDefault.label;
  return cat;
}

export function getMonthlyClosings(
  config?: Partial<AturKasConfig> | null
): MonthlyClosingRecord[] {
  if (!config?.monthlyClosings || !Array.isArray(config.monthlyClosings)) {
    return [];
  }
  return [...config.monthlyClosings].sort((a, b) =>
    b.month.localeCompare(a.month)
  );
}

export function getClosingForMonth(
  config: Partial<AturKasConfig> | null | undefined,
  ym: string
): MonthlyClosingRecord | null {
  if (!ym || ym === 'semua') return null;
  const key = ym.slice(0, 7);
  return getMonthlyClosings(config).find((c) => c.month === key) ?? null;
}

export function isMonthClosed(
  config: Partial<AturKasConfig> | null | undefined,
  dateOrMonth: string
): boolean {
  if (!dateOrMonth || dateOrMonth === 'semua' || dateOrMonth.length < 7) {
    return false;
  }
  return getClosingForMonth(config, dateOrMonth.slice(0, 7)) !== null;
}

export function getOpeningBalanceForMonth(
  config: Partial<AturKasConfig> | null | undefined,
  ym: string
): { amount: number; fromMonth: string | null } {
  if (!ym || ym === 'semua' || !/^\d{4}-\d{2}$/.test(ym)) {
    return { amount: 0, fromMonth: null };
  }
  const existingClosing = getClosingForMonth(config, ym);
  if (existingClosing) {
    return {
      amount: existingClosing.openingBalance,
      fromMonth: existingClosing.openingFromMonth,
    };
  }
  const prevYm = getPreviousMonthIso(ym);
  const prevClosing = getClosingForMonth(config, prevYm);
  if (
    prevClosing &&
    prevClosing.carryOverToNextMonth &&
    prevClosing.carryOverAmount > 0
  ) {
    return {
      amount: prevClosing.carryOverAmount,
      fromMonth: prevYm,
    };
  }
  return { amount: 0, fromMonth: null };
}

export interface MonthlyBookPreview {
  month: string;
  openingBalance: number;
  openingFromMonth: string | null;
  totalIncome: number;
  totalExpense: number;
  netSurplus: number;
  closingBalance: number;
  txCount: number;
  incomeCount: number;
  expenseCount: number;
  allocationSnapshots: MonthlyAllocationSnapshot[];
}

export function computeMonthlyBookPreview(
  ym: string,
  transactions: KasTransaction[],
  config: AturKasConfig
): MonthlyBookPreview {
  const monthKey = ym.slice(0, 7);
  const allocations = getAllocations(config);
  const monthTxs = transactions.filter((tx) => tx.date.startsWith(monthKey));

  let totalIncome = 0;
  let totalExpense = 0;
  let incomeCount = 0;
  let expenseCount = 0;
  const spentByPos: Record<string, number> = {};

  for (const tx of monthTxs) {
    if (tx.type === 'pemasukan') {
      totalIncome += tx.amount;
      incomeCount += 1;
    } else {
      totalExpense += tx.amount;
      expenseCount += 1;
      if (tx.category !== 'pemasukan_umum') {
        spentByPos[tx.category] = (spentByPos[tx.category] || 0) + tx.amount;
      }
    }
  }

  const opening = getOpeningBalanceForMonth(config, monthKey);
  const targets = computeAllocations(
    totalIncome,
    config.percentages,
    config.zakatMode,
    allocations
  );

  const allocationSnapshots: MonthlyAllocationSnapshot[] = allocations.map(
    (item) => {
      const percentage = config.percentages[item.key] ?? 0;
      const target = targets[item.key] ?? 0;
      const used = spentByPos[item.key] ?? 0;
      return {
        key: item.key,
        label: item.label,
        color: item.color,
        percentage,
        target,
        used,
        remaining: target - used,
      };
    }
  );

  const netSurplus = totalIncome - totalExpense;
  const closingBalance = opening.amount + netSurplus;

  return {
    month: monthKey,
    openingBalance: opening.amount,
    openingFromMonth: opening.fromMonth,
    totalIncome,
    totalExpense,
    netSurplus,
    closingBalance,
    txCount: monthTxs.length,
    incomeCount,
    expenseCount,
    allocationSnapshots,
  };
}

export function buildMonthlyClosingRecord(
  ym: string,
  transactions: KasTransaction[],
  config: AturKasConfig,
  options: { carryOverToNextMonth: boolean; notes: string }
): MonthlyClosingRecord {
  const preview = computeMonthlyBookPreview(ym, transactions, config);
  const canCarryOver = options.carryOverToNextMonth && preview.closingBalance > 0;
  return {
    month: preview.month,
    closedAt: new Date().toISOString(),
    openingBalance: preview.openingBalance,
    openingFromMonth: preview.openingFromMonth,
    totalIncome: preview.totalIncome,
    totalExpense: preview.totalExpense,
    netSurplus: preview.netSurplus,
    closingBalance: preview.closingBalance,
    carryOverToNextMonth: canCarryOver,
    carryOverAmount: canCarryOver ? preview.closingBalance : 0,
    txCount: preview.txCount,
    incomeCount: preview.incomeCount,
    expenseCount: preview.expenseCount,
    allocationSnapshots: preview.allocationSnapshots,
    notes: options.notes.trim(),
  };
}

export function reconcileClosedBooksCascade(
  config: AturKasConfig
): AturKasConfig {
  const closings = [...(config.monthlyClosings ?? [])].sort((a, b) =>
    a.month.localeCompare(b.month)
  );
  if (closings.length === 0) return config;

  const updatedByMonth = new Map<string, MonthlyClosingRecord>();
  const reconciled: MonthlyClosingRecord[] = [];

  for (const rec of closings) {
    const prevYm = getPreviousMonthIso(rec.month);
    const prevClosing = updatedByMonth.get(prevYm);
    const openingBalance =
      prevClosing &&
      prevClosing.carryOverToNextMonth &&
      prevClosing.carryOverAmount > 0
        ? prevClosing.carryOverAmount
        : 0;
    const openingFromMonth = openingBalance > 0 ? prevYm : null;
    const closingBalance = openingBalance + rec.netSurplus;
    const carryOverToNextMonth = rec.carryOverToNextMonth && closingBalance > 0;
    const carryOverAmount = carryOverToNextMonth ? closingBalance : 0;

    const updatedRec: MonthlyClosingRecord = {
      ...rec,
      openingBalance,
      openingFromMonth,
      closingBalance,
      carryOverToNextMonth,
      carryOverAmount,
    };
    updatedByMonth.set(rec.month, updatedRec);
    reconciled.push(updatedRec);
  }

  reconciled.sort((a, b) => b.month.localeCompare(a.month));
  return {
    ...config,
    monthlyClosings: reconciled,
  };
}

export function getUnclosedPastMonths(
  transactions: KasTransaction[],
  config: Partial<AturKasConfig> | null | undefined,
  referenceMonth: string = getCurrentMonthIso()
): string[] {
  const candidateSet = new Set<string>();
  const txCountByMonth = new Map<string, number>();

  for (const tx of transactions) {
    if (tx.date && tx.date.length >= 7) {
      const ym = tx.date.slice(0, 7);
      txCountByMonth.set(ym, (txCountByMonth.get(ym) || 0) + 1);
      if (ym < referenceMonth) {
        candidateSet.add(ym);
      }
    }
  }

  for (const c of getMonthlyClosings(config)) {
    if (c.carryOverToNextMonth && c.carryOverAmount > 0) {
      const destYm = getNextMonthIso(c.month);
      if (destYm < referenceMonth) {
        candidateSet.add(destYm);
      }
    }
  }

  return Array.from(candidateSet)
    .filter((ym) => {
      if (isMonthClosed(config, ym)) return false;
      const hasTx = (txCountByMonth.get(ym) || 0) > 0;
      const hasOpening = getOpeningBalanceForMonth(config, ym).amount > 0;
      return hasTx || hasOpening;
    })
    .sort((a, b) => a.localeCompare(b));
}

export function exportMonthlyBookCsv(
  ym: string,
  transactions: KasTransaction[],
  config: AturKasConfig
): void {
  const monthKey = ym.slice(0, 7);
  const closing = getClosingForMonth(config, monthKey);
  const preview = computeMonthlyBookPreview(monthKey, transactions, config);
  const monthTxs = [...transactions]
    .filter((tx) => tx.date.startsWith(monthKey))
    .sort((a, b) =>
      a.date !== b.date
        ? a.date.localeCompare(b.date)
        : a.createdAt.localeCompare(b.createdAt)
    );

  const escapeCsv = (val: string | number) =>
    `"${String(val ?? '').replace(/"/g, '""')}"`;

  const lines: string[] = [];
  lines.push(['Laporan Tutup Buku Bulanan AturKas', formatMonthLabel(monthKey)].map(escapeCsv).join(','));
  lines.push(['Status Buku', closing ? 'Sudah Tutup Buku' : 'Terbuka'].map(escapeCsv).join(','));
  if (closing) {
    lines.push(['Tanggal Ditutup', formatDateId(closing.closedAt.slice(0, 10))].map(escapeCsv).join(','));
  }
  lines.push(['Saldo Awal Bawaan (Rp)', closing?.openingBalance ?? preview.openingBalance].map(escapeCsv).join(','));
  lines.push(['Total Pemasukan Bulan Ini (Rp)', closing?.totalIncome ?? preview.totalIncome].map(escapeCsv).join(','));
  lines.push(['Total Pengeluaran Bulan Ini (Rp)', closing?.totalExpense ?? preview.totalExpense].map(escapeCsv).join(','));
  lines.push(['Surplus / Defisit Bulan Ini (Rp)', closing?.netSurplus ?? preview.netSurplus].map(escapeCsv).join(','));
  lines.push(['Saldo Kas Akhir Bulan (Rp)', closing?.closingBalance ?? preview.closingBalance].map(escapeCsv).join(','));
  if (closing?.carryOverToNextMonth) {
    lines.push([`Dibawa ke ${formatMonthLabel(getNextMonthIso(monthKey))} (Rp)`, closing.carryOverAmount].map(escapeCsv).join(','));
  }
  if (closing?.notes) {
    lines.push(['Catatan Tutup Buku', closing.notes].map(escapeCsv).join(','));
  }
  lines.push('');
  lines.push(['Tanggal', 'Jenis', 'Pos Alokasi', 'Kategori Harian', 'Keterangan', 'Nominal (Rp)', 'Catatan'].map(escapeCsv).join(','));
  for (const tx of monthTxs) {
    lines.push(
      [
        tx.date,
        tx.type === 'pemasukan' ? 'Pemasukan' : 'Pengeluaran',
        getCategoryLabel(tx.category, config),
        tx.dailyTag || '',
        tx.title,
        tx.amount,
        tx.notes,
      ]
        .map(escapeCsv)
        .join(',')
    );
  }

  const blob = new Blob(['\uFEFF' + lines.join('\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `AturKas-TutupBuku-${monthKey}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

