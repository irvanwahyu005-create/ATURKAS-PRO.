import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  CalendarRange,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  HeartHandshake,
  Landmark,
  Layers,
  Lock,
  Pencil,
  PiggyBank,
  Plus,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import {
  getAllocationColorHex,
  getDailyJenisColor,
} from '../../lib/categoryColors';
import { formatRupiah } from '../../lib/format';
import {
  computeAllocations,
  computeMonthlyBookPreview,
  exportMonthlyBookCsv,
  formatDateId,
  formatMonthLabel,
  formatPercent,
  getAllocations,
  getBudgetStatus,
  getCategoryLabel,
  getClosingForMonth,
  getCurrentMonthIso,
  getLocalDateIso,
  getMonthlyClosings,
  getNextMonthIso,
  getOpeningBalanceForMonth,
  getPreviousMonthIso,
  getUnclosedPastMonths,
  isMonthClosed,
} from '../storage';
import type {
  AllocationItem,
  AturKasConfig,
  KasTransaction,
  TransactionCategory,
  TransactionType,
} from '../types';
import { AturKasExpenseBreakdownCard } from './AturKasExpenseBreakdownCard';

interface AturKasSummaryViewProps {
  transactions: KasTransaction[];
  config: AturKasConfig;
  selectedPeriod: string;
  onChangePeriod: (period: string) => void;
  onQuickAction: (
    type: TransactionType,
    category: TransactionCategory,
    defaultTitle: string
  ) => void;
  onEditTx: (tx: KasTransaction) => void;
  onDeleteTx: (id: string) => void;
  onOpenDaily?: () => void;
  onOpenLedger?: () => void;
  onOpenAllocation?: () => void;
  onOpenCloseBook?: (month: string) => void;
  onOpenMonthlyCloseTab?: () => void;
  onSeedSampleData: () => void;
}

export const AturKasSummaryView: React.FC<AturKasSummaryViewProps> = ({
  transactions,
  config,
  selectedPeriod,
  onChangePeriod,
  onQuickAction,
  onEditTx,
  onDeleteTx,
  onOpenDaily,
  onOpenLedger,
  onOpenAllocation,
  onOpenCloseBook,
  onOpenMonthlyCloseTab,
  onSeedSampleData,
}) => {
  const [txToDelete, setTxToDelete] = useState<KasTransaction | null>(null);
  const allocations = useMemo(() => getAllocations(config), [config]);
  const currentMonth = getCurrentMonthIso();
  const prevMonth = getPreviousMonthIso(currentMonth);

  const availablePeriods = useMemo(() => {
    const set = new Set<string>([currentMonth]);
    if (selectedPeriod && selectedPeriod !== 'semua') {
      set.add(selectedPeriod);
    }
    for (const tx of transactions) {
      if (tx.date && tx.date.length >= 7) {
        set.add(tx.date.slice(0, 7));
      }
    }
    for (const c of getMonthlyClosings(config)) {
      set.add(c.month);
      if (c.carryOverToNextMonth && c.carryOverAmount > 0) {
        const dest = getNextMonthIso(c.month);
        if (dest <= currentMonth) set.add(dest);
      }
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [transactions, config, currentMonth, selectedPeriod]);

  const activeClosing = useMemo(
    () =>
      selectedPeriod !== 'semua'
        ? getClosingForMonth(config, selectedPeriod)
        : null,
    [config, selectedPeriod]
  );

  const openingBalanceInfo = useMemo(
    () =>
      selectedPeriod !== 'semua'
        ? getOpeningBalanceForMonth(config, selectedPeriod)
        : { amount: 0, fromMonth: null },
    [config, selectedPeriod]
  );

  const unclosedPastInfo = useMemo(() => {
    const pastMonths = getUnclosedPastMonths(transactions, config, currentMonth);
    if (pastMonths.length === 0) return null;
    const oldest = pastMonths[0];
    const preview = computeMonthlyBookPreview(oldest, transactions, config);
    return {
      month: oldest,
      totalUnclosedCount: pastMonths.length,
      txCount: preview.txCount,
      closingBalance: preview.closingBalance,
    };
  }, [config, transactions, currentMonth]);

  const periodTransactions = useMemo(() => {
    if (selectedPeriod === 'semua') return transactions;
    return transactions.filter((t) => t.date.startsWith(selectedPeriod));
  }, [transactions, selectedPeriod]);

  const summary = useMemo(() => {
    let totalIncome = 0;
    let totalExpense = 0;
    const spentByPos: Record<string, number> = {};
    for (const item of allocations) {
      spentByPos[item.key] = 0;
    }

    for (const tx of periodTransactions) {
      if (tx.type === 'pemasukan') {
        totalIncome += tx.amount;
      } else {
        totalExpense += tx.amount;
        if (tx.category !== 'pemasukan_umum') {
          spentByPos[tx.category] = (spentByPos[tx.category] || 0) + tx.amount;
        }
      }
    }

    const targets = computeAllocations(
      activeClosing ? activeClosing.totalIncome : totalIncome,
      config.percentages,
      config.zakatMode,
      allocations
    );

    const posRows = activeClosing
      ? activeClosing.allocationSnapshots.map((snap) => {
          const liveMeta = allocations.find((a) => a.key === snap.key);
          const ratioPct =
            snap.target > 0
              ? Math.min(999, Math.round((snap.used / snap.target) * 100))
              : snap.used > 0
              ? 100
              : 0;
          return {
            key: snap.key,
            label: snap.label,
            shortLabel: liveMeta?.shortLabel || snap.label,
            color: snap.color,
            quickActionLabel:
              liveMeta?.quickActionLabel || `Catat ${snap.label}`,
            cadence: liveMeta?.cadence ?? ('fleksibel' as const),
            pct: snap.percentage,
            target: snap.target,
            used: snap.used,
            remaining: snap.remaining,
            ratioPct,
            status: getBudgetStatus(snap.target, snap.used),
          };
        })
      : allocations.map((meta) => {
          const pct = config.percentages[meta.key] ?? 0;
          const target = targets[meta.key] ?? 0;
          const used = spentByPos[meta.key] ?? 0;
          const remaining = target - used;
          const ratioPct =
            target > 0
              ? Math.min(999, Math.round((used / target) * 100))
              : used > 0
              ? 100
              : 0;
          const status = getBudgetStatus(target, used);

          return {
            ...meta,
            pct,
            target,
            used,
            remaining,
            ratioPct,
            status,
          };
        });

    const now = new Date();
    const todayIso = getLocalDateIso(now);
    const dayOfWeek = now.getDay(); // 0 = Minggu, 1 = Senin
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const mondayDate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + diffToMonday
    );
    const sundayDate = new Date(
      mondayDate.getFullYear(),
      mondayDate.getMonth(),
      mondayDate.getDate() + 6
    );
    const weekStartIso = getLocalDateIso(mondayDate);
    const weekEndIso = getLocalDateIso(sundayDate);

    let todayDailyExpense = 0;
    const weeklyUsedByPos: Record<string, number> = {};
    let periodDailyTaggedTotal = 0;
    const dailyTagMap = new Map<string, number>();

    for (const tx of transactions) {
      if (tx.type === 'pengeluaran' && tx.date === todayIso) {
        todayDailyExpense += tx.amount;
      }
      if (
        tx.type === 'pengeluaran' &&
        tx.category !== 'pemasukan_umum' &&
        tx.date >= weekStartIso &&
        tx.date <= weekEndIso
      ) {
        weeklyUsedByPos[tx.category] =
          (weeklyUsedByPos[tx.category] || 0) + tx.amount;
      }
    }

    for (const tx of periodTransactions) {
      if (tx.type === 'pengeluaran' && tx.dailyTag) {
        periodDailyTaggedTotal += tx.amount;
        dailyTagMap.set(
          tx.dailyTag,
          (dailyTagMap.get(tx.dailyTag) || 0) + tx.amount
        );
      }
    }

    const topDailyTags = Array.from(dailyTagMap.entries())
      .map(([tag, total]) => ({ tag, total }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 4);

    const finalIncome = activeClosing ? activeClosing.totalIncome : totalIncome;
    const finalExpense = activeClosing ? activeClosing.totalExpense : totalExpense;
    const netPeriodSurplus = activeClosing
      ? activeClosing.netSurplus
      : finalIncome - finalExpense;
    const cashRemaining = activeClosing
      ? activeClosing.closingBalance
      : openingBalanceInfo.amount + netPeriodSurplus;

    return {
      totalIncome: finalIncome,
      totalExpense: finalExpense,
      netPeriodSurplus,
      cashRemaining,
      netoZakatSaving: targets.netoZakatSaving,
      todayDailyExpense,
      weeklyUsedByPos,
      periodDailyTaggedTotal,
      topDailyTags,
      posRows,
    };
  }, [
    periodTransactions,
    transactions,
    config,
    allocations,
    openingBalanceInfo.amount,
    activeClosing,
  ]);

  const donutData = useMemo(() => {
    if (activeClosing && activeClosing.allocationSnapshots.length > 0) {
      return activeClosing.allocationSnapshots.map((s) => ({
        name: s.label,
        value: s.percentage,
        color: s.color,
      }));
    }
    return allocations.map((m) => ({
      name: m.label,
      value: config.percentages[m.key] ?? 0,
      color: m.color,
    }));
  }, [activeClosing, allocations, config.percentages]);

  const monthlyCashflow = useMemo(() => {
    const map = new Map<
      string,
      { month: string; label: string; pemasukan: number; pengeluaran: number }
    >();

    for (const tx of transactions) {
      const ym = tx.date.slice(0, 7);
      if (!ym) continue;
      const current = map.get(ym) || {
        month: ym,
        label: formatMonthLabel(ym).slice(0, 3) + ' ' + ym.slice(2, 4),
        pemasukan: 0,
        pengeluaran: 0,
      };
      if (tx.type === 'pemasukan') {
        current.pemasukan += tx.amount;
      } else {
        current.pengeluaran += tx.amount;
      }
      map.set(ym, current);
    }

    return Array.from(map.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .slice(-6);
  }, [transactions]);

  const recentTransactions = useMemo(() => {
    return [...periodTransactions]
      .sort((a, b) =>
        b.date !== a.date
          ? b.date.localeCompare(a.date)
          : b.createdAt.localeCompare(a.createdAt)
      )
      .slice(0, 5);
  }, [periodTransactions]);

  return (
    <div className="space-y-4">
      {/* Header Strip & Filter Periode + Tutup Buku */}
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-2xl">
            Ringkasan Keuangan Keluarga
          </h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-400 sm:text-sm">
            <span>
              Alokasi otomatis {allocations.length} pos, pengeluaran harian, dan
              tutup buku per bulan.
            </span>
            {selectedPeriod !== 'semua' && (
              <>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <span
                  className={`inline-flex items-center gap-1 font-semibold ${
                    activeClosing
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-blue-700 dark:text-blue-400'
                  }`}
                >
                  {activeClosing ? (
                    <>
                      <Lock className="h-3.5 w-3.5" />
                      Sudah Tutup Buku ({formatDateId(activeClosing.closedAt.slice(0, 10))})
                    </>
                  ) : (
                    <span>Buku {formatMonthLabel(selectedPeriod)} Terbuka</span>
                  )}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                onChangePeriod(
                  selectedPeriod === 'semua'
                    ? prevMonth
                    : getPreviousMonthIso(selectedPeriod)
                )
              }
              aria-label="Bulan sebelumnya"
              title="Bulan sebelumnya"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <select
              id="aturkas-period-filter"
              aria-label="Filter periode bulan"
              value={selectedPeriod}
              onChange={(e) => onChangePeriod(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              {availablePeriods.map((ym) => (
                <option key={ym} value={ym}>
                  {formatMonthLabel(ym)}
                  {getClosingForMonth(config, ym) ? ' (Tutup Buku)' : ''}
                </option>
              ))}
              <option value="semua">Semua Periode (Gabungan)</option>
            </select>

            <button
              type="button"
              onClick={() =>
                onChangePeriod(
                  selectedPeriod === 'semua'
                    ? currentMonth
                    : getNextMonthIso(selectedPeriod)
                )
              }
              aria-label="Bulan berikutnya"
              title="Bulan berikutnya"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {selectedPeriod !== 'semua' && !activeClosing && onOpenCloseBook && (
            <button
              type="button"
              onClick={() => onOpenCloseBook(selectedPeriod)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              <Lock className="h-3.5 w-3.5" />
              Tutup Buku
            </button>
          )}

          {selectedPeriod !== 'semua' && activeClosing && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  exportMonthlyBookCsv(selectedPeriod, transactions, config)
                }
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                Ekspor CSV
              </button>
              {onOpenMonthlyCloseTab && (
                <button
                  type="button"
                  onClick={onOpenMonthlyCloseTab}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300 whitespace-nowrap shrink-0"
                >
                  Arsip Tutup Buku
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Pengingat Jika Ada Bulan Lalu yang Belum Tutup Buku */}
      {unclosedPastInfo && selectedPeriod === currentMonth && onOpenCloseBook && (
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/60 dark:bg-amber-950/40 sm:flex-row sm:items-center">
          <div className="text-xs text-amber-950 dark:text-amber-100">
            <div className="font-bold">
              {unclosedPastInfo.totalUnclosedCount > 1
                ? `${unclosedPastInfo.totalUnclosedCount} bulan lalu belum tutup buku (mulai ${formatMonthLabel(
                    unclosedPastInfo.month
                  )})`
                : `Pembukuan ${formatMonthLabel(
                    unclosedPastInfo.month
                  )} belum ditutup buku`}
            </div>
            <p className="mt-0.5 text-amber-900/90 dark:text-amber-200">
              {unclosedPastInfo.txCount > 0
                ? `Terdapat ${unclosedPastInfo.txCount} transaksi`
                : 'Terdapat saldo awal bawaan'}{' '}
              dengan sisa kas{' '}
              <strong className="font-mono tabular-nums">
                {formatRupiah(unclosedPastInfo.closingBalance)}
              </strong>
              . Tutup buku bulan lalu agar saldo kasnya rapi dan terbawa ke{' '}
              {formatMonthLabel(currentMonth)}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {unclosedPastInfo.totalUnclosedCount > 1 && onOpenMonthlyCloseTab && (
              <button
                type="button"
                onClick={onOpenMonthlyCloseTab}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200 whitespace-nowrap shrink-0"
              >
                Kelola Semua ({unclosedPastInfo.totalUnclosedCount})
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenCloseBook(unclosedPastInfo.month)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 whitespace-nowrap shrink-0"
            >
              <Lock className="h-3.5 w-3.5" />
              Tutup Buku {formatMonthLabel(unclosedPastInfo.month)}
            </button>
          </div>
        </div>
      )}

      {/* Banner Status Terkunci Jika Bulan Dipilih Sudah Tutup Buku */}
      {activeClosing && (
        <div className="flex flex-col justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            <div>
              <span className="font-bold">
                Buku {formatMonthLabel(activeClosing.month)} telah ditutup pada{' '}
                {formatDateId(activeClosing.closedAt.slice(0, 10))}.
              </span>{' '}
              Transaksi bulan ini dikunci.
              {activeClosing.carryOverToNextMonth && (
                <>
                  {' '}
                  Sisa kas{' '}
                  <strong className="font-mono tabular-nums">
                    {formatRupiah(activeClosing.carryOverAmount)}
                  </strong>{' '}
                  dibawa ke {formatMonthLabel(getNextMonthIso(activeClosing.month))}.
                </>
              )}
              {activeClosing.notes ? ` Catatan: ${activeClosing.notes}` : ''}
            </div>
          </div>
          {onOpenMonthlyCloseTab && (
            <button
              type="button"
              onClick={onOpenMonthlyCloseTab}
              className="self-start font-semibold text-emerald-800 underline hover:text-emerald-950 dark:text-emerald-300 whitespace-nowrap shrink-0 sm:self-center"
            >
              Kelola / Buka Kembali
            </button>
          )}
        </div>
      )}

      {/* Empty State Prompt */}
      {transactions.length === 0 && (
        <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Belum Ada Catatan Kas Pribadi &amp; Keluarga
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              Catat pemasukan pertama atau muat contoh transaksi keluarga.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                onQuickAction('pemasukan', 'pemasukan_umum', 'Pemasukan Baru')
              }
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              Catat Pemasukan
            </button>
            <button
              type="button"
              onClick={onSeedSampleData}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              Isi Contoh Data
            </button>
          </div>
        </div>
      )}

      {/* 3 KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>
              {selectedPeriod === 'semua'
                ? 'Total Pemasukan'
                : `Pemasukan ${formatMonthLabel(selectedPeriod)}`}
            </span>
            <ArrowDownLeft className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-1.5 font-mono text-xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-100 sm:text-2xl">
            {formatRupiah(summary.totalIncome)}
          </div>
          {openingBalanceInfo.amount > 0 && (
            <div className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              Saldo awal bawaan: +{formatRupiah(openingBalanceInfo.amount)}
              {openingBalanceInfo.fromMonth
                ? ` (${formatMonthLabel(openingBalanceInfo.fromMonth)})`
                : ''}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>
              {selectedPeriod === 'semua'
                ? 'Total Terpakai'
                : `Pengeluaran ${formatMonthLabel(selectedPeriod)}`}
            </span>
            <ArrowUpRight className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="mt-1.5 font-mono text-xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-100 sm:text-2xl">
            {formatRupiah(summary.totalExpense)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>
              {activeClosing
                ? 'Saldo Akhir Tutup Buku'
                : selectedPeriod === 'semua'
                ? 'Sisa Kas'
                : 'Sisa Kas Bulan Ini'}
            </span>
            <Wallet className="h-4 w-4 text-blue-700 dark:text-blue-400" />
          </div>
          <div
            className={`mt-1.5 font-mono text-xl font-bold tracking-tight tabular-nums sm:text-2xl ${
              summary.cashRemaining < 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {formatRupiah(summary.cashRemaining)}
          </div>
          {openingBalanceInfo.amount > 0 && (
            <div className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              Selisih bulan ini:{' '}
              {summary.netPeriodSurplus >= 0 ? '+' : '-'}
              {formatRupiah(Math.abs(summary.netPeriodSurplus))}
            </div>
          )}
        </div>
      </div>

      {/* Ringkasan Pengeluaran Harian & Aksi Cepat (Compact 2-Column Grid) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Tombol Aksi Cepat */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Aksi Cepat Penyaluran
            </h2>
            <button
              type="button"
              disabled={Boolean(activeClosing)}
              onClick={() =>
                onQuickAction('pemasukan', 'pemasukan_umum', 'Pemasukan')
              }
              title={
                activeClosing
                  ? 'Bulan ini sudah tutup buku'
                  : 'Catat pemasukan'
              }
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-300 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Pemasukan
            </button>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2">
            {allocations.map((meta: AllocationItem) => {
              const Icon =
                meta.key === 'tabungan'
                  ? PiggyBank
                  : meta.key === 'belanja'
                  ? ShoppingBag
                  : meta.key === 'zakat'
                  ? HeartHandshake
                  : meta.key === 'bank' || meta.cadence === 'bulanan'
                  ? Landmark
                  : meta.key === 'mekar' || meta.cadence === 'mingguan'
                  ? CalendarRange
                  : meta.key === 'istri' || meta.key === 'uangJalan'
                  ? Wallet
                  : Layers;

              return (
                <button
                  key={meta.key}
                  type="button"
                  disabled={Boolean(activeClosing)}
                  onClick={() =>
                    onQuickAction('pengeluaran', meta.key, meta.quickActionLabel)
                  }
                  title={
                    activeClosing
                      ? 'Bulan ini sudah tutup buku'
                      : meta.quickActionLabel
                  }
                  className="flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-semibold text-slate-800 transition-colors hover:border-blue-300 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-100 dark:hover:border-blue-800 dark:hover:bg-slate-800"
                >
                  <Icon
                    className="h-4 w-4 shrink-0"
                    style={{ color: meta.color }}
                  />
                  <span className="truncate">{meta.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Ringkasan Pengeluaran Harian Terintegrasi */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Pengeluaran Harian
              </h2>
              {onOpenDaily && (
                <button
                  type="button"
                  onClick={onOpenDaily}
                  className="text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap"
                >
                  + Catat Harian
                </button>
              )}
            </div>
            <div className="mt-2 flex items-baseline justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Keluar hari ini
              </span>
              <span className="font-mono text-base font-bold text-slate-900 tabular-nums dark:text-slate-100">
                {formatRupiah(summary.todayDailyExpense)}
              </span>
            </div>
          </div>

          {summary.topDailyTags.length === 0 ? (
            <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
              Catat rokok, bensin, jajan, atau belanja alat servis di menu{' '}
              <strong>Harian</strong> agar langsung terakumulasi di sini.
            </p>
          ) : (
            <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-xs">
              {summary.topDailyTags.map((item, idx) => {
                const tagColor = getDailyJenisColor(
                  item.tag,
                  undefined,
                  config,
                  idx
                );
                return (
                  <div
                    key={item.tag}
                    className="flex items-center justify-between rounded-md border border-slate-100 px-2 py-1 dark:border-slate-800"
                  >
                    <span className="flex min-w-0 items-center gap-1.5 text-slate-700 dark:text-slate-300">
                      <span
                        className="h-2 w-2 rounded-sm shrink-0"
                        style={{ backgroundColor: tagColor.hex }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.tag}</span>
                    </span>
                    <span className="ml-1 font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100 shrink-0">
                      {formatRupiah(item.total)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Target vs Realisasi Pos Alokasi */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 sm:text-base">
              Target vs Realisasi Tiap Pos Alokasi
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Perhitungan Zakat:{' '}
              <strong>
                {config.zakatMode === 'neto'
                  ? 'Neto (setelah dikurangi anggaran Belanja)'
                  : 'Bruto (dari total pemasukan)'}
              </strong>
              {config.zakatMode === 'neto' && summary.netoZakatSaving > 0
                ? ` · Selisih zakat neto ${formatRupiah(
                    summary.netoZakatSaving
                  )} tersisa di kas`
                : ''}
            </p>
          </div>
          {onOpenAllocation && (
            <button
              type="button"
              onClick={onOpenAllocation}
              className="inline-flex min-h-[34px] items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" />
              Kelola &amp; Ubah Pos
            </button>
          )}
        </div>

        <div className="mt-4 space-y-3.5">
          {summary.posRows.map((row) => {
            const barWidth = Math.min(100, Math.max(0, row.ratioPct));
            const statusStyle =
              row.status === 'Melebihi'
                ? 'text-red-700 dark:text-red-400'
                : row.status === 'Mendekati Batas'
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-emerald-700 dark:text-emerald-400';
            const barColor =
              row.status === 'Melebihi'
                ? '#dc2626'
                : row.status === 'Mendekati Batas'
                ? '#f59e0b'
                : row.color;

            return (
              <div
                key={row.key}
                className="border-b border-slate-100 pb-4 last:border-b-0 last:pb-0 dark:border-slate-800"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm">
                    <span
                      className="h-2.5 w-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: row.color }}
                      aria-hidden="true"
                    />
                    <span className="font-bold text-slate-900 dark:text-slate-100">
                      {row.label}
                    </span>
                    <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      {formatPercent(row.pct)}
                    </span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                      ·
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold ${statusStyle}`}
                    >
                      {row.status === 'Aman' ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5" />
                      )}
                      {row.status}
                    </span>
                  </div>

                  <div className="font-mono text-xs text-slate-600 tabular-nums dark:text-slate-400">
                    Terpakai{' '}
                    <strong className="text-slate-900 dark:text-slate-100">
                      {formatRupiah(row.used)}
                    </strong>{' '}
                    / Target {formatRupiah(row.target)} ({row.ratioPct}%)
                  </div>
                </div>

                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${barWidth}%`, backgroundColor: barColor }}
                  />
                </div>

                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span>
                      {row.remaining >= 0
                        ? `Sisa alokasi: ${formatRupiah(row.remaining)}`
                        : `Kelebihan pakai: ${formatRupiah(Math.abs(row.remaining))}`}
                    </span>
                    {row.cadence === 'mingguan' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-rose-700 dark:text-rose-400">
                          ≈ {formatRupiah(Math.round(row.target / 4))}/minggu
                          {(selectedPeriod === currentMonth ||
                            selectedPeriod === 'semua') &&
                            ` · Minggu ini: ${formatRupiah(
                              summary.weeklyUsedByPos[row.key] || 0
                            )}`}
                        </span>
                      </>
                    )}
                    {row.cadence === 'bulanan' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Angsuran rutin bulanan</span>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={Boolean(activeClosing)}
                    onClick={() =>
                      onQuickAction('pengeluaran', row.key, row.quickActionLabel)
                    }
                    className="font-semibold text-blue-700 hover:underline disabled:cursor-not-allowed disabled:opacity-45 dark:text-blue-400"
                  >
                    + Catat {row.shortLabel}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Perincian Pengeluaran Berdasarkan Jenisnya */}
      <AturKasExpenseBreakdownCard
        transactions={periodTransactions}
        config={config}
        periodLabel={
          selectedPeriod === 'semua'
            ? 'Semua Periode'
            : formatMonthLabel(selectedPeriod)
        }
        onEditTx={onEditTx}
      />

      {/* Charts Grid: Donut Komposisi + Bar Arus Kas */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Komposisi Persentase Alokasi
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Pembagian rasio 100% dari setiap pemasukan yang dicatat.
          </p>

          <div className="mt-4 h-56 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={180}>
              <PieChart>
                <Pie
                  data={donutData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={84}
                  paddingAngle={2}
                >
                  {donutData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value: unknown) => [
                    `${Number(value).toLocaleString('id-ID')}%`,
                    'Alokasi',
                  ]}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '12px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
            {donutData.map((item) => (
              <div
                key={item.name}
                className="flex items-center justify-between gap-2 rounded-md border border-slate-100 px-2.5 py-1.5 dark:border-slate-800"
              >
                <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                  <span
                    className="h-2.5 w-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  {item.name}
                </span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {formatPercent(item.value)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Arus Kas Bulanan
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Perbandingan total pemasukan dan pengeluaran hingga 6 bulan
            terakhir.
          </p>

          {monthlyCashflow.length === 0 ? (
            <div className="mt-6 flex h-56 items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              Belum ada data arus kas bulanan untuk ditampilkan.
            </div>
          ) : (
            <div className="mt-4 h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={200}>
                <BarChart
                  data={monthlyCashflow}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    width={64}
                    tickFormatter={(v: number) =>
                      v >= 1_000_000
                        ? `${(v / 1_000_000).toFixed(1)}jt`
                        : v >= 1_000
                        ? `${Math.round(v / 1_000)}rb`
                        : String(v)
                    }
                  />
                  <Tooltip
                    formatter={(val: unknown, name: unknown) => [
                      formatRupiah(Number(val) || 0),
                      name === 'pemasukan' ? 'Pemasukan' : 'Pengeluaran',
                    ]}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="pemasukan"
                    name="pemasukan"
                    fill="#1d4ed8"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={36}
                  />
                  <Bar
                    dataKey="pengeluaran"
                    name="pengeluaran"
                    fill="#f59e0b"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={36}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Transaksi Terbaru — Bisa Langsung Edit / Hapus */}
      {recentTransactions.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 sm:text-base">
                Catatan Kas Terbaru
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Ketuk ikon pensil untuk mengedit nominal, pos, atau keterangan.
              </p>
            </div>
            {onOpenLedger && (
              <button
                type="button"
                onClick={onOpenLedger}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-400 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <BookOpen className="h-3.5 w-3.5" />
                Semua di Buku Kas
              </button>
            )}
          </div>

          <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
            {recentTransactions.map((tx) => {
              const txLocked = isMonthClosed(config, tx.date);
              return (
              <div
                key={tx.id}
                className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {tx.title}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono tabular-nums">
                      {formatDateId(tx.date)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-semibold ${
                        tx.type === 'pemasukan'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {tx.type === 'pemasukan' ? 'Pemasukan' : 'Pengeluaran'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                      <span
                        className="h-2 w-2 rounded-sm shrink-0"
                        style={{
                          backgroundColor: getAllocationColorHex(
                            tx.category,
                            config
                          ),
                        }}
                        aria-hidden="true"
                      />
                      {getCategoryLabel(tx.category, config)}
                    </span>
                    {tx.dailyTag && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span
                          className="font-semibold"
                          style={{
                            color: getDailyJenisColor(
                              tx.dailyTag,
                              tx.category,
                              config
                            ).hex,
                          }}
                        >
                          {tx.dailyTag}
                        </span>
                      </>
                    )}
                    {txLocked && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                          <Lock className="h-3 w-3" />
                          Tutup Buku
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 shrink-0 sm:justify-end">
                  <span
                    className={`font-mono text-sm font-bold tabular-nums ${
                      tx.type === 'pemasukan'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {tx.type === 'pemasukan' ? '+' : '-'}
                    {formatRupiah(tx.amount)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={txLocked}
                      onClick={() => onEditTx(tx)}
                      title={
                        txLocked
                          ? 'Bulan ini sudah tutup buku'
                          : `Edit ${tx.title}`
                      }
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                      aria-label={`Edit ${tx.title}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={txLocked}
                      onClick={() => setTxToDelete(tx)}
                      title={
                        txLocked
                          ? 'Bulan ini sudah tutup buku'
                          : `Hapus ${tx.title}`
                      }
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-red-400 dark:hover:bg-red-950/50"
                      aria-label={`Hapus ${tx.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
              );
            })}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={txToDelete !== null}
        title="Hapus Transaksi Kas?"
        description={
          txToDelete
            ? `Transaksi "${txToDelete.title}" sebesar ${formatRupiah(
                txToDelete.amount
              )} akan dihapus dari Buku Kas.`
            : ''
        }
        confirmLabel="Ya, Hapus"
        destructive
        onConfirm={() => {
          if (txToDelete) onDeleteTx(txToDelete.id);
          setTxToDelete(null);
        }}
        onCancel={() => setTxToDelete(null)}
      />
    </div>
  );
};
