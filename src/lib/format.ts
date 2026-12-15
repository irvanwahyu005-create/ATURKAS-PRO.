import type {
  ServiceReceipt,
  ShopSettings,
  StatusLogEntry,
  WarrantyUnit,
} from '../types/receipt';

export function formatNumberDots(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(safe);
}

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(safe);
}

export function warrantyToDays(value: number, unit: WarrantyUnit): number {
  const clean = Math.max(0, Math.round(value || 0));
  if (unit === 'tahun') return clean * 365;
  if (unit === 'bulan') return clean * 30;
  return clean;
}

export function daysToWarrantyParts(days: number): {
  value: number;
  unit: WarrantyUnit;
} {
  const clean = Math.max(0, Math.round(days || 0));
  if (clean === 0) return { value: 0, unit: 'hari' };
  if (clean % 365 === 0) return { value: clean / 365, unit: 'tahun' };
  if (clean % 30 === 0) return { value: clean / 30, unit: 'bulan' };
  return { value: clean, unit: 'hari' };
}

export function formatWarrantyLabel(
  receipt: Pick<ServiceReceipt, 'warrantyDays' | 'warrantyValue' | 'warrantyUnit'>
): string {
  if (receipt.warrantyValue !== undefined && receipt.warrantyUnit) {
    if (receipt.warrantyValue <= 0) return 'Tanpa Garansi';
    const unitLabel =
      receipt.warrantyUnit === 'tahun'
        ? 'Tahun'
        : receipt.warrantyUnit === 'bulan'
        ? 'Bulan'
        : 'Hari';
    return `${receipt.warrantyValue} ${unitLabel}`;
  }

  const days = Math.max(0, Math.round(receipt.warrantyDays || 0));
  if (days <= 0) return 'Tanpa Garansi';
  const parts = daysToWarrantyParts(days);
  const unitLabel =
    parts.unit === 'tahun'
      ? 'Tahun'
      : parts.unit === 'bulan'
      ? 'Bulan'
      : 'Hari';
  return `${parts.value} ${unitLabel}`;
}

export type WarrantyState = 'aktif' | 'habis' | 'tanpa';

export interface WarrantyStatusInfo {
  state: WarrantyState;
  durationLabel: string;
  statusLabel: string;
  shortLabel: string;
  expiresAt: string | null;
  remainingDays: number;
}

export function getReceiptWarrantyStatus(
  receipt: Pick<
    ServiceReceipt,
    | 'status'
    | 'statusLogs'
    | 'createdAt'
    | 'updatedAt'
    | 'warrantyDays'
    | 'warrantyValue'
    | 'warrantyUnit'
  >,
  now: Date = new Date()
): WarrantyStatusInfo {
  const durationLabel = formatWarrantyLabel(receipt);
  if (receipt.status === 'Dibatalkan') {
    return {
      state: 'tanpa',
      durationLabel: 'Dibatalkan',
      statusLabel: 'Servis dibatalkan',
      shortLabel: 'Dibatalkan',
      expiresAt: null,
      remainingDays: 0,
    };
  }

  const parts =
    receipt.warrantyValue !== undefined && receipt.warrantyUnit
      ? {
          value: Math.max(0, Math.round(receipt.warrantyValue || 0)),
          unit: receipt.warrantyUnit,
        }
      : daysToWarrantyParts(receipt.warrantyDays);

  if (parts.value <= 0) {
    return {
      state: 'tanpa',
      durationLabel,
      statusLabel: 'Tanpa garansi',
      shortLabel: 'Tanpa Garansi',
      expiresAt: null,
      remainingDays: 0,
    };
  }

  const logs = receipt.statusLogs ?? [];
  let startIso = '';
  for (let i = logs.length - 1; i >= 0; i -= 1) {
    if (logs[i].status === 'Diambil') {
      startIso = logs[i].timestamp;
      break;
    }
  }
  if (!startIso) {
    for (let i = logs.length - 1; i >= 0; i -= 1) {
      if (logs[i].status === 'Selesai') {
        startIso = logs[i].timestamp;
        break;
      }
    }
  }
  if (!startIso) {
    startIso =
      receipt.status === 'Diambil' || receipt.status === 'Selesai'
        ? receipt.updatedAt || receipt.createdAt
        : receipt.createdAt;
  }

  const parsedStart = new Date(startIso);
  const startDate = Number.isNaN(parsedStart.getTime())
    ? new Date(now.getTime())
    : parsedStart;

  const expiresDate = new Date(startDate.getTime());
  if (parts.unit === 'tahun') {
    expiresDate.setFullYear(expiresDate.getFullYear() + parts.value);
  } else if (parts.unit === 'bulan') {
    expiresDate.setMonth(expiresDate.getMonth() + parts.value);
  } else {
    expiresDate.setDate(expiresDate.getDate() + parts.value);
  }

  const endOfExpiryDay = new Date(
    expiresDate.getFullYear(),
    expiresDate.getMonth(),
    expiresDate.getDate(),
    23,
    59,
    59,
    999
  );
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const startOfExpiryDay = new Date(
    expiresDate.getFullYear(),
    expiresDate.getMonth(),
    expiresDate.getDate()
  ).getTime();

  const expiresIso = expiresDate.toISOString();
  if (now.getTime() <= endOfExpiryDay.getTime()) {
    const remainingDays = Math.max(
      0,
      Math.round((startOfExpiryDay - startOfToday) / 86400000)
    );
    return {
      state: 'aktif',
      durationLabel,
      statusLabel:
        remainingDays === 0
          ? `Garansi aktif · berakhir hari ini`
          : `Garansi aktif · sisa ${remainingDays} hari`,
      shortLabel:
        remainingDays === 0
          ? `Garansi Aktif · Hari Ini`
          : `Garansi Aktif · ${remainingDays} hr`,
      expiresAt: expiresIso,
      remainingDays,
    };
  }

  const expiredDays = Math.max(
    1,
    Math.round((startOfToday - startOfExpiryDay) / 86400000)
  );
  return {
    state: 'habis',
    durationLabel,
    statusLabel: `Garansi habis · ${expiredDays} hari lalu`,
    shortLabel: 'Garansi Habis',
    expiresAt: expiresIso,
    remainingDays: -expiredDays,
  };
}

export function formatTanggalSingkat(iso: string): string {
  if (!iso) return '-';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function formatWaktuLengkap(iso: string): string {
  if (!iso) return '-';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function getEffectiveStatusLogs(
  receipt: ServiceReceipt
): StatusLogEntry[] {
  if (receipt.statusLogs && receipt.statusLogs.length > 0) {
    return receipt.statusLogs;
  }
  const base: StatusLogEntry[] = [
    {
      id: `${receipt.id}-init`,
      status: receipt.status === 'Masuk' ? 'Masuk' : 'Masuk',
      timestamp: receipt.createdAt,
    },
  ];
  if (receipt.status !== 'Masuk') {
    base.push({
      id: `${receipt.id}-curr`,
      status: receipt.status,
      timestamp: receipt.updatedAt || receipt.createdAt,
    });
  }
  return base;
}

export function formatDurationBetween(
  startIso: string,
  endIso?: string
): string {
  const start = new Date(startIso).getTime();
  const end = endIso ? new Date(endIso).getTime() : Date.now();
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) {
    return '< 1 mnt';
  }
  const totalMinutes = Math.floor((end - start) / 60000);
  if (totalMinutes < 1) return '< 1 mnt';
  if (totalMinutes < 60) return `${totalMinutes} mnt`;

  const totalHours = Math.floor(totalMinutes / 60);
  const remMinutes = totalMinutes % 60;
  if (totalHours < 24) {
    return remMinutes > 0 ? `${totalHours} jam ${remMinutes} mnt` : `${totalHours} jam`;
  }

  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0 ? `${days} hari ${remHours} jam` : `${days} hari`;
}

export function calculateReceiptTotals(receipt: ServiceReceipt) {
  const subtotal = receipt.items.reduce(
    (sum, item) => sum + Math.max(0, item.qty) * Math.max(0, item.price),
    0
  );
  const discount = Math.max(0, receipt.discount || 0);
  const grandTotal = Math.max(0, subtotal - discount);
  const dpAmount = Math.max(0, receipt.dpAmount || 0);
  const remaining = Math.max(0, grandTotal - dpAmount);
  return { subtotal, discount, grandTotal, dpAmount, remaining };
}

export function getLocalDateKey(dateInput?: string | Date): string {
  let d: Date;
  if (!dateInput) {
    d = new Date();
  } else if (dateInput instanceof Date) {
    d = dateInput;
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
    return dateInput.trim();
  } else {
    d = new Date(dateInput);
  }
  if (Number.isNaN(d.getTime())) {
    const fallback = new Date();
    return `${fallback.getFullYear()}-${String(fallback.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(fallback.getDate()).padStart(2, '0')}`;
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getLocalMonthKey(dateInput?: string | Date): string {
  return getLocalDateKey(dateInput).slice(0, 7);
}

export function generateReceiptNo(
  existingReceipts: ServiceReceipt[],
  referenceDate?: string | Date
): string {
  const ymKey = getLocalMonthKey(referenceDate);
  const [yyyy, mm] = ymKey.split('-');
  const prefix = `SN-${yyyy}${mm}-`;

  let maxSeq = 0;
  for (const r of existingReceipts) {
    if (r.receiptNo.startsWith(prefix)) {
      const seq = parseInt(r.receiptNo.slice(prefix.length), 10);
      if (!Number.isNaN(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

export function exportReceiptsMonthlyCsv(
  period: string,
  receipts: ServiceReceipt[],
  periodLabel: string
): void {
  const sorted = [...receipts].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt)
  );
  let totalOmzet = 0;
  let totalMasuk = 0;
  let totalTagihan = 0;

  for (const r of sorted) {
    if (r.status === 'Dibatalkan') continue;
    const { grandTotal, dpAmount, remaining } = calculateReceiptTotals(r);
    totalOmzet += grandTotal;
    if (r.paymentStatus === 'Lunas') {
      totalMasuk += grandTotal;
    } else if (r.paymentStatus === 'DP') {
      totalMasuk += dpAmount;
      totalTagihan += remaining;
    } else {
      totalTagihan += grandTotal;
    }
  }

  const escapeCsv = (val: string | number) =>
    `"${String(val ?? '').replace(/"/g, '""')}"`;

  const lines: string[] = [];
  lines.push(['Rekap Nota ServisNota', periodLabel].map(escapeCsv).join(','));
  lines.push(['Jumlah Nota', sorted.length].map(escapeCsv).join(','));
  lines.push(['Total Omzet Aktif (Rp)', totalOmzet].map(escapeCsv).join(','));
  lines.push(['Total Uang Masuk (Rp)', totalMasuk].map(escapeCsv).join(','));
  lines.push(['Total Sisa Tagihan (Rp)', totalTagihan].map(escapeCsv).join(','));
  lines.push('');
  lines.push(
    [
      'No. Nota',
      'Tanggal Masuk',
      'Pelanggan',
      'No. WhatsApp',
      'Kategori',
      'Perangkat',
      'Keluhan',
      'Diagnosa / Tindakan',
      'Teknisi',
      'Status Servis',
      'Status Bayar',
      'Total Biaya (Rp)',
      'Uang Masuk (Rp)',
      'Sisa Tagihan (Rp)',
      'Garansi',
    ]
      .map(escapeCsv)
      .join(',')
  );

  for (const r of sorted) {
    const { grandTotal, dpAmount, remaining } = calculateReceiptTotals(r);
    const paid =
      r.status === 'Dibatalkan'
        ? 0
        : r.paymentStatus === 'Lunas'
        ? grandTotal
        : r.paymentStatus === 'DP'
        ? dpAmount
        : 0;
    const due =
      r.status === 'Dibatalkan'
        ? 0
        : r.paymentStatus === 'Lunas'
        ? 0
        : r.paymentStatus === 'DP'
        ? remaining
        : grandTotal;

    lines.push(
      [
        r.receiptNo,
        getLocalDateKey(r.createdAt),
        r.customerName,
        r.customerPhone,
        r.deviceCategory,
        r.deviceBrandModel,
        r.complaint,
        r.diagnosis,
        r.technicianName,
        r.status,
        r.paymentStatus,
        r.status === 'Dibatalkan' ? 0 : grandTotal,
        paid,
        due,
        formatWarrantyLabel(r),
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
  a.download = `ServisNota-${
    period !== 'semua' ? `Bulan-${period}` : `Semua-${getLocalDateKey()}`
  }.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function formatWhatsAppNumber(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith('8')) {
    return `62${digits}`;
  }
  return digits;
}

export type WhatsAppPreset = 'masuk' | 'estimasi' | 'selesai' | 'lengkap';

export function buildWhatsAppMessage(
  receipt: ServiceReceipt,
  settings: ShopSettings,
  preset: WhatsAppPreset,
  pdfLinkOverride?: string | null
): string {
  const { subtotal, discount, grandTotal, dpAmount, remaining } =
    calculateReceiptTotals(receipt);
  const warrantyLabel = formatWarrantyLabel(receipt);
  const pdfLink =
    pdfLinkOverride !== undefined ? pdfLinkOverride : receipt.pdfDriveUrl;

  const divider = '━━━━━━━━━━━━━━━━━━━━';

  const header = [
    `*${settings.shopName.toUpperCase()}*`,
    settings.shopAddress ? settings.shopAddress : null,
    settings.shopPhone ? `Telp/WA: ${settings.shopPhone}` : null,
    divider,
    `*NOTA SERVIS ELEKTRONIK*`,
    `No. Nota  : *${receipt.receiptNo}*`,
    `Tanggal   : ${formatWaktuLengkap(receipt.createdAt)}`,
    `Pelanggan : ${receipt.customerName}`,
    `Perangkat : ${receipt.deviceBrandModel}`,
    `Kategori  : ${receipt.deviceCategory}`,
    receipt.serialOrImei ? `No. Seri  : ${receipt.serialOrImei}` : null,
    receipt.technicianName ? `Teknisi   : ${receipt.technicianName}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  const itemsSection =
    receipt.items.length > 0
      ? [
          '',
          '*RINCIAN BIAYA*',
          ...receipt.items.map(
            (it, idx) =>
              `${idx + 1}. ${it.description} (${it.qty}x) — ${formatRupiah(
                it.qty * it.price
              )}`
          ),
          subtotal !== grandTotal ? `Subtotal : ${formatRupiah(subtotal)}` : null,
          discount > 0 ? `Diskon   : -${formatRupiah(discount)}` : null,
          `*Total    : ${formatRupiah(grandTotal)}*`,
          dpAmount > 0 ? `DP       : ${formatRupiah(dpAmount)}` : null,
          receipt.paymentStatus === 'Lunas'
            ? `Bayar    : *LUNAS*`
            : `*Sisa     : ${formatRupiah(remaining)}*`,
        ]
          .filter(Boolean)
          .join('\n')
      : '\n*RINCIAN BIAYA*\nMenunggu hasil pengecekan teknisi.';

  const pdfSection = pdfLink
    ? ['', `*Unduh / Lihat Nota PDF:*`, pdfLink].join('\n')
    : null;

  const footer = [
    warrantyLabel !== 'Tanpa Garansi'
      ? `Garansi Servis: *${warrantyLabel}*`
      : null,
    pdfSection,
    settings.footerNote ? `\n_${settings.footerNote}_` : null,
  ]
    .filter(Boolean)
    .join('\n');

  if (preset === 'masuk') {
    return [
      `Halo Kak *${receipt.customerName}*, unit servis Anda sudah kami terima.`,
      '',
      header,
      `Status    : *${receipt.status}*`,
      `Keluhan   : ${receipt.complaint || '-'}`,
      receipt.estimatedDoneDate
        ? `Est. Jadi : ${formatTanggalSingkat(receipt.estimatedDoneDate)}`
        : null,
      dpAmount > 0 ? `DP Masuk  : ${formatRupiah(dpAmount)}` : null,
      '',
      footer,
    ]
      .filter(Boolean)
      .join('\n');
  }

  if (preset === 'estimasi') {
    return [
      `Halo Kak *${receipt.customerName}*, berikut hasil pengecekan & estimasi biaya servis:`,
      '',
      header,
      `Status    : *${receipt.status}*`,
      receipt.diagnosis ? `Hasil Cek : ${receipt.diagnosis}` : null,
      itemsSection,
      '',
      'Mohon konfirmasi agar pengerjaan dapat kami lanjutkan. Terima kasih.',
      footer,
    ]
      .filter(Boolean)
      .join('\n');
  }

  if (preset === 'selesai') {
    return [
      `Halo Kak *${receipt.customerName}*, servis unit Anda sudah *${receipt.status.toUpperCase()}*.`,
      '',
      header,
      receipt.diagnosis ? `Tindakan  : ${receipt.diagnosis}` : null,
      itemsSection,
      '',
      receipt.paymentStatus === 'Lunas'
        ? 'Unit siap diambil dengan menunjukkan nota ini. Terima kasih.'
        : `Unit siap diambil. Sisa pembayaran: *${formatRupiah(
            remaining
          )}*. Terima kasih.`,
      footer,
    ]
      .filter(Boolean)
      .join('\n');
  }

  return [
    header,
    `Status    : *${receipt.status}*`,
    `Keluhan   : ${receipt.complaint || '-'}`,
    receipt.diagnosis ? `Tindakan  : ${receipt.diagnosis}` : null,
    itemsSection,
    receipt.notes ? `\nCatatan   : ${receipt.notes}` : null,
    '',
    footer,
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const formatted = formatWhatsAppNumber(phone);
  const encoded = encodeURIComponent(message);
  if (!formatted) {
    return `https://wa.me/?text=${encoded}`;
  }
  return `https://wa.me/${formatted}?text=${encoded}`;
}
