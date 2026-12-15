import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock, X } from 'lucide-react';
import { formatRupiah } from '../../lib/format';
import {
  computeMonthlyBookPreview,
  formatMonthLabel,
  formatPercent,
  getClosingForMonth,
  getNextMonthIso,
  getPreviousMonthIso,
} from '../storage';
import type { AturKasConfig, KasTransaction } from '../types';

interface AturKasMonthlyCloseModalProps {
  open: boolean;
  month: string | null; // YYYY-MM
  transactions: KasTransaction[];
  config: AturKasConfig;
  onConfirmClose: (options: {
    month: string;
    carryOverToNextMonth: boolean;
    notes: string;
  }) => void;
  onClose: () => void;
}

export const AturKasMonthlyCloseModal: React.FC<
  AturKasMonthlyCloseModalProps
> = ({ open, month, transactions, config, onConfirmClose, onClose }) => {
  const [carryOver, setCarryOver] = useState(true);
  const [notes, setNotes] = useState('');

  const preview = useMemo(() => {
    if (!month) return null;
    return computeMonthlyBookPreview(month, transactions, config);
  }, [month, transactions, config]);

  const prevMonthInfo = useMemo(() => {
    if (!month) return null;
    const prevYm = getPreviousMonthIso(month);
    const prevTxsCount = transactions.filter((tx) =>
      tx.date.startsWith(prevYm)
    ).length;
    const prevClosed = getClosingForMonth(config, prevYm) !== null;
    return {
      prevYm,
      hasUnclosedPrev: prevTxsCount > 0 && !prevClosed,
      prevTxsCount,
    };
  }, [month, transactions, config]);

  useEffect(() => {
    if (!open || !preview) return;
    setCarryOver(preview.closingBalance > 0);
    setNotes('');
  }, [open, month, preview?.closingBalance]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !month || !preview) return null;

  const nextMonthLabel = formatMonthLabel(getNextMonthIso(month));
  const currentMonthLabel = formatMonthLabel(month);
  const canCarryOver = preview.closingBalance > 0;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="aturkas-close-book-title"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:rounded-xl"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800 sm:px-6">
          <div>
            <h2
              id="aturkas-close-book-title"
              className="text-lg font-bold text-slate-900 dark:text-slate-100"
            >
              Tutup Buku {currentMonthLabel}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Mengunci transaksi bulan {currentMonthLabel} dan merangkum saldo akhir.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog tutup buku"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4 sm:px-6">
          {prevMonthInfo?.hasUnclosedPrev && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div>
                Bulan sebelumnya ({formatMonthLabel(prevMonthInfo.prevYm)}) memiliki{' '}
                <strong className="font-mono tabular-nums">
                  {prevMonthInfo.prevTxsCount}
                </strong>{' '}
                transaksi dan belum ditutup buku. Anda tetap bisa menutup{' '}
                {currentMonthLabel} sekarang, atau tutup{' '}
                {formatMonthLabel(prevMonthInfo.prevYm)} lebih dulu agar saldo
                awal terbawa berurutan.
              </div>
            </div>
          )}

          {/* Ringkasan Angka Tutup Buku */}
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            <div className="flex items-center justify-between px-4 py-2.5 text-xs">
              <span className="text-slate-600 dark:text-slate-400">
                Saldo Awal Bawaan
                {preview.openingFromMonth
                  ? ` (dari ${formatMonthLabel(preview.openingFromMonth)})`
                  : ''}
              </span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                {formatRupiah(preview.openingBalance)}
              </span>
            </div>

            <div className="flex items-center justify-between px-4 py-2.5 text-xs">
              <span className="text-slate-600 dark:text-slate-400">
                Total Pemasukan ({preview.incomeCount} transaksi)
              </span>
              <span className="font-mono font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                +{formatRupiah(preview.totalIncome)}
              </span>
            </div>

            <div className="flex items-center justify-between px-4 py-2.5 text-xs">
              <span className="text-slate-600 dark:text-slate-400">
                Total Pengeluaran ({preview.expenseCount} transaksi)
              </span>
              <span className="font-mono font-semibold text-amber-700 tabular-nums dark:text-amber-400">
                -{formatRupiah(preview.totalExpense)}
              </span>
            </div>

            <div className="flex items-center justify-between px-4 py-2.5 text-xs">
              <span className="text-slate-600 dark:text-slate-400">
                Surplus / Defisit Bulan Ini
              </span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  preview.netSurplus < 0
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {preview.netSurplus >= 0 ? '+' : '-'}
                {formatRupiah(Math.abs(preview.netSurplus))}
              </span>
            </div>

            <div className="flex items-center justify-between bg-slate-50 px-4 py-3 text-sm dark:bg-slate-800/40">
              <span className="font-bold text-slate-900 dark:text-slate-100">
                Saldo Kas Akhir Bulan
              </span>
              <span
                className={`font-mono text-base font-bold tabular-nums ${
                  preview.closingBalance < 0
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {formatRupiah(preview.closingBalance)}
              </span>
            </div>
          </div>

          {/* Ringkasan Pos Alokasi Bulan Ini */}
          <div>
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
              Realisasi Pos Alokasi {currentMonthLabel}
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Target pos dihitung dari pemasukan baru bulan {currentMonthLabel} dan
              disimpan sebagai arsip tetap.
            </p>
            <div className="mt-2 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                    <th className="px-3 py-2 font-semibold">Pos</th>
                    <th className="px-3 py-2 text-right font-semibold">Target</th>
                    <th className="px-3 py-2 text-right font-semibold">Terpakai</th>
                    <th className="px-3 py-2 text-right font-semibold">Sisa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {preview.allocationSnapshots.map((row) => (
                    <tr key={row.key}>
                      <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2 w-2 rounded-sm shrink-0"
                            style={{ backgroundColor: row.color }}
                            aria-hidden="true"
                          />
                          <span>{row.label}</span>
                          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                            {formatPercent(row.percentage)}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-slate-600 tabular-nums dark:text-slate-400">
                        {formatRupiah(row.target)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                        {formatRupiah(row.used)}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-mono font-semibold tabular-nums ${
                          row.remaining < 0
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {row.remaining < 0
                          ? `-${formatRupiah(Math.abs(row.remaining))}`
                          : formatRupiah(row.remaining)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Opsi Carry Over Saldo Awal ke Bulan Berikutnya */}
          <label
            className={`flex items-start gap-3 rounded-lg border p-3.5 text-xs ${
              canCarryOver
                ? 'cursor-pointer border-slate-200 bg-slate-50/70 hover:bg-slate-100/70 dark:border-slate-800 dark:bg-slate-800/40'
                : 'cursor-not-allowed border-slate-200 bg-slate-50 opacity-70 dark:border-slate-800 dark:bg-slate-900'
            }`}
          >
            <input
              type="checkbox"
              disabled={!canCarryOver}
              checked={canCarryOver ? carryOver : false}
              onChange={(e) => setCarryOver(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
            />
            <div>
              <div className="font-bold text-slate-900 dark:text-slate-100">
                Bawa sisa kas ({formatRupiah(Math.max(0, preview.closingBalance))})
                sebagai Saldo Awal {nextMonthLabel}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {canCarryOver
                  ? `Saldo awal bawaan otomatis ditambahkan ke Sisa Kas ${nextMonthLabel} tanpa memotong persentase alokasi & zakat dua kali.`
                  : 'Saldo kas akhir Rp 0 atau minus sehingga saldo awal bulan berikutnya dimulai dari Rp 0.'}
              </p>
            </div>
          </label>

          {/* Catatan Tutup Buku */}
          <div>
            <label
              htmlFor="tutup-buku-notes"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Catatan Tutup Buku (Opsional)
            </label>
            <input
              id="tutup-buku-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Misal: Kas laci & saldo rekening sudah dicocokkan"
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-700 dark:text-blue-400" />
            <span>
              Setelah ditutup, transaksi di bulan {currentMonthLabel} terkunci agar
              laporan tidak berubah secara tidak sengaja. Anda tetap bisa membuka
              kembali buku kapan saja jika ada koreksi.
            </span>
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-200 px-5 py-3.5 dark:border-slate-800 sm:flex-row sm:justify-end sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={() =>
              onConfirmClose({
                month,
                carryOverToNextMonth: canCarryOver && carryOver,
                notes,
              })
            }
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            <Lock className="h-3.5 w-3.5" />
            Sahkan &amp; Tutup Buku
          </button>
        </div>
      </div>
    </div>
  );
};
