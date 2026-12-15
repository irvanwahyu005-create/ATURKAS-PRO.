import React, { useMemo, useState } from 'react';
import {
  CalendarCheck2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  Lock,
  Unlock,
} from 'lucide-react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { formatRupiah } from '../../lib/format';
import {
  computeMonthlyBookPreview,
  exportMonthlyBookCsv,
  formatDateId,
  formatMonthLabel,
  formatPercent,
  getClosingForMonth,
  getCurrentMonthIso,
  getMonthlyClosings,
  getNextMonthIso,
  getUnclosedPastMonths,
} from '../storage';
import type {
  AturKasConfig,
  KasTransaction,
  MonthlyClosingRecord,
} from '../types';

interface AturKasMonthlyCloseViewProps {
  transactions: KasTransaction[];
  config: AturKasConfig;
  onOpenCloseModal: (month: string) => void;
  onCloseAllPastMonths?: (months: string[]) => void;
  onReopenMonth: (month: string) => void;
  onSelectMonthInSummary: (month: string) => void;
}

export const AturKasMonthlyCloseView: React.FC<
  AturKasMonthlyCloseViewProps
> = ({
  transactions,
  config,
  onOpenCloseModal,
  onCloseAllPastMonths,
  onReopenMonth,
  onSelectMonthInSummary,
}) => {
  const currentMonth = getCurrentMonthIso();
  const closings = useMemo(() => getMonthlyClosings(config), [config]);

  const [expandedMonth, setExpandedMonth] = useState<string | null>(null);
  const [monthToReopen, setMonthToReopen] = useState<MonthlyClosingRecord | null>(
    null
  );
  const [confirmBatchClose, setConfirmBatchClose] = useState(false);

  const monthRows = useMemo(() => {
    const monthSet = new Set<string>([currentMonth]);
    for (const tx of transactions) {
      if (tx.date && tx.date.length >= 7) {
        monthSet.add(tx.date.slice(0, 7));
      }
    }
    for (const c of closings) {
      monthSet.add(c.month);
      if (c.carryOverToNextMonth && c.carryOverAmount > 0) {
        const destYm = getNextMonthIso(c.month);
        if (destYm <= currentMonth) {
          monthSet.add(destYm);
        }
      }
    }

    return Array.from(monthSet)
      .sort((a, b) => b.localeCompare(a))
      .map((ym) => {
        const closing = getClosingForMonth(config, ym);
        const preview = computeMonthlyBookPreview(ym, transactions, config);
        return {
          month: ym,
          closing,
          preview,
        };
      });
  }, [currentMonth, transactions, closings, config]);

  const currentRow = monthRows.find((r) => r.month === currentMonth) ?? null;
  const unclosedPastMonths = useMemo(
    () => getUnclosedPastMonths(transactions, config, currentMonth),
    [transactions, config, currentMonth]
  );
  const oldestUnclosedRow =
    unclosedPastMonths.length > 0
      ? monthRows.find((r) => r.month === unclosedPastMonths[0]) ?? null
      : null;
  const openMonthsCount = monthRows.filter(
    (r) => !r.closing && (r.preview.txCount > 0 || r.preview.openingBalance > 0)
  ).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-2xl">
            Tutup Buku Bulanan
          </h1>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 sm:text-sm">
            Kunci pembukuan tiap akhir bulan, simpan arsip saldo akhir, dan bawa
            sisa kas sebagai saldo awal bulan berikutnya.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenCloseModal(currentMonth)}
          disabled={Boolean(currentRow?.closing)}
          className="inline-flex min-h-[38px] items-center gap-1.5 self-start rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Lock className="h-3.5 w-3.5" />
          {currentRow?.closing
            ? `${formatMonthLabel(currentMonth)} Sudah Ditutup`
            : `Tutup Buku ${formatMonthLabel(currentMonth)}`}
        </button>
      </div>

      {/* Ringkasan Status Pembukuan */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Bulan Sudah Tutup Buku</span>
            <CalendarCheck2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {closings.length} bulan
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Bulan Aktif Belum Ditutup</span>
            <Unlock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {openMonthsCount} bulan
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Saldo Awal {formatMonthLabel(currentMonth)}</span>
            <CheckCircle2 className="h-4 w-4 text-blue-700 dark:text-blue-400" />
          </div>
          <div className="mt-1.5 font-mono text-xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {formatRupiah(currentRow?.preview.openingBalance ?? 0)}
          </div>
        </div>
      </div>

      {/* Pengingat Jika Ada Bulan Lalu yang Belum Tutup Buku */}
      {oldestUnclosedRow && (
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/60 dark:bg-amber-950/40 sm:flex-row sm:items-center">
          <div className="text-xs text-amber-950 dark:text-amber-100">
            <div className="font-bold">
              {unclosedPastMonths.length > 1
                ? `${unclosedPastMonths.length} bulan lalu belum tutup buku (mulai ${formatMonthLabel(
                    oldestUnclosedRow.month
                  )})`
                : `Pembukuan ${formatMonthLabel(
                    oldestUnclosedRow.month
                  )} belum ditutup buku`}
            </div>
            <p className="mt-0.5 text-amber-900/90 dark:text-amber-200">
              {oldestUnclosedRow.preview.txCount > 0
                ? `Ada ${oldestUnclosedRow.preview.txCount} transaksi`
                : 'Ada saldo awal bawaan'}{' '}
              dengan saldo akhir{' '}
              <strong className="font-mono tabular-nums">
                {formatRupiah(oldestUnclosedRow.preview.closingBalance)}
              </strong>
              . Tutup buku secara berurutan dari bulan terlama agar saldo awal
              terbawa ke {formatMonthLabel(currentMonth)}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {unclosedPastMonths.length > 1 && onCloseAllPastMonths && (
              <button
                type="button"
                onClick={() => setConfirmBatchClose(true)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200 dark:hover:bg-amber-900/60 whitespace-nowrap shrink-0"
              >
                <Lock className="h-3.5 w-3.5" />
                Tutup Semua ({unclosedPastMonths.length} Bulan)
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenCloseModal(oldestUnclosedRow.month)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 whitespace-nowrap shrink-0"
            >
              <Lock className="h-3.5 w-3.5" />
              Tutup Buku {formatMonthLabel(oldestUnclosedRow.month)}
            </button>
          </div>
        </div>
      )}

      {/* Daftar Buku Per Bulan */}
      <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
        {monthRows.map(({ month, closing, preview }) => {
          const isClosed = closing !== null;
          const isExpanded = expandedMonth === month;
          const snapshots = isClosed
            ? closing.allocationSnapshots
            : preview.allocationSnapshots;
          const openingAmt = isClosed
            ? closing.openingBalance
            : preview.openingBalance;
          const incomeAmt = isClosed ? closing.totalIncome : preview.totalIncome;
          const expenseAmt = isClosed
            ? closing.totalExpense
            : preview.totalExpense;
          const surplusAmt = isClosed ? closing.netSurplus : preview.netSurplus;
          const endingAmt = isClosed
            ? closing.closingBalance
            : preview.closingBalance;
          const txTotal = isClosed ? closing.txCount : preview.txCount;

          return (
            <div key={month} className="p-4 sm:p-5">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {formatMonthLabel(month)}
                    </h2>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                      ·
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold ${
                        isClosed
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {isClosed ? (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          Sudah Tutup Buku
                        </>
                      ) : (
                        <>
                          <Unlock className="h-3.5 w-3.5" />
                          Buku Terbuka
                        </>
                      )}
                    </span>
                    {month === currentMonth && (
                      <>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                          ·
                        </span>
                        <span className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                          Bulan Berjalan
                        </span>
                      </>
                    )}
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono tabular-nums">
                      {txTotal} transaksi
                    </span>
                    {isClosed && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          Ditutup {formatDateId(closing.closedAt.slice(0, 10))}
                        </span>
                      </>
                    )}
                    {isClosed && closing.carryOverToNextMonth && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-blue-700 dark:text-blue-400">
                          Saldo {formatRupiah(closing.carryOverAmount)} dibawa ke{' '}
                          {formatMonthLabel(getNextMonthIso(month))}
                        </span>
                      </>
                    )}
                    {isClosed && closing.notes && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{closing.notes}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectMonthInSummary(month)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    Lihat Ringkasan
                  </button>

                  <button
                    type="button"
                    onClick={() => exportMonthlyBookCsv(month, transactions, config)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                    CSV
                  </button>

                  {!isClosed ? (
                    <button
                      type="button"
                      onClick={() => onOpenCloseModal(month)}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-blue-700 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      Tutup Buku
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setMonthToReopen(closing)}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-900/50 whitespace-nowrap shrink-0"
                    >
                      <Unlock className="h-3.5 w-3.5" />
                      Buka Kembali
                    </button>
                  )}
                </div>
              </div>

              {/* 5 Kolom Angka Bulanan */}
              <div className="mt-3 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 dark:border-slate-800 sm:grid-cols-5">
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Saldo Awal
                  </div>
                  <div className="mt-0.5 font-mono text-xs font-semibold text-slate-800 tabular-nums dark:text-slate-200 sm:text-sm">
                    {formatRupiah(openingAmt)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Pemasukan
                  </div>
                  <div className="mt-0.5 font-mono text-xs font-semibold text-emerald-700 tabular-nums dark:text-emerald-400 sm:text-sm">
                    +{formatRupiah(incomeAmt)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Pengeluaran
                  </div>
                  <div className="mt-0.5 font-mono text-xs font-semibold text-amber-700 tabular-nums dark:text-amber-400 sm:text-sm">
                    -{formatRupiah(expenseAmt)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Surplus / Defisit
                  </div>
                  <div
                    className={`mt-0.5 font-mono text-xs font-semibold tabular-nums sm:text-sm ${
                      surplusAmt < 0
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {surplusAmt >= 0 ? '+' : '-'}
                    {formatRupiah(Math.abs(surplusAmt))}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Saldo Kas Akhir
                  </div>
                  <div
                    className={`mt-0.5 font-mono text-xs font-bold tabular-nums sm:text-sm ${
                      endingAmt < 0
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-blue-700 dark:text-blue-400'
                    }`}
                  >
                    {formatRupiah(endingAmt)}
                  </div>
                </div>
              </div>

              {/* Toggle Rincian Pos Alokasi */}
              {snapshots.length > 0 && (
                <div className="mt-3">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() =>
                      setExpandedMonth((prev) => (prev === month ? null : month))
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-blue-700 dark:text-slate-400 dark:hover:text-blue-400"
                  >
                    {isExpanded ? (
                      <ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" />
                    )}
                    {isExpanded
                      ? 'Sembunyikan rincian pos alokasi'
                      : `Lihat rincian ${snapshots.length} pos alokasi`}
                  </button>

                  {isExpanded && (
                    <div className="mt-2.5 overflow-x-auto border-t border-slate-100 pt-2.5 dark:border-slate-800">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                            <th className="py-1.5 font-semibold">Pos Alokasi</th>
                            <th className="py-1.5 text-right font-semibold">
                              Rasio
                            </th>
                            <th className="py-1.5 text-right font-semibold">
                              Target
                            </th>
                            <th className="py-1.5 text-right font-semibold">
                              Terpakai
                            </th>
                            <th className="py-1.5 text-right font-semibold">
                              Sisa
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {snapshots.map((snap) => (
                            <tr key={snap.key}>
                              <td className="py-1.5 font-medium text-slate-900 dark:text-slate-100">
                                <span className="inline-flex items-center gap-1.5">
                                  <span
                                    className="h-2 w-2 rounded-sm shrink-0"
                                    style={{ backgroundColor: snap.color }}
                                    aria-hidden="true"
                                  />
                                  {snap.label}
                                </span>
                              </td>
                              <td className="py-1.5 text-right font-mono text-slate-500 tabular-nums dark:text-slate-400">
                                {formatPercent(snap.percentage)}
                              </td>
                              <td className="py-1.5 text-right font-mono text-slate-700 tabular-nums dark:text-slate-300">
                                {formatRupiah(snap.target)}
                              </td>
                              <td className="py-1.5 text-right font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                                {formatRupiah(snap.used)}
                              </td>
                              <td
                                className={`py-1.5 text-right font-mono font-semibold tabular-nums ${
                                  snap.remaining < 0
                                    ? 'text-red-600 dark:text-red-400'
                                    : 'text-emerald-700 dark:text-emerald-400'
                                }`}
                              >
                                {snap.remaining < 0
                                  ? `-${formatRupiah(Math.abs(snap.remaining))}`
                                  : formatRupiah(snap.remaining)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <ConfirmDialog
        open={monthToReopen !== null}
        title={
          monthToReopen
            ? `Buka Kembali Buku ${formatMonthLabel(monthToReopen.month)}?`
            : ''
        }
        description={
          monthToReopen
            ? `Status Tutup Buku ${formatMonthLabel(
                monthToReopen.month
              )} akan dibuka kembali sehingga transaksi di bulan tersebut bisa ditambah, diubah, atau dihapus lagi. Anda dapat menutup buku kembali setelah selesai koreksi.`
            : ''
        }
        confirmLabel="Ya, Buka Kembali"
        destructive
        onConfirm={() => {
          if (monthToReopen) onReopenMonth(monthToReopen.month);
          setMonthToReopen(null);
        }}
        onCancel={() => setMonthToReopen(null)}
      />

      <ConfirmDialog
        open={confirmBatchClose}
        title={`Tutup Buku ${unclosedPastMonths.length} Bulan Lalu Sekaligus?`}
        description={`Bulan ${unclosedPastMonths
          .map((m) => formatMonthLabel(m))
          .join(', ')} akan ditutup secara berurutan. Sisa kas positif tiap bulan otomatis dibawa menjadi saldo awal bulan berikutnya.`}
        confirmLabel="Ya, Tutup Berurutan"
        onConfirm={() => {
          if (onCloseAllPastMonths && unclosedPastMonths.length > 0) {
            onCloseAllPastMonths(unclosedPastMonths);
          }
          setConfirmBatchClose(false);
        }}
        onCancel={() => setConfirmBatchClose(false)}
      />
    </div>
  );
};
