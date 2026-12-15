export type ServiceStatus =
  | 'Masuk'
  | 'Dicek'
  | 'Proses'
  | 'Selesai'
  | 'Diambil'
  | 'Dibatalkan';

export type PaymentStatus = 'Belum Bayar' | 'DP' | 'Lunas';

export const DEVICE_CATEGORIES = [
  'Kulkas / Freezer',
  'Mesin Cuci',
  'Kipas / Setrika / Blender',
  'Magic Com / Kompor Listrik',
  'Audio / Amplifier',
  'Lainnya',
] as const;

export type DeviceCategory = (typeof DEVICE_CATEGORIES)[number];

export type WarrantyUnit = 'hari' | 'bulan' | 'tahun';

export type SparepartCategory = DeviceCategory | 'Umum';

export interface SparepartItem {
  id: string;
  code: string;
  name: string;
  category: SparepartCategory;
  stock: number;
  minStock: number;
  unit: string;
  buyPrice: number;
  sellPrice: number;
  updatedAt: string;
}

export interface ServiceItem {
  id: string;
  description: string;
  type: 'jasa' | 'sparepart';
  qty: number;
  price: number;
  sparepartId?: string;
}

export type SyncStatus = 'synced' | 'pending';

export interface StatusLogEntry {
  id: string;
  status: ServiceStatus;
  timestamp: string;
}

export interface ServiceReceipt {
  id: string;
  receiptNo: string;
  createdAt: string;
  updatedAt: string;
  customerName: string;
  customerPhone: string;
  deviceCategory: DeviceCategory;
  deviceBrandModel: string;
  serialOrImei: string;
  completeness: string[];
  complaint: string;
  diagnosis: string;
  technicianName: string;
  status: ServiceStatus;
  statusLogs?: StatusLogEntry[];
  items: ServiceItem[];
  discount: number;
  dpAmount: number;
  paymentStatus: PaymentStatus;
  warrantyDays: number;
  warrantyValue?: number;
  warrantyUnit?: WarrantyUnit;
  estimatedDoneDate: string;
  notes: string;
  syncStatus: SyncStatus;
  pdfDriveFileId?: string | null;
  pdfDriveUrl?: string | null;
}

export interface CustomerContact {
  id: string;
  name: string;
  phone: string;
  updatedAt: string;
}

export interface ShopSettings {
  id: 'default';
  shopName: string;
  shopAddress: string;
  shopPhone: string;
  footerNote: string;
  defaultWarrantyDays: number;
  defaultWarrantyValue?: number;
  defaultWarrantyUnit?: WarrantyUnit;
  autoBackupEnabled: boolean;
  driveFileId: string | null;
  lastBackupAt: string | null;
  lastBackupCount: number;
  autoSendWhatsApp?: boolean;
  autoIncludePdfLink?: boolean;
}

export type ScheduleVisitType = 'Datang ke Lokasi' | 'Bengkel / Toko';

export type ScheduleStatus = 'Terjadwal' | 'Proses' | 'Selesai' | 'Batal';

export interface ToolShoppingItem {
  id: string;
  name: string;
  qty: number;
  estimatedCost: number;
  purchased: boolean;
  pushedToAturKas?: boolean;
}

export interface ServiceSchedule {
  id: string;
  scheduledDate: string; // YYYY-MM-DD
  scheduledTime: string; // HH:mm
  visitType: ScheduleVisitType;
  customerName: string;
  customerPhone: string;
  address: string;
  deviceBrandModel: string;
  jobDescription: string;
  toolsNeeded: ToolShoppingItem[];
  status: ScheduleStatus;
  notes: string;
  linkedReceiptId?: string;
  createdAt: string;
  updatedAt: string;
}

export type DebtType = 'hutang' | 'piutang';

export type DebtStatus = 'Belum Lunas' | 'Dicicil' | 'Lunas';

export interface DebtPaymentEntry {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number;
  note: string;
  recordedToKas?: boolean;
  createdAt: string;
}

export interface DebtRecord {
  id: string;
  type: DebtType;
  personName: string;
  personPhone: string;
  description: string;
  totalAmount: number;
  paidAmount: number;
  dueDate: string; // YYYY-MM-DD opsional
  status: DebtStatus;
  payments: DebtPaymentEntry[];
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface BackupPayload {
  app: 'ServisNota' | 'AturKasServisNota';
  version: number;
  exportedAt: string;
  settings: ShopSettings;
  receipts: ServiceReceipt[];
  contacts?: CustomerContact[];
  spareparts?: SparepartItem[];
  schedules?: ServiceSchedule[];
  debts?: DebtRecord[];
  aturkas?: {
    config: unknown;
    transactions: unknown[];
  };
}

export interface DriveBackupFile {
  id: string;
  name: string;
  modifiedTime: string;
  size?: string;
}
