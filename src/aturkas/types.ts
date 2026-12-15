export type AllocationKey = string;

export type AllocationCadence = 'fleksibel' | 'bulanan' | 'mingguan';

export type ZakatMode = 'bruto' | 'neto';

export type TransactionType = 'pemasukan' | 'pengeluaran';

export type TransactionCategory = AllocationKey | 'pemasukan_umum';

export interface AllocationItem {
  key: AllocationKey;
  label: string;
  shortLabel: string;
  color: string;
  quickActionLabel: string;
  cadence: AllocationCadence;
}

export type AllocationPercentages = Record<string, number>;

export interface MonthlyAllocationSnapshot {
  key: string;
  label: string;
  color: string;
  percentage: number;
  target: number;
  used: number;
  remaining: number;
}

export interface MonthlyClosingRecord {
  month: string; // YYYY-MM
  closedAt: string; // ISO timestamp
  openingBalance: number;
  openingFromMonth: string | null;
  totalIncome: number;
  totalExpense: number;
  netSurplus: number;
  closingBalance: number;
  carryOverToNextMonth: boolean;
  carryOverAmount: number;
  txCount: number;
  incomeCount: number;
  expenseCount: number;
  allocationSnapshots: MonthlyAllocationSnapshot[];
  notes: string;
}

export interface AturKasConfig {
  percentages: AllocationPercentages;
  zakatMode: ZakatMode;
  allocations?: AllocationItem[];
  archivedLabels?: Record<string, string>;
  monthlyClosings?: MonthlyClosingRecord[];
}

export interface KasTransaction {
  id: string;
  date: string; // YYYY-MM-DD
  type: TransactionType;
  category: TransactionCategory;
  dailyTag?: string;
  title: string;
  amount: number;
  notes: string;
  sourceReceiptId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AturKasDriveSettings {
  autoBackupConsent: boolean;
  driveFileId: string | null;
  lastBackupAt: string | null;
  pendingSync: boolean;
}

export interface AturKasBackupPayload {
  app: 'AturKas';
  version: 1;
  exportedAt: string;
  config: AturKasConfig;
  transactions: KasTransaction[];
}

export interface AllocationPreset {
  id: string;
  name: string;
  description: string;
  percentages: AllocationPercentages;
}

export type BudgetStatus = 'Aman' | 'Mendekati Batas' | 'Melebihi';
