import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  FileDown,
  Link2,
  Loader2,
  MessageCircle,
  Printer,
  Share2,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  getDeviceCategoryColor,
  getPaymentStatusColor,
  getServiceItemTypeColor,
  getServiceStatusColor,
} from '../lib/categoryColors';
import { downloadContactVCard } from '../lib/contacts';
import {
  buildWhatsAppMessage,
  buildWhatsAppUrl,
  calculateReceiptTotals,
  formatDurationBetween,
  formatRupiah,
  formatTanggalSingkat,
  formatWaktuLengkap,
  formatWarrantyLabel,
  formatWhatsAppNumber,
  getEffectiveStatusLogs,
  getReceiptWarrantyStatus,
  WhatsAppPreset,
} from '../lib/format';
import {
  downloadReceiptPdf,
  isPdfShareSupported,
  shareReceiptPdfFile,
} from '../lib/pdfReceipt';
import type {
  PaymentStatus,
  ServiceReceipt,
  ServiceStatus,
  ShopSettings,
} from '../types/receipt';

interface ReceiptDetailDrawerProps {
  receipt: ServiceReceipt | null;
  settings: ShopSettings;
  isOnline: boolean;
  hasDriveToken: boolean;
  autoSendPrompt?: boolean;
  onDismissAutoSendPrompt?: () => void;
  onAttachPdfLink: (receipt: ServiceReceipt) => Promise<string | null>;
  onClose: () => void;
  onEdit: (receipt: ServiceReceipt) => void;
  onDelete: (receipt: ServiceReceipt) => void;
  onQuickUpdate: (
    receipt: ServiceReceipt,
    patch: Partial<
      Pick<ServiceReceipt, 'status' | 'paymentStatus' | 'customerPhone'>
    >
  ) => void;
}

const STATUS_LIST: ServiceStatus[] = [
  'Masuk',
  'Dicek',
  'Proses',
  'Selesai',
  'Diambil',
  'Dibatalkan',
];

const PAYMENT_LIST: PaymentStatus[] = ['Belum Bayar', 'DP', 'Lunas'];

function getStatusActiveStyle(status: ServiceStatus): string {
  return getServiceStatusColor(status).activeBgClass;
}

function getLogTextColor(status: ServiceStatus): string {
  return getServiceStatusColor(status).textClass;
}

export const ReceiptDetailDrawer: React.FC<ReceiptDetailDrawerProps> = ({
  receipt,
  settings,
  isOnline,
  hasDriveToken,
  autoSendPrompt = false,
  onDismissAutoSendPrompt,
  onAttachPdfLink,
  onClose,
  onEdit,
  onDelete,
  onQuickUpdate,
}) => {
  const [paperMode, setPaperMode] = useState<'standard' | 'thermal'>('standard');
  const [waPreset, setWaPreset] = useState<WhatsAppPreset>('masuk');
  const [waText, setWaText] = useState('');
  const [copied, setCopied] = useState(false);
  const [isGeneratingPdfLink, setIsGeneratingPdfLink] = useState(false);
  const [pdfMessage, setPdfMessage] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [inlinePhone, setInlinePhone] = useState('');
  const [phoneSavedMsg, setPhoneSavedMsg] = useState<string | null>(null);
  const autoAttachedKeyRef = useRef<string | null>(null);
  const canSharePdfFile = useMemo(() => isPdfShareSupported(), []);

  useEffect(() => {
    setPdfError(null);
    setPdfMessage(null);
    setPhoneSavedMsg(null);
    setInlinePhone(receipt?.customerPhone || '');
  }, [receipt?.id, receipt?.customerPhone]);

  useEffect(() => {
    if (!receipt) return;
    let defaultPreset: WhatsAppPreset = 'masuk';
    if (receipt.status === 'Dicek' || receipt.status === 'Proses') {
      defaultPreset = 'estimasi';
    } else if (receipt.status === 'Selesai' || receipt.status === 'Diambil') {
      defaultPreset = 'selesai';
    }
    setWaPreset(defaultPreset);
    setWaText(buildWhatsAppMessage(receipt, settings, defaultPreset));
  }, [receipt, settings]);

  // Automatically create & attach Google Drive PDF link when auto-send is triggered
  useEffect(() => {
    if (
      !receipt ||
      !autoSendPrompt ||
      !(settings.autoIncludePdfLink ?? true) ||
      !isOnline ||
      !hasDriveToken
    ) {
      return;
    }
    const triggerKey = `${receipt.id}:${receipt.updatedAt}`;
    if (autoAttachedKeyRef.current === triggerKey) return;
    autoAttachedKeyRef.current = triggerKey;

    let cancelled = false;
    setIsGeneratingPdfLink(true);
    setPdfError(null);
    onAttachPdfLink(receipt)
      .then((url) => {
        if (cancelled || !url) return;
        setPdfMessage('Link PDF Google Drive otomatis disisipkan ke pesan.');
      })
      .catch((err) => {
        if (cancelled) return;
        setPdfError(
          err instanceof Error
            ? err.message
            : 'Gagal mengunggah link PDF ke Google Drive.'
        );
      })
      .finally(() => {
        if (!cancelled) setIsGeneratingPdfLink(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    receipt,
    autoSendPrompt,
    settings.autoIncludePdfLink,
    isOnline,
    hasDriveToken,
    onAttachPdfLink,
  ]);

  if (!receipt) return null;

  const totals = calculateReceiptTotals(receipt);
  const waUrl = buildWhatsAppUrl(receipt.customerPhone, waText);
  const formattedWaPhone = formatWhatsAppNumber(receipt.customerPhone);
  const statusLogs = getEffectiveStatusLogs(receipt);
  const firstLogTime = statusLogs[0]?.timestamp ?? receipt.createdAt;
  const doneLog = [...statusLogs]
    .reverse()
    .find((entry) => entry.status === 'Selesai' || entry.status === 'Diambil');
  const durationText = formatDurationBetween(firstLogTime, doneLog?.timestamp);

  const handleSelectPreset = (preset: WhatsAppPreset) => {
    setWaPreset(preset);
    setWaText(buildWhatsAppMessage(receipt, settings, preset));
  };

  const handleManualAttachPdfLink = async () => {
    setIsGeneratingPdfLink(true);
    setPdfError(null);
    setPdfMessage(null);
    try {
      const url = await onAttachPdfLink(receipt);
      if (url) {
        setWaText(buildWhatsAppMessage(receipt, settings, waPreset, url));
        setPdfMessage('Link PDF Google Drive berhasil disisipkan ke pesan.');
      }
    } catch (err) {
      setPdfError(
        err instanceof Error
          ? err.message
          : 'Gagal membuat link PDF di Google Drive.'
      );
    } finally {
      setIsGeneratingPdfLink(false);
    }
  };

  const handleDownloadPdf = () => {
    const filename = downloadReceiptPdf(receipt, settings);
    setPdfError(null);
    setPdfMessage(`PDF tersimpan: ${filename}`);
  };

  const handleSharePdf = async () => {
    setPdfError(null);
    try {
      const ok = await shareReceiptPdfFile(receipt, settings, waText);
      if (!ok) {
        handleDownloadPdf();
      }
    } catch {
      // User cancelled share sheet
    }
  };

  const handleCopyWa = async () => {
    try {
      await navigator.clipboard.writeText(waText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="detail-drawer-title"
    >
      <div className="flex h-full w-full max-w-4xl flex-col bg-slate-50 shadow-2xl">
        <div className="no-print flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 py-3.5">
          <div className="min-w-0">
            <h2
              id="detail-drawer-title"
              className="truncate text-base font-bold text-slate-900"
            >
              Nota {receipt.receiptNo}
            </h2>
            <p className="text-xs text-slate-500">
              {receipt.customerName} · {receipt.deviceBrandModel}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Printer className="h-4 w-4" />
              Cetak / PDF
            </button>
            <button
              type="button"
              onClick={() => onEdit(receipt)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Edit3 className="h-4 w-4" />
              Edit
            </button>
            <button
              type="button"
              onClick={() => onDelete(receipt)}
              className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-slate-200 bg-white px-2.5 text-red-600 hover:bg-red-50"
              aria-label="Hapus nota"
            >
              <Trash2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              aria-label="Tutup panel"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {autoSendPrompt && formattedWaPhone && (
            <div className="no-print mb-5 flex flex-col justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center">
              <div className="min-w-0">
                <div className="text-sm font-bold text-emerald-950">
                  Siap kirim ke WhatsApp {receipt.customerName}
                </div>
                <p className="mt-0.5 text-xs text-emerald-800">
                  Nomor tujuan:{' '}
                  <span className="font-mono font-semibold">
                    +{formattedWaPhone}
                  </span>
                  {isGeneratingPdfLink
                    ? ' · Menyiapkan link PDF Drive...'
                    : receipt.pdfDriveUrl
                    ? ' · Link PDF sudah disisipkan.'
                    : ' · Ringkasan nota profesional siap dikirim.'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onDismissAutoSendPrompt?.()}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
                >
                  <MessageCircle className="h-4 w-4" />
                  Kirim Sekarang
                </a>
                {onDismissAutoSendPrompt && (
                  <button
                    type="button"
                    onClick={onDismissAutoSendPrompt}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-emerald-800 hover:bg-emerald-100"
                    aria-label="Tutup pemberitahuan WhatsApp"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left column: Printable Receipt Preview */}
            <div className="lg:col-span-7">
              <div className="no-print mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600">
                  Tampilan Nota Cetak
                </span>
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
                  <button
                    type="button"
                    onClick={() => setPaperMode('standard')}
                    className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      paperMode === 'standard'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Nota Standar
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaperMode('thermal')}
                    className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      paperMode === 'thermal'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Struk 58mm
                  </button>
                </div>
              </div>

              <div
                className={`print-receipt-area mx-auto border border-slate-200 bg-white text-slate-900 ${
                  paperMode === 'thermal'
                    ? 'max-w-[320px] p-4 font-mono text-xs'
                    : 'rounded-xl p-6 text-sm shadow-sm'
                }`}
              >
                <div
                  className={
                    paperMode === 'thermal'
                      ? 'border-b border-dashed border-slate-300 pb-4 text-center'
                      : 'flex items-start justify-between gap-4 rounded-lg bg-slate-900 p-4 text-white'
                  }
                >
                  <div>
                    <h3
                      className={`text-base font-bold ${
                        paperMode === 'thermal' ? 'text-slate-900' : 'text-white'
                      }`}
                    >
                      {settings.shopName}
                    </h3>
                    {settings.shopAddress && (
                      <p
                        className={`mt-0.5 text-xs ${
                          paperMode === 'thermal'
                            ? 'text-slate-600'
                            : 'text-slate-300'
                        }`}
                      >
                        {settings.shopAddress}
                      </p>
                    )}
                    {settings.shopPhone && (
                      <p
                        className={`mt-0.5 font-mono text-xs ${
                          paperMode === 'thermal'
                            ? 'text-slate-600'
                            : 'text-slate-300'
                        }`}
                      >
                        WA/Telp: {settings.shopPhone}
                      </p>
                    )}
                  </div>
                  <div className={paperMode === 'thermal' ? 'mt-3' : 'text-right'}>
                    <div
                      className={`font-mono text-xs font-bold tabular-nums ${
                        paperMode === 'thermal'
                          ? 'text-slate-900'
                          : 'text-blue-300'
                      }`}
                    >
                      {receipt.receiptNo}
                    </div>
                    <div
                      className={`mt-0.5 text-xs tabular-nums ${
                        paperMode === 'thermal'
                          ? 'text-slate-500'
                          : 'text-slate-300'
                      }`}
                    >
                      {formatWaktuLengkap(receipt.createdAt)}
                    </div>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border-b border-dashed border-slate-300 pb-4 text-xs">
                  <div>
                    <span className="text-slate-500">Pelanggan</span>
                    <div className="font-semibold text-slate-900">
                      {receipt.customerName}
                    </div>
                    {receipt.customerPhone && (
                      <div className="font-mono text-slate-600">
                        {receipt.customerPhone}
                      </div>
                    )}
                  </div>
                  <div>
                    <span className="text-slate-500">Perangkat</span>
                    <div className="font-semibold text-slate-900">
                      {receipt.deviceBrandModel}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-slate-600">
                      <span
                        className="h-2 w-2 rounded-sm shrink-0"
                        style={{
                          backgroundColor: getDeviceCategoryColor(
                            receipt.deviceCategory
                          ).hex,
                        }}
                        aria-hidden="true"
                      />
                      <span
                        className={`font-semibold ${
                          getDeviceCategoryColor(receipt.deviceCategory).textClass
                        }`}
                      >
                        {receipt.deviceCategory}
                      </span>
                      {receipt.serialOrImei ? ` · ${receipt.serialOrImei}` : ''}
                    </div>
                  </div>
                  <div className="col-span-2 mt-1">
                    <span className="text-slate-500">Keluhan: </span>
                    <span className="text-slate-900">{receipt.complaint}</span>
                  </div>
                  {receipt.diagnosis && (
                    <div className="col-span-2">
                      <span className="text-slate-500">Hasil Cek / Tindakan: </span>
                      <span className="text-slate-900">{receipt.diagnosis}</span>
                    </div>
                  )}
                  <div>
                    <span className="text-slate-500">Status: </span>
                    <span
                      className={`inline-flex items-center gap-1.5 font-bold ${
                        getServiceStatusColor(receipt.status).textClass
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-sm shrink-0"
                        style={{
                          backgroundColor: getServiceStatusColor(receipt.status)
                            .hex,
                        }}
                        aria-hidden="true"
                      />
                      {receipt.status}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Garansi: </span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {formatWarrantyLabel(receipt)}
                    </span>
                    {(() => {
                      const w = getReceiptWarrantyStatus(receipt);
                      if (w.state === 'tanpa') return null;
                      return (
                        <span
                          className={`ml-1.5 text-[11px] font-semibold ${
                            w.state === 'aktif'
                              ? 'text-emerald-700'
                              : 'text-red-600'
                          }`}
                        >
                          ({w.statusLabel})
                        </span>
                      );
                    })()}
                  </div>
                  {receipt.estimatedDoneDate && (
                    <div className="col-span-2">
                      <span className="text-slate-500">Estimasi Selesai: </span>
                      <span className="font-medium text-slate-900 tabular-nums">
                        {formatTanggalSingkat(receipt.estimatedDoneDate)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="mt-4">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-1.5 text-left font-semibold">
                          Rincian
                        </th>
                        <th className="py-1.5 text-right font-semibold">Qty</th>
                        <th className="py-1.5 text-right font-semibold">
                          Subtotal
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {receipt.items.length === 0 ? (
                        <tr>
                          <td
                            colSpan={3}
                            className="py-3 text-center text-slate-500"
                          >
                            Belum ada rincian biaya (menunggu pengecekan).
                          </td>
                        </tr>
                      ) : (
                        receipt.items.map((it) => (
                          <tr key={it.id}>
                            <td className="py-2 pr-2">
                              <div className="font-medium text-slate-900">
                                {it.description}
                              </div>
                              <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                                <span
                                  className={`font-semibold ${
                                    getServiceItemTypeColor(it.type).textClass
                                  }`}
                                >
                                  {it.type === 'sparepart' ? 'Sparepart' : 'Jasa'}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">
                                  {formatRupiah(it.price)}
                                </span>
                              </div>
                            </td>
                            <td className="py-2 text-right font-mono tabular-nums">
                              {it.qty}
                            </td>
                            <td className="py-2 text-right font-mono font-semibold tabular-nums">
                              {formatRupiah(it.qty * it.price)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>

                  <div className="mt-3 space-y-1.5 border-t border-dashed border-slate-300 pt-3 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>Subtotal</span>
                      <span className="font-mono tabular-nums">
                        {formatRupiah(totals.subtotal)}
                      </span>
                    </div>
                    {totals.discount > 0 && (
                      <div className="flex justify-between text-slate-600">
                        <span>Diskon</span>
                        <span className="font-mono tabular-nums">
                          -{formatRupiah(totals.discount)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between text-sm font-bold text-slate-900">
                      <span>Total Biaya</span>
                      <span className="font-mono tabular-nums">
                        {formatRupiah(totals.grandTotal)}
                      </span>
                    </div>
                    {totals.dpAmount > 0 && (
                      <div className="flex justify-between text-slate-600">
                        <span>Uang Muka (DP)</span>
                        <span className="font-mono tabular-nums">
                          {formatRupiah(totals.dpAmount)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between pt-1 font-bold text-slate-900">
                      <span>
                        {receipt.paymentStatus === 'Lunas'
                          ? 'Status Pembayaran'
                          : 'Sisa Tagihan'}
                      </span>
                      <span
                        className={`font-mono font-bold tabular-nums ${
                          getPaymentStatusColor(receipt.paymentStatus).textClass
                        }`}
                      >
                        {receipt.paymentStatus === 'Lunas'
                          ? 'LUNAS'
                          : formatRupiah(totals.remaining)}
                      </span>
                    </div>
                  </div>
                </div>

                {(receipt.notes || settings.footerNote) && (
                  <div className="mt-4 border-t border-dashed border-slate-300 pt-3 text-[11px] leading-relaxed text-slate-500">
                    {receipt.notes && (
                      <p className="mb-1 text-slate-700">
                        Catatan: {receipt.notes}
                      </p>
                    )}
                    {settings.footerNote && <p>{settings.footerNote}</p>}
                  </div>
                )}
              </div>
            </div>

            {/* Right column: Quick Status + Status Log + WhatsApp Sender */}
            <div className="no-print space-y-4 lg:col-span-5">
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <h3 className="text-sm font-bold text-slate-900">
                  Status Cepat
                </h3>
                <div className="mt-3 space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-500">
                      Progres
                    </label>
                    <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                      {STATUS_LIST.map((st) => {
                        const stColor = getServiceStatusColor(st);
                        const isActive = receipt.status === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => onQuickUpdate(receipt, { status: st })}
                            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                              isActive
                                ? getStatusActiveStyle(st)
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {!isActive && (
                              <span
                                className="h-2 w-2 rounded-sm shrink-0"
                                style={{ backgroundColor: stColor.hex }}
                                aria-hidden="true"
                              />
                            )}
                            {st}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-500">
                      Pembayaran
                    </label>
                    <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                      {PAYMENT_LIST.map((ps) => {
                        const payColor = getPaymentStatusColor(ps);
                        const isActive = receipt.paymentStatus === ps;
                        return (
                          <button
                            key={ps}
                            type="button"
                            onClick={() =>
                              onQuickUpdate(receipt, { paymentStatus: ps })
                            }
                            className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                              isActive
                                ? payColor.activeBgClass
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {!isActive && (
                              <span
                                className="h-2 w-2 rounded-sm shrink-0"
                                style={{ backgroundColor: payColor.hex }}
                                aria-hidden="true"
                              />
                            )}
                            {ps}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Riwayat Status & Waktu Pengerjaan */}
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                    <Clock className="h-4 w-4 text-blue-700" />
                    Riwayat Status
                  </h3>
                  <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums">
                    {doneLog ? `Total ${durationText}` : `Berjalan ${durationText}`}
                  </span>
                </div>

                <div className="mt-3 divide-y divide-slate-100">
                  {statusLogs.map((entry, idx) => (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between gap-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 font-bold ${getLogTextColor(
                            entry.status
                          )}`}
                        >
                          <span
                            className="h-2 w-2 rounded-sm shrink-0"
                            style={{
                              backgroundColor: getServiceStatusColor(
                                entry.status
                              ).hex,
                            }}
                            aria-hidden="true"
                          />
                          {entry.status}
                        </span>
                      </div>
                      <span className="font-mono text-slate-500 tabular-nums shrink-0">
                        {formatWaktuLengkap(entry.timestamp)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    Kirim WhatsApp
                  </h3>
                  <span className="font-mono text-xs text-slate-500">
                    {receipt.customerPhone || 'Tanpa nomor'}
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'masuk', label: 'Nota Masuk' },
                      { id: 'estimasi', label: 'Estimasi Biaya' },
                      { id: 'selesai', label: 'Siap Diambil' },
                      { id: 'lengkap', label: 'Ringkasan Lengkap' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectPreset(item.id)}
                      className={`min-h-[38px] rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        waPreset === item.id
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {/* PDF Actions for WhatsApp Link / Attachment */}
                <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700">
                      Lampiran Nota PDF
                    </span>
                    {receipt.pdfDriveUrl && (
                      <a
                        href={receipt.pdfDriveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
                      >
                        Lihat PDF
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>

                  <div className="mt-2 flex flex-wrap gap-2">
                    {isOnline && hasDriveToken && (
                      <button
                        type="button"
                        disabled={isGeneratingPdfLink}
                        onClick={handleManualAttachPdfLink}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-60 whitespace-nowrap shrink-0"
                      >
                        {isGeneratingPdfLink ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Link2 className="h-3.5 w-3.5" />
                        )}
                        {receipt.pdfDriveUrl
                          ? 'Perbarui Link PDF'
                          : 'Sisipkan Link PDF'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleDownloadPdf}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0"
                    >
                      <FileDown className="h-3.5 w-3.5" />
                      Unduh PDF
                    </button>

                    {canSharePdfFile && (
                      <button
                        type="button"
                        onClick={handleSharePdf}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                        Bagikan PDF
                      </button>
                    )}
                  </div>

                  {!isOnline ? (
                    <p className="mt-2 text-[11px] text-amber-700">
                      Sedang offline — Unduh PDF &amp; Bagikan PDF tetap berjalan
                      normal tanpa internet; link PDF Google Drive tersedia saat
                      online.
                    </p>
                  ) : (
                    !hasDriveToken && (
                      <p className="mt-2 text-[11px] text-slate-500">
                        Hubungkan Google Drive di tab Backup untuk membuat link
                        PDF otomatis di pesan WhatsApp.
                      </p>
                    )
                  )}
                  {pdfMessage && (
                    <p className="mt-2 text-[11px] font-medium text-emerald-700">
                      {pdfMessage}
                    </p>
                  )}
                  {pdfError && (
                    <p className="mt-2 text-[11px] font-medium text-red-700">
                      {pdfError}
                    </p>
                  )}
                </div>

                <textarea
                  rows={8}
                  value={waText}
                  onChange={(e) => setWaText(e.target.value)}
                  className="mt-3 w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-800 focus:border-blue-700 focus:bg-white focus:outline-none"
                  aria-label="Pratinjau pesan WhatsApp"
                />

                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap shrink-0"
                  >
                    <MessageCircle className="h-4 w-4" />
                    Kirim via WhatsApp
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyWa}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    {copied ? (
                      <>
                        <Check className="h-4 w-4 text-emerald-600" />
                        Tersalin
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" />
                        Salin Teks
                      </>
                    )}
                  </button>
                </div>
                {receipt.customerPhone && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadContactVCard(
                        receipt.customerName,
                        receipt.customerPhone
                      )
                    }
                    className="mt-2 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <UserPlus className="h-4 w-4 text-blue-700" />
                    Simpan ke Kontak HP (.vcf)
                  </button>
                )}
                {!receipt.customerPhone && (
                  <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
                    <div className="text-xs font-semibold text-amber-950">
                      Nomor WA Pelanggan Belum Ada
                    </div>
                    <p className="mt-0.5 text-[11px] text-amber-800">
                      Isi nomor di sini jika sudah didapatkan (langsung tersimpan
                      ke nota &amp; daftar kontak).
                    </p>
                    <div className="mt-2 flex gap-2">
                      <input
                        type="tel"
                        value={inlinePhone}
                        onChange={(e) => {
                          setInlinePhone(e.target.value);
                          setPhoneSavedMsg(null);
                        }}
                        placeholder="0812..."
                        className="h-9 flex-1 rounded-md border border-amber-300 bg-white px-2.5 font-mono text-xs text-slate-900 focus:border-blue-700 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={!inlinePhone.trim()}
                        onClick={() => {
                          const clean = inlinePhone.trim();
                          if (!clean) return;
                          onQuickUpdate(receipt, { customerPhone: clean });
                          setPhoneSavedMsg('Nomor WA disimpan ke nota.');
                        }}
                        className="min-h-[36px] rounded-md bg-blue-700 px-3 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        Simpan Nomor
                      </button>
                    </div>
                  </div>
                )}
                {phoneSavedMsg && (
                  <p className="mt-2 text-xs font-medium text-emerald-700">
                    {phoneSavedMsg}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
