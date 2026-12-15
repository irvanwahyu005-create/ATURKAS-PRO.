import { getAllocations } from '../aturkas/storage';
import type { AturKasConfig } from '../aturkas/types';
import type {
  DebtStatus,
  DebtType,
  PaymentStatus,
  ScheduleStatus,
  ScheduleVisitType,
  ServiceStatus,
  SparepartCategory,
} from '../types/receipt';

export interface CategoryColorSpec {
  hex: string;
  textClass: string;
  activeBgClass: string;
  softBorderClass: string;
}

const DEVICE_CATEGORY_COLORS: Record<string, CategoryColorSpec> = {
  'Kulkas / Freezer': {
    hex: '#0284c7',
    textClass: 'text-sky-700 dark:text-sky-400',
    activeBgClass: 'border-sky-600 bg-sky-600 text-white',
    softBorderClass: 'border-sky-200 dark:border-sky-800/70',
  },
  'Mesin Cuci': {
    hex: '#1d4ed8',
    textClass: 'text-blue-700 dark:text-blue-400',
    activeBgClass: 'border-blue-700 bg-blue-700 text-white',
    softBorderClass: 'border-blue-200 dark:border-blue-800/70',
  },
  'Kipas / Setrika / Blender': {
    hex: '#d97706',
    textClass: 'text-amber-700 dark:text-amber-400',
    activeBgClass: 'border-amber-600 bg-amber-600 text-white',
    softBorderClass: 'border-amber-200 dark:border-amber-800/70',
  },
  'Magic Com / Kompor Listrik': {
    hex: '#e11d48',
    textClass: 'text-rose-700 dark:text-rose-400',
    activeBgClass: 'border-rose-600 bg-rose-600 text-white',
    softBorderClass: 'border-rose-200 dark:border-rose-800/70',
  },
  'Audio / Amplifier': {
    hex: '#7c3aed',
    textClass: 'text-violet-700 dark:text-violet-400',
    activeBgClass: 'border-violet-600 bg-violet-600 text-white',
    softBorderClass: 'border-violet-200 dark:border-violet-800/70',
  },
  Umum: {
    hex: '#0f766e',
    textClass: 'text-teal-700 dark:text-teal-400',
    activeBgClass: 'border-teal-700 bg-teal-700 text-white',
    softBorderClass: 'border-teal-200 dark:border-teal-800/70',
  },
  Lainnya: {
    hex: '#4f46e5',
    textClass: 'text-indigo-700 dark:text-indigo-400',
    activeBgClass: 'border-indigo-600 bg-indigo-600 text-white',
    softBorderClass: 'border-indigo-200 dark:border-indigo-800/70',
  },
};

export function getDeviceCategoryColor(
  cat?: SparepartCategory | string
): CategoryColorSpec {
  if (cat && DEVICE_CATEGORY_COLORS[cat]) {
    return DEVICE_CATEGORY_COLORS[cat];
  }
  return DEVICE_CATEGORY_COLORS.Lainnya;
}

const SERVICE_STATUS_COLORS: Record<ServiceStatus, CategoryColorSpec> = {
  Masuk: {
    hex: '#1d4ed8',
    textClass: 'text-blue-700 dark:text-blue-400',
    activeBgClass: 'border-blue-700 bg-blue-700 text-white',
    softBorderClass: 'border-blue-200 dark:border-blue-800/70',
  },
  Dicek: {
    hex: '#7c3aed',
    textClass: 'text-violet-700 dark:text-violet-400',
    activeBgClass: 'border-violet-600 bg-violet-600 text-white',
    softBorderClass: 'border-violet-200 dark:border-violet-800/70',
  },
  Proses: {
    hex: '#d97706',
    textClass: 'text-amber-700 dark:text-amber-400',
    activeBgClass: 'border-amber-600 bg-amber-600 text-white',
    softBorderClass: 'border-amber-200 dark:border-amber-800/70',
  },
  Selesai: {
    hex: '#15803d',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    activeBgClass: 'border-emerald-600 bg-emerald-600 text-white',
    softBorderClass: 'border-emerald-200 dark:border-emerald-800/70',
  },
  Diambil: {
    hex: '#0f766e',
    textClass: 'text-teal-700 dark:text-teal-400',
    activeBgClass: 'border-teal-700 bg-teal-700 text-white',
    softBorderClass: 'border-teal-200 dark:border-teal-800/70',
  },
  Dibatalkan: {
    hex: '#dc2626',
    textClass: 'text-red-600 dark:text-red-400',
    activeBgClass: 'border-red-600 bg-red-600 text-white',
    softBorderClass: 'border-red-200 dark:border-red-800/70',
  },
};

export function getServiceStatusColor(
  status: ServiceStatus
): CategoryColorSpec {
  return SERVICE_STATUS_COLORS[status] ?? SERVICE_STATUS_COLORS.Masuk;
}

const PAYMENT_STATUS_COLORS: Record<PaymentStatus, CategoryColorSpec> = {
  Lunas: {
    hex: '#15803d',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    activeBgClass: 'border-emerald-600 bg-emerald-600 text-white',
    softBorderClass: 'border-emerald-200 dark:border-emerald-800/70',
  },
  DP: {
    hex: '#d97706',
    textClass: 'text-amber-700 dark:text-amber-400',
    activeBgClass: 'border-amber-600 bg-amber-600 text-white',
    softBorderClass: 'border-amber-200 dark:border-amber-800/70',
  },
  'Belum Bayar': {
    hex: '#dc2626',
    textClass: 'text-red-600 dark:text-red-400',
    activeBgClass: 'border-red-600 bg-red-600 text-white',
    softBorderClass: 'border-red-200 dark:border-red-800/70',
  },
};

export function getPaymentStatusColor(
  payment: PaymentStatus
): CategoryColorSpec {
  return PAYMENT_STATUS_COLORS[payment] ?? PAYMENT_STATUS_COLORS['Belum Bayar'];
}

export function getServiceItemTypeColor(
  type: 'jasa' | 'sparepart'
): CategoryColorSpec {
  if (type === 'sparepart') {
    return {
      hex: '#0f766e',
      textClass: 'text-teal-700 dark:text-teal-400',
      activeBgClass: 'border-teal-700 bg-teal-700 text-white',
      softBorderClass: 'border-teal-200 dark:border-teal-800/70',
    };
  }
  return {
    hex: '#1d4ed8',
    textClass: 'text-blue-700 dark:text-blue-400',
    activeBgClass: 'border-blue-700 bg-blue-700 text-white',
    softBorderClass: 'border-blue-200 dark:border-blue-800/70',
  };
}

const SCHEDULE_VISIT_COLORS: Record<ScheduleVisitType, CategoryColorSpec> = {
  'Datang ke Lokasi': {
    hex: '#0f766e',
    textClass: 'text-teal-700 dark:text-teal-400',
    activeBgClass: 'border-teal-700 bg-teal-700 text-white',
    softBorderClass: 'border-teal-200 dark:border-teal-800/70',
  },
  'Bengkel / Toko': {
    hex: '#4f46e5',
    textClass: 'text-indigo-700 dark:text-indigo-400',
    activeBgClass: 'border-indigo-600 bg-indigo-600 text-white',
    softBorderClass: 'border-indigo-200 dark:border-indigo-800/70',
  },
};

export function getScheduleVisitTypeColor(
  visitType: ScheduleVisitType
): CategoryColorSpec {
  return (
    SCHEDULE_VISIT_COLORS[visitType] ??
    SCHEDULE_VISIT_COLORS['Datang ke Lokasi']
  );
}

const SCHEDULE_STATUS_COLORS: Record<ScheduleStatus, CategoryColorSpec> = {
  Terjadwal: {
    hex: '#1d4ed8',
    textClass: 'text-blue-700 dark:text-blue-400',
    activeBgClass: 'border-blue-700 bg-blue-700 text-white',
    softBorderClass: 'border-blue-200 dark:border-blue-800/70',
  },
  Proses: {
    hex: '#d97706',
    textClass: 'text-amber-700 dark:text-amber-400',
    activeBgClass: 'border-amber-600 bg-amber-600 text-white',
    softBorderClass: 'border-amber-200 dark:border-amber-800/70',
  },
  Selesai: {
    hex: '#15803d',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    activeBgClass: 'border-emerald-600 bg-emerald-600 text-white',
    softBorderClass: 'border-emerald-200 dark:border-emerald-800/70',
  },
  Batal: {
    hex: '#dc2626',
    textClass: 'text-red-600 dark:text-red-400',
    activeBgClass: 'border-red-600 bg-red-600 text-white',
    softBorderClass: 'border-red-200 dark:border-red-800/70',
  },
};

export function getScheduleStatusColor(
  status: ScheduleStatus
): CategoryColorSpec {
  return SCHEDULE_STATUS_COLORS[status] ?? SCHEDULE_STATUS_COLORS.Terjadwal;
}

const DAILY_JENIS_COLOR_SPECS: Record<string, CategoryColorSpec> = {
  'Cicilan Bank': {
    hex: '#0284c7',
    textClass: 'text-sky-700 dark:text-sky-400',
    activeBgClass: 'border-sky-600 bg-sky-600 text-white',
    softBorderClass: 'border-sky-200 dark:border-sky-800/70',
  },
  'Setoran Mekar': {
    hex: '#e11d48',
    textClass: 'text-rose-700 dark:text-rose-400',
    activeBgClass: 'border-rose-600 bg-rose-600 text-white',
    softBorderClass: 'border-rose-200 dark:border-rose-800/70',
  },
  'Belanja Alat Servis': {
    hex: '#1d4ed8',
    textClass: 'text-blue-700 dark:text-blue-400',
    activeBgClass: 'border-blue-700 bg-blue-700 text-white',
    softBorderClass: 'border-blue-200 dark:border-blue-800/70',
  },
  Bensin: {
    hex: '#d97706',
    textClass: 'text-amber-700 dark:text-amber-400',
    activeBgClass: 'border-amber-600 bg-amber-600 text-white',
    softBorderClass: 'border-amber-200 dark:border-amber-800/70',
  },
  Rokok: {
    hex: '#475569',
    textClass: 'text-slate-700 dark:text-slate-300',
    activeBgClass: 'border-slate-700 bg-slate-700 text-white',
    softBorderClass: 'border-slate-300 dark:border-slate-700',
  },
  Jajan: {
    hex: '#0f766e',
    textClass: 'text-teal-700 dark:text-teal-400',
    activeBgClass: 'border-teal-700 bg-teal-700 text-white',
    softBorderClass: 'border-teal-200 dark:border-teal-800/70',
  },
  'Makan & Minum': {
    hex: '#15803d',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    activeBgClass: 'border-emerald-600 bg-emerald-600 text-white',
    softBorderClass: 'border-emerald-200 dark:border-emerald-800/70',
  },
  'Pulsa / Paket': {
    hex: '#7c3aed',
    textClass: 'text-violet-700 dark:text-violet-400',
    activeBgClass: 'border-violet-600 bg-violet-600 text-white',
    softBorderClass: 'border-violet-200 dark:border-violet-800/70',
  },
  'Bayar Hutang': {
    hex: '#e11d48',
    textClass: 'text-rose-700 dark:text-rose-400',
    activeBgClass: 'border-rose-600 bg-rose-600 text-white',
    softBorderClass: 'border-rose-200 dark:border-rose-800/70',
  },
  'Terima Piutang': {
    hex: '#0284c7',
    textClass: 'text-sky-700 dark:text-sky-400',
    activeBgClass: 'border-sky-600 bg-sky-600 text-white',
    softBorderClass: 'border-sky-200 dark:border-sky-800/70',
  },
  Lainnya: {
    hex: '#4f46e5',
    textClass: 'text-indigo-700 dark:text-indigo-400',
    activeBgClass: 'border-indigo-600 bg-indigo-600 text-white',
    softBorderClass: 'border-indigo-200 dark:border-indigo-800/70',
  },
};

const FALLBACK_HEX_COLORS = [
  '#2563eb',
  '#0d9488',
  '#d97706',
  '#7c3aed',
  '#059669',
  '#dc2626',
  '#4f46e5',
  '#475569',
];

export function getDailyJenisColor(
  dailyTag?: string,
  category?: string,
  config?: Partial<AturKasConfig> | null,
  fallbackIndex = 0
): CategoryColorSpec {
  const cleanTag = dailyTag?.trim();
  if (cleanTag && DAILY_JENIS_COLOR_SPECS[cleanTag]) {
    return DAILY_JENIS_COLOR_SPECS[cleanTag];
  }
  const allocations = getAllocations(config);
  if (cleanTag) {
    const byAllocPrefix = allocations.find(
      (a) => `Alokasi ${a.label}` === cleanTag || a.label === cleanTag
    );
    if (byAllocPrefix) {
      return {
        hex: byAllocPrefix.color,
        textClass: 'text-slate-800 dark:text-slate-200',
        activeBgClass: 'border-blue-700 bg-blue-700 text-white',
        softBorderClass: 'border-slate-200 dark:border-slate-700',
      };
    }
  }
  if (category) {
    const found = allocations.find((a) => a.key === category);
    if (found) {
      return {
        hex: found.color,
        textClass: 'text-slate-800 dark:text-slate-200',
        activeBgClass: 'border-blue-700 bg-blue-700 text-white',
        softBorderClass: 'border-slate-200 dark:border-slate-700',
      };
    }
  }
  return {
    hex: FALLBACK_HEX_COLORS[fallbackIndex % FALLBACK_HEX_COLORS.length],
    textClass: 'text-slate-700 dark:text-slate-300',
    activeBgClass: 'border-blue-700 bg-blue-700 text-white',
    softBorderClass: 'border-slate-200 dark:border-slate-700',
  };
}

export function getAllocationColorHex(
  category: string,
  config?: Partial<AturKasConfig> | null
): string {
  if (category === 'pemasukan_umum') return '#15803d';
  const allocations = getAllocations(config);
  const found = allocations.find((a) => a.key === category);
  return found?.color ?? '#475569';
}

const DEBT_TYPE_COLORS: Record<DebtType, CategoryColorSpec> = {
  hutang: {
    hex: '#e11d48',
    textClass: 'text-rose-700 dark:text-rose-400',
    activeBgClass: 'border-rose-600 bg-rose-600 text-white',
    softBorderClass: 'border-rose-200 dark:border-rose-800/70',
  },
  piutang: {
    hex: '#0284c7',
    textClass: 'text-sky-700 dark:text-sky-400',
    activeBgClass: 'border-sky-600 bg-sky-600 text-white',
    softBorderClass: 'border-sky-200 dark:border-sky-800/70',
  },
};

export function getDebtTypeColor(type: DebtType): CategoryColorSpec {
  return DEBT_TYPE_COLORS[type] ?? DEBT_TYPE_COLORS.hutang;
}

const DEBT_STATUS_COLORS: Record<DebtStatus, CategoryColorSpec> = {
  'Belum Lunas': {
    hex: '#dc2626',
    textClass: 'text-red-600 dark:text-red-400',
    activeBgClass: 'border-red-600 bg-red-600 text-white',
    softBorderClass: 'border-red-200 dark:border-red-800/70',
  },
  Dicicil: {
    hex: '#d97706',
    textClass: 'text-amber-700 dark:text-amber-400',
    activeBgClass: 'border-amber-600 bg-amber-600 text-white',
    softBorderClass: 'border-amber-200 dark:border-amber-800/70',
  },
  Lunas: {
    hex: '#15803d',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    activeBgClass: 'border-emerald-600 bg-emerald-600 text-white',
    softBorderClass: 'border-emerald-200 dark:border-emerald-800/70',
  },
};

export function getDebtStatusColor(status: DebtStatus): CategoryColorSpec {
  return DEBT_STATUS_COLORS[status] ?? DEBT_STATUS_COLORS['Belum Lunas'];
}
